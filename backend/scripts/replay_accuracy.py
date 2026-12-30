"""CLI: honest single-gameweek accuracy of xP on a past season.

For every gameweek from 5 to the last, predicts that gameweek for every
player (standing just before it) and compares with actual FPL points.
These numbers include players who did not play, so they are worse than
``backtest_xp.py``'s; they are the baseline later changes are judged by.

Usage
-----
    cd backend/scripts
    source .venv/bin/activate
    python3 replay_accuracy.py --season 2025-26 --strength neutral
    python3 replay_accuracy.py --season 2025-26 --strength fpl
    python3 replay_accuracy.py --season 2025-26 --strength odds

Writes ``backtest_results/replay-accuracy-<season>-<strength>-<date>.md``.
"""
from __future__ import annotations

import argparse
import logging
import sys
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

# Layer's python/ on sys.path so we can import xp_v2 + xp_v2_features.
_THIS_DIR = Path(__file__).parent
_LAYER_PY_DIR = _THIS_DIR.parent / "layers" / "fpl_schemas" / "python"
sys.path.insert(0, str(_LAYER_PY_DIR))
sys.path.insert(0, str(_THIS_DIR))

from replay_accuracy_report import (  # noqa: E402
    DEFAULT_FIRST_SCORED_GAMEWEEK,
    render_accuracy_report,
    single_gameweek_rows,
    starter_rows,
)
from odds import (  # noqa: E402
    OddsStrength,
    average_home_share,
    average_team_goals,
    expected_goals_by_team_ids,
    home_share_by_team_ids,
    parse_odds_csv,
)
from rating_strength import (  # noqa: E402
    DatedDifficultyStrength,
    RatingsStrength,
    first_day_by_gameweek,
)
from replay_predictions import FixtureStrength, FplDifficultyStrength, NeutralStrength  # noqa: E402
from season_archive import (  # noqa: E402
    ARCHIVE_SEASONS,
    load_archive_season,
    load_difficulty_versions,
    load_odds_csv,
    load_results_up_to,
    load_team_ids,
    previous_season,
)
from xp_v2 import load_default_coefficients  # noqa: E402
from xp_v2_features import (  # noqa: E402
    DEFAULT_ABSENCE_DISCOUNT,
    DEFAULT_PLAY_RATE_HALF_LIFE_GWS,
    FeatureWindow,
    load_default_priors,
)

log = logging.getLogger(__name__)

_BACKTEST_RESULTS_DIR = _THIS_DIR / "backtest_results"
NEUTRAL = "neutral"
FPL = "fpl"
ODDS = "odds"
ODDS_CLOSING = "odds_closing"
ODDS_ALL_WEEKS = "odds_all_weeks"
ODDS_GOALS = "odds_goals"
ODDS_GOALS_ALL_WEEKS = "odds_goals_all_weeks"
ODDS_DEFENCE = "odds_defence"
FPL_DATED = "fpl_dated"
RATINGS = "ratings"
RATINGS_OWN_DEFENCE = "ratings_own_defence"
STRENGTH_NAMES = (NEUTRAL, FPL, FPL_DATED, RATINGS, RATINGS_OWN_DEFENCE, ODDS, ODDS_CLOSING, ODDS_ALL_WEEKS, ODDS_GOALS,
                  ODDS_GOALS_ALL_WEEKS, ODDS_DEFENCE)
DEFAULT_STRENGTH = NEUTRAL
STRENGTH_HELP = (
    f"Opponent strength source: {NEUTRAL} (everyone mid-table), {FPL} (FPL's 1-5 "
    f"difficulty; for past seasons the end-of-season values, so hindsight), {FPL_DATED} (the "
    f"difficulty FPL showed at the time), {RATINGS} (expected goals from our own club ratings, "
    f"{FPL_DATED} for the rest), {RATINGS_OWN_DEFENCE} (the same, but the ratings only judge the "
    f"opponent, not the player's own defence), {ODDS} (pre-match bookmaker odds for the next gameweek, FPL difficulty "
    f"after), {ODDS_CLOSING} (closing odds: an upper bound), {ODDS_ALL_WEEKS} (pre-match "
    f"odds for every week ahead: a leak, for comparison only), {ODDS_GOALS} (as {ODDS}, plus "
    "odds-implied expected goals for clean sheets, goals conceded and attack), "
    f"{ODDS_GOALS_ALL_WEEKS} (the same for every week ahead: a leak), {ODDS_DEFENCE} (as "
    f"{ODDS_GOALS}, but goals conceded measured against the league, so the odds' view of "
    "each defence replaces ours)."
)


