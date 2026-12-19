from __future__ import annotations

import logging
from decimal import Decimal
from unittest.mock import patch

import pytest

import cache_aside
from cache_aside import (
    STALE_GRACE_SECONDS,
    UPSTREAM_FAILURE_MARKER,
    is_fresh,
    is_servable,
    log_upstream_failure,
    physical_ttl,
)
from schemas import SCHEMA_VERSION

NOW = 1_000_000.0


@pytest.fixture(autouse=True)
def frozen_time():
    with patch.object(cache_aside.time, "time", return_value=NOW):
        yield


def _item(expires_at=Decimal(int(NOW) + 60), schema_version=SCHEMA_VERSION):
    return {"schema_version": schema_version, "expires_at": expires_at, "data": {}}


def test_unexpired_item_is_fresh():
    assert is_fresh(_item())


def test_expired_item_is_not_fresh_but_servable():
    item = _item(expires_at=Decimal(int(NOW) - 1))
    assert not is_fresh(item)
    assert is_servable(item)


@pytest.mark.parametrize("item", [
    None,
    {},
    _item(schema_version=SCHEMA_VERSION + 1),
    {"schema_version": SCHEMA_VERSION, "expires_at": Decimal(int(NOW) + 60)},
])
def test_unusable_items_are_neither_fresh_nor_servable(item):
    assert not is_fresh(item)
    assert not is_servable(item)


@pytest.mark.parametrize("expires_at", [None, "soon"])
def test_unreadable_expiry_is_not_fresh(expires_at):
    assert not is_fresh(_item(expires_at=expires_at))


def test_physical_ttl_keeps_a_stale_copy_for_the_grace_period():
    assert physical_ttl(int(NOW)) == int(NOW) + STALE_GRACE_SECONDS


def test_log_upstream_failure_carries_marker_and_traceback(caplog):
    logger = logging.getLogger("test")
    try:
        raise RuntimeError("403 Forbidden")
    except RuntimeError:
        log_upstream_failure(logger, "entry fetch for team 1")

    assert f"{UPSTREAM_FAILURE_MARKER}: entry fetch for team 1" in caplog.text
    assert "403 Forbidden" in caplog.text
