"""Read API — GET /gameweek/{gw}/live.

Returns per-player points, minutes and match events for a gameweek. FPL's
upstream endpoint (``/event/{gw}/live/``) returns a nested structure per
element with a full per-stat breakdown; we flatten it to the fields My Team
draws (points, minutes, goals, assists, clean sheets, cards, bonus, ...)
so mobile clients don't have to walk the ``stats`` tree. The per-fixture
``explain`` is passed through, trimmed, for the app's points breakdown.

Provisional bonus
-----------------
FPL only adds bonus to ``total_points`` about an hour after full time.
Until then, the official app shows the bonus each player is in line for
from the Bonus Points System. We work that out the same way, from the
per-fixture BPS in ``/fixtures/?event={gw}``: in each started fixture whose
bonus hasn't been confirmed, the top three BPS get 3, 2 and 1, with ties
sharing a rank (two tied for first both get 3, and the next gets 1). A
failed fixtures fetch doesn't fail the request: ``provisional_bonus`` is
then None.

Cache-aside, mirroring /entry/{id}/gameweek/{gw}:

- Cache key: pk=gameweek#{gw}#live, sk=latest
- Logical freshness check via ``expires_at`` on every read. An expired copy
  is served only when FPL fails, marked ``"cache": "stale"``.
- Expiry follows the match window: a short TTL while a match is live,
  the normal TTL otherwise, capped at the next kickoff.
- Physical ``ttl`` attribute for DDB's native TTL feature, a week past
  ``expires_at`` so a stale copy outlives an FPL block (``cache_aside``).
- Schema-version mismatch treated as a miss; we can always recover from FPL.
"""
from __future__ import annotations

import json
import logging
import os
import time
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Iterable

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
from match_window import live_aware_expiry
from schemas import SCHEMA_VERSION, GameweekLive, GameweekLiveElement

log = logging.getLogger()
log.setLevel(logging.INFO)

FPL_BASE_URL = "https://fantasy.premierleague.com/api"
HTTP_TIMEOUT_SECONDS = 10
DEFAULT_TTL_SECONDS = 1800  # 30 min
DEFAULT_LIVE_TTL_SECONDS = 60

# Bonus by BPS rank (competition ranking: ties share the higher rank).
BONUS_BY_RANK = {1: 3, 2: 2, 3: 1}
DEFENSIVE_CONTRIBUTION = "defensive_contribution"

# Counting stats copied straight from FPL's per-player ``stats``.
COUNT_STATS = (
    "goals_scored",
    "assists",
    "clean_sheets",
    "goals_conceded",
    "own_goals",
    "penalties_saved",
    "penalties_missed",
    "yellow_cards",
    "red_cards",
    "saves",
    "bonus",
    "bps",
)


class GameweekLiveNotFound(Exception):
    """FPL returned 404 for this gameweek."""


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


def _parse_gw(event: dict[str, Any]) -> int | None:
    params = event.get("pathParameters") or {}
    raw = params.get("gw")
    if not isinstance(raw, str) or not raw.isdigit():
        return None
    value = int(raw)
    return value if value > 0 else None


def _cache_key(gw: int) -> dict[str, str]:
    return {"pk": f"gameweek#{gw}#live", "sk": "latest"}


def _fetch_live(session: requests.Session, gw: int) -> dict[str, Any]:
    url = f"{FPL_BASE_URL}/event/{gw}/live/"
    response = session.get(url, timeout=HTTP_TIMEOUT_SECONDS)
    if response.status_code == 404:
        raise GameweekLiveNotFound(gw)
    response.raise_for_status()
    return response.json()


