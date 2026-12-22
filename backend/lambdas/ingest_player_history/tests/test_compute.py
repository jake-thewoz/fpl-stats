from __future__ import annotations

import json
from pathlib import Path

import pytest

from compute import (
    MIN_STARTS_FOR_RATE,
    RETURN_POINTS_THRESHOLD,
    RETURN_RATE_EASY_FIELD,
    RETURN_RATE_FIELD,
    RETURN_RATE_HARD_FIELD,
    RETURN_STARTS_EASY_FIELD,
    RETURN_STARTS_FIELD,
    RETURN_STARTS_HARD_FIELD,
    RETURNS_EASY_FIELD,
    RETURNS_FIELD,
    RETURNS_HARD_FIELD,
    fixture_xg,
    history_past_sk,
    history_past_to_ddb_item,
    history_row_sk,
    history_row_to_ddb_item,
    parse_element_summary,
    player_history_pk,
    player_return_rates,
    return_rate_columns,
)
from schemas import Fixture, PlayerHistoryPast, PlayerHistoryRow

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "element_summary_sample.json"


@pytest.fixture
def sample_payload() -> dict:
    with FIXTURE_PATH.open() as f:
        return json.load(f)


def test_parse_element_summary_returns_history_and_past(sample_payload: dict) -> None:
    parsed = parse_element_summary(sample_payload)
    assert len(parsed.history) == 7
    assert len(parsed.history_past) == 2
    # `fixtures` (upcoming) is intentionally dropped.


def test_parse_extracts_underlying_stats(sample_payload: dict) -> None:
    """xG / xA / xGI / xGC are the keystone v2 inputs — make sure they
    round-trip through the parser intact (FPL ships them as decimal
    strings, not numbers)."""
    parsed = parse_element_summary(sample_payload)
    goals_row = next(r for r in parsed.history if r.goals_scored == 1)
    assert goals_row.expected_goals is not None
    assert goals_row.expected_assists is not None
    # FPL ships ICT components and xG-family as strings; we keep them as
    # strings so the float→Decimal conversion is decided by the consumer.
    assert isinstance(goals_row.expected_goals, str)
    assert isinstance(goals_row.expected_assists, str)


def test_parse_extracts_defcon_components(sample_payload: dict) -> None:
    """The dc field is the position-aware sum FPL pre-computes; for a
    MID (Bruno Fernandes) it should equal CBI+T+R on each row."""
    parsed = parse_element_summary(sample_payload)
    for row in parsed.history:
        if row.minutes == 0:
            continue
        cbit_r = (
            (row.clearances_blocks_interceptions or 0)
            + (row.tackles or 0)
            + (row.recoveries or 0)
        )
        assert row.defensive_contribution == cbit_r, (
            f"round {row.round} fixture {row.fixture}: "
            f"dc={row.defensive_contribution} but CBI+T+R={cbit_r}"
        )


def test_history_row_sk_zero_pads_round() -> None:
    row = _make_history_row(round_=3, fixture=99)
    assert history_row_sk(row) == "gw#003#fixture#99"


def test_history_row_sk_handles_double_gameweek() -> None:
    """Same round, different fixture → distinct sks. This is the
    primary reason fixture id is part of the sk at all."""
    a = _make_history_row(round_=22, fixture=99001)
    b = _make_history_row(round_=22, fixture=99002)
    assert history_row_sk(a) != history_row_sk(b)
    assert history_row_sk(a) == "gw#022#fixture#99001"
    assert history_row_sk(b) == "gw#022#fixture#99002"


def test_history_past_sk_preserves_season_name() -> None:
    past = _make_history_past(season_name="2024/25")
    # FPL season names contain a slash; keeping it raw avoids ambiguity
    # with any escaping a future consumer might apply.
    assert history_past_sk(past) == "season_summary#2024/25"


def test_player_history_pk_is_namespaced() -> None:
    assert player_history_pk(449) == "fpl#player_history#449"


def test_history_row_to_ddb_item_shape() -> None:
    row = _make_history_row(round_=5, fixture=42)
    item = history_row_to_ddb_item(
        player_id=449, row=row, schema_version=1, fetched_at="2026-04-28T12:00:00Z"
    )
    assert item["pk"] == "fpl#player_history#449"
    assert item["sk"] == "gw#005#fixture#42"
    assert item["schema_version"] == 1
    assert item["fetched_at"] == "2026-04-28T12:00:00Z"
    assert item["data"]["round"] == 5
    assert item["data"]["fixture"] == 42


