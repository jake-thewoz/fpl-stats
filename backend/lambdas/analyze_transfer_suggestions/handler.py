"""Read API — GET /analytics/squad/{teamId}/transfers.

On-demand FT-aware multi-transfer suggestions for the user's squad.
Returns a ranked list of *bundles* — each is a 1-, 2-, or 3-move
package, scored by net delta-xP across the requested horizon after
subtracting the FT-aware hit cost (4 pts per transfer beyond the user's
free count). A 2-move bundle that requires a hit only beats a 1-move
free bundle if its gross gain outweighs the −4.

Query params:
- ``horizon=N`` — GWs to sum xP over (default 3, clamped to MAX_HORIZON)
- ``positions=2,3`` — restrict to FPL element_type set
- ``max_transfers=N`` — bundle size ceiling (default 2, clamped to
  MAX_BUNDLE_SIZE = 5)
- ``free_transfers=N`` — override the FT count derived from FPL history.
  The app sends it when the user edits their FT count (e.g. after making
  transfers the public history doesn't show yet). The derived count is
  still returned as ``derived_free_transfers``.
- ``keep=101,205`` — squad player ids never to sell. Ids outside the
  squad are ignored.

Inputs (from DDB cache, with cache-aside FPL fetches for per-team data):
- entry#{teamId}                — bank + current_event (cache-aside)
- entry#{teamId}#gw#{event}     — the 15 picks (cache-aside)
- entry#{teamId}#history        — per-GW transfers + chips for FT walk
                                  (cache-aside)
- fpl#bootstrap                 — players, positions, teams, gameweeks
- fpl#fixtures                  — upcoming fixtures + difficulty
- analytics#player_form rows    — form_score per player (xP input)
- analytics#player_xp_v2 rows   — pre-computed horizon xP
- analytics#club_ratings        — fixture difficulty for each position;
                                  FPL's stands in when it's missing

Approximations (documented for the smoke tester so the output isn't
mysterious):
- Buy and sell prices both use ``now_cost``. Real FPL keeps half of any
  appreciation as the sell price; we don't have purchase prices without
  FPL auth, and the delta-xP ranking is robust to small budget noise.
- FT derivation walks the public history endpoint and applies 25/26
  rules (banked cap of 5, Wildcard/Free Hit preserve FTs). Doesn't
  account for transfers made *during* the current GW lead-up that
  haven't landed in history yet — typical staleness is < 30 min via
  the cache TTL.
"""
from __future__ import annotations

import json
import logging
import os
import time
from decimal import Decimal
from typing import Any, TypeVar

import boto3
import requests
from boto3.dynamodb.conditions import Key
from pydantic import BaseModel

from compute import (
    MAX_BUNDLE_SIZE,
    TransferBundle,
    derive_free_transfers,
    suggest_transfer_bundles,
)
from cache_aside import (
    is_fresh,
    is_servable,
    log_upstream_failure,
    physical_ttl,
)
from fixture_outlook import average_difficulty_for, club_codes, read_club_ratings
from fpl_session import make_fpl_session
from schemas import (
    SCHEMA_VERSION,
    Bootstrap,
    Entry,
    EntryFullHistory,
    EntryPicks,
    Fixture,
    utc_now,
)
from team_ratings import TeamRatings
from v2_horizon import read_v2_horizon_xps
from xp_compute import upcoming_gameweek_ids

log = logging.getLogger()
log.setLevel(logging.INFO)

FPL_BASE_URL = "https://fantasy.premierleague.com/api"
HTTP_TIMEOUT_SECONDS = 10
ENTRY_TTL_SECONDS = 1800  # 30 min, matches /entry/{teamId}
PICKS_TTL_SECONDS = 1800
HISTORY_TTL_SECONDS = 1800

DEFAULT_HORIZON = 3
MAX_HORIZON = 5
DEFAULT_MAX_TRANSFERS = 2
TOP_N = 10
# Conservative fallback when FT derivation fails (history fetch failed,
# malformed response, etc.). Charging 1 FT means we'll over-charge hits
# in some cases, which is the safer direction — better to under-promise
# and let users execute fewer transfers than to mislead them into hits
# they thought were free.
FALLBACK_FREE_TRANSFERS = 1


ModelT = TypeVar("ModelT", bound=BaseModel)


class EntryNotFound(Exception):
    pass


class PicksNotFound(Exception):
    pass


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


