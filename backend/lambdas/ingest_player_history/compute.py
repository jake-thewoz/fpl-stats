"""Pure functions for ingest_player_history.

Separated from handler.py so the parsing/serialization logic can be
unit-tested without HTTP or DDB scaffolding.

DDB layout
----------
For each player we write:

- N rows with ``sk = gw#{round:03d}#fixture#{fixture}`` — one per played
  fixture. A double-gameweek yields two rows sharing ``round`` but
  differing in ``fixture`` and ``opponent_team``.
- M rows with ``sk = season_summary#{season_name}`` — one per prior
  season FPL surfaces in ``history_past``.

All rows share ``pk = fpl#player_history#{player_id}``, so a single
``Query`` returns everything we know about one player.

Defcon
------
The 25/26 ``defensive_contribution`` field FPL ships on each history row
is the position-aware count comparable to the FPL threshold:

- DEF: clearances + blocks + interceptions + tackles, threshold ≥ 10
- MID/FWD: CBI + tackles + recoveries, threshold ≥ 12

So ``defensive_contribution >= 10`` (DEF) or ``>= 12`` (MID/FWD)
indicates the +2 defcon bonus triggered. Verified inductively by
inspecting real payloads (Bruno Fernandes / Gabriel Magalhães) at PR
time: dc field equals CBI+T (DEF) or CBI+T+R (MID/FWD).
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from decimal import Decimal
from typing import Any, Iterable

from schemas import Fixture, PlayerHistory, PlayerHistoryPast, PlayerHistoryRow


def parse_element_summary(payload: dict[str, Any]) -> PlayerHistory:
    """Parse a ``/element-summary/{id}/`` payload into the slice we keep.

    The endpoint also returns an ``fixtures`` array of the player's
    upcoming fixtures; we ignore it because fixtures are kept in the
    canonical ``fpl#fixtures, sk=latest`` row written by the bootstrap
    ingest, and a per-player projection would just duplicate that data
    with a less useful key.
    """
    return PlayerHistory.model_validate(payload)


PLAYER_HISTORY_PK_PREFIX = "fpl#player_history#"
HISTORY_ROW_SK_PREFIX = "gw#"


def player_history_pk(player_id: int) -> str:
    return f"{PLAYER_HISTORY_PK_PREFIX}{player_id}"


def history_row_sk(row: PlayerHistoryRow) -> str:
    """Sort key for a per-fixture row.

    Includes the fixture id because a DGW yields two rows with the same
    ``round`` but different fixtures. ``round`` is zero-padded to 3
    digits so lexicographic sort matches numeric sort.
    """
    return f"{HISTORY_ROW_SK_PREFIX}{row.round:03d}#fixture#{row.fixture}"


def history_past_sk(row: PlayerHistoryPast) -> str:
    return f"season_summary#{row.season_name}"


def history_row_to_ddb_item(
    *,
    player_id: int,
    row: PlayerHistoryRow,
    schema_version: int,
    fetched_at: str,
) -> dict[str, Any]:
    return {
        "pk": player_history_pk(player_id),
        "sk": history_row_sk(row),
        "schema_version": schema_version,
        "fetched_at": fetched_at,
        "data": row.model_dump(),
    }


def history_past_to_ddb_item(
    *,
    player_id: int,
    row: PlayerHistoryPast,
    schema_version: int,
    fetched_at: str,
) -> dict[str, Any]:
    return {
        "pk": player_history_pk(player_id),
        "sk": history_past_sk(row),
        "schema_version": schema_version,
        "fetched_at": fetched_at,
        "data": row.model_dump(),
    }


# A "return" is a match worth 5+ points: roughly a goal, an assist or a
# clean sheet. Appearance points plus bonus or defcon alone reach 4 at most.
RETURN_POINTS_THRESHOLD = 5
# FPL fixture difficulty, from the player's side: 2 or below is an easy
# opponent, 4 or above a hard one, 3 neither.
EASY_DIFFICULTY_MAX = 2
HARD_DIFFICULTY_MIN = 4
# Fewer starts than this in a bucket and the rate is left blank: 1 of 2
# reads as 50% but says almost nothing.
MIN_STARTS_FOR_RATE = 3
PERCENT = 100

RETURN_RATE_FIELD = "return_rate"
RETURN_RATE_EASY_FIELD = "return_rate_easy"
RETURN_RATE_HARD_FIELD = "return_rate_hard"
# The counts behind each rate, so the app can show "7/9" next to it and a
# rate from 3 starts doesn't read like one from 15.
RETURNS_FIELD = "returns"
RETURNS_EASY_FIELD = "returns_easy"
RETURNS_HARD_FIELD = "returns_hard"
RETURN_STARTS_FIELD = "return_starts"
RETURN_STARTS_EASY_FIELD = "return_starts_easy"
RETURN_STARTS_HARD_FIELD = "return_starts_hard"
RETURN_RATE_FIELDS = (
    RETURN_RATE_FIELD, RETURN_RATE_EASY_FIELD, RETURN_RATE_HARD_FIELD,
    RETURNS_FIELD, RETURNS_EASY_FIELD, RETURNS_HARD_FIELD,
    RETURN_STARTS_FIELD, RETURN_STARTS_EASY_FIELD, RETURN_STARTS_HARD_FIELD,
)


@dataclass
class ReturnCounts:
    starts: int = 0
    returns: int = 0

    def add(self, row: PlayerHistoryRow) -> None:
        self.starts += 1
        if row.total_points >= RETURN_POINTS_THRESHOLD:
            self.returns += 1

    def rate(self) -> int | None:
        """Whole-number percentage of starts that were returns."""
        if self.starts < MIN_STARTS_FOR_RATE:
            return None
        return round(self.returns * PERCENT / self.starts)


def side_difficulty(
    row: PlayerHistoryRow, fixtures_by_id: dict[int, Fixture]
) -> int | None:
    """FPL difficulty of this match for the player's own side, or None
    when the fixture is unknown or carries no difficulty."""
    fixture = fixtures_by_id.get(row.fixture)
    if fixture is None:
        return None
    return fixture.team_h_difficulty if row.was_home else fixture.team_a_difficulty


def player_return_rates(
    rows: list[PlayerHistoryRow], fixtures_by_id: dict[int, Fixture]
) -> dict[str, int | None]:
    """Return rates over the matches the player started: all of them, and
    those against easy and hard opponents, with the returns and starts
    behind each. Counted per fixture, so a double gameweek is two
    matches."""
    overall, easy, hard = ReturnCounts(), ReturnCounts(), ReturnCounts()
    for row in rows:
        if not row.starts:
            continue
        overall.add(row)
        difficulty = side_difficulty(row, fixtures_by_id)
        if difficulty is None:
            continue
        if difficulty <= EASY_DIFFICULTY_MAX:
            easy.add(row)
        elif difficulty >= HARD_DIFFICULTY_MIN:
            hard.add(row)
    return {
        RETURN_RATE_FIELD: overall.rate(),
        RETURN_RATE_EASY_FIELD: easy.rate(),
        RETURN_RATE_HARD_FIELD: hard.rate(),
        RETURNS_FIELD: overall.returns,
        RETURNS_EASY_FIELD: easy.returns,
        RETURNS_HARD_FIELD: hard.returns,
        RETURN_STARTS_FIELD: overall.starts,
        RETURN_STARTS_EASY_FIELD: easy.starts,
        RETURN_STARTS_HARD_FIELD: hard.starts,
    }


def return_rate_columns(rates_by_player: dict[int, dict[str, int | None]]) -> dict:
    """Column-wise ``{"ids": [...], "stats": {field: [...]}}``, the same
    shape as ``player_stats_columns`` so /players/stats can merge it."""
    ids = list(rates_by_player)
    return {
        "ids": ids,
        "stats": {
            field: [rates_by_player[player_id][field] for player_id in ids]
            for field in RETURN_RATE_FIELDS
        },
    }


def is_settled(fixture: Fixture) -> bool:
    """Over, whether or not its bonus points are confirmed yet."""
    return fixture.finished or bool(fixture.finished_provisional)


def fixture_xg(
    rows: Iterable[PlayerHistoryRow], fixtures_by_id: dict[int, Fixture]
) -> dict[str, list[str]]:
    """Each settled fixture's ``[home xG, away xG]``: the sum of its
    players' xG. ``was_home`` says which side a player was on that day, so
    a mid-season transfer doesn't move his old matches to his new club.

    FPL lists a match in a player's history before it's played, all zeros,
    so rows without minutes don't count. A fixture missing xG for either
    side is left out, so readers can tell "not known yet" from a genuine
    0.00."""
    by_side: dict[tuple[int, bool], Decimal] = defaultdict(Decimal)
    for row in rows:
        fixture = fixtures_by_id.get(row.fixture)
        if fixture is None or not is_settled(fixture):
            continue
        if row.minutes == 0 or row.expected_goals is None:
            continue
        by_side[row.fixture, row.was_home] += Decimal(row.expected_goals)
    return {
        str(fixture_id): [str(by_side[fixture_id, True]), str(by_side[fixture_id, False])]
        for fixture_id in sorted({fixture_id for fixture_id, _ in by_side})
        if (fixture_id, True) in by_side and (fixture_id, False) in by_side
    }
