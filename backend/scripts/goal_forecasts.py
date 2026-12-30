"""How well a goals forecast did. Pure."""
from __future__ import annotations

import math

MIN_EXPECTED_GOALS = 0.05


def goal_deviance(expected: float, goals: int) -> float:
    """Poisson deviance: how badly ``expected`` predicted ``goals``. Lower
    is better, 0 is perfect."""
    expected = max(expected, MIN_EXPECTED_GOALS)
    log_term = goals * math.log(goals / expected) if goals else 0.0
    return 2 * (log_term - (goals - expected))
