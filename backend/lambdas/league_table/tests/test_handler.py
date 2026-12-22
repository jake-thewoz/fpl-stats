from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import MagicMock, patch

import pytest
import requests

os.environ.setdefault("CACHE_TABLE_NAME", "test-cache-table")

import handler  # noqa: E402
from handler import BOOTSTRAP_KEY, FIXTURES_KEY, LIVE_FIXTURES_KEY, lambda_handler  # noqa: E402
from schemas import FIXTURE_XG_KEY, SCHEMA_VERSION  # noqa: E402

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


INGESTED_AT = "2026-12-20T15:20:00+00:00"
# The default clock sits well after FIXTURES' only match: nothing is live.
QUIET = datetime(2026, 12, 20, 12, tzinfo=timezone.utc)
DURING = datetime(2026, 12, 20, 15, 40, tzinfo=timezone.utc)


def _item(key: dict, data: object, schema_version: int = SCHEMA_VERSION,
          **extra: object) -> dict:
    return {**key, "schema_version": Decimal(schema_version), "data": data,
            "fetched_at": INGESTED_AT, **extra}


def _bootstrap(schema_version: int = SCHEMA_VERSION) -> dict:
    return _item(BOOTSTRAP_KEY, {"teams": TEAMS, "positions": [], "players": [], "gameweeks": []},
                 schema_version)


@pytest.fixture
def mock_table():
    table = MagicMock()
    resource = MagicMock()
    resource.Table.return_value = table
    with patch.object(handler.boto3, "resource", return_value=resource), \
            patch.object(handler, "_now", return_value=QUIET):
        yield table


@pytest.fixture
def fpl():
    """The FPL session; fails the test if called unless a test sets it up."""
    session = MagicMock()
    session.get.side_effect = AssertionError("unexpected FPL call")
    with patch.object(handler, "make_fpl_session", return_value=session):
        yield session


def _wire(table: MagicMock, bootstrap: dict | None, fixtures: dict | None,
          live: dict | None = None, xg: dict | None = None) -> None:
    items = {
        tuple(BOOTSTRAP_KEY.values()): bootstrap,
        tuple(FIXTURES_KEY.values()): fixtures,
        tuple(LIVE_FIXTURES_KEY.values()): live,
        tuple(FIXTURE_XG_KEY.values()): xg,
    }

    def side_effect(*, Key: dict):
        found = items[tuple(Key.values())]
        return {"Item": found} if found is not None else {}

    table.get_item.side_effect = side_effect


