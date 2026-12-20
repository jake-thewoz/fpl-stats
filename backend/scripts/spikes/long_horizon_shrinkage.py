"""Can the chips outlook look past 5 weeks? (#309)

The app ranks chip weeks over the next 5 gameweeks, the xP horizon.
Chip windows run to GW19 or GW38. This spike ranks the next
``LONG_HORIZON`` weeks instead, three ways, against the app's 5:

- **raw**: the player's own xP, run out to ``LONG_HORIZON`` weeks.
- **shrunk τ**: blended toward a prior that knows only team, fixture
  and position: what a regular of his club and position is predicted
  to score per unit of play rate in that fixture, times his own play
  rate. The prior's weight after ``k`` weeks is ``k / (k + τ)``, so the
  player's own form fades as the week gets further out. A smaller τ
  fades it faster.

All variants weight weeks by minutes drift (#308), as the app does.

**Doubles and blanks are hidden past ``FIXTURE_LOOKAHEAD`` weeks.** The
archive's fixture list is the final one, so it knows every double and
blank from August. Beyond the lookahead, a week's xP is per fixture: a
double counts once, and a blank gets the player's mean per-fixture xP
over the other weeks, roughly how the fixture list looks before FPL
moves matches.

Truth, metrics and the held-out fitting are as in
``availability_weighting.py`` (#308): the ``xp`` replay's bench points
and captain points, from the squad actually held each week. Regret is
measured against the best week in all ``LONG_HORIZON`` weeks, so the
5-week baseline pays for the weeks it cannot see.

Usage
-----
    cd backend/scripts
    source .venv/bin/activate
    python3 spikes/long_horizon_shrinkage.py

Writes ``backtest_results/long-horizon-<date>.md``.
"""
from __future__ import annotations

import logging
import math
import sys
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from statistics import mean

_SCRIPTS_DIR = Path(__file__).parent.parent
sys.path.insert(0, str(_SCRIPTS_DIR.parent / "lambdas" / "analyze_transfer_suggestions"))
sys.path.insert(0, str(_SCRIPTS_DIR.parent / "layers" / "fpl_schemas" / "python"))
sys.path.insert(0, str(_SCRIPTS_DIR))

from minutes_drift import minutes_drift  # noqa: E402
from replay_accuracy import FPL, build_fixture_strength  # noqa: E402
from replay_chips import CHIP_WINDOWS_BY_SEASON, FIXTURE_LOOKAHEAD_GAMEWEEKS  # noqa: E402
from replay_policies import one_a_week  # noqa: E402
from replay_strategies import XpScorer  # noqa: E402
from season_archive import ARCHIVE_SEASONS, load_archive_season  # noqa: E402
from season_replay import START_GAMEWEEK, ReplayConfig, pick_lineup, run_replay  # noqa: E402
from xp_v2 import load_default_coefficients  # noqa: E402
from xp_v2_features import FeatureWindow, load_default_priors, play_rate_at_gw  # noqa: E402

log = logging.getLogger(__name__)

APP_HORIZON = 5
LONG_HORIZON = 10
LAST_GAMEWEEK = 38
FIXTURE_LOOKAHEAD = FIXTURE_LOOKAHEAD_GAMEWEEKS
# Players at or above this play rate set their club's prior.
REGULAR_PLAY_RATE = 0.6
# A play rate floor for dividing xP by it, so a rarely-used player's
# quality isn't read off a near-zero denominator.
MIN_PLAY_RATE = 0.05
TAUS = (1.0, 2.0, 4.0, 8.0, 16.0)
BENCH_BOOST, TRIPLE_CAPTAIN = "bench boost", "triple captain"
CHIPS = (BENCH_BOOST, TRIPLE_CAPTAIN)
APP_NOW = "next 5 weeks (app now)"
RAW = f"{LONG_HORIZON} weeks, raw"
THIS_WEEK = "always this week"
_RESULTS_DIR = _SCRIPTS_DIR / "backtest_results"


def shrunk(tau: float) -> str:
    return f"{LONG_HORIZON} weeks, shrunk τ={tau:g}"


