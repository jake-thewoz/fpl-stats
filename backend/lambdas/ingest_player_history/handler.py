"""Per-player history ingestion Lambda.

Iterates the players surfaced by the cached FPL bootstrap and pulls each
one's ``/element-summary/{id}/`` endpoint, which is the only place FPL
exposes per-fixture underlying stats (xG / xA / xGI / xGC / per-component
defcon counts) — the cheaper ``/event/{gw}/live/`` endpoint only ships
points and minutes.

We use the per-fixture rows as the data source for the xP-v2 model.

Output
------
For each player ``id``, writes:

- One DDB row per played fixture at
  ``pk = fpl#player_history#{id}, sk = gw#{round:03d}#fixture#{fixture}``.
- One DDB row per prior season at
  ``pk = fpl#player_history#{id}, sk = season_summary#{season_name}``.

Each run replaces what's stored rather than adding to it: rows FPL no
longer returns for a player are deleted, and so is the whole history of
any id that has left the bootstrap. FPL reassigns player and fixture ids
every season, so without this last season's matches stay attached to
whichever player inherits the id (see ``ddb_prune``).

- One row at ``FIXTURE_XG_KEY``: each finished fixture's xG per side,
  summed from the rows above, for the League tab's Form chart.

Schedule
--------
Runs daily at 02:00 UTC, after the evening's matches have finished and
their stats have settled, and before the analyzers that read these rows.
A weekly run left Sunday and Monday matches out for most of a week.

Resilience
----------
~700 sequential GETs are intentional — FPL's API has no batch endpoint,
and parallelism would risk tripping their rate filter. We sleep briefly
between calls and rely on ``make_fpl_session``'s retry adapter for
transient 429/5xx. Per-player errors are logged and skipped rather than
failing the run; a hard threshold (``MAX_ERROR_FRACTION``) escalates
when a systemic issue is happening.
"""
from __future__ import annotations

import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

import boto3
import requests

from compute import (
    HISTORY_ROW_SK_PREFIX,
    PLAYER_HISTORY_PK_PREFIX,
    fixture_xg,
    history_past_to_ddb_item,
    history_row_to_ddb_item,
    parse_element_summary,
    player_history_pk,
    player_return_rates,
    return_rate_columns,
)
from ddb_prune import prune_partition, sort_keys_by_partition
from fpl_session import make_fpl_session
from schemas import (
    FIXTURE_XG_KEY,
    PLAYER_RETURNS_KEY,
    SCHEMA_VERSION,
    Bootstrap,
    Fixture,
    PlayerHistoryRow,
)

log = logging.getLogger()
log.setLevel(logging.INFO)

FPL_BASE_URL = "https://fantasy.premierleague.com/api"

HTTP_TIMEOUT_SECONDS = 10

# Pause between sequential FPL calls. 50ms × 700 players ≈ 35s of pure
# sleep, well under the Lambda timeout. Polite enough that FPL's rate
# filter has never tripped on a comparable cadence in this codebase.
INTER_CALL_DELAY_SECONDS = 0.05

# If more than this fraction of players fails, raise so the CW alarm
# fires. A handful of bad players (e.g. a transferred-in mid-season
# rookie with a malformed payload) shouldn't kill the whole run.
MAX_ERROR_FRACTION = 0.10


def _fetch_element_summary(session: requests.Session, player_id: int) -> Any:
    url = f"{FPL_BASE_URL}/element-summary/{player_id}/"
    response = session.get(url, timeout=HTTP_TIMEOUT_SECONDS)
    response.raise_for_status()
    return response.json()


def _read_player_ids(table: Any) -> list[int]:
    item = table.get_item(Key={"pk": "fpl#bootstrap", "sk": "latest"}).get("Item")
    if not item:
        raise RuntimeError("fpl#bootstrap / latest missing — has ingest_fpl run?")
    bootstrap = Bootstrap.model_validate(item["data"])
    return [p.id for p in bootstrap.players]


def _read_fixtures_by_id(table: Any) -> dict[int, Fixture]:
    """Fixtures only feed the easy/hard return-rate split and the xG per
    fixture, so a missing item blanks the split and leaves the last xG in
    place rather than failing the history ingest."""
    item = table.get_item(Key={"pk": "fpl#fixtures", "sk": "latest"}).get("Item")
    if not item:
        log.warning("fpl#fixtures / latest missing: easy/hard return rates left blank")
        return {}
    fixtures = [Fixture.model_validate(f) for f in item["data"]]
    return {fixture.id: fixture for fixture in fixtures}