def _parse_horizon(event: dict[str, Any]) -> int:
    params = event.get("queryStringParameters") or {}
    raw = params.get("horizon") if isinstance(params, dict) else None
    if not isinstance(raw, str) or not raw.isdigit():
        return DEFAULT_HORIZON
    value = int(raw)
    if value <= 0:
        return DEFAULT_HORIZON
    return min(value, MAX_HORIZON)


def _parse_max_transfers(event: dict[str, Any]) -> int:
    """``?max_transfers=N`` → bundle size ceiling. Defaults to
    DEFAULT_MAX_TRANSFERS (2). Clamped to MAX_BUNDLE_SIZE (5) to keep
    the combinatorial search inside the Lambda timeout."""
    params = event.get("queryStringParameters") or {}
    raw = params.get("max_transfers") if isinstance(params, dict) else None
    if not isinstance(raw, str) or not raw.isdigit():
        return DEFAULT_MAX_TRANSFERS
    value = int(raw)
    if value <= 0:
        return DEFAULT_MAX_TRANSFERS
    return min(value, MAX_BUNDLE_SIZE)


def _parse_free_transfers(event: dict[str, Any]) -> int | None:
    """``?free_transfers=N`` → override the FT count derived from FPL
    history. Returns ``None`` when absent so the handler falls back to
    derivation. Negative values are silently dropped (treated as absent)."""
    params = event.get("queryStringParameters") or {}
    raw = params.get("free_transfers") if isinstance(params, dict) else None
    if not isinstance(raw, str) or not raw.isdigit():
        return None
    value = int(raw)
    return value if value >= 0 else None


# FPL element_type values: 1=GKP, 2=DEF, 3=MID, 4=FWD. We don't validate
# membership beyond "positive int" — an unknown value just yields zero
# matches downstream, which is the same effect as filtering nothing.
def _parse_positions(event: dict[str, Any]) -> set[int] | None:
    """Parse ``?positions=2,3,4`` into a set of FPL element_type ints.

    Returns ``None`` to mean "no filter" — which is distinct from an
    empty set (which would mean "filter to nothing, return zero
    suggestions"). An empty/missing query param parses as None so the
    default behaviour is unchanged.
    """
    return _parse_id_set(event, "positions") or None


def _parse_kept_ids(event: dict[str, Any]) -> set[int]:
    """Parse ``?keep=101,205`` into the squad player ids never to sell."""
    return _parse_id_set(event, "keep")


def _parse_id_set(event: dict[str, Any], name: str) -> set[int]:
    """A comma-separated query param as positive ints, skipping anything
    else. Empty when the param is absent."""
    params = event.get("queryStringParameters") or {}
    raw = params.get(name) if isinstance(params, dict) else None
    if not isinstance(raw, str):
        return set()
    tokens = (token.strip() for token in raw.split(","))
    return {int(t) for t in tokens if t.isdigit() and int(t) > 0}


def _fetch_with_cache(
    table: Any,
    session: requests.Session,
    pk: str,
    url: str,
    ttl_seconds: int,
    model: type[ModelT],
    not_found: Exception,
) -> ModelT:
    """Cache-aside fetch of one FPL document. The cached row is shared with
    the matching read route (e.g. ``entry#{id}`` with /entry), so it stores
    the validated model's dump, as that route does. On an FPL failure an
    expired cached copy is returned instead (see ``cache_aside``)."""
    key = {"pk": pk, "sk": "latest"}
    cached = table.get_item(Key=key).get("Item")
    if is_fresh(cached):
        return model.model_validate(cached["data"])

    try:
        response = session.get(url, timeout=HTTP_TIMEOUT_SECONDS)
        if response.status_code == 404:
            raise not_found
        response.raise_for_status()
        document = model.model_validate(response.json())
    except requests.RequestException:
        if not is_servable(cached):
            raise
        log_upstream_failure(log, f"{url}; serving the stale cached copy")
        return model.model_validate(cached["data"])

    now = time.time()
    expires_at = int(now) + ttl_seconds
    table.put_item(
        Item={
            **key,
            "schema_version": SCHEMA_VERSION,
            "fetched_at": int(now),
            "expires_at": expires_at,
            "ttl": physical_ttl(expires_at),
            "data": document.model_dump(),
        }
    )
    return document


