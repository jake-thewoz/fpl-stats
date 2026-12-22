"""GET /league/table.

The Premier League table worked out from the cached fixtures: played,
won, drawn, lost, goals, points and each club's results in order. Between
matches ``fpl#fixtures``, refreshed by the 30-minute ingest, holds every
finished score. ``fpl#fixture_xg``, refreshed overnight, adds each match's
xG; without it the table is served all the same, with xG left null.

Live
----
While a match is on, 30 minutes is far too slow, so the route lays fresher
fixtures over the ingested ones: FPL's ``/fixtures/?event={gw}`` for each
gameweek with a match in play (``compute.gameweeks_to_refresh``), cached
cache-aside under ``league#live_fixtures`` for ``LIVE_TTL_SECONDS``. Every
caller in that minute shares one FPL request. Matches in play count at
their current score, and the response's top-level ``live`` tells the app
to keep polling.

The overlay is used only while it is newer than the ingest's copy, so the
last match's final score holds between the end of the live window and the
next ingest. An FPL failure falls back to the overlay already cached, then
to the ingest's copy: the table is never refused for want of FPL.

Cache never populated, or schema version drift, returns HTTP 503.
"""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from typing import Any

import boto3
import requests

from cache_aside import is_fresh, is_servable, log_upstream_failure, physical_ttl
from compute import (
    gameweeks_to_refresh,
    last_finished_gameweek,
    league_table,
    overlay_fixtures,
)
from fpl_session import make_fpl_session
from schemas import FIXTURE_XG_KEY, SCHEMA_VERSION, Bootstrap, Fixture

log = logging.getLogger()
log.setLevel(logging.INFO)

BOOTSTRAP_KEY = {"pk": "fpl#bootstrap", "sk": "latest"}
FIXTURES_KEY = {"pk": "fpl#fixtures", "sk": "latest"}
LIVE_FIXTURES_KEY = {"pk": "league#live_fixtures", "sk": "latest"}

FPL_BASE_URL = "https://fantasy.premierleague.com/api"
HTTP_TIMEOUT_SECONDS = 5
DEFAULT_LIVE_TTL_SECONDS = 60


def _response(status: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body),
    }


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _live_ttl_seconds() -> int:
    raw = os.environ.get("LEAGUE_TABLE_LIVE_TTL_SECONDS")
    try:
        value = int(raw) if raw is not None else DEFAULT_LIVE_TTL_SECONDS
    except ValueError:
        return DEFAULT_LIVE_TTL_SECONDS
    return value if value > 0 else DEFAULT_LIVE_TTL_SECONDS


def _fetched_at(item: dict[str, Any] | None) -> datetime | None:
    raw = (item or {}).get("fetched_at")
    if not isinstance(raw, str):
        return None
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _newer_than(item: dict[str, Any] | None, other: dict[str, Any]) -> bool:
    mine, theirs = _fetched_at(item), _fetched_at(other)
    return mine is not None and (theirs is None or mine > theirs)


def _fetch_fixtures(session: requests.Session, gameweeks: set[int]) -> list[dict[str, Any]]:
    fetched: list[dict[str, Any]] = []
    for gw in sorted(gameweeks):
        response = session.get(
            f"{FPL_BASE_URL}/fixtures/", params={"event": gw}, timeout=HTTP_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        payload = response.json()
        if isinstance(payload, list):
            fetched.extend(payload)
    return fetched


def _covers(item: dict[str, Any] | None, gameweeks: set[int]) -> bool:
    held = {int(gw) for gw in (item or {}).get("gameweeks") or []}
    return gameweeks <= held


def _live_fixtures(
    table: Any, fixtures: list[Fixture], fixtures_item: dict[str, Any], now: datetime,
) -> list[Fixture]:
    """``fixtures`` with the freshest copy we have, or can get, laid over."""
    overlay_item = table.get_item(Key=LIVE_FIXTURES_KEY).get("Item")
    if is_servable(overlay_item) and _newer_than(overlay_item, fixtures_item):
        overlay = [Fixture.model_validate(f) for f in overlay_item["data"]]
        fixtures = overlay_fixtures(fixtures, overlay)

    gameweeks = gameweeks_to_refresh(fixtures, now)
    if not gameweeks or (is_fresh(overlay_item) and _covers(overlay_item, gameweeks)):
        return fixtures

    try:
        fresh = [Fixture.model_validate(f)
                 for f in _fetch_fixtures(make_fpl_session(), gameweeks)]
    except requests.RequestException:
        log_upstream_failure(log, f"live fixtures fetch for gameweeks {sorted(gameweeks)}")
        return fixtures

    expires_at = int(now.timestamp()) + _live_ttl_seconds()
    table.put_item(Item={
        **LIVE_FIXTURES_KEY,
        "schema_version": SCHEMA_VERSION,
        "fetched_at": now.isoformat(),
        "expires_at": expires_at,
        "ttl": physical_ttl(expires_at),
        "gameweeks": sorted(gameweeks),
        "data": [f.model_dump() for f in fresh],
    })
    return overlay_fixtures(fixtures, fresh)


def _xg_by_fixture(table: Any) -> dict[str, list[str]]:
    item = table.get_item(Key=FIXTURE_XG_KEY).get("Item")
    if not item or item.get("schema_version") != SCHEMA_VERSION:
        log.warning("%s missing or from another schema version: serving without xG",
                    FIXTURE_XG_KEY["pk"])
        return {}
    return item["data"]


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    table = boto3.resource("dynamodb").Table(os.environ["CACHE_TABLE_NAME"])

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
                "stored": int(stored_version) if stored_version is not None else None,
            })

    bootstrap = Bootstrap.model_validate(bootstrap_item["data"])
    fixtures = [Fixture.model_validate(f) for f in fixtures_item["data"]]
    now = _now()
    fixtures = _live_fixtures(table, fixtures, fixtures_item, now)
    teams = league_table(bootstrap.teams, fixtures, now, _xg_by_fixture(table))

    return _response(200, {
        "schema_version": SCHEMA_VERSION,
        "gameweek": last_finished_gameweek(fixtures),
        "live": any(team["live"] is not None for team in teams),
        "teams": teams,
    })
