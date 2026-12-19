"""Shared rules for the cache-aside read routes (entry, picks, live points,
leagues): when a cached copy is fresh, when an expired one may still be
served, and how an FPL failure is logged.

Stale beats down
----------------
FPL sometimes blocks requests from AWS for hours (#217). When a fetch
fails and an expired copy of the same schema version is cached, the
route returns that copy, marked ``"cache": "stale"``, instead of a 502.
To keep such a copy around, the physical ``ttl`` that DynamoDB's sweeper
watches is set ``STALE_GRACE_SECONDS`` past the logical ``expires_at``.

Every failed FPL fetch logs ``UPSTREAM_FAILURE_MARKER``. A CloudWatch
metric filter counts those lines, because the handlers catch the error
and the Lambda ``Errors`` metric never sees it.
"""
from __future__ import annotations

import logging
import time
from datetime import timedelta
from typing import Any

from schemas import SCHEMA_VERSION

STALE_GRACE_SECONDS = int(timedelta(days=7).total_seconds())
UPSTREAM_FAILURE_MARKER = "FplUpstreamFailure"
CACHE_HIT = "hit"
CACHE_MISS = "miss"
CACHE_STALE = "stale"


def _expires_at(item: dict[str, Any]) -> float | None:
    # DynamoDB hands back Decimal for numeric attributes.
    try:
        return float(item["expires_at"])
    except (KeyError, TypeError, ValueError):
        return None


def is_servable(item: dict[str, Any] | None) -> bool:
    """A cached copy this code can read, fresh or not."""
    return bool(item) and item.get("schema_version") == SCHEMA_VERSION and "data" in item


def is_fresh(item: dict[str, Any] | None) -> bool:
    if not is_servable(item):
        return False
    expires_at = _expires_at(item)
    return expires_at is not None and time.time() < expires_at


def physical_ttl(expires_at: int) -> int:
    return expires_at + STALE_GRACE_SECONDS


def log_upstream_failure(logger: logging.Logger, description: str) -> None:
    """Log a failed FPL fetch with its traceback. Call from an ``except``."""
    logger.exception("%s: %s", UPSTREAM_FAILURE_MARKER, description)
