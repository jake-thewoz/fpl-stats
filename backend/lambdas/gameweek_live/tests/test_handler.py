from __future__ import annotations

import json
import os
from decimal import Decimal
from unittest.mock import DEFAULT, MagicMock, patch

import pytest
import requests

os.environ.setdefault("CACHE_TABLE_NAME", "test-cache-table")

import handler  # noqa: E402
from handler import lambda_handler  # noqa: E402
from cache_aside import STALE_GRACE_SECONDS, UPSTREAM_FAILURE_MARKER  # noqa: E402
from schemas import SCHEMA_VERSION  # noqa: E402


def _as_ddb(value):
    """Recursively wrap numbers in Decimal to match what boto3's resource
    API actually returns from DynamoDB. Booleans are left alone because
    ``isinstance(True, int)`` is True in Python."""
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _as_ddb(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_as_ddb(v) for v in value]
    return value


GW = 30

# FPL's raw shape: a list of elements, each with a nested `stats` dict and a
# verbose `explain` breakdown. The handler flattens this on the miss path.
RAW_LIVE = {
    "elements": [
        {
            "id": 100,
            "stats": {
                "minutes": 90, "goals_scored": 1, "assists": 0,
                "total_points": 6, "bonus": 1, "bps": 21,
            },
            "explain": [{"fixture": 1, "stats": []}],
        },
        {
            "id": 101,
            "stats": {"minutes": 60, "total_points": 2},
            "explain": [],
        },
        {
            "id": 102,
            # Player didn't play — zeros everywhere.
            "stats": {"minutes": 0, "total_points": 0},
            "explain": [],
        },
    ],
}

# What our handler's flatten produces (what ends up in DDB's `data` column).
FLATTENED = {
    "elements": [
        {"id": 100, "total_points": 6, "minutes": 90},
        {"id": 101, "total_points": 2, "minutes": 60},
        {"id": 102, "total_points": 0, "minutes": 0},
    ],
}


def _event(gw: str | None = str(GW)) -> dict:
    if gw is None:
        return {"pathParameters": None}
    return {"pathParameters": {"gw": gw}}


FIXTURES_PK = "fpl#fixtures"


def _slim(elements: list[dict]) -> list[dict]:
    """Just id + points + minutes, for tests about the cache, not stats."""
    return [
        {k: el[k] for k in ("id", "total_points", "minutes")} for el in elements
    ]


@pytest.fixture
def mock_table():
    """Tests set ``get_item.return_value`` for the live cache row; the
    cached-fixtures row lives in ``table.fixtures_item`` (None: absent)."""
    table = MagicMock()
    table.fixtures_item = None

    def get_item(Key):
        if Key["pk"] == FIXTURES_PK:
            item = table.fixtures_item
            return {} if item is None else {"Item": item}
        return DEFAULT

    table.get_item.side_effect = get_item
    resource = MagicMock()
    resource.Table.return_value = table
    with patch.object(handler.boto3, "resource", return_value=resource):
        yield table


@pytest.fixture
def patch_fetch():
    with patch.object(handler, "_fetch_live") as m:
        yield m


@pytest.fixture(autouse=True)
def patch_fixtures():
    with patch.object(handler, "_fetch_fixtures", return_value=[]) as m:
        yield m


@pytest.fixture
def frozen_time():
    with patch.object(handler.time, "time", return_value=1_000_000.0):
        yield 1_000_000.0


def _cached_item(expires_at: float, schema_version: int = SCHEMA_VERSION) -> dict:
    return _as_ddb({
        "pk": f"gameweek#{GW}#live",
        "sk": "latest",
        "schema_version": schema_version,
        "fetched_at": int(expires_at) - 100,
        "expires_at": expires_at,
        "ttl": int(expires_at),
        "data": FLATTENED,
    })


# ---- Miss -> fetch + flatten + cache -----------------------------------------