def test_history_past_to_ddb_item_shape() -> None:
    past = _make_history_past(season_name="2024/25")
    item = history_past_to_ddb_item(
        player_id=449, row=past, schema_version=1, fetched_at="2026-04-28T12:00:00Z"
    )
    assert item["pk"] == "fpl#player_history#449"
    assert item["sk"] == "season_summary#2024/25"
    assert item["data"]["season_name"] == "2024/25"


def test_dgw_round_trip_through_ddb_items_yields_distinct_keys() -> None:
    """End-to-end: same round, different fixture → two distinct DDB items
    that survive the put / query round-trip without overwriting each other."""
    a = _make_history_row(round_=22, fixture=99001)
    b = _make_history_row(round_=22, fixture=99002)
    item_a = history_row_to_ddb_item(
        player_id=449, row=a, schema_version=1, fetched_at="t"
    )
    item_b = history_row_to_ddb_item(
        player_id=449, row=b, schema_version=1, fetched_at="t"
    )
    assert (item_a["pk"], item_a["sk"]) != (item_b["pk"], item_b["sk"])


def _make_history_row(*, round_: int, fixture: int) -> PlayerHistoryRow:
    return PlayerHistoryRow(
        element=449,
        fixture=fixture,
        opponent_team=7,
        was_home=True,
        round=round_,
        minutes=90,
        goals_scored=0,
        assists=0,
        clean_sheets=0,
        goals_conceded=1,
        saves=0,
        bonus=0,
        bps=20,
        yellow_cards=0,
        red_cards=0,
        own_goals=0,
        penalties_saved=0,
        penalties_missed=0,
        total_points=2,
    )


def _make_history_past(*, season_name: str) -> PlayerHistoryPast:
    return PlayerHistoryPast(
        season_name=season_name,
        element_code=141746,
        minutes=3000,
        goals_scored=8,
        assists=10,
        clean_sheets=10,
        goals_conceded=40,
        saves=0,
        bonus=20,
        bps=600,
        yellow_cards=3,
        red_cards=0,
        own_goals=0,
        penalties_saved=0,
        penalties_missed=0,
        total_points=170,
    )


# ---------------------------------------------------------------------------
# Return rates
# ---------------------------------------------------------------------------

HOME_TEAM_ID = 1
AWAY_TEAM_ID = 2
EASY = 2
NEUTRAL = 3
HARD = 4


def _row(
    fixture: int, total_points: int, *, starts: int = 1, was_home: bool = True
) -> PlayerHistoryRow:
    return PlayerHistoryRow.model_validate({
        "element": 1, "fixture": fixture, "opponent_team": AWAY_TEAM_ID,
        "was_home": was_home, "round": fixture, "minutes": 90 if starts else 20,
        "goals_scored": 0, "assists": 0, "clean_sheets": 0, "goals_conceded": 0,
        "saves": 0, "bonus": 0, "bps": 0, "yellow_cards": 0, "red_cards": 0,
        "own_goals": 0, "penalties_saved": 0, "penalties_missed": 0,
        "total_points": total_points, "starts": starts,
    })


def _fixture(fixture_id: int, home_difficulty: int, away_difficulty: int) -> Fixture:
    return Fixture(
        id=fixture_id, team_h=HOME_TEAM_ID, team_a=AWAY_TEAM_ID, finished=True,
        team_h_difficulty=home_difficulty, team_a_difficulty=away_difficulty,
    )


def test_return_is_five_points_or_more() -> None:
    rows = [_row(1, RETURN_POINTS_THRESHOLD), _row(2, RETURN_POINTS_THRESHOLD - 1),
            _row(3, 12), _row(4, 2)]
    assert player_return_rates(rows, {})[RETURN_RATE_FIELD] == 50


def test_sub_appearances_are_left_out() -> None:
    """A 20-minute cameo that scores still isn't a start, so it neither
    counts as a return nor drags the rate down."""
    starts = [_row(fixture, 2) for fixture in range(1, 4)]
    cameo = _row(4, 8, starts=0)
    assert player_return_rates([*starts, cameo], {})[RETURN_RATE_FIELD] == 0


def test_rate_is_blank_below_minimum_starts() -> None:
    rows = [_row(fixture, 10) for fixture in range(1, MIN_STARTS_FOR_RATE)]
    assert player_return_rates(rows, {})[RETURN_RATE_FIELD] is None


def test_rate_rounds_to_whole_percent() -> None:
    rows = [_row(1, 6), _row(2, 1), _row(3, 1)]
    assert player_return_rates(rows, {})[RETURN_RATE_FIELD] == 33


