"""GET /league/table.

The Premier League table worked out from the cached fixtures: played,
won, drawn, lost, goals, points and each club's results in order. No
extra ingest: ``fpl#fixtures`` already holds every finished score.

Cache never populated, or schema version drift, returns HTTP 503.
"""
from __future__ import annotations

import json
import logging
import os
from typing import Any

import boto3

from compute import last_finished_gameweek, league_table
from schemas import SCHEMA_VERSION, Bootstrap, Fixture

log = logging.getLogger()
log.setLevel(logging.INFO)

BOOTSTRAP_KEY = {"pk": "fpl#bootstrap", "sk": "latest"}
FIXTURES_KEY = {"pk": "fpl#fixtures", "sk": "latest"}


def _response(status: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(body),
    }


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

    return _response(200, {
        "schema_version": SCHEMA_VERSION,
        "gameweek": last_finished_gameweek(fixtures),
        "teams": league_table(bootstrap.teams, fixtures),
    })
