"""GET /fixtures/upcoming.

Every club's fixtures for the next few gameweeks, from that club's side,
with FPL's own 1-5 difficulty and our ``outlook``: expected goals each way
and a 1-5 difficulty each for attackers and defenders. ``outlook`` is null
before the first ratings are stored and past the first five gameweeks,
where a forecast says little and only fixture counts are used. Mobile joins it to
players by club short name to draw the fixture strip on player rows, and
uses the club ids to map an entry's ``favourite_team`` to a club.

The window starts at the first gameweek whose deadline is still ahead,
the same gameweek xP projects, so a live gameweek is skipped. Each club
gets one list per gameweek in ``gameweeks``: empty for a blank gameweek,
two fixtures for a double.

``?count=N`` asks for more gameweeks, up to the whole season: the Plan
tab counts the squad's fixtures to GW38 to spot doubles and blanks.

``cup_blanks`` holds the blanks the cups are likely to cause that FPL
hasn't announced (#312): per cup, the gameweek it lands on and each
club's chance of losing its match, and the gameweeks still to come that it
could be replayed in, as a double. Written daily by ``ingest_cups``;
empty until its first run.

Cache never populated, or schema version drift, returns HTTP 503.
"""
from __future__ import annotations

import json
import logging
import os
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key

from fixture_outlook import FixtureOutlook, club_codes, read_club_ratings, team_fixture_outlook
from schemas import SCHEMA_VERSION, Bootstrap, Fixture, utc_now
from xp_compute import fixtures_in_gw_for_team, upcoming_gameweek_ids

log = logging.getLogger()
log.setLevel(logging.INFO)

BOOTSTRAP_KEY = {"pk": "fpl#bootstrap", "sk": "latest"}
FIXTURES_KEY = {"pk": "fpl#fixtures", "sk": "latest"}
CUP_BLANKS_PK = "cup#blanks"

# Five gameweeks: the Players tab's gameweek grid shows five; the fixture
# strip column shows the first three.
UPCOMING_GAMEWEEK_COUNT = 5
SEASON_GAMEWEEK_COUNT = 38


def _response(status: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body),
    }


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    table_name = os.environ["CACHE_TABLE_NAME"]
    table = boto3.resource("dynamodb").Table(table_name)

    bootstrap_item = table.get_item(Key=BOOTSTRAP_KEY).get("Item")
    fixtures_item = table.get_item(Key=FIXTURES_KEY).get("Item")

    if not bootstrap_item or not fixtures_item:
        log.warning("Cache not ready: bootstrap=%s fixtures=%s",
                    bool(bootstrap_item), bool(fixtures_item))
        return _response(503, {"error": "cache not ready"})

    for item in (bootstrap_item, fixtures_item):
        stored_version = item.get("schema_version")
        if stored_version != SCHEMA_VERSION:
            log.error("Schema mismatch: stored=%s expected=%s",
                      stored_version, SCHEMA_VERSION)
            return _response(503, {
                "error": "schema version mismatch",
                "expected": SCHEMA_VERSION,
                "stored": stored_version,
            })

    bootstrap = Bootstrap.model_validate(bootstrap_item["data"])
    fixtures = [Fixture.model_validate(f) for f in fixtures_item["data"]]

    gameweeks = upcoming_gameweek_ids(
        bootstrap.gameweeks, _parse_count(event), utc_now(),
    )
    short_names_by_id = {t.id: t.short_name for t in bootstrap.teams}

    ratings = read_club_ratings(table)
    codes = club_codes(bootstrap.teams)
    rated_gameweeks = gameweeks[:UPCOMING_GAMEWEEK_COUNT] if ratings else []

    teams = [
        {
            "id": team.id,
            "short_name": team.short_name,
            "fixtures": [
                [
                    _club_fixture(
                        fixture, team.id, short_names_by_id,
                        team_fixture_outlook(ratings, fixture, team.id, codes)
                        if gameweek in rated_gameweeks else None,
                    )
                    for fixture in _by_kickoff(
                        fixtures_in_gw_for_team(fixtures, team.id, gameweek)
                    )
                ]
                for gameweek in gameweeks
            ],
        }
        for team in sorted(bootstrap.teams, key=lambda t: t.short_name)
    ]

    return _response(200, {
        "schema_version": SCHEMA_VERSION,
        "gameweeks": gameweeks,
        "teams": teams,
        "cup_blanks": _cup_blanks(table, gameweeks, short_names_by_id),
    })


def _cup_blanks(
    table: Any, gameweeks: list[int], short_names_by_id: dict[int, str],
) -> list[dict[str, Any]]:
    """The stored cup predictions for the gameweeks asked for, soonest first."""
    items = table.query(KeyConditionExpression=Key("pk").eq(CUP_BLANKS_PK)).get("Items", [])
    predictions = [
        item["data"] for item in items
        if item.get("schema_version") == SCHEMA_VERSION and item["data"]["gameweek"] in gameweeks
    ]
    return [
        {
            "cup": prediction["cup"],
            "stage": prediction["stage"],
            "gameweek": int(prediction["gameweek"]),
            "replay_gameweeks": [
                int(replay) for replay in prediction.get("replay_gameweeks", [])
                if replay in gameweeks
            ],
            "clubs": [
                {
                    "short_name": short_names_by_id[int(club["team_id"])],
                    "probability": float(club["probability"]),
                }
                for club in prediction["clubs"]
                if int(club["team_id"]) in short_names_by_id
            ],
        }
        for prediction in sorted(predictions, key=lambda data: data["gameweek"])
    ]


def _parse_count(event: dict[str, Any]) -> int:
    params = event.get("queryStringParameters") or {}
    raw = params.get("count") if isinstance(params, dict) else None
    if not isinstance(raw, str) or not raw.isdigit() or int(raw) <= 0:
        return UPCOMING_GAMEWEEK_COUNT
    return min(int(raw), SEASON_GAMEWEEK_COUNT)


def _by_kickoff(fixtures: list[Fixture]) -> list[Fixture]:
    # An unscheduled kickoff (None) sorts last within its gameweek.
    return sorted(fixtures, key=lambda f: (f.kickoff_time is None, f.kickoff_time or ""))


def _club_fixture(
    fixture: Fixture,
    team_id: int,
    short_names_by_id: dict[int, str],
    outlook: FixtureOutlook | None,
) -> dict[str, Any]:
    is_home = fixture.team_h == team_id
    opponent_id = fixture.team_a if is_home else fixture.team_h
    return {
        "opponent": short_names_by_id.get(opponent_id),
        "is_home": is_home,
        "difficulty": fixture.team_h_difficulty if is_home else fixture.team_a_difficulty,
        "kickoff_time": fixture.kickoff_time,
        "outlook": None if outlook is None else {
            "expected_scored": round(outlook.expected_scored, 2),
            "expected_conceded": round(outlook.expected_conceded, 2),
            "clean_sheet_chance": round(outlook.clean_sheet_chance, 3),
            "scored_vs_usual": round(outlook.scored_vs_usual, 3),
            "attack_difficulty": round(outlook.attack_difficulty, 2),
            "defence_difficulty": round(outlook.defence_difficulty, 2),
        },
    }
