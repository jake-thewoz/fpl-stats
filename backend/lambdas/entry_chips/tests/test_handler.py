from __future__ import annotations

import json
import os
from decimal import Decimal
from unittest.mock import MagicMock, patch

import pytest
import requests

os.environ.setdefault("CACHE_TABLE_NAME", "test-cache-table")

import handler  # noqa: E402
from handler import lambda_handler  # noqa: E402
from cache_aside import STALE_GRACE_SECONDS, UPSTREAM_FAILURE_MARKER  # noqa: E402
from schemas import SCHEMA_VERSION  # noqa: E402

TEAM_ID = 1234567
NOW = 1_000_000.0
FIRST_HALF_END = 19
SECOND_HALF_START = 20
LAST_GAMEWEEK = 38

CHIPS = [
    {"id": 1, "name": "wildcard", "number": 1, "start_event": 2, "stop_event": FIRST_HALF_END, "chip_type": "transfer"},
    {"id": 2, "name": "wildcard", "number": 1, "start_event": SECOND_HALF_START, "stop_event": LAST_GAMEWEEK, "chip_type": "transfer"},
    {"id": 4, "name": "bboost", "number": 1, "start_event": 1, "stop_event": FIRST_HALF_END, "chip_type": "team"},
    {"id": 7, "name": "bboost", "number": 1, "start_event": SECOND_HALF_START, "stop_event": LAST_GAMEWEEK, "chip_type": "team"},
]

GAMEWEEKS = [
    {"id": 2, "name": "Gameweek 2", "deadline_time": "2026-08-29T10:00:00Z", "is_current": True, "is_next": False, "finished": False},
    {"id": 1, "name": "Gameweek 1", "deadline_time": "2026-08-22T17:30:00Z", "is_current": False, "is_next": False, "finished": True},
]

# Played the first wildcard in GW5 and the second-half bench boost in GW24.
RAW_HISTORY = {
    "current": [
        {"event": 2, "points": 61, "total_points": 119},
        {"event": 1, "points": 58, "total_points": 58},
    ],
    "chips": [
        {"name": "wildcard", "time": "2026-09-20T10:00:00Z", "event": 5},
        {"name": "bboost", "time": "2027-02-01T10:00:00Z", "event": 24},
    ],
}


def _bootstrap_item(chips=CHIPS, schema_version=SCHEMA_VERSION) -> dict:
    return {
        "pk": "fpl#bootstrap",
        "sk": "latest",
        "schema_version": schema_version,
        "data": {"teams": [], "positions": [], "players": [], "gameweeks": GAMEWEEKS, "chips": chips},
    }


def _history_item(expires_at: float, schema_version: int = SCHEMA_VERSION) -> dict:
    return {
        "pk": f"entry#{TEAM_ID}#history",
        "sk": "latest",
        "schema_version": schema_version,
        "fetched_at": Decimal(int(expires_at) - 100),
        "expires_at": Decimal(int(expires_at)),
        "data": {"current": [], "chips": [{"name": "wildcard", "event": Decimal(5)}]},
    }


def _event(team_id: str = str(TEAM_ID)) -> dict:
    return {"pathParameters": {"teamId": team_id}}


@pytest.fixture
def mock_table():
    """``table.bootstrap_item`` and ``table.history_item`` are the two rows
    the handler reads; None means absent."""
    table = MagicMock()
    table.bootstrap_item = _bootstrap_item()
    table.history_item = None

    def get_item(Key):
        item = table.bootstrap_item if Key["pk"] == "fpl#bootstrap" else table.history_item
        return {} if item is None else {"Item": item}

    table.get_item.side_effect = get_item
    resource = MagicMock()
    resource.Table.return_value = table
    with patch.object(handler.boto3, "resource", return_value=resource):
        yield table


@pytest.fixture
def patch_fetch():
    with patch.object(handler, "_fetch_history") as fetch:
        yield fetch


@pytest.fixture(autouse=True)
def frozen_time():
    with patch.object(handler.time, "time", return_value=NOW), \
            patch("cache_aside.time.time", return_value=NOW):
        yield NOW


def _windows(result) -> dict[int, int | None]:
    return {w["id"]: w["used_event"] for w in json.loads(result["body"])["windows"]}


def test_miss_fetches_matches_chips_to_windows_and_caches(mock_table, patch_fetch):
    patch_fetch.return_value = RAW_HISTORY

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["cache"] == "miss"
    assert body["team_id"] == TEAM_ID
    # Matched by name and event range: the GW24 bench boost is the second one.
    assert _windows(result) == {1: 5, 4: None, 2: None, 7: 24}
    assert [w["start_event"] for w in body["windows"]] == [1, 2, SECOND_HALF_START, SECOND_HALF_START]

    item = mock_table.put_item.call_args.kwargs["Item"]
    assert item["pk"] == f"entry#{TEAM_ID}#history"
    assert item["expires_at"] == int(NOW) + handler.DEFAULT_TTL_SECONDS
    assert item["ttl"] == item["expires_at"] + STALE_GRACE_SECONDS


def test_fresh_history_is_served_without_fetch(mock_table, patch_fetch):
    mock_table.history_item = _history_item(expires_at=NOW + 60)

    result = lambda_handler(_event(), None)

    assert json.loads(result["body"])["cache"] == "hit"
    assert _windows(result)[1] == 5
    patch_fetch.assert_not_called()
    mock_table.put_item.assert_not_called()


def test_upstream_failure_serves_expired_history(mock_table, patch_fetch, caplog):
    mock_table.history_item = _history_item(expires_at=NOW - 1)
    patch_fetch.side_effect = requests.HTTPError("403 Forbidden")

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    assert json.loads(result["body"])["cache"] == "stale"
    assert _windows(result)[1] == 5
    assert UPSTREAM_FAILURE_MARKER in caplog.text


def test_upstream_failure_without_history_returns_502(mock_table, patch_fetch):
    patch_fetch.side_effect = requests.ConnectionError("boom")

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 502


def test_unknown_team_returns_404(mock_table, patch_fetch):
    patch_fetch.side_effect = handler.EntryNotFound(TEAM_ID)

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 404
    mock_table.put_item.assert_not_called()


@pytest.mark.parametrize("bootstrap", [
    None,
    _bootstrap_item(schema_version=SCHEMA_VERSION + 1),
    _bootstrap_item(chips=[]),
])
def test_bootstrap_without_chips_returns_503(mock_table, patch_fetch, bootstrap):
    mock_table.bootstrap_item = bootstrap

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 503
    patch_fetch.assert_not_called()


@pytest.mark.parametrize("team_id", ["abc", "0", "-5"])
def test_invalid_team_id_returns_400(mock_table, team_id):
    assert lambda_handler(_event(team_id), None)["statusCode"] == 400


def test_response_carries_deadlines_and_points_in_gameweek_order(mock_table, patch_fetch):
    patch_fetch.return_value = RAW_HISTORY

    body = json.loads(lambda_handler(_event(), None)["body"])

    assert body["gameweeks"] == [
        {"event": 1, "deadline_time": "2026-08-22T17:30:00Z"},
        {"event": 2, "deadline_time": "2026-08-29T10:00:00Z"},
    ]
    assert body["points"] == [{"event": 1, "points": 58}, {"event": 2, "points": 61}]