VARIANTS = (APP_NOW, RAW, *(shrunk(t) for t in TAUS), THIS_WEEK)


@dataclass
class Case:
    gameweek: int
    squad: frozenset[int]
    # Per squad player and week: own xP (fixtures hidden past the
    # lookahead, drift applied), the prior for him, and the week offset.
    own: dict[int, dict[int, float]]
    prior: dict[int, dict[int, float]]
    truth: dict[str, dict[int, int]]


def _collect(season_name: str) -> tuple[str, list[Case]]:
    season = load_archive_season(season_name)
    scorer = XpScorer(coefs=load_default_coefficients(), priors=load_default_priors(),
                      window=FeatureWindow(),
                      fixture_strength=build_fixture_strength(FPL, season.season))
    result = run_replay(season, scorer, ReplayConfig(transfer_policy=one_a_week))
    week_by_gameweek = {week.gameweek: week for week in result.gameweeks}
    window = FeatureWindow()

    fixture_count: Counter[tuple[int, int]] = Counter()
    for fixture in season.fixtures:
        if fixture.event is not None:
            fixture_count[(fixture.team_h, fixture.event)] += 1
            fixture_count[(fixture.team_a, fixture.event)] += 1
    rows_by_player = defaultdict(list)
    for row in season.rows:
        rows_by_player[row.element].append(row)

    cases = []
    for decision in range(START_GAMEWEEK, LAST_GAMEWEEK - LONG_HORIZON + 2):
        weeks = range(decision, decision + LONG_HORIZON)
        scores = scorer(season, decision, LONG_HORIZON)
        club, play_rate = {}, {}
        for player in scores:
            rows = [row for row in rows_by_player[player] if row.round < decision]
            if not rows:
                continue
            latest = max(row.round for row in rows)
            club[player] = season.team_by_player_round.get((player, latest))
            play_rate[player] = play_rate_at_gw(
                history=rows_by_player[player],
                season_minutes=sum(row.minutes for row in rows),
                as_of_gw=decision, gws_completed=decision - 1, window=window,
            )

        def per_fixture(player: int) -> dict[int, float]:
            """xP by week with doubles and blanks hidden past the lookahead."""
            team = club.get(player)
            by_week = scores[player]
            counted = [by_week.get(w, 0.0) / fixture_count[(team, w)]
                       for w in weeks if fixture_count[(team, w)] > 0]
            typical = mean(counted) if counted else 0.0
            hidden = {}
            for w in weeks:
                count = fixture_count[(team, w)]
                if w - decision < FIXTURE_LOOKAHEAD:
                    hidden[w] = by_week.get(w, 0.0)
                else:
                    hidden[w] = by_week.get(w, 0.0) / count if count else typical
            return hidden

        visible = {p: per_fixture(p) for p in scores if p in club}
        # Prior per unit of play rate: what a regular of that club and
        # position is predicted per fixture that week.
        quality: dict[tuple[int, int, int], list[float]] = defaultdict(list)
        for player, by_week in visible.items():
            rate = play_rate[player]
            if rate < REGULAR_PLAY_RATE:
                continue
            for w, value in by_week.items():
                quality[(club[player], season.position_by_player[player], w)].append(value / rate)
        prior_quality = {key: mean(values) for key, values in quality.items()}

        squad = week_by_gameweek[decision].squad
        own, prior = {}, {}
        for player in squad:
            rate = play_rate.get(player, 0.0)
            by_week = visible.get(player, {w: 0.0 for w in weeks})
            own[player], prior[player] = {}, {}
            for w in weeks:
                drift = minutes_drift(rate, w - decision)
                own[player][w] = by_week[w] * drift
                key = (club.get(player), season.position_by_player[player], w)
                fallback = by_week[w] / max(rate, MIN_PLAY_RATE)
                prior[player][w] = prior_quality.get(key, fallback) * rate * drift
        cases.append(Case(
            gameweek=decision, squad=squad, own=own, prior=prior,
            truth={
                BENCH_BOOST: {w: week_by_gameweek[w].bench_points for w in weeks},
                TRIPLE_CAPTAIN: {w: week_by_gameweek[w].captain_bonus for w in weeks},
            },
        ))
    return season_name, cases