def _fetch_fixtures(session: requests.Session, gw: int) -> list[dict[str, Any]]:
    url = f"{FPL_BASE_URL}/fixtures/"
    response = session.get(
        url, params={"event": gw}, timeout=HTTP_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    payload = response.json()
    return payload if isinstance(payload, list) else []


def _int(value: Any) -> int:
    try:
        return int(value or 0)
    except (TypeError, ValueError):
        return 0


def _stat_rows(fixture: dict[str, Any], identifier: str) -> list[dict[str, Any]]:
    """Both sides' rows for one stat in a fixture's ``stats`` list."""
    for stat in fixture.get("stats") or []:
        if stat.get("identifier") == identifier:
            return [*(stat.get("h") or []), *(stat.get("a") or [])]
    return []


def _bonus_from_bps(rows: Iterable[dict[str, Any]]) -> dict[int, int]:
    """Bonus per element from one fixture's BPS rows: competition ranking,
    so tied players share the higher rank and the next rank is skipped."""
    ranked = sorted(
        ((_int(r.get("value")), _int(r.get("element"))) for r in rows),
        reverse=True,
    )
    awarded: dict[int, int] = {}
    previous_bps: int | None = None
    rank = 0
    for position, (bps, element) in enumerate(ranked, start=1):
        if bps != previous_bps:
            rank = position
            previous_bps = bps
        bonus = BONUS_BY_RANK.get(rank)
        if bonus is None:
            break
        awarded[element] = bonus
    return awarded


def provisional_bonus(fixtures: Iterable[dict[str, Any]]) -> dict[int, int]:
    """Bonus each element is in line for but hasn't been given yet, summed
    over a double gameweek's fixtures. Fixtures not started, or whose
    bonus FPL has already confirmed, contribute nothing."""
    totals: dict[int, int] = defaultdict(int)
    for fixture in fixtures:
        if not fixture.get("started"):
            continue
        if _stat_rows(fixture, "bonus"):
            continue  # confirmed: already inside total_points
        for element, bonus in _bonus_from_bps(_stat_rows(fixture, "bps")).items():
            totals[element] += bonus
    return dict(totals)


def _defensive_contribution_points(explain: Iterable[dict[str, Any]]) -> int:
    return sum(
        _int(stat.get("points"))
        for fixture in explain
        for stat in fixture.get("stats") or []
        if stat.get("identifier") == DEFENSIVE_CONTRIBUTION
    )


def _explain(explain: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """FPL's explain with only the fields the app reads, values coerced
    to ints. Fixtures without an id are dropped."""
    out = []
    for fixture in explain:
        fixture_id = fixture.get("fixture")
        if fixture_id is None:
            continue
        out.append({
            "fixture": _int(fixture_id),
            "stats": [
                {
                    "identifier": str(stat.get("identifier")),
                    "value": _int(stat.get("value")),
                    "points": _int(stat.get("points")),
                }
                for stat in fixture.get("stats") or []
                if stat.get("identifier")
            ],
        })
    return out


def _flatten_raw(
    raw: dict[str, Any], bonus: dict[int, int] | None,
) -> GameweekLive:
    """FPL returns ``{elements: [{id, stats: {...}, explain: [...]}]}``.
    We keep the stats My Team shows and the per-fixture explain (for the
    points breakdown), drop the rest, and fold in the provisional bonus
    (None throughout when ``bonus`` is None)."""
    elements = []
    for el in raw.get("elements") or []:
        stats = el.get("stats") or {}
        element_id = el["id"]
        explain = el.get("explain") or []
        elements.append(GameweekLiveElement(
            id=element_id,
            total_points=_int(stats.get("total_points")),
            minutes=_int(stats.get("minutes")),
            **{name: _int(stats.get(name)) for name in COUNT_STATS},
            defensive_contribution_points=_defensive_contribution_points(explain),
            in_dreamteam=bool(stats.get("in_dreamteam")),
            provisional_bonus=None if bonus is None else bonus.get(element_id, 0),
            explain=_explain(explain),
        ))
    return GameweekLive(elements=elements)


def _env_seconds(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None:
        return default
    try:
        value = int(raw)
    except ValueError:
        return default
    return value if value > 0 else default


def _ttl_seconds() -> int:
    return _env_seconds("GAMEWEEK_LIVE_TTL_SECONDS", DEFAULT_TTL_SECONDS)


def _live_ttl_seconds() -> int:
    return _env_seconds("GAMEWEEK_LIVE_LIVE_TTL_SECONDS", DEFAULT_LIVE_TTL_SECONDS)


def _put_cache(
    table: Any, gw: int, live: GameweekLive, now: float, expires_at: int,
) -> None:
    table.put_item(
        Item={
            **_cache_key(gw),
            "schema_version": SCHEMA_VERSION,
            "fetched_at": int(now),
            "expires_at": expires_at,
            "ttl": physical_ttl(expires_at),
            "data": live.model_dump(),
        }
    )


def _build_response_body(
    data: dict[str, Any], gw: int, cache: str, fetched_at: int | None,
) -> dict[str, Any]:
    # Re-validated so rows cached before a field existed gain its default.
    live = GameweekLive.model_validate(
        {"elements": data.get("elements") or []},
    )
    return {
        "schema_version": SCHEMA_VERSION,
        "gameweek": gw,
        "elements": live.model_dump()["elements"],
        "fetched_at": fetched_at,
        "cache": cache,
    }


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    gw = _parse_gw(event)
    if gw is None:
        return _response(400, {"error": "invalid gameweek — must be a positive integer"})

    table_name = os.environ["CACHE_TABLE_NAME"]
    table = boto3.resource("dynamodb").Table(table_name)

    cached = table.get_item(Key=_cache_key(gw)).get("Item")
    if is_fresh(cached):
        return _response(200, _build_response_body(
            cached["data"], gw,
            cache=CACHE_HIT,
            fetched_at=cached.get("fetched_at"),
        ))

    session = make_fpl_session()
    try:
        raw = _fetch_live(session, gw)
    except GameweekLiveNotFound:
        log.info("FPL reports gameweek %s live data not found", gw)
        return _response(404, {"error": "gameweek not found", "gameweek": gw})
    except requests.RequestException:
        log_upstream_failure(log, f"gameweek live fetch for gw {gw}")
        if is_servable(cached):
            return _response(200, _build_response_body(
                cached["data"], gw,
                cache=CACHE_STALE,
                fetched_at=cached.get("fetched_at"),
            ))
        return _response(502, {"error": "upstream error"})

    bonus: dict[int, int] | None
    try:
        bonus = provisional_bonus(_fetch_fixtures(session, gw))
    except requests.RequestException:
        log.warning("FPL fixtures fetch failed for gw %s; no provisional bonus", gw)
        bonus = None

    live = _flatten_raw(raw, bonus)
    now = time.time()
    expires_at = live_aware_expiry(
        table,
        datetime.fromtimestamp(now, tz=timezone.utc),
        _ttl_seconds(),
        _live_ttl_seconds(),
    )
    _put_cache(table, gw, live, now, expires_at)

    return _response(200, _build_response_body(
        live.model_dump(), gw,
        cache=CACHE_MISS,
        fetched_at=int(now),
    ))
