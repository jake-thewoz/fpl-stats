"""Scheduled daily: predict league blanks caused by the cups (#312).

Reads both cups' ties from Wikipedia, simulates the rounds still to come
and stores each club's chance of blanking in the gameweeks the EFL Cup
final and FA Cup semi-finals fall on, with the gameweeks the lost matches could
be replayed in. ``GET /fixtures/upcoming`` serves it.

A cup that can't be read keeps its last stored prediction, and the run
then fails, so the errors alarm notices a page that changed shape.
"""
from __future__ import annotations

import logging
import os
from datetime import date
from decimal import Decimal
from typing import Any

import boto3
import requests

from cup_blanks import (
    CupClash,
    blank_probabilities,
    clashing_gameweek,
    gameweek_on,
    latest_drawn_round,
    rating_by_club,
)
from cup_ties import TOP_TIER, CupClub, CupTie, fpl_club_name, parse_rounds
from fpl_session import make_fpl_session
from schemas import SCHEMA_VERSION, Bootstrap, Fixture, Team, utc_now

log = logging.getLogger()
log.setLevel(logging.INFO)

WIKIPEDIA_API_URL = "https://en.wikipedia.org/w/api.php"
# Wikipedia asks scripts not to pose as a browser, unlike FPL.
USER_AGENT = "cup-fixture-reader/1.0 (python-requests)"
HTTP_TIMEOUT_SECONDS = 15

BOOTSTRAP_KEY = {"pk": "fpl#bootstrap", "sk": "latest"}
FIXTURES_KEY = {"pk": "fpl#fixtures", "sk": "latest"}
CUP_BLANKS_PK = "cup#blanks"

PROBABILITY_PLACES = Decimal("0.001")

# Update every summer (docs/operations.md, season rollover). A date from a
# past season matches no gameweek, so a missed update means no predictions
# rather than wrong ones. The FA Cup final is left out: it falls beside
# GW37, but its clubs' league matches move within that gameweek.
CUP_CLASHES = (
    CupClash(
        cup="EFL Cup", stage="final", article="2026–27 EFL Cup", day=date(2027, 3, 21),
        clubs_involved=2,
        rounds=(("fourth round", 8), ("quarter-finals", 4), ("semi-finals", 2), ("final", 1)),
        # No pattern: of each final's two matches, one often moves up to
        # February and the other waits for April or May.
        replay_days=(date(2027, 2, 17), date(2027, 4, 21), date(2027, 4, 28), date(2027, 5, 5),
                     date(2027, 5, 12), date(2027, 5, 19)),
    ),
    CupClash(
        cup="FA Cup", stage="semi-finals", article="2026–27 FA Cup", day=date(2027, 4, 24),
        clubs_involved=4,
        rounds=(("third round", 32), ("fourth round", 16), ("fifth round", 8),
                ("quarter-finals", 4), ("semi-finals", 2)),
        # The midweek before the semi-finals, when European quarter-finals
        # leave it free, as in 2024-25 and 2025-26. When they didn't, the
        # matches moved 3-5 gameweeks later (postponed-matches-2026-12-30.md).
        replay_days=(date(2027, 4, 21),),
    ),
)


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    table = boto3.resource("dynamodb").Table(os.environ["CACHE_TABLE_NAME"])
    bootstrap = Bootstrap.model_validate(table.get_item(Key=BOOTSTRAP_KEY)["Item"]["data"])
    fixtures = [
        Fixture.model_validate(row) for row in table.get_item(Key=FIXTURES_KEY)["Item"]["data"]
    ]
    session = make_fpl_session(USER_AGENT)

    stored: dict[str, int | None] = {}
    failures: list[str] = []
    for clash in CUP_CLASHES:
        try:
            gameweek = clashing_gameweek(fixtures, clash.day)
            clubs = (
                [] if gameweek is None
                else _predict(session, clash, gameweek, bootstrap.teams, fixtures)
            )
        except (requests.RequestException, LookupError, ValueError):
            log.exception("Could not predict blanks for the %s", clash.cup)
            failures.append(clash.cup)
            continue
        replay_gameweeks = sorted({
            replay for day in clash.replay_days
            if (replay := gameweek_on(bootstrap.gameweeks, day)) is not None
        }) if clubs else []
        table.put_item(Item={
            "pk": CUP_BLANKS_PK,
            "sk": clash.cup,
            "schema_version": SCHEMA_VERSION,
            "computed_at": utc_now().isoformat(),
            "data": {
                "cup": clash.cup, "stage": clash.stage, "gameweek": gameweek, "clubs": clubs,
                "replay_gameweeks": replay_gameweeks,
            },
        })
        stored[clash.cup] = gameweek
    log.info("Cup blanks stored: %s", stored)
    if failures:
        raise RuntimeError(f"no fresh cup blanks for: {', '.join(failures)}")
    return {"ok": True, "gameweek_by_cup": stored}


def _predict(
    session: requests.Session,
    clash: CupClash,
    gameweek: int,
    teams: list[Team],
    fixtures: list[Fixture],
) -> list[dict[str, Any]]:
    ties = latest_drawn_round(clash, parse_rounds(_fetch_wikitext(session, clash.article)))
    if ties is None:
        raise ValueError(f"no complete round found in {clash.article!r}")
    club_ids = _fpl_ids(ties, teams)
    rating_by_id = rating_by_club(fixtures)
    probabilities = blank_probabilities(
        fixtures=fixtures,
        gameweek=gameweek,
        ties=ties,
        clubs_involved=clash.clubs_involved,
        club_ids=club_ids,
        ratings={club: rating_by_id.get(team_id, 0.0) for club, team_id in club_ids.items()},
    )
    return [
        {"team_id": team_id, "probability": Decimal(str(chance)).quantize(PROBABILITY_PLACES)}
        for team_id, chance in sorted(probabilities.items())
        if chance > 0
    ]


def _fetch_wikitext(session: requests.Session, article: str) -> str:
    response = session.get(
        WIKIPEDIA_API_URL,
        params={
            "action": "parse", "page": article, "prop": "wikitext",
            "format": "json", "formatversion": "2",
        },
        timeout=HTTP_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    return response.json()["parse"]["wikitext"]


def _fpl_ids(ties: list[CupTie], teams: list[Team]) -> dict[CupClub, int]:
    """FPL team id of every Premier League club in the ties. One we can't
    match is an error: skipping it would quietly hide its blank."""
    id_by_name = {team.name: team.id for team in teams}
    ids: dict[CupClub, int] = {}
    for club in {club for tie in ties for club in (tie.first, tie.second)}:
        if club.tier != TOP_TIER:
            continue
        name = fpl_club_name(club.name, id_by_name)
        if name is None:
            raise ValueError(f"no FPL club matches {club.name!r}")
        ids[club] = id_by_name[name]
    return ids