def test_easy_and_hard_use_the_players_own_side() -> None:
    """Home rows read the home difficulty and away rows the away one; a
    difficulty of 3 counts in neither bucket."""
    fixtures = {
        1: _fixture(1, EASY, HARD), 2: _fixture(2, EASY, HARD), 3: _fixture(3, EASY, HARD),
        4: _fixture(4, EASY, HARD), 5: _fixture(5, EASY, HARD), 6: _fixture(6, EASY, HARD),
        7: _fixture(7, NEUTRAL, NEUTRAL),
    }
    rows = [
        _row(1, 10), _row(2, 6), _row(3, 1),
        _row(4, 1, was_home=False), _row(5, 1, was_home=False), _row(6, 7, was_home=False),
        _row(7, 9),
    ]
    rates = player_return_rates(rows, fixtures)
    assert rates[RETURN_RATE_EASY_FIELD] == 67
    assert rates[RETURN_RATE_HARD_FIELD] == 33
    assert rates[RETURN_RATE_FIELD] == 57
    assert (rates[RETURNS_FIELD], rates[RETURN_STARTS_FIELD]) == (4, 7)
    assert (rates[RETURNS_EASY_FIELD], rates[RETURN_STARTS_EASY_FIELD]) == (2, 3)
    assert (rates[RETURNS_HARD_FIELD], rates[RETURN_STARTS_HARD_FIELD]) == (1, 3)


def test_counts_kept_when_too_few_starts_for_a_rate() -> None:
    rows = [_row(1, 8), _row(2, 2)]
    rates = player_return_rates(rows, {})
    assert rates[RETURN_RATE_FIELD] is None
    assert (rates[RETURNS_FIELD], rates[RETURN_STARTS_FIELD]) == (1, 2)


def test_unknown_fixture_counts_overall_only() -> None:
    rows = [_row(fixture, 6) for fixture in range(1, 4)]
    rates = player_return_rates(rows, {})
    assert rates[RETURN_RATE_FIELD] == 100
    assert rates[RETURN_RATE_EASY_FIELD] is None
    assert rates[RETURN_RATE_HARD_FIELD] is None


def test_return_rate_columns_align_with_ids() -> None:
    rates_by_player = {
        7: player_return_rates([_row(fixture, 6) for fixture in range(1, 5)], {}),
        3: player_return_rates([_row(1, 1)], {}),
    }
    columns = return_rate_columns(rates_by_player)
    assert columns["ids"] == [7, 3]
    assert columns["stats"][RETURN_RATE_FIELD] == [100, None]
    assert columns["stats"][RETURNS_FIELD] == [4, 0]
    assert columns["stats"][RETURN_STARTS_FIELD] == [4, 1]
    assert columns["stats"][RETURN_STARTS_HARD_FIELD] == [0, 0]


def _xg_row(fixture: int, was_home: bool, xg: str | None) -> PlayerHistoryRow:
    return _make_history_row(round_=1, fixture=fixture).model_copy(
        update={"was_home": was_home, "expected_goals": xg}
    )


def _settled(fixture_id: int, **changes: object) -> Fixture:
    return _fixture(fixture_id, 3, 3).model_copy(update={"finished": True, **changes})


def test_fixture_xg_sums_each_side_exactly() -> None:
    rows = [_xg_row(1, True, "0.10"), _xg_row(1, True, "0.20"), _xg_row(1, False, "0.05")]
    assert fixture_xg(rows, {1: _settled(1)}) == {"1": ["0.30", "0.05"]}


def test_fixture_xg_counts_a_match_awaiting_bonus_but_not_one_in_play() -> None:
    rows = [_xg_row(fixture, side, "0.50") for fixture in (1, 2) for side in (True, False)]
    fixtures = {
        1: _settled(1, finished=False, finished_provisional=True),
        2: _settled(2, finished=False),
    }
    assert list(fixture_xg(rows, fixtures)) == ["1"]


def test_fixture_xg_leaves_out_a_match_missing_a_side() -> None:
    rows = [_xg_row(1, True, "0.50"), _xg_row(1, False, None), _xg_row(2, True, "0.50")]
    assert fixture_xg(rows, {1: _settled(1), 2: _settled(2)}) == {}


def test_fixture_xg_ignores_the_zeros_fpl_lists_before_a_match() -> None:
    rows = [_xg_row(1, side, "0.00").model_copy(update={"minutes": 0})
            for side in (True, False)]
    assert fixture_xg(rows, {1: _settled(1)}) == {}
