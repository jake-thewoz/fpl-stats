"""Read API — GET /entry/{teamId}/chips.

Every chip window this season (from the cached bootstrap ``chips`` list)
and, for each, the gameweek this team played it in, or null. Alongside
them, each gameweek's deadline and the team's points in every gameweek
played so far, so the app can lay chips out on the season. Since
2025-26 each chip has two windows (GW1/2-19 and GW20-38), so a used chip
is matched to the window whose name matches and whose event range holds
the gameweek it was played in.

Chips used come from FPL ``/entry/{id}/history/``, cache-aside under
``entry#{id}#history``. That row is shared with transfer suggestions and
stores the same ``EntryFullHistory`` dump. If FPL fails, an expired copy
is served (``"cache": "stale"``, see ``cache_aside``).

A missing bootstrap, a bootstrap of another schema version, or one cached
before chips were stored returns 503, like the other cache-only readers.
"""
from __future__ import annotations

import json
import logging
import os
import time
from decimal import Decimal
from typing import Any

import boto3
import requests

from cache_aside import (
    CACHE_HIT,
    CACHE_MISS,
    CACHE_STALE,
    is_fresh,
    is_servable,
    log_upstream_failure,
    physical_ttl,
)
from fpl_session import make_fpl_session
from schemas import SCHEMA_VERSION, Bootstrap, Chip, EntryChip, EntryFullHistory, Gameweek

log = logging.getLogger()
log.setLevel(logging.INFO)

FPL_BASE_URL = "https://fantasy.premierleague.com/api"
HTTP_TIMEOUT_SECONDS = 10
DEFAULT_TTL_SECONDS = 1800  # 30 min, like the other per-team rows
BOOTSTRAP_KEY = {"pk": "fpl#bootstrap", "sk": "latest"}


class EntryNotFound(Exception):
    """FPL said this team ID doesn't exist."""


def _json_default(o: Any) -> Any:
    if isinstance(o, Decimal):
        return int(o) if o == int(o) else float(o)
    raise TypeError(f"Object of type {type(o).__name__} is not JSON serializable")


def _response(status: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body, default=_json_default),
    }


def _parse_team_id(event: dict[str, Any]) -> int | None:
    params = event.get("pathParameters") or {}
    raw = params.get("teamId")
    if not isinstance(raw, str) or not raw.isdigit():
        return None
    value = int(raw)
    return value if value > 0 else None


def _history_key(team_id: int) -> dict[str, str]:
    return {"pk": f"entry#{team_id}#history", "sk": "latest"}


def _ttl_seconds() -> int:
    raw = os.environ.get("HISTORY_TTL_SECONDS")
    try:
        value = int(raw) if raw is not None else DEFAULT_TTL_SECONDS
    except ValueError:
        return DEFAULT_TTL_SECONDS
    return value if value > 0 else DEFAULT_TTL_SECONDS


def _fetch_history(session: requests.Session, team_id: int) -> dict[str, Any]:
    url = f"{FPL_BASE_URL}/entry/{team_id}/history/"
    response = session.get(url, timeout=HTTP_TIMEOUT_SECONDS)
    if response.status_code == 404:
        raise EntryNotFound(team_id)
    response.raise_for_status()
    return response.json()


def _put_history(table: Any, team_id: int, history: EntryFullHistory, now: float) -> None:
    expires_at = int(now) + _ttl_seconds()
    table.put_item(
        Item={
            **_history_key(team_id),
            "schema_version": SCHEMA_VERSION,
            "fetched_at": int(now),
            "expires_at": expires_at,
            "ttl": physical_ttl(expires_at),
            "data": history.model_dump(),
        }
    )


def chip_windows(windows: list[Chip], used: list[EntryChip]) -> list[dict[str, Any]]:
    """Each window with the gameweek it was used in, or None."""
    rows = []
    for window in sorted(windows, key=lambda chip: (chip.start_event, chip.id)):
        used_event = next(
            (
                chip.event for chip in used
                if chip.name == window.name
                and window.start_event <= chip.event <= window.stop_event
            ),
            None,
        )
        rows.append({
            "id": window.id,
            "name": window.name,
            "number": window.number,
            "start_event": window.start_event,
            "stop_event": window.stop_event,
            "used_event": used_event,
        })
    return rows


def gameweek_deadlines(gameweeks: list[Gameweek]) -> list[dict[str, Any]]:
    return [
        {"event": gameweek.id, "deadline_time": gameweek.deadline_time}
        for gameweek in sorted(gameweeks, key=lambda gameweek: gameweek.id)
    ]


def gameweek_points(history: EntryFullHistory) -> list[dict[str, int]]:
    return [
        {"event": row.event, "points": row.points}
        for row in sorted(history.current, key=lambda row: row.event)
    ]


def _read_bootstrap(table: Any) -> Bootstrap | None:
    item = table.get_item(Key=BOOTSTRAP_KEY).get("Item")
    if not item or item.get("schema_version") != SCHEMA_VERSION:
        return None
    bootstrap = Bootstrap.model_validate(item["data"])
    return bootstrap if bootstrap.chips else None


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    team_id = _parse_team_id(event)
    if team_id is None:
        return _response(400, {"error": "invalid team id"})

    table = boto3.resource("dynamodb").Table(os.environ["CACHE_TABLE_NAME"])

    bootstrap = _read_bootstrap(table)
    if bootstrap is None:
        log.warning("No chip windows in the cached bootstrap")
        return _response(503, {"error": "cache not ready"})

    cached = table.get_item(Key=_history_key(team_id)).get("Item")
    if is_fresh(cached):
        history_data, cache, fetched_at = cached["data"], CACHE_HIT, cached.get("fetched_at")
    else:
        try:
            raw = _fetch_history(make_fpl_session(), team_id)
        except EntryNotFound:
            log.info("FPL reports team %s not found", team_id)
            return _response(404, {"error": "team not found", "team_id": team_id})
        except requests.RequestException:
            log_upstream_failure(log, f"history fetch for team {team_id}")
            if not is_servable(cached):
                return _response(502, {"error": "upstream error"})
            history_data, cache, fetched_at = (
                cached["data"], CACHE_STALE, cached.get("fetched_at"),
            )
        else:
            history = EntryFullHistory.model_validate(raw)
            now = time.time()
            _put_history(table, team_id, history, now)
            history_data, cache, fetched_at = history.model_dump(), CACHE_MISS, int(now)

    history = EntryFullHistory.model_validate(history_data)
    return _response(200, {
        "schema_version": SCHEMA_VERSION,
        "team_id": team_id,
        "windows": chip_windows(bootstrap.chips, history.chips),
        "gameweeks": gameweek_deadlines(bootstrap.gameweeks),
        "points": gameweek_points(history),
        "fetched_at": fetched_at,
        "cache": cache,
    })