def _fetch_entry_with_cache(
    table: Any,
    session: requests.Session,
    team_id: int,
) -> Entry:
    return _fetch_with_cache(
        table, session,
        pk=f"entry#{team_id}",
        url=f"{FPL_BASE_URL}/entry/{team_id}/",
        ttl_seconds=ENTRY_TTL_SECONDS,
        model=Entry,
        not_found=EntryNotFound(team_id),
    )


def _fetch_history_with_cache(
    table: Any,
    session: requests.Session,
    team_id: int,
) -> EntryFullHistory:
    """``/entry/{teamId}/history/``: per-GW transfer counts and chip
    activations for the FT-derivation walk."""
    return _fetch_with_cache(
        table, session,
        pk=f"entry#{team_id}#history",
        url=f"{FPL_BASE_URL}/entry/{team_id}/history/",
        ttl_seconds=HISTORY_TTL_SECONDS,
        model=EntryFullHistory,
        not_found=EntryNotFound(team_id),
    )


def _fetch_picks_with_cache(
    table: Any,
    session: requests.Session,
    team_id: int,
    gw: int,
) -> EntryPicks:
    return _fetch_with_cache(
        table, session,
        pk=f"entry#{team_id}#gw#{gw}",
        url=f"{FPL_BASE_URL}/entry/{team_id}/event/{gw}/picks/",
        ttl_seconds=PICKS_TTL_SECONDS,
        model=EntryPicks,
        not_found=PicksNotFound(team_id, gw),
    )


def _read_player_forms(table: Any) -> dict[int, dict[str, float | None]]:
    """Per-player snapshot of the form analyzer's output, keyed by id.

    Each snapshot carries the fields the suggestions screen surfaces:
    `form_score` (always populated by the analyzer), plus the
    fixture-quality signal, which is ``None`` when the upcoming fixtures
    are missing FPL difficulty values.
    """
    snapshots: dict[int, dict[str, float | None]] = {}
    kwargs: dict[str, Any] = {
        "KeyConditionExpression": Key("pk").eq("analytics#player_form"),
        "ProjectionExpression": "sk, form_score, avg_upcoming_difficulty",
    }
    while True:
        resp = table.query(**kwargs)
        for item in resp.get("Items", []):
            try:
                pid = int(item["sk"])
                snapshots[pid] = {
                    "form_score": float(item["form_score"]),
                    "avg_upcoming_difficulty": _opt_float(
                        item.get("avg_upcoming_difficulty")
                    ),
                }
            except (KeyError, ValueError, TypeError):
                log.warning("Skipping malformed player_form row: %r", item)
        if "LastEvaluatedKey" not in resp:
            break
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]
    return snapshots


def _rate_fixtures(
    snapshots: dict[int, dict[str, float | None]],
    bootstrap: Bootstrap,
    fixtures: list[Fixture],
    gameweeks: list[int],
    ratings: TeamRatings,
) -> None:
    """Replace the form analyzer's FPL average with ours for the player's
    position over the gameweeks being planned."""
    codes = club_codes(bootstrap.teams)
    averages: dict[tuple[int, int], float | None] = {}
    for player in bootstrap.players:
        key = (player.element_type, player.team)
        if key not in averages:
            averages[key] = average_difficulty_for(*key, gameweeks, fixtures, ratings, codes)
        if averages[key] is not None:
            snapshots.setdefault(player.id, {})["avg_upcoming_difficulty"] = averages[key]


def _opt_float(value: Any) -> float | None:
    """DDB-side numeric values arrive as Decimal (or None). Normalise to
    float for the JSON response, preserving null."""
    if value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _enriched_player(
    player_id: int,
    by_id: dict[int, Any],
    horizon_xps: dict[int, float],
    snapshots: dict[int, dict[str, float | None]],
) -> dict[str, Any]:
    p = by_id[player_id]
    snap = snapshots.get(player_id, {})
    avg_diff = snap.get("avg_upcoming_difficulty")
    form = snap.get("form_score")
    return {
        "player_id": player_id,
        "web_name": p.web_name,
        "team_id": p.team,
        "position_id": p.element_type,
        "now_cost": p.now_cost,
        "horizon_xp": round(horizon_xps.get(player_id, 0.0), 4),
        # Fixture-quality signals surfaced for the expand-on-tap card
        # (#97). Both are nullable: a player whose form analyzer
        # row is missing (new arrival, ingest race) gets ``None`` here
        # rather than zeroing out the value, so the UI can render "—"
        # instead of misleading numbers.
        "form_score": None if form is None else round(form, 4),
        "avg_upcoming_difficulty": (
            None if avg_diff is None else round(avg_diff, 4)
        ),
    }