def _choose(case: Case, chip: str, variant: str, position_by_player: dict[int, int],
            config: ReplayConfig) -> int:
    weeks = sorted(case.truth[chip])
    if variant == THIS_WEEK:
        return weeks[0]
    if variant == APP_NOW:
        weeks = weeks[:APP_HORIZON]
    tau = next((t for t in TAUS if variant == shrunk(t)), math.inf)
    predicted = {}
    for week in weeks:
        ahead = week - case.gameweek
        weight = ahead / (ahead + tau) if variant not in (APP_NOW, RAW) else 0.0
        score = {p: (1 - weight) * case.own[p][week] + weight * case.prior[p][week]
                 for p in case.squad}
        lineup = pick_lineup(squad=case.squad, score_by_player=score,
                             position_by_player=position_by_player, rules=config.rules)
        predicted[week] = (sum(score[p] for p in lineup.bench) if chip == BENCH_BOOST
                           else score[lineup.captain])
    return max(weeks, key=lambda w: (predicted[w], -w))


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    tested = [s for s in ARCHIVE_SEASONS if s in CHIP_WINDOWS_BY_SEASON]
    with ProcessPoolExecutor() as pool:
        cases_by_season = dict(pool.map(_collect, tested))
    config = ReplayConfig(transfer_policy=one_a_week)

    regrets: dict[tuple[str, str, str], list[int]] = {}
    hits: dict[tuple[str, str, str], list[bool]] = {}
    for season_name in tested:
        position_by_player = load_archive_season(season_name).position_by_player
        for chip in CHIPS:
            for variant in VARIANTS:
                key = (season_name, chip, variant)
                regrets[key], hits[key] = [], []
                for case in cases_by_season[season_name]:
                    truth = case.truth[chip]
                    chosen = _choose(case, chip, variant, position_by_player, config)
                    regrets[key].append(max(truth.values()) - truth[chosen])
                    hits[key].append(truth[chosen] == max(truth.values()))

    date = f"{datetime.now(timezone.utc):%Y-%m-%d}"
    lines = [f"# Chip weeks past the xP horizon (#309) — {date}", "",
             f"Each decision week from GW{START_GAMEWEEK}, the next {LONG_HORIZON} weeks, squad "
             f"as held. Doubles and blanks hidden past {FIXTURE_LOOKAHEAD} weeks. Cells: mean "
             f"regret against the best of all {LONG_HORIZON} weeks, in points (lower is better) "
             "/ share of decisions that picked it. *W–L*: decisions over all seasons where the "
             "variant's pick truly scored more than the app's 5-week pick, and fewer.", ""]
    for chip in CHIPS:
        lines += [f"## {chip.capitalize()}", "",
                  "| variant | " + " | ".join(tested) + " | seasons better than now | W–L |",
                  "|---|" + "---|" * (len(tested) + 2)]
        for variant in VARIANTS:
            cells, better, wins, losses = [], 0, 0, 0
            for season_name in tested:
                mine = regrets[(season_name, chip, variant)]
                base = regrets[(season_name, chip, APP_NOW)]
                better += mean(mine) < mean(base)
                wins += sum(a < b for a, b in zip(mine, base))
                losses += sum(a > b for a, b in zip(mine, base))
                cells.append(f"{mean(mine):.2f} / {mean(hits[(season_name, chip, variant)]):.0%}")
            is_base = variant == APP_NOW
            lines.append(f"| {variant} | " + " | ".join(cells)
                         + (" | — | — |" if is_base else f" | {better} of {len(tested)} | {wins}–{losses} |"))
        lines.append("")
    report = "\n".join(lines) + "\n"
    print(report)
    _RESULTS_DIR.mkdir(exist_ok=True)
    path = _RESULTS_DIR / f"long-horizon-{date}.md"
    path.write_text(report)
    log.info("Wrote %s", path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
