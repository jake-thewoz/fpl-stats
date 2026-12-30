"""Goal forecast scoring."""
from __future__ import annotations

import math
import random

import pytest

from goal_forecasts import goal_deviance


def test_deviance_is_lowest_at_the_true_rate():
    assert goal_deviance(2.0, 2) == 0
    assert goal_deviance(1.0, 0) == pytest.approx(2.0)
    rng = random.Random(1)
    goals = [sum(rng.random() < 1.4 / 1000 for _ in range(1000)) for _ in range(400)]
    mean = sum(goals) / len(goals)
    totals = {rate: sum(goal_deviance(rate, g) for g in goals) for rate in (mean / 2, mean, mean * 2)}
    assert min(totals, key=totals.get) == mean and math.isfinite(totals[mean])
