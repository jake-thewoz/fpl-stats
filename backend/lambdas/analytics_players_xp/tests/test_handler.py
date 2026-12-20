from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import MagicMock, patch

import pytest

os.environ.setdefault("CACHE_TABLE_NAME", "test-cache-table")

import handler  # noqa: E402
from handler import lambda_handler  # noqa: E402


def _xp_row(player_id, web_name, team, pos, xp):
    """Mirror what the v2 player-xP analyzer writes — same wire shape,
    pk routes to the v2 partition (#118). Decimals because DDB resource
    API returns them that way."""
    return {
        "pk": "analytics#player_xp_v2",
        "sk": str(player_id),
        "schema_version": 1,
        "model_version": "v2.0",
        "computed_at": "2026-04-28T04:30:00+00:00",
        "player_id": player_id,
        "web_name": web_name,
        "team_id": team,
        "position_id": pos,
        "gameweek": 33,
        "xp": Decimal(str(xp)),
        "components": {
            "minutes_prob": Decimal("1.0"),
            "p60": Decimal("0.95"),
            "appearance_xp": Decimal("1.85"),
            "goals_xp": Decimal("2.0"),
        },
        "horizon_gw_ids": [33, 34, 35, 36, 37],
        "horizon_xp_by_gw": {
            "33": Decimal(str(xp)),
            "34": Decimal(str(xp)),
            "35": Decimal(str(xp)),
            "36": Decimal(str(xp)),
            "37": Decimal(str(xp)),
        },
    }


SAMPLE_ROWS = [
    _xp_row(308, "Haaland", 13, 4, "18.4"),
    _xp_row(427, "Bruno", 14, 3, "12.6"),
    _xp_row(201, "Palmer", 6, 3, "11.2"),
]


def _gameweek(id_, deadline):
    return {
        "id": id_, "name": f"Gameweek {id_}", "deadline_time": deadline,
        "is_current": False, "is_next": False, "finished": False,
    }


BEFORE_GW33_DEADLINE = datetime(2026, 4, 24, 4, 30, tzinfo=timezone.utc)
DURING_GW33 = datetime(2026, 4, 25, 15, 0, tzinfo=timezone.utc)

BOOTSTRAP_ITEM = {
    "pk": "fpl#bootstrap",
    "sk": "latest",
    "schema_version": 1,
    "data": {
        "gameweeks": [
            _gameweek(33, "2026-04-25T10:00:00Z"),
            _gameweek(34, "2026-05-02T10:00:00Z"),
            _gameweek(35, "2026-05-09T10:00:00Z"),
            _gameweek(36, "2026-05-16T10:00:00Z"),
            _gameweek(37, "2026-05-23T10:00:00Z"),
            _gameweek(38, "2026-05-30T10:00:00Z"),
        ],
    },
}


@pytest.fixture(autouse=True)
def pinned_clock():
    with patch("handler.utc_now", return_value=BEFORE_GW33_DEADLINE) as clock:
        yield clock


@pytest.fixture
def mock_table():
    table = MagicMock()
    table.query.return_value = {"Items": SAMPLE_ROWS}
    table.get_item.return_value = {"Item": BOOTSTRAP_ITEM}

    resource = MagicMock()
    resource.Table.return_value = table
    with patch.object(handler.boto3, "resource", return_value=resource):
        yield table


def _body(response):
    return json.loads(response["body"])


def test_happy_path_returns_all_rows_slimmed(mock_table):
    response = lambda_handler({}, None)
    assert response["statusCode"] == 200
    body = _body(response)

    assert body["gameweek"] == 33
    assert body["schema_version"] == 1
    assert body["computed_at"] == "2026-04-28T04:30:00+00:00"
    assert body["horizon_gw_ids"] == [33, 34, 35, 36, 37]
    assert len(body["players"]) == 3

    # Sample fixture stores xp = 18.4 for every GW in a player's horizon,
    # so xp_h3 = 18.4 × 3 = 55.2 and xp_h5 = 18.4 × 5 = 92.0.
    haaland = next(p for p in body["players"] if p["player_id"] == 308)
    assert haaland == {
        "player_id": 308, "web_name": "Haaland",
        "team_id": 13, "position_id": 4,
        "xp": 18.4, "xp_h3": 55.2, "xp_h5": 92.0,
        "xp_by_gw": [18.4, 18.4, 18.4, 18.4, 18.4],
        "chip_xp_by_gw": None,
    }


def test_chip_series_is_passed_through_when_stored(mock_table):
    """#308: rows carrying the chip series serve it per GW like xp_by_gw."""
    row = _xp_row(308, "Haaland", 13, 4, "18.4")
    row["horizon_chip_xp_by_gw"] = {
        gw: Decimal(value) for gw, value in
        {"33": "18.4", "34": "17.5", "35": "16.7", "36": "16.2", "37": "15.8"}.items()
    }
    mock_table.query.return_value = {"Items": [row]}
    body = json.loads(lambda_handler({}, None)["body"])
    assert body["players"][0]["chip_xp_by_gw"] == [18.4, 17.5, 16.7, 16.2, 15.8]