SEASON_PLAY_RATE = "season"
PLAY_RATE_HELP = (
    "Chance-of-playing signal: a half-life in gameweeks for the recency-weighted rate "
    f"(default {DEFAULT_PLAY_RATE_HALF_LIFE_GWS:g}), inf for every fixture weighted equally, "
    f"or {SEASON_PLAY_RATE} for the old season minutes over gameweeks."
)


def parse_play_rate_half_life(value: str) -> float | None:
    """``--play-rate-half-life``: None for the season-long rate, else a
    positive number of gameweeks (``inf`` allowed)."""
    if value == SEASON_PLAY_RATE:
        return None
    half_life = float(value)
    if not half_life > 0:
        raise argparse.ArgumentTypeError("half-life must be positive")
    return half_life


def add_play_rate_argument(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--play-rate-half-life", type=parse_play_rate_half_life,
                        default=DEFAULT_PLAY_RATE_HALF_LIFE_GWS, metavar="GAMEWEEKS", help=PLAY_RATE_HELP)
    parser.add_argument("--absence-discount", type=float, default=DEFAULT_ABSENCE_DISCOUNT,
                        help="How far to forgive a regular's absence once he's back: 0 counts the "
                             "missed matches in full, 1 leaves them out (default %(default)s).")


def feature_window(args: argparse.Namespace) -> FeatureWindow:
    """The window ``add_play_rate_argument``'s options ask for."""
    return FeatureWindow(play_rate_half_life_gws=args.play_rate_half_life,
                         absence_discount=args.absence_discount)


def build_fixture_strength(name: str, season: str) -> FixtureStrength:
    """The strength source ``name`` for ``season``; odds sources download
    that season's odds and the season before's (for the home baseline)."""
    if name == NEUTRAL:
        return NeutralStrength()
    if name == FPL:
        return FplDifficultyStrength()
    if name in (FPL_DATED, RATINGS, RATINGS_OWN_DEFENCE):
        first_day = first_day_by_gameweek(load_archive_season(season).fixtures)
        dated = DatedDifficultyStrength(load_difficulty_versions(season), first_day)
        if name == FPL_DATED:
            return dated
        return RatingsStrength(
            played=load_results_up_to(season),
            club_by_team_id={team_id: club for club, team_id in load_team_ids(season).items()},
            first_day=first_day,
            other_components=dated,
            concede_vs_league=name == RATINGS,
        )
    matches = parse_odds_csv(load_odds_csv(season), closing=name == ODDS_CLOSING)
    earlier_matches = parse_odds_csv(load_odds_csv(previous_season(season)), closing=False)
    team_ids = load_team_ids(season)
    strength = OddsStrength(
        home_share_by_clubs=home_share_by_team_ids(matches, team_ids),
        baseline_home_share=average_home_share(earlier_matches),
        fallback=FplDifficultyStrength(),
    )
    if name in (ODDS_GOALS, ODDS_GOALS_ALL_WEEKS, ODDS_DEFENCE):
        strength = replace(
            strength,
            expected_goals_by_clubs=expected_goals_by_team_ids(matches, team_ids),
            baseline_team_goals=average_team_goals(earlier_matches),
            concede_vs_league=name == ODDS_DEFENCE,
        )
    if name in (ODDS_ALL_WEEKS, ODDS_GOALS_ALL_WEEKS):
        return replace(strength, available_gameweeks=None)
    return strength


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", required=True, choices=ARCHIVE_SEASONS)
    parser.add_argument("--strength", choices=STRENGTH_NAMES, default=DEFAULT_STRENGTH,
                        help=STRENGTH_HELP)
    parser.add_argument("--first-gameweek", type=int, default=DEFAULT_FIRST_SCORED_GAMEWEEK,
                        help=f"First gameweek scored (default {DEFAULT_FIRST_SCORED_GAMEWEEK}).")
    add_play_rate_argument(parser)
    parser.add_argument("--dry-run", action="store_true",
                        help="Print the report without writing it.")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    season = load_archive_season(args.season)
    rows = single_gameweek_rows(
        season=season,
        first_gameweek=args.first_gameweek,
        coefs=load_default_coefficients(),
        priors=load_default_priors(),
        window=feature_window(args),
        fixture_strength=build_fixture_strength(args.strength, args.season),
    )
    run_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    report = render_accuracy_report(
        rows=rows, season=args.season, strength_name=args.strength, run_date=run_date,
        starters=starter_rows(rows, season),
    )
    print(report)

    if args.dry_run:
        return 0
    _BACKTEST_RESULTS_DIR.mkdir(exist_ok=True)
    report_path = (
        _BACKTEST_RESULTS_DIR / f"replay-accuracy-{args.season}-{args.strength}-{run_date}.md"
    )
    report_path.write_text(report)
    log.info("Wrote %s", report_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
