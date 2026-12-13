from __future__ import annotations

import json
import os
from decimal import Decimal
from unittest.mock import MagicMock, patch

import pytest

os.environ.setdefault("CACHE_TABLE_NAME", "test-cache-table")

import handler  # noqa: E402
from handler import BOOTSTRAP_KEY, FIXTURES_KEY, lambda_handler  # noqa: E402
from schemas import SCHEMA_VERSION  # noqa: E402

TEAMS = [
    {"id": Decimal(1), "name": "Arsenal", "short_name": "ARS", "code": Decimal(3)},
    {"id": Decimal(2), "name": "Aston Villa", "short_name": "AVL", "code": Decimal(7)},
]
# boto3 hands back every DynamoDB number as a Decimal.
FIXTURES = [{
    "id": Decimal(1), "event": Decimal(1), "kickoff_time": "2026-08-16T14:00:00Z",
    "team_h": Decimal(2), "team_a": Decimal(1),
    "team_h_score": Decimal(0), "team_a_score": Decimal(2), "finished": True,
}]


def _item(key: dict, data: object, schema_version: int = SCHEMA_VERSION) -> dict:
    return {**key, "schema_version": Decimal(schema_version), "data": data}


def _bootstrap(schema_version: int = SCHEMA_VERSION) -> dict:
    return _item(BOOTSTRAP_KEY, {"teams": TEAMS, "positions": [], "players": [], "gameweeks": []},
                 schema_version)


@pytest.fixture
def mock_table():
    table = MagicMock()
    resource = MagicMock()
    resource.Table.return_value = table
    with patch.object(handler.boto3, "resource", return_value=resource):
        yield table


def _wire(table: MagicMock, bootstrap: dict | None, fixtures: dict | None) -> None:
    items = {tuple(BOOTSTRAP_KEY.values()): bootstrap, tuple(FIXTURES_KEY.values()): fixtures}

    def side_effect(*, Key: dict):
        found = items[tuple(Key.values())]
        return {"Item": found} if found is not None else {}

    table.get_item.side_effect = side_effect


def test_serves_the_table(mock_table):
    _wire(mock_table, _bootstrap(), _item(FIXTURES_KEY, FIXTURES))

    result = lambda_handler({}, None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["schema_version"] == SCHEMA_VERSION
    assert body["gameweek"] == 1
    assert [team["short_name"] for team in body["teams"]] == ["ARS", "AVL"]
    assert body["teams"][0]["points"] == 3
    assert body["teams"][0]["results"] == ["W"]


@pytest.mark.parametrize("bootstrap_present,fixtures_present", [(False, True), (True, False)])
def test_missing_cache_is_503(mock_table, bootstrap_present, fixtures_present):
    _wire(mock_table, _bootstrap() if bootstrap_present else None,
          _item(FIXTURES_KEY, FIXTURES) if fixtures_present else None)

    result = lambda_handler({}, None)

    assert result["statusCode"] == 503
    assert json.loads(result["body"]) == {"error": "cache not ready"}


def test_schema_mismatch_is_503(mock_table):
    stale = SCHEMA_VERSION + 1
    _wire(mock_table, _bootstrap(stale), _item(FIXTURES_KEY, FIXTURES))

    result = lambda_handler({}, None)

    assert result["statusCode"] == 503
    assert json.loads(result["body"])["stored"] == stale
