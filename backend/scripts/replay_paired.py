"""CLI: do two fixture-strength sources differ in season points, or is it luck?

One replay swings by about 150 points on luck: a different squad in the
first week leads to a different season. This replays every season from
several starting gameweeks with each source, then compares the same weeks
of the same season side by side.

    python3 replay_paired.py --strength fpl_dated --strength ratings

The first source is the baseline. ``--save`` keeps the weekly points, and
``--load LABEL=PATH`` adds points saved from other code (e.g. an older xP
formula) under their own label, listed first.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from itertools import product
from pathlib import Path

_THIS_DIR = Path(__file__).parent
sys.path.insert(0, str(_THIS_DIR.parent / "layers" / "fpl_schemas" / "python"))
sys.path.insert(0, str(_THIS_DIR.parent / "lambdas" / "analyze_transfer_suggestions"))
sys.path.insert(0, str(_THIS_DIR))

from paired_points import ALL, WeekKey, average_gap, compare, render_comparison  # noqa: E402
from replay_accuracy import STRENGTH_NAMES, build_fixture_strength  # noqa: E402
from replay_policies import Planner, UseBanked, one_a_week  # noqa: E402
from replay_strategies import XP, XP_PLANNER_SHORT, XP_USE_BANKED, XpScorer  # noqa: E402
from season_archive import ARCHIVE_SEASONS, load_archive_season  # noqa: E402
from season_replay import ReplayConfig, buyable_players, run_replay  # noqa: E402
from transfer_planner import PlanSettings  # noqa: E402
from xp_v2 import load_default_coefficients  # noqa: E402
from xp_v2_features import FeatureWindow, load_default_priors  # noqa: E402

DEFAULT_STARTS = (5, 7, 9, 11, 13, 15, 17, 19)
PLANNER_HORIZON = 3
DEFAULT_WORKERS = 6
STRATEGIES = (XP, XP_USE_BANKED, XP_PLANNER_SHORT)


def replay_points(season_name: str, strength: str, strategies: tuple[str, ...],
                  starts: tuple[int, ...]) -> dict[WeekKey, int]:
    """Points per (strategy, season, start, gameweek)."""
    season = load_archive_season(season_name)
    scorer = XpScorer(coefs=load_default_coefficients(), priors=load_default_priors(),
                      window=FeatureWindow(),
                      fixture_strength=build_fixture_strength(strength, season_name))
    policies = {
        XP: one_a_week,
        XP_USE_BANKED: UseBanked(),
        XP_PLANNER_SHORT: Planner(scorer, PlanSettings(rules=ReplayConfig().rules),
                                  horizon=PLANNER_HORIZON),
    }
    # GW7 of 2022-23 was postponed as a whole, so no squad can be bought then.
    playable = [start for start in starts if buyable_players(season, start)]
    points = {}
    for strategy, start in product(strategies, playable):
        config = ReplayConfig(transfer_policy=policies[strategy], start_gameweek=start)
        for week in run_replay(season, scorer, config).gameweeks:
            points[WeekKey(strategy, season_name, start, week.gameweek)] = week.points
    return points


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--strength", action="append", choices=STRENGTH_NAMES, default=[])
    parser.add_argument("--season", action="append", choices=ARCHIVE_SEASONS)
    parser.add_argument("--strategy", action="append", choices=STRATEGIES)
    parser.add_argument("--start", action="append", type=int, metavar="GAMEWEEK",
                        help=f"Starting gameweek; repeat for several (default {DEFAULT_STARTS}).")
    parser.add_argument("--workers", type=int, default=DEFAULT_WORKERS)
    parser.add_argument("--save", type=Path, help="Write the weekly points here as JSON.")
    parser.add_argument("--load", action="append", default=[], metavar="LABEL=PATH")
    args = parser.parse_args(argv)
    seasons = tuple(args.season or ARCHIVE_SEASONS)
    strategies = tuple(args.strategy or STRATEGIES)
    starts = tuple(args.start or DEFAULT_STARTS)

    by_source: dict[str, dict[WeekKey, int]] = defaultdict(dict)
    for entry in args.load:
        label, path = entry.split("=", 1)
        for points in json.loads(Path(path).read_text()).values():
            by_source[label] |= {WeekKey(*key): value for *key, value in points}

    jobs = list(product(args.strength, seasons))
    with ProcessPoolExecutor(args.workers) as pool:
        results = pool.map(replay_points, [season for _, season in jobs],
                           [strength for strength, _ in jobs],
                           [strategies] * len(jobs), [starts] * len(jobs))
        for (strength, _), points in zip(jobs, results):
            by_source[strength] |= points

    if args.save:
        args.save.write_text(json.dumps({
            source: [[*key, value] for key, value in points.items()]
            for source, points in by_source.items()
        }))
    baseline, *others = by_source
    print(render_comparison(baseline, {
        other: compare(by_source[baseline], by_source[other])
        | {ALL: average_gap(by_source[baseline], by_source[other])}
        for other in others}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
