"""Spike for #312: where do league matches lost to the cups get replayed?

FPL numbers fixtures in their original order, ten a gameweek, so a
fixture's id says which gameweek it was first in. Prints every match from
the season's second half that ended up in another one.

    python3 spikes/postponed_matches.py
"""
from __future__ import annotations

import csv
import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import season_archive as archive  # noqa: E402

SEASONS = ("2021-22", "2022-23", "2023-24", "2024-25", "2025-26")
MATCHES_PER_GAMEWEEK = 10
# Cup clashes with the league all come after this; earlier moves are other causes.
FIRST_GAMEWEEK = 25


def original_gameweek(fixture_id: int) -> int:
    return (fixture_id - 1) // MATCHES_PER_GAMEWEEK + 1


def main() -> None:
    print("| season | first in | played in | date | match |\n|---|---|---|---|---|")
    for season in SEASONS:
        names = {team_id: name for name, team_id in archive.load_team_ids(season).items()}
        rows = csv.DictReader(io.StringIO(archive._cached_archive_file(season, archive.FIXTURES_PATH)))
        for row in sorted(rows, key=lambda row: int(row["id"])):
            first, played = original_gameweek(int(row["id"])), int(float(row["event"]))
            if first != played and first >= FIRST_GAMEWEEK:
                match = f"{names[int(row['team_h'])]} v {names[int(row['team_a'])]}"
                print(f"| {season} | GW{first} | GW{played} | {row['kickoff_time'][:10]} | {match} |")


if __name__ == "__main__":
    main()