def _stored_history(table: Any, player_id: int) -> list[PlayerHistoryRow]:
    """The match rows an earlier run stored for a player."""
    rows: list[PlayerHistoryRow] = []
    request: dict[str, Any] = {
        "KeyConditionExpression": "pk = :pk AND begins_with(sk, :gameweek)",
        "ExpressionAttributeValues": {
            ":pk": player_history_pk(player_id),
            ":gameweek": HISTORY_ROW_SK_PREFIX,
        },
    }
    while True:
        page = table.query(**request)
        rows.extend(PlayerHistoryRow.model_validate(item["data"])
                    for item in page.get("Items", []))
        last_key = page.get("LastEvaluatedKey")
        if not last_key:
            return rows
        request["ExclusiveStartKey"] = last_key


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    table_name = os.environ["CACHE_TABLE_NAME"]
    table = boto3.resource("dynamodb").Table(table_name)
    session = make_fpl_session()

    player_ids = _read_player_ids(table)
    fixtures_by_id = _read_fixtures_by_id(table)
    # Only players fetched this run get rates; one that failed shows blank
    # until the next run rather than a stale figure.
    return_rates_by_player: dict[int, dict[str, int | None]] = {}
    fetched_at = datetime.now(timezone.utc).isoformat()
    stored_sort_keys = sort_keys_by_partition(table, PLAYER_HISTORY_PK_PREFIX)

    counts = {
        "players_attempted": len(player_ids),
        "players_succeeded": 0,
        "history_rows": 0,
        "season_summary_rows": 0,
        "stale_rows_deleted": 0,
        "departed_players_deleted": 0,
        "errors": 0,
    }
    failed_ids: list[int] = []
    history_rows: list[PlayerHistoryRow] = []

    with table.batch_writer() as batch:
        for player_id in player_ids:
            try:
                payload = _fetch_element_summary(session, player_id)
                parsed = parse_element_summary(payload)
                written_sort_keys: set[str] = set()
                for row in parsed.history:
                    item = history_row_to_ddb_item(
                        player_id=player_id,
                        row=row,
                        schema_version=SCHEMA_VERSION,
                        fetched_at=fetched_at,
                    )
                    batch.put_item(Item=item)
                    written_sort_keys.add(item["sk"])
                    counts["history_rows"] += 1
                for past in parsed.history_past:
                    item = history_past_to_ddb_item(
                        player_id=player_id,
                        row=past,
                        schema_version=SCHEMA_VERSION,
                        fetched_at=fetched_at,
                    )
                    batch.put_item(Item=item)
                    written_sort_keys.add(item["sk"])
                    counts["season_summary_rows"] += 1
                # Only reached when the fetch and parse succeeded, so a
                # failed player keeps its previous rows rather than losing them.
                pk = player_history_pk(player_id)
                counts["stale_rows_deleted"] += prune_partition(
                    batch, pk, stored_sort_keys.get(pk, set()), written_sort_keys
                )
                return_rates_by_player[player_id] = player_return_rates(
                    parsed.history, fixtures_by_id
                )
                history_rows.extend(parsed.history)
                counts["players_succeeded"] += 1
            except Exception:
                # Log the offender + continue. Failed_ids is reported in
                # the return so a debugger can re-run a targeted fetch.
                log.exception("Failed to ingest player_id=%s", player_id)
                counts["errors"] += 1
                failed_ids.append(player_id)
            time.sleep(INTER_CALL_DELAY_SECONDS)

        batch.put_item(Item={
            **PLAYER_RETURNS_KEY,
            "schema_version": SCHEMA_VERSION,
            "fetched_at": fetched_at,
            "data": return_rate_columns(return_rates_by_player),
        })

        if fixtures_by_id:
            # A player whose fetch failed still counts through the rows he
            # has stored, so his club's past xG doesn't dip for a day.
            for player_id in failed_ids:
                history_rows.extend(_stored_history(table, player_id))
            batch.put_item(Item={
                **FIXTURE_XG_KEY,
                "schema_version": SCHEMA_VERSION,
                "fetched_at": fetched_at,
                "data": fixture_xg(history_rows, fixtures_by_id),
            })

        # An empty bootstrap would make every stored player look departed.
        if player_ids:
            current_pks = {player_history_pk(player_id) for player_id in player_ids}
            for pk, sort_keys in stored_sort_keys.items():
                if pk not in current_pks:
                    prune_partition(batch, pk, sort_keys, set())
                    counts["departed_players_deleted"] += 1

    error_fraction = (
        counts["errors"] / counts["players_attempted"]
        if counts["players_attempted"]
        else 0.0
    )
    if error_fraction > MAX_ERROR_FRACTION:
        # Exit non-zero so the CW alarm fires. The successful writes from
        # earlier players are kept — partial is better than nothing for
        # downstream analysis, and re-runs are idempotent.
        raise RuntimeError(
            f"Too many ingestion errors: {counts['errors']}/{counts['players_attempted']} "
            f"({error_fraction:.1%}). First failed ids: {failed_ids[:10]}"
        )

    log.info(
        "Player-history ingestion complete: succeeded=%d/%d history_rows=%d "
        "season_rows=%d stale_rows_deleted=%d departed_players_deleted=%d errors=%d",
        counts["players_succeeded"],
        counts["players_attempted"],
        counts["history_rows"],
        counts["season_summary_rows"],
        counts["stale_rows_deleted"],
        counts["departed_players_deleted"],
        counts["errors"],
    )
    return {
        "ok": True,
        "schema_version": SCHEMA_VERSION,
        "fetched_at": fetched_at,
        "counts": counts,
        "failed_ids": failed_ids,
    }