def test_miss_fetches_flattens_and_caches(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = RAW_LIVE

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["cache"] == "miss"
    assert body["gameweek"] == GW
    assert body["schema_version"] == SCHEMA_VERSION

    assert _slim(body["elements"]) == [
        {"id": 100, "total_points": 6, "minutes": 90},
        {"id": 101, "total_points": 2, "minutes": 60},
        {"id": 102, "total_points": 0, "minutes": 0},
    ]

    patch_fetch.assert_called_once()
    mock_table.put_item.assert_called_once()
    item = mock_table.put_item.call_args.kwargs["Item"]
    assert item["pk"] == f"gameweek#{GW}#live"
    assert item["sk"] == "latest"
    assert item["schema_version"] == SCHEMA_VERSION
    assert item["expires_at"] == int(frozen_time) + handler.DEFAULT_TTL_SECONDS
    assert item["ttl"] == item["expires_at"] + STALE_GRACE_SECONDS
    # Cached `data` is the flat shape too.
    assert _slim(item["data"]["elements"])[0] == {
        "id": 100, "total_points": 6, "minutes": 90,
    }


# ---- Hit (fresh) -> no fetch -------------------------------------------------


def test_hit_fresh_returns_cached_without_fetch(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {
        "Item": _cached_item(expires_at=frozen_time + 60),
    }

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["cache"] == "hit"
    # Proves the response was JSON-serialized successfully despite the
    # Decimal-wrapped mock — would raise TypeError without _json_default.
    assert body["elements"][0]["id"] == 100
    assert body["elements"][0]["total_points"] == 6
    patch_fetch.assert_not_called()
    mock_table.put_item.assert_not_called()


# ---- Hit (expired) -> refetch ------------------------------------------------


def test_hit_expired_refetches(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {
        "Item": _cached_item(expires_at=frozen_time - 1),
    }
    patch_fetch.return_value = RAW_LIVE

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["cache"] == "miss"
    patch_fetch.assert_called_once()
    mock_table.put_item.assert_called_once()


# ---- Schema mismatch -> refetch ---------------------------------------------


def test_schema_mismatch_refetches(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {
        "Item": _cached_item(
            expires_at=frozen_time + 60,
            schema_version=SCHEMA_VERSION + 1,
        ),
    }
    patch_fetch.return_value = RAW_LIVE

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    patch_fetch.assert_called_once()
    mock_table.put_item.assert_called_once()


# ---- FPL 404 -----------------------------------------------------------------


def test_404_from_fpl_returns_404(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {}
    patch_fetch.side_effect = handler.GameweekLiveNotFound(GW)

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 404
    body = json.loads(result["body"])
    assert body["error"] == "gameweek not found"
    assert body["gameweek"] == GW
    mock_table.put_item.assert_not_called()


# ---- Invalid path params -----------------------------------------------------


@pytest.mark.parametrize("raw_gw", [None, "", "abc", "-3", "0", "12.5"])
def test_invalid_gw_returns_400(mock_table, patch_fetch, raw_gw):
    result = lambda_handler(_event(raw_gw), None)

    assert result["statusCode"] == 400
    body = json.loads(result["body"])
    assert "invalid gameweek" in body["error"]
    mock_table.get_item.assert_not_called()
    patch_fetch.assert_not_called()


def test_missing_path_parameters_returns_400(mock_table, patch_fetch):
    result = lambda_handler({"pathParameters": None}, None)
    assert result["statusCode"] == 400
    patch_fetch.assert_not_called()


# ---- Flatten edge cases ------------------------------------------------------


def test_missing_stats_dict_flattens_to_zeros(mock_table, patch_fetch, frozen_time):
    """Defensive — if FPL ever omits `stats`, we shouldn't KeyError."""
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = {
        "elements": [{"id": 200, "explain": []}],  # no `stats` key at all
    }

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert _slim(body["elements"]) == [{"id": 200, "total_points": 0, "minutes": 0}]


def test_null_stats_values_flatten_to_zeros(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = {
        "elements": [
            {"id": 201, "stats": {"total_points": None, "minutes": None}},
        ],
    }

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert _slim(body["elements"]) == [{"id": 201, "total_points": 0, "minutes": 0}]


# ---- Env-var TTL -------------------------------------------------------------


def test_env_var_ttl_is_respected(mock_table, patch_fetch, frozen_time, monkeypatch):
    monkeypatch.setenv("GAMEWEEK_LIVE_TTL_SECONDS", "60")
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = RAW_LIVE

    lambda_handler(_event(), None)

    item = mock_table.put_item.call_args.kwargs["Item"]
    assert item["expires_at"] == int(frozen_time) + 60


def test_invalid_env_var_falls_back_to_default(
    mock_table, patch_fetch, frozen_time, monkeypatch,
):
    monkeypatch.setenv("GAMEWEEK_LIVE_TTL_SECONDS", "not-a-number")
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = RAW_LIVE

    lambda_handler(_event(), None)

    item = mock_table.put_item.call_args.kwargs["Item"]
    assert item["expires_at"] == int(frozen_time) + handler.DEFAULT_TTL_SECONDS


# ---- Match events ------------------------------------------------------------


def test_miss_keeps_match_event_stats(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = {"elements": [{
        "id": 300,
        "stats": {
            "minutes": 90, "total_points": 15, "goals_scored": 2,
            "assists": 1, "clean_sheets": 1, "yellow_cards": 1,
            "bonus": 3, "bps": 45, "in_dreamteam": True,
        },
        "explain": [{"fixture": 7, "stats": [
            {"identifier": "minutes", "points": 2, "value": 90},
            {"identifier": "defensive_contribution", "points": 2, "value": 12},
        ]}],
    }]}

    body = json.loads(lambda_handler(_event(), None)["body"])

    el = body["elements"][0]
    assert el["goals_scored"] == 2
    assert el["assists"] == 1
    assert el["clean_sheets"] == 1
    assert el["yellow_cards"] == 1
    assert el["red_cards"] == 0
    assert el["bonus"] == 3
    assert el["bps"] == 45
    assert el["in_dreamteam"] is True
    assert el["defensive_contribution_points"] == 2
    assert el["provisional_bonus"] == 0
    assert el["explain"] == [{"fixture": 7, "stats": [
        {"identifier": "minutes", "value": 90, "points": 2},
        {"identifier": "defensive_contribution", "value": 12, "points": 2},
    ]}]


def test_miss_passes_explain_per_fixture_and_drops_junk(
    mock_table, patch_fetch, frozen_time,
):
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = {"elements": [{
        "id": 301,
        "stats": {"minutes": 180, "total_points": 9},
        "explain": [
            {"fixture": 7, "stats": [
                {"identifier": "minutes", "points": 2, "value": 90},
                {"identifier": "goals_scored", "points": 5, "value": 1,
                 "points_modification": 0},
                {"points": 1, "value": 1},  # no identifier: dropped
            ]},
            {"fixture": 8, "stats": [
                {"identifier": "minutes", "points": "2", "value": None},
            ]},
            {"stats": []},  # no fixture id: dropped
        ],
    }]}

    body = json.loads(lambda_handler(_event(), None)["body"])

    assert body["elements"][0]["explain"] == [
        {"fixture": 7, "stats": [
            {"identifier": "minutes", "value": 90, "points": 2},
            {"identifier": "goals_scored", "value": 1, "points": 5},
        ]},
        {"fixture": 8, "stats": [
            {"identifier": "minutes", "value": 0, "points": 2},
        ]},
    ]


def test_hit_on_row_cached_before_new_fields_fills_defaults(
    mock_table, patch_fetch, frozen_time,
):
    mock_table.get_item.return_value = {
        "Item": _cached_item(expires_at=frozen_time + 60),
    }

    body = json.loads(lambda_handler(_event(), None)["body"])

    el = body["elements"][0]
    assert el["goals_scored"] == 0
    assert el["in_dreamteam"] is False
    assert el["provisional_bonus"] is None
    assert el["explain"] == []


# ---- Provisional bonus -------------------------------------------------------


def _bps_fixture(
    bps: dict[int, int], *, started: bool = True, confirmed: bool = False,
) -> dict:
    rows = [{"value": v, "element": e} for e, v in bps.items()]
    stats = [{"identifier": "bps", "h": rows, "a": []}]
    if confirmed:
        stats.append({"identifier": "bonus", "h": [{"value": 3, "element": 1}], "a": []})
    return {"id": 1, "started": started, "stats": stats}


@pytest.mark.parametrize("label, bps, expected", [
    ("plain top three", {1: 40, 2: 30, 3: 20, 4: 10}, {1: 3, 2: 2, 3: 1}),
    ("tie for first", {1: 40, 2: 40, 3: 30, 4: 20}, {1: 3, 2: 3, 3: 1}),
    ("tie for second", {1: 40, 2: 30, 3: 30, 4: 20}, {1: 3, 2: 2, 3: 2}),
    ("tie for third", {1: 40, 2: 30, 3: 20, 4: 20, 5: 10}, {1: 3, 2: 2, 3: 1, 4: 1}),
    ("three tied for first", {1: 40, 2: 40, 3: 40, 4: 30}, {1: 3, 2: 3, 3: 3}),
])
def test_provisional_bonus_ranks_bps_with_ties(label, bps, expected):
    assert handler.provisional_bonus([_bps_fixture(bps)]) == expected


def test_provisional_bonus_uses_both_sides():
    fixture = {"id": 1, "started": True, "stats": [{
        "identifier": "bps",
        "h": [{"value": 20, "element": 1}],
        "a": [{"value": 30, "element": 2}, {"value": 10, "element": 3}],
    }]}
    assert handler.provisional_bonus([fixture]) == {2: 3, 1: 2, 3: 1}


def test_provisional_bonus_skips_unstarted_and_confirmed_fixtures():
    fixtures = [
        _bps_fixture({1: 40}, started=False),
        _bps_fixture({2: 40}, confirmed=True),
    ]
    assert handler.provisional_bonus(fixtures) == {}


def test_provisional_bonus_sums_a_double_gameweek():
    fixtures = [_bps_fixture({1: 40, 2: 30}), _bps_fixture({1: 25, 3: 30})]
    assert handler.provisional_bonus(fixtures) == {1: 5, 2: 2, 3: 3}


def test_miss_folds_provisional_bonus_into_elements(
    mock_table, patch_fetch, patch_fixtures, frozen_time,
):
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = RAW_LIVE
    patch_fixtures.return_value = [_bps_fixture({100: 30, 101: 20})]

    body = json.loads(lambda_handler(_event(), None)["body"])

    by_id = {el["id"]: el for el in body["elements"]}
    assert by_id[100]["provisional_bonus"] == 3
    assert by_id[101]["provisional_bonus"] == 2
    assert by_id[102]["provisional_bonus"] == 0
    # Provisional bonus is reported, not added to points.
    assert by_id[100]["total_points"] == 6


def test_fixtures_failure_still_serves_points(
    mock_table, patch_fetch, patch_fixtures, frozen_time,
):
    import requests as _requests
    mock_table.get_item.return_value = {}
    patch_fetch.return_value = RAW_LIVE
    patch_fixtures.side_effect = _requests.ConnectionError("boom")

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert all(el["provisional_bonus"] is None for el in body["elements"])
    assert body["elements"][0]["total_points"] == 6


# ---- Match-window expiry -----------------------------------------------------


def _iso(ts: float) -> str:
    from datetime import datetime, timezone
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _fixtures_item(kickoff_ts: float) -> dict:
    return {"data": [{
        "id": 1, "kickoff_time": _iso(kickoff_ts), "team_h": 1, "team_a": 2,
        "finished": False,
    }]}


def test_live_match_uses_short_ttl(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {}
    mock_table.fixtures_item = _fixtures_item(frozen_time - 1800)
    patch_fetch.return_value = RAW_LIVE

    lambda_handler(_event(), None)

    item = mock_table.put_item.call_args.kwargs["Item"]
    assert item["expires_at"] == int(frozen_time) + handler.DEFAULT_LIVE_TTL_SECONDS


def test_live_ttl_env_var_is_respected(
    mock_table, patch_fetch, frozen_time, monkeypatch,
):
    monkeypatch.setenv("GAMEWEEK_LIVE_LIVE_TTL_SECONDS", "30")
    mock_table.get_item.return_value = {}
    mock_table.fixtures_item = _fixtures_item(frozen_time - 1800)
    patch_fetch.return_value = RAW_LIVE

    lambda_handler(_event(), None)

    item = mock_table.put_item.call_args.kwargs["Item"]
    assert item["expires_at"] == int(frozen_time) + 30


def test_expiry_is_capped_at_next_kickoff(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {}
    mock_table.fixtures_item = _fixtures_item(frozen_time + 300)
    patch_fetch.return_value = RAW_LIVE

    lambda_handler(_event(), None)

    item = mock_table.put_item.call_args.kwargs["Item"]
    assert item["expires_at"] == int(frozen_time) + 300


# ---- Upstream failure: stale beats down (#217) ------------------------------


def test_upstream_failure_serves_expired_copy(mock_table, patch_fetch, frozen_time):
    cached = _cached_item(expires_at=frozen_time - 1)
    mock_table.get_item.return_value = {"Item": cached}
    patch_fetch.side_effect = requests.HTTPError("403 Forbidden")

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["cache"] == "stale"
    assert body["fetched_at"] == cached["fetched_at"]
    mock_table.put_item.assert_not_called()


def test_upstream_failure_without_cache_returns_502(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {}
    patch_fetch.side_effect = requests.ConnectionError("boom")

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 502
    assert json.loads(result["body"])["error"] == "upstream error"
    mock_table.put_item.assert_not_called()


def test_upstream_failure_ignores_other_schema_copy(mock_table, patch_fetch, frozen_time):
    mock_table.get_item.return_value = {
        "Item": _cached_item(
            expires_at=frozen_time - 1,
            schema_version=SCHEMA_VERSION + 1,
        ),
    }
    patch_fetch.side_effect = requests.ConnectionError("boom")

    result = lambda_handler(_event(), None)

    assert result["statusCode"] == 502


def test_upstream_failure_logs_marker(mock_table, patch_fetch, frozen_time, caplog):
    mock_table.get_item.return_value = {}
    patch_fetch.side_effect = requests.ConnectionError("boom")

    lambda_handler(_event(), None)

    assert UPSTREAM_FAILURE_MARKER in caplog.text
