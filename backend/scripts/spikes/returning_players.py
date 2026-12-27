"""Does forgiving a regular's absence make his xP more accurate?

A regular who missed ``ABSENCE_MIN_MATCHES`` or more in a row used to be
rated as if he'd been dropped. This compares xP with the actual points of
the players affected, with the missed matches counted in full (discount
0), partly, and not at all (1):

- **Back on the pitch**: he has played since the absence. Scored on the
  next gameweek.
- **On his way back**: standing just before his first match back, with a
  75% flag, as FPL might show. Scored on the 1 to 4 gameweeks after that
  match, which is what his flag recovers toward. The archive has no flags,
  so these are players who did return: a real 75% flag is sometimes wrong.

Squared error is the measure to read. xP is an average, and points are
lopsided (many small scores, a few hauls), so absolute error rewards
predicting too low.

Usage
-----
    cd backend/scripts
    source .venv/bin/activate
    python3 spikes/returning_players.py

Prints the tables; takes under a minute.
"""
from __future__ import annotations

import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from statistics import mean

_SCRIPTS_DIR = Path(__file__).parent.parent
sys.path.insert(0, str(_SCRIPTS_DIR.parent / "layers" / "fpl_schemas" / "python"))
sys.path.insert(0, str(_SCRIPTS_DIR))

from flag_history import UNFLAGGED, FlagState  # noqa: E402
from replay_accuracy_report import DEFAULT_FIRST_SCORED_GAMEWEEK  # noqa: E402
from replay_predictions import FplDifficultyStrength, predict_horizon  # noqa: E402
from schemas import PlayerHistoryRow  # noqa: E402
from season_archive import ARCHIVE_SEASONS, load_archive_season  # noqa: E402
from xp_v2 import load_default_coefficients  # noqa: E402
from xp_v2_features import (  # noqa: E402
    DEFAULT_PLAY_RATE_HALF_LIFE_GWS,
    FeatureWindow,
    load_default_priors,
    play_rate_without_absences,
    recent_play_rate,
)

DISCOUNTS = (0.0, 0.35, 0.5, 0.65, 0.8, 1.0)
DOUBT = FlagState("d", 75)
HORIZON = 5
# A smaller difference in play rate means the absence is long forgotten.
MIN_RATE_CHANGE = 0.05

BACK = "Back on the pitch"
RETURNING = "On his way back"
# (group, discount) -> (predicted, actual) pairs
Results = dict[tuple[str, float], list[tuple[float, int]]]


def _rate(rows: list[PlayerHistoryRow], gameweek: int, *, include_ongoing: bool) -> float:
    return play_rate_without_absences(
        history=rows, as_of_gw=gameweek, half_life_gws=DEFAULT_PLAY_RATE_HALF_LIFE_GWS,
        include_ongoing=include_ongoing,
    ) or 0.0


def _is_back(rows: list[PlayerHistoryRow], gameweek: int) -> bool:
    counted_in_full = recent_play_rate(
        history=rows, as_of_gw=gameweek, half_life_gws=DEFAULT_PLAY_RATE_HALF_LIFE_GWS,
    ) or 0.0
    return _rate(rows, gameweek, include_ongoing=False) - counted_in_full > MIN_RATE_CHANGE


def _returns_in(rows: list[PlayerHistoryRow], gameweek: int) -> bool:
    ongoing = (_rate(rows, gameweek, include_ongoing=True)
               - _rate(rows, gameweek, include_ongoing=False))
    return ongoing > MIN_RATE_CHANGE and any(
        row.minutes > 0 for row in rows if row.round == gameweek
    )


def compare_season(season_name: str) -> Results:
    season = load_archive_season(season_name)
    coefs, priors = load_default_coefficients(), load_default_priors()
    rows_by_player: dict[int, list[PlayerHistoryRow]] = defaultdict(list)
    points: dict[tuple[int, int], int] = defaultdict(int)
    for row in season.rows:
        rows_by_player[row.element].append(row)
        points[(row.element, row.round)] += row.total_points
    last_gameweek = max(row.round for row in season.rows)

    results: Results = defaultdict(list)
    for gameweek in range(DEFAULT_FIRST_SCORED_GAMEWEEK, last_gameweek + 1):
        back = {p for p, rows in rows_by_player.items() if _is_back(rows, gameweek)}
        returning = {p for p, rows in rows_by_player.items() if _returns_in(rows, gameweek)}
        for discount in DISCOUNTS:
            predictions = predict_horizon(
                season, gameweek, HORIZON, coefs, priors,
                FeatureWindow(absence_discount=discount), FplDifficultyStrength(),
                flag_of=lambda player, doubtful=returning: DOUBT if player in doubtful else UNFLAGGED,
            )
            results[(BACK, discount)] += [
                (predictions[p][gameweek], points[(p, gameweek)])
                for p in (back - returning) & predictions.keys()
            ]
            results[(RETURNING, discount)] += [
                (predictions[p][week], points[(p, week)])
                for p in returning & predictions.keys()
                for week in range(gameweek + 1, min(gameweek + HORIZON, last_gameweek + 1))
            ]
    return dict(results)


def _print_table(title: str, results: Results) -> None:
    print(f"\n## {title}\n")
    print("| group | discount | n | actual | predicted | squared error | absolute error |")
    print("|---|---|---|---|---|---|---|")
    for (group, discount), pairs in sorted(results.items()):
        print(f"| {group} | {discount:g} | {len(pairs)} | {mean(a for _, a in pairs):.2f} "
              f"| {mean(p for p, _ in pairs):.2f} | {mean((p - a) ** 2 for p, a in pairs):.2f} "
              f"| {mean(abs(p - a) for p, a in pairs):.2f} |")


def main() -> int:
    pooled: Results = defaultdict(list)
    with ProcessPoolExecutor() as pool:
        for season_name, results in zip(ARCHIVE_SEASONS, pool.map(compare_season, ARCHIVE_SEASONS)):
            _print_table(season_name, results)
            for key, pairs in results.items():
                pooled[key] += pairs
    _print_table("All seasons", pooled)
    return 0


if __name__ == "__main__":
    sys.exit(main())
