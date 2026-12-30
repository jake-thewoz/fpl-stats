"""CLI: bundle the last finished seasons' results for the live club ratings.

The live cache only holds this season, but the ratings (``team_ratings``)
start from last season's. Run once a year, when the archive has the
finished season (docs/operations.md, season rollover):

    python3 export_past_results.py

Writes ``past_results.json`` in the shared layer: each match as
[day, home club code, away club code, home goals, away goals, home xG, away xG].
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

_THIS_DIR = Path(__file__).parent
sys.path.insert(0, str(_THIS_DIR.parent / "layers" / "fpl_schemas" / "python"))
sys.path.insert(0, str(_THIS_DIR))

from season_archive import ARCHIVE_SEASONS, load_played_matches  # noqa: E402
from team_ratings import PAST_RESULTS_FILE, PlayedMatch  # noqa: E402

# Older seasons weigh too little to change a rating.
SEASONS_BUNDLED = 2
XG_DECIMALS = 2


def _record(match: PlayedMatch) -> str:
    def rounded(xg: float | None) -> float | None:
        return None if xg is None else round(xg, XG_DECIMALS)
    return json.dumps([match.day.isoformat(), match.home, match.away, match.home_goals,
                       match.away_goals, rounded(match.home_xg), rounded(match.away_xg)])


def main() -> None:
    seasons = []
    for season in ARCHIVE_SEASONS[-SEASONS_BUNDLED:]:
        # One match a line keeps the yearly diff readable.
        records = ",\n".join(f"      {_record(match)}" for match in load_played_matches(season))
        seasons.append(f'    "{season}": [\n{records}\n    ]')
    PAST_RESULTS_FILE.write_text(
        '{\n  "_comment": "Written by backend/scripts/export_past_results.py. Do not edit.",\n'
        '  "matches_by_season": {\n' + ",\n".join(seasons) + "\n  }\n}\n")
    print(f"Wrote {PAST_RESULTS_FILE}")


if __name__ == "__main__":
    main()