def _bundle_to_dict(
    bundle: TransferBundle,
    by_id: dict[int, Any],
    horizon_xps: dict[int, float],
    snapshots: dict[int, dict[str, float | None]],
) -> dict[str, Any]:
    return {
        "moves": [
            {
                "out": _enriched_player(
                    move.out_player_id, by_id, horizon_xps, snapshots
                ),
                "in": _enriched_player(
                    move.in_player_id, by_id, horizon_xps, snapshots
                ),
                "delta_xp": round(move.delta_xp, 4),
                "cost_change": move.cost_change,
            }
            for move in bundle.moves
        ],
        "num_transfers": bundle.num_transfers,
        "hit_cost": bundle.hit_cost,
        "delta_xp_gross": round(bundle.delta_xp_gross, 4),
        "delta_xp_net": round(bundle.delta_xp_net, 4),
        "total_cost_change": bundle.total_cost_change,
    }


def _empty_response(
    team_id: int,
    *,
    season_over: bool,
    preseason: bool,
    free_transfers: int,
    derived_free_transfers: int,
    max_transfers: int,
    freehit_active: bool = False,
) -> dict[str, Any]:
    return _response(
        200,
        {
            "team_id": team_id,
            "horizon_gws": 0,
            "horizon_gw_ids": [],
            "season_over": season_over,
            "preseason": preseason,
            "free_transfers": free_transfers,
            "derived_free_transfers": derived_free_transfers,
            "max_transfers_considered": max_transfers,
            "freehit_active": freehit_active,
            "bundles": [],
        },
    )


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    team_id = _parse_team_id(event)
    if team_id is None:
        return _response(400, {"error": "invalid team id"})
    horizon = _parse_horizon(event)
    position_filter = _parse_positions(event)
    kept_ids = _parse_kept_ids(event)
    max_transfers = _parse_max_transfers(event)
    free_transfers_override = _parse_free_transfers(event)

    table_name = os.environ["CACHE_TABLE_NAME"]
    table = boto3.resource("dynamodb").Table(table_name)
    session = make_fpl_session()

    try:
        entry = _fetch_entry_with_cache(table, session, team_id)
    except EntryNotFound:
        return _response(
            404, {"error": "entry not found", "team_id": team_id}
        )
    except requests.RequestException:
        log_upstream_failure(log, f"entry fetch for team {team_id}")
        return _response(502, {"error": "upstream error"})

    # FT derivation: walks history applying 25/26 banking rules. Falls
    # back to FALLBACK_FREE_TRANSFERS on history fetch failure (over-
    # charging hits is safer than under-charging — see the constant's
    # comment). Derived even when overridden so the app can show what
    # FPL history says next to the user's edited value.
    try:
        history = _fetch_history_with_cache(table, session, team_id)
        derived_free_transfers = derive_free_transfers(history.current, history.chips)
    except (EntryNotFound, requests.RequestException, Exception):
        log.exception(
            "FT derivation failed for team %s, falling back to %d",
            team_id, FALLBACK_FREE_TRANSFERS,
        )
        derived_free_transfers = FALLBACK_FREE_TRANSFERS
    free_transfers = (
        free_transfers_override
        if free_transfers_override is not None
        else derived_free_transfers
    )

    if entry.current_event is None:
        # Pre-season: user hasn't played a GW yet, so no picks to read.
        return _empty_response(
            team_id, season_over=False, preseason=True,
            free_transfers=free_transfers,
            derived_free_transfers=derived_free_transfers,
            max_transfers=max_transfers,
        )

    try:
        picks = _fetch_picks_with_cache(
            table, session, team_id, entry.current_event
        )
    except PicksNotFound:
        return _response(
            404,
            {
                "error": "picks not found",
                "team_id": team_id,
                "gameweek": entry.current_event,
            },
        )
    except requests.RequestException:
        log.exception(
            "FPL picks fetch failed for team %s gw %s",
            team_id,
            entry.current_event,
        )
        return _response(502, {"error": "upstream error"})

    # Free Hit fallback: when FH is active in the current GW, the picks
    # endpoint returns the temporary FH eleven, not the persistent squad.
    # Transfer suggestions against the FH squad are useless because that
    # squad reverts at the next deadline — the user wants moves for their
    # *real* team. Refetch picks for ``current_event - 1`` and use those
    # as the squad. Mirrors the same fallback in fetchMyTeam on mobile.
    # Surface ``freehit_active`` so the UI can label the suggestion list.
    freehit_active = picks.active_chip == "freehit"
    if freehit_active and entry.current_event > 1:
        try:
            picks = _fetch_picks_with_cache(
                table, session, team_id, entry.current_event - 1
            )
        except (PicksNotFound, requests.RequestException):
            # Couldn't get the previous-GW picks — degrade silently to
            # the FH temporary squad. Recommendations will be off, but
            # ``freehit_active`` still tells mobile to surface a banner.
            log.warning(
                "Free Hit fallback failed for team %s — using FH squad",
                team_id,
            )

    bootstrap_item = table.get_item(
        Key={"pk": "fpl#bootstrap", "sk": "latest"}
    ).get("Item")
    if not bootstrap_item:
        raise RuntimeError("fpl#bootstrap / latest missing — has ingest run?")
    bootstrap = Bootstrap.model_validate(bootstrap_item["data"])

    fixtures_item = table.get_item(
        Key={"pk": "fpl#fixtures", "sk": "latest"}
    ).get("Item")
    if not fixtures_item:
        raise RuntimeError("fpl#fixtures / latest missing — has ingest run?")
    fixtures = [Fixture.model_validate(f) for f in fixtures_item["data"]]

    horizon_gw_ids = upcoming_gameweek_ids(bootstrap.gameweeks, horizon, utc_now())
    if not horizon_gw_ids:
        # Post-final-deadline: nothing left to score.
        return _empty_response(
            team_id, season_over=True, preseason=False,
            free_transfers=free_transfers,
            derived_free_transfers=derived_free_transfers,
            max_transfers=max_transfers,
            freehit_active=freehit_active,
        )

    # player_form rows drive the per-card UI fields (form_score,
    # avg_upcoming_difficulty). Mobile's
    # expand-on-tap card relies on these even though horizon_xp is now
    # sourced from the v2 analytics rows.
    snapshots = _read_player_forms(table)
    if not snapshots:
        raise RuntimeError(
            "analytics#player_form rows missing — has the form analyzer run?"
        )

    by_id = {p.id: p for p in bootstrap.players}
    horizon_xps = read_v2_horizon_xps(
        table=table, horizon_gw_ids=horizon_gw_ids,
    )
    if not horizon_xps:
        # The v2 writer is upstream of this read. No rows means
        # analyze_player_xp_v2 hasn't run yet (fresh deploy, or its
        # nightly schedule hasn't fired). Fail loud — better than
        # serving zero-ranked suggestions.
        raise RuntimeError(
            "analytics#player_xp_v2 rows missing — has analyze_player_xp_v2 run?"
        )

    ratings = read_club_ratings(table)
    if ratings is not None:
        _rate_fixtures(snapshots, bootstrap, fixtures, horizon_gw_ids, ratings)

    squad_ids = [pick.element for pick in picks.picks]
    squad = [by_id[pid] for pid in squad_ids if pid in by_id]
    if len(squad) != len(squad_ids):
        log.warning(
            "Squad has %d picks, %d resolved from bootstrap — id drift?",
            len(squad_ids),
            len(squad),
        )

    # A position filter keeps every squad player outside it. They stay in
    # the squad because they count toward the 3-per-team rule. Swaps are
    # same-position, so this limits the players bought too.
    if position_filter is not None:
        kept_ids |= {p.id for p in squad if p.element_type not in position_filter}

    bundles = suggest_transfer_bundles(
        squad=squad,
        bank=entry.last_deadline_bank or 0,
        candidate_pool=bootstrap.players,
        horizon_xps=horizon_xps,
        free_transfers=free_transfers,
        max_transfers=max_transfers,
        top_n=TOP_N,
        kept_ids=kept_ids,
    )

    return _response(
        200,
        {
            "team_id": team_id,
            "horizon_gws": len(horizon_gw_ids),
            "horizon_gw_ids": horizon_gw_ids,
            "season_over": False,
            "preseason": False,
            "free_transfers": free_transfers,
            "derived_free_transfers": derived_free_transfers,
            "max_transfers_considered": max_transfers,
            "freehit_active": freehit_active,
            "current_squad_xp": round(
                sum(horizon_xps.get(pid, 0.0) for pid in squad_ids), 4
            ),
            "bundles": [
                _bundle_to_dict(b, by_id, horizon_xps, snapshots)
                for b in bundles
            ],
        },
    )