def test_queries_v2_partition(mock_table):
    """Phase 7 (#118): the source partition is analytics#player_xp_v2.
    Asserting on the actual KeyConditionExpression catches an accidental
    revert during the soak window."""
    lambda_handler({}, None)
    assert mock_table.query.call_count >= 1
    cond = mock_table.query.call_args.kwargs["KeyConditionExpression"]
    pk_value = cond.get_expression()["values"][1]
    assert pk_value == "analytics#player_xp_v2"


def test_drops_components_block(mock_table):
    """The slim list shape doesn't include the analyzer's debug
    components — those would roughly double the payload size for no
    list-view benefit."""
    body = _body(lambda_handler({}, None))
    for player in body["players"]:
        assert "components" not in player


def test_drops_internal_pk_sk(mock_table):
    body = _body(lambda_handler({}, None))
    for player in body["players"]:
        assert "pk" not in player
        assert "sk" not in player


def test_decimal_xp_serialised_as_float(mock_table):
    body = _body(lambda_handler({}, None))
    for player in body["players"]:
        assert isinstance(player["xp"], float)


def test_empty_table_returns_200_with_empty_list(mock_table):
    """No analyzer output yet (fresh deploy, pre-season). Endpoint
    should report empty cleanly, not 404 — the endpoint is reachable,
    the data just isn't ready."""
    mock_table.query.return_value = {"Items": []}
    response = lambda_handler({}, None)
    assert response["statusCode"] == 200
    body = _body(response)
    assert body["players"] == []
    assert body["gameweek"] is None
    assert body["computed_at"] is None
    assert body["horizon_gw_ids"] == []


def test_horizon_3_and_5_summed_per_player(mock_table):
    """Per-row xp_h3 / xp_h5 are sums over the first N entries from
    horizon_xp_by_gw, in the order given by horizon_gw_ids."""
    body = _body(lambda_handler({}, None))
    bruno = next(p for p in body["players"] if p["player_id"] == 427)
    # Sample fixture has xp = 12.6 for every GW, so xp_h3 = 37.8, xp_h5 = 63.0.
    assert bruno["xp"] == 12.6
    assert bruno["xp_h3"] == pytest.approx(37.8)
    assert bruno["xp_h5"] == pytest.approx(63.0)


def test_horizon_clamped_when_writer_stored_fewer_gws(mock_table):
    """End-of-season case: writer pre-computed only 4 GWs (e.g. GWs 35-38).
    xp_h5 should sum what's available rather than crashing or returning 0."""
    short_horizon_row = {
        "pk": "analytics#player_xp_v2",
        "sk": "999",
        "schema_version": 1,
        "model_version": "v2.0",
        "computed_at": "2026-04-28T04:30:00+00:00",
        "player_id": 999,
        "web_name": "EndOfSeason",
        "team_id": 1,
        "position_id": 3,
        "gameweek": 35,
        "xp": Decimal("3.0"),
        "horizon_gw_ids": [35, 36, 37, 38],  # 4 GWs only
        "horizon_xp_by_gw": {
            "35": Decimal("3.0"),
            "36": Decimal("3.0"),
            "37": Decimal("3.0"),
            "38": Decimal("3.0"),
        },
    }
    mock_table.query.return_value = {"Items": [short_horizon_row]}
    body = _body(lambda_handler({}, None))
    p = body["players"][0]
    assert p["xp"] == 3.0
    assert p["xp_h3"] == pytest.approx(9.0)   # 3 GWs × 3.0
    assert p["xp_h5"] == pytest.approx(12.0)  # only 4 GWs available
    assert body["horizon_gw_ids"] == [35, 36, 37, 38]


def test_horizon_null_when_writer_didnt_store_horizon_data(mock_table):
    """Old-shape rows (pre-Phase 7) without ``horizon_xp_by_gw`` should
    surface ``xp_h3 = null`` rather than 0 — null distinguishes "no data
    written" from "predicted to score zero". Mobile renders null as '—'."""
    no_horizon_row = {
        "pk": "analytics#player_xp_v2",
        "sk": "888",
        "player_id": 888,
        "web_name": "Legacy",
        "team_id": 1,
        "position_id": 3,
        "gameweek": 33,
        "xp": Decimal("4.0"),
        # No horizon_gw_ids or horizon_xp_by_gw fields.
    }
    mock_table.query.return_value = {"Items": [no_horizon_row]}
    body = _body(lambda_handler({}, None))
    p = body["players"][0]
    assert p["xp"] == 4.0
    assert p["xp_h3"] is None
    assert p["xp_h5"] is None
    assert p["xp_by_gw"] is None


