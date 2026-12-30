from __future__ import annotations

import os
from datetime import date
from unittest.mock import MagicMock, patch

import pytest
import responses

os.environ.setdefault("CACHE_TABLE_NAME", "test-cache-table")

import handler  # noqa: E402
from cup_blanks import CupClash  # noqa: E402
from handler import BOOTSTRAP_KEY, WIKIPEDIA_API_URL, lambda_handler  # noqa: E402

TEAMS = [
    {"id": 1, "name": "Man City", "short_name": "MCI", "code": 43},
    {"id": 2, "name": "Everton", "short_name": "EVE", "code": 11},
    {"id": 3, "name": "Leeds", "short_name": "LEE", "code": 2},
    {"id": 4, "name": "Fulham", "short_name": "FUL", "code": 54},
]
BOOTSTRAP = {"teams": TEAMS, "positions": [], "players": [], "gameweeks": [
    {"id": gw, "name": f"Gameweek {gw}", "deadline_time": f"{day}T11:00:00Z",
     "is_current": False, "is_next": False, "finished": False}
    for gw, day in ((30, "2027-03-20"), (31, "2027-04-10"), (32, "2027-04-17"))
]}


def _fixture(fixture_id: int, home: int, away: int) -> dict:
    return {"id": fixture_id, "event": 30, "kickoff_time": "2027-03-20T15:00:00Z",
            "team_h": home, "team_a": away, "finished": False}


FIXTURES = [_fixture(1, 1, 3), _fixture(2, 4, 2)]
FINAL = ("==Final==\n{{Football box\n|score=\n|team1=[[Manchester City F.C.]] (1)\n"
         "|team2=[[%s]] (1)\n}}")


def _clash(day: date = date(2027, 3, 21)) -> CupClash:
    return CupClash(cup="EFL Cup", stage="final", article="An EFL Cup", day=day,
                    clubs_involved=2, rounds=(("final", 1),),
                    replay_days=(date(2027, 4, 21),))


@pytest.fixture
def table():
    table = MagicMock()
    table.get_item.side_effect = lambda Key: {
        "Item": {"data": BOOTSTRAP if Key == BOOTSTRAP_KEY else FIXTURES}}
    with patch.object(handler.boto3, "resource") as resource:
        resource.return_value.Table.return_value = table
        yield table


def _run(wikitext: str, clash: CupClash | None = None) -> dict:
    with patch.object(handler, "CUP_CLASHES", (clash or _clash(),)), responses.RequestsMock(
        assert_all_requests_are_fired=False,
    ) as mocked:
        mocked.get(WIKIPEDIA_API_URL, json={"parse": {"wikitext": wikitext}})
        return lambda_handler({}, None)


def test_stores_each_clubs_chance_of_blanking(table) -> None:
    assert _run(FINAL % "Everton F.C.")["gameweek_by_cup"] == {"EFL Cup": 30}

    item = table.put_item.call_args.kwargs["Item"]
    assert (item["pk"], item["sk"]) == ("cup#blanks", "EFL Cup")
    assert item["data"]["gameweek"] == 30
    assert item["data"]["replay_gameweeks"] == [32]
    assert {club["team_id"]: float(club["probability"]) for club in item["data"]["clubs"]} == {
        1: 1.0, 2: 1.0, 3: 1.0, 4: 1.0}


def test_weekend_without_league_matches_stores_no_clubs(table) -> None:
    _run("", _clash(day=date(2027, 4, 3)))

    data = table.put_item.call_args.kwargs["Item"]["data"]
    assert (data["gameweek"], data["clubs"]) == (None, [])


@pytest.mark.parametrize("wikitext", ["==Final==\nredesigned", FINAL % "Unknown Rovers F.C."])
def test_unreadable_article_keeps_the_old_row_and_fails(table, wikitext: str) -> None:
    with pytest.raises(RuntimeError, match="EFL Cup"):
        _run(wikitext)
    table.put_item.assert_not_called()