def test_serves_the_table(mock_table, fpl):
    _wire(mock_table, _bootstrap(), _item(FIXTURES_KEY, FIXTURES))

    result = lambda_handler({}, None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["schema_version"] == SCHEMA_VERSION
    assert body["gameweek"] == 1
    assert [team["short_name"] for team in body["teams"]] == ["ARS", "AVL"]
    assert body["teams"][0]["points"] == 3
    assert body["teams"][0]["results"] == ["W"]
    assert body["live"] is False
    assert body["teams"][0]["live"] is None
    mock_table.put_item.assert_not_called()


def test_matches_carry_the_ingested_xg(mock_table, fpl):
    _wire(mock_table, _bootstrap(), _item(FIXTURES_KEY, FIXTURES),
          xg=_item(FIXTURE_XG_KEY, {"1": ["0.40", "1.90"]}))

    arsenal = json.loads(lambda_handler({}, None)["body"])["teams"][0]

    assert (arsenal["matches"][0]["xg"], arsenal["matches"][0]["xg_conceded"]) == (1.9, 0.4)


@pytest.mark.parametrize("xg", [
    None, _item(FIXTURE_XG_KEY, {"1": ["0.40", "1.90"]}, SCHEMA_VERSION + 1),
])
def test_table_is_served_without_usable_xg(mock_table, fpl, xg):
    _wire(mock_table, _bootstrap(), _item(FIXTURES_KEY, FIXTURES), xg=xg)

    result = lambda_handler({}, None)

    assert result["statusCode"] == 200
    assert json.loads(result["body"])["teams"][0]["matches"][0]["xg"] is None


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


# ---- live --------------------------------------------------------------

def _gw17(*, started: bool, home: int | None, away: int | None,
          finished_provisional: bool = False) -> dict:
    """ARS (home) v AVL in gameweek 17, kicking off at 15:00."""
    return {
        "id": Decimal(2), "event": Decimal(17), "kickoff_time": "2026-12-20T15:00:00Z",
        "team_h": Decimal(1), "team_a": Decimal(2),
        "team_h_score": None if home is None else Decimal(home),
        "team_a_score": None if away is None else Decimal(away),
        "finished": False, "finished_provisional": finished_provisional,
        "started": started,
    }


def _fpl_returns(session: MagicMock, fixtures: list[dict]) -> None:
    response = MagicMock()
    response.json.return_value = json.loads(json.dumps(fixtures, default=int))
    session.get.side_effect = None
    session.get.return_value = response


def test_during_a_match_fetches_fixtures_and_counts_the_score(mock_table, fpl):
    _wire(mock_table, _bootstrap(),
          _item(FIXTURES_KEY, [*FIXTURES, _gw17(started=False, home=None, away=None)]))
    _fpl_returns(fpl, [_gw17(started=True, home=0, away=1)])

    with patch.object(handler, "_now", return_value=DURING):
        body = json.loads(lambda_handler({}, None)["body"])

    assert fpl.get.call_args.kwargs["params"] == {"event": 17}
    assert body["live"] is True
    villa = next(team for team in body["teams"] if team["short_name"] == "AVL")
    assert villa["points"] == 3
    assert villa["live"]["opponent_short_name"] == "ARS"
    assert villa["live"]["scored"] == 1
    stored = mock_table.put_item.call_args.kwargs["Item"]
    assert stored["pk"] == LIVE_FIXTURES_KEY["pk"]
    assert stored["gameweeks"] == [17]
    assert stored["expires_at"] == int(DURING.timestamp()) + 60


def test_fresh_overlay_is_reused_without_calling_fpl(mock_table, fpl):
    overlay = _item(LIVE_FIXTURES_KEY, [_gw17(started=True, home=2, away=0)],
                    fetched_at="2026-12-20T15:39:30+00:00", gameweeks=[Decimal(17)],
                    expires_at=Decimal(int(DURING.timestamp()) + 30))
    _wire(mock_table, _bootstrap(),
          _item(FIXTURES_KEY, [*FIXTURES, _gw17(started=False, home=None, away=None)]),
          overlay)

    with patch.object(handler, "_now", return_value=DURING), \
            patch("cache_aside.time.time", return_value=DURING.timestamp()):
        body = json.loads(lambda_handler({}, None)["body"])

    fpl.get.assert_not_called()
    assert body["teams"][0]["short_name"] == "ARS"
    assert body["teams"][0]["live"]["scored"] == 2


def test_fpl_failure_falls_back_to_the_ingested_fixtures(mock_table, fpl):
    _wire(mock_table, _bootstrap(),
          _item(FIXTURES_KEY, [*FIXTURES, _gw17(started=True, home=1, away=1)]))
    fpl.get.side_effect = requests.ConnectionError("blocked")

    with patch.object(handler, "_now", return_value=DURING):
        result = lambda_handler({}, None)

    assert result["statusCode"] == 200
    body = json.loads(result["body"])
    assert body["live"] is True
    assert body["teams"][0]["live"]["result"] == "D"
    mock_table.put_item.assert_not_called()


def test_overlay_newer_than_ingest_holds_the_final_score(mock_table, fpl):
    """Past the live window, before the next ingest picks up full time."""
    after = datetime(2026, 12, 20, 17, 30, tzinfo=timezone.utc)
    overlay = _item(LIVE_FIXTURES_KEY,
                    [_gw17(started=True, home=3, away=0, finished_provisional=True)],
                    fetched_at="2026-12-20T16:55:00+00:00", gameweeks=[Decimal(17)],
                    expires_at=Decimal(int(after.timestamp()) - 1800))
    _wire(mock_table, _bootstrap(),
          _item(FIXTURES_KEY, [*FIXTURES, _gw17(started=True, home=1, away=0)]),
          overlay)

    with patch.object(handler, "_now", return_value=after):
        body = json.loads(lambda_handler({}, None)["body"])

    fpl.get.assert_not_called()
    assert body["live"] is False
    assert body["teams"][0]["results"] == ["W", "W"]
    assert body["teams"][0]["goals_for"] == 5


def test_overlay_older_than_ingest_is_ignored(mock_table, fpl):
    overlay = _item(LIVE_FIXTURES_KEY, [_gw17(started=True, home=0, away=4)],
                    fetched_at="2026-12-20T15:10:00+00:00", gameweeks=[Decimal(17)],
                    expires_at=Decimal(0))
    _wire(mock_table, _bootstrap(), _item(FIXTURES_KEY, [
        *FIXTURES, _gw17(started=True, home=1, away=0, finished_provisional=True),
    ]), overlay)

    body = json.loads(lambda_handler({}, None)["body"])

    assert body["teams"][0]["results"] == ["W", "W"]