def test_pagination_aggregates_across_pages(mock_table):
    """Even though ~700 small rows fit in one page, the handler
    paginates for safety. Two-page response should be flattened."""
    page1 = SAMPLE_ROWS[:2]
    page2 = SAMPLE_ROWS[2:]
    mock_table.query.side_effect = [
        {"Items": page1, "LastEvaluatedKey": {"pk": "x", "sk": "y"}},
        {"Items": page2},
    ]

    body = _body(lambda_handler({}, None))
    assert len(body["players"]) == 3
    assert mock_table.query.call_count == 2
    # Second call must have ExclusiveStartKey forwarded from page 1.
    second_call_kwargs = mock_table.query.call_args_list[1].kwargs
    assert second_call_kwargs["ExclusiveStartKey"] == {"pk": "x", "sk": "y"}


def test_query_uses_player_xp_partition(mock_table):
    """Sanity: don't accidentally query analytics#player_form here."""
    lambda_handler({}, None)
    call_kwargs = mock_table.query.call_args.kwargs
    # KeyConditionExpression is a boto3 Condition object — its string
    # repr includes the partition value, easiest assertion form.
    assert "analytics#player_xp" in str(
        call_kwargs["KeyConditionExpression"].get_expression()
    )


# ---------------------------------------------------------------------------
# Re-slicing past gameweeks whose deadline has passed since the analyzer ran
# ---------------------------------------------------------------------------


def _row_with_distinct_gw_values():
    """xp differs per GW so the test can tell which GWs were summed."""
    row = _xp_row(308, "Haaland", 13, 4, "1.0")
    row["horizon_xp_by_gw"] = {
        "33": Decimal("1.0"),
        "34": Decimal("2.0"),
        "35": Decimal("3.0"),
        "36": Decimal("4.0"),
        "37": Decimal("5.0"),
    }
    return row


def test_locked_gameweek_dropped_after_its_deadline(mock_table, pinned_clock):
    """Rows were written for GW33, then its deadline passed. GW33 is
    locked, so xp and the horizons move on to GW34 before the next
    analyzer run."""
    mock_table.query.return_value = {"Items": [_row_with_distinct_gw_values()]}
    pinned_clock.return_value = DURING_GW33

    body = _body(lambda_handler({}, None))

    assert body["gameweek"] == 34
    assert body["horizon_gw_ids"] == [34, 35, 36, 37]
    player = body["players"][0]
    assert player["xp"] == 2.0
    assert player["xp_h3"] == pytest.approx(2.0 + 3.0 + 4.0)
    # Only four stored GWs remain open until the analyzer re-runs.
    assert player["xp_h5"] == pytest.approx(2.0 + 3.0 + 4.0 + 5.0)
    assert player["xp_by_gw"] == [2.0, 3.0, 4.0, 5.0]


def test_rows_served_as_stored_before_the_deadline(mock_table):
    mock_table.query.return_value = {"Items": [_row_with_distinct_gw_values()]}

    body = _body(lambda_handler({}, None))

    assert body["gameweek"] == 33
    assert body["players"][0]["xp"] == 1.0


def test_rows_served_as_stored_when_bootstrap_missing(mock_table, pinned_clock):
    """No bootstrap to read deadlines from: degrade to the stored rows
    rather than failing the request."""
    mock_table.query.return_value = {"Items": [_row_with_distinct_gw_values()]}
    mock_table.get_item.return_value = {}
    pinned_clock.return_value = DURING_GW33

    body = _body(lambda_handler({}, None))

    assert body["gameweek"] == 33
    assert body["horizon_gw_ids"] == [33, 34, 35, 36, 37]
    assert body["players"][0]["xp"] == 1.0


# ---------------------------------------------------------------------------
# Per-gameweek breakdown (#291)
# ---------------------------------------------------------------------------


def test_xp_by_gw_aligned_with_horizon_gw_ids(mock_table):
    mock_table.query.return_value = {"Items": [_row_with_distinct_gw_values()]}

    body = _body(lambda_handler({}, None))

    assert body["horizon_gw_ids"] == [33, 34, 35, 36, 37]
    assert body["players"][0]["xp_by_gw"] == [1.0, 2.0, 3.0, 4.0, 5.0]


def test_xp_by_gw_null_for_a_blank_gameweek(mock_table):
    row = _row_with_distinct_gw_values()
    del row["horizon_xp_by_gw"]["35"]
    mock_table.query.return_value = {"Items": [row]}

    body = _body(lambda_handler({}, None))

    assert body["players"][0]["xp_by_gw"] == [1.0, 2.0, None, 4.0, 5.0]


def test_xp_by_gw_rounded_to_two_decimals(mock_table):
    row = _row_with_distinct_gw_values()
    row["horizon_xp_by_gw"]["33"] = Decimal("4.56789")
    mock_table.query.return_value = {"Items": [row]}

    body = _body(lambda_handler({}, None))

    assert body["players"][0]["xp_by_gw"][0] == 4.57
