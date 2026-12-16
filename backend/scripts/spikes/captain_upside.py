"""Spike #281: does picking the captain by chance of a haul beat
picking by xP? Prints a markdown table; writes nothing.

For each archive season and gameweek from GW5, every captain rule picks
one player from the whole league, standing just before that gameweek;
the rule scores what that player actually got (not doubled). Same
captain test as ``replay_accuracy.py``, with more rules.

Usage
-----
    cd backend/scripts && source .venv/bin/activate
    python3 spikes/captain_upside.py
"""
from __future__ import annotations

import sys
from collections import defaultdict
from pathlib import Path
from typing import Callable

_SCRIPTS_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(_SCRIPTS_DIR.parent / "layers" / "fpl_schemas" / "python"))
sys.path.insert(0, str(_SCRIPTS_DIR))

from captain_upside import haul_probability  # noqa: E402
from replay_accuracy_report import DEFAULT_FIRST_SCORED_GAMEWEEK  # noqa: E402
from replay_predictions import FplDifficultyStrength, predict_components  # noqa: E402
from season_archive import ARCHIVE_SEASONS, load_archive_season  # noqa: E402
from xp_v2 import XpV2Components, load_default_coefficients  # noqa: E402
from xp_v2_features import FeatureWindow, load_default_priors  # noqa: E402

SINGLE_GAMEWEEK = 1
HAUL_THRESHOLDS = (6, 8, 10)
SHORTLIST_SIZES = (3, 5)
SHORTLIST_THRESHOLD = 8

Candidate = tuple[int, int, XpV2Components]  # player, position, components
Rule = Callable[[list[Candidate]], int]


def _by_xp(candidates: list[Candidate]) -> int:
    return max(candidates, key=lambda c: (c[2].total, -c[0]))[0]


def _by_haul(threshold: int) -> Rule:
    def pick(candidates: list[Candidate]) -> int:
        return max(candidates,
                   key=lambda c: (haul_probability(c[2], c[1], threshold), -c[0]))[0]
    return pick


def _xp_shortlist_then_haul(size: int, threshold: int) -> Rule:
    def pick(candidates: list[Candidate]) -> int:
        shortlist = sorted(candidates, key=lambda c: (-c[2].total, c[0]))[:size]
        return _by_haul(threshold)(shortlist)
    return pick


def rules() -> dict[str, Rule]:
    by_name: dict[str, Rule] = {"highest xP (today)": _by_xp}
    for threshold in HAUL_THRESHOLDS:
        by_name[f"highest P(returns ≥ {threshold})"] = _by_haul(threshold)
    for size in SHORTLIST_SIZES:
        by_name[f"top {size} by xP, then P(returns ≥ {SHORTLIST_THRESHOLD})"] = (
            _xp_shortlist_then_haul(size, SHORTLIST_THRESHOLD))
    return by_name


def main() -> int:
    coefs, priors, window = load_default_coefficients(), load_default_priors(), FeatureWindow()
    rule_by_name = rules()
    totals: dict[str, dict[str, int]] = defaultdict(dict)
    for season_name in ARCHIVE_SEASONS:
        season = load_archive_season(season_name)
        actual: dict[tuple[int, int], int] = defaultdict(int)
        for row in season.rows:
            actual[(row.element, row.round)] += row.total_points
        last_gameweek = max(row.round for row in season.rows)
        season_totals = dict.fromkeys(rule_by_name, 0)
        for gameweek in range(DEFAULT_FIRST_SCORED_GAMEWEEK, last_gameweek + 1):
            predictions = predict_components(season, gameweek, SINGLE_GAMEWEEK, coefs, priors,
                                             window, FplDifficultyStrength())
            candidates = [(player, season.position_by_player[player], by_gameweek[gameweek])
                          for player, by_gameweek in predictions.items()]
            for name, rule in rule_by_name.items():
                season_totals[name] += actual[(rule(candidates), gameweek)]
        for name, total in season_totals.items():
            totals[name][season_name] = total

    print("| rule | " + " | ".join(ARCHIVE_SEASONS) + " | total |")
    print("|---|" + "---|" * (len(ARCHIVE_SEASONS) + 1))
    for name, by_season in totals.items():
        print(f"| {name} | " + " | ".join(str(by_season[s]) for s in ARCHIVE_SEASONS)
              + f" | {sum(by_season.values())} |")
    return 0


if __name__ == "__main__":
    sys.exit(main())
