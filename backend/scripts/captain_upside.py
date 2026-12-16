"""Captain upside (#281): the chance a player hauls, from the same xP
components the app already computes. Pure.

Given he plays 60+ minutes, goals and assists are independent Poisson
counts and the clean sheet a yes/no event, with means read back from the
expected points of each component (``goals_xp = goal points × p60 ×
goals per match``). A double gameweek is treated as one long match: its
clean-sheet chance is capped at 1, a small undercount. A haul is attacking and clean-sheet points of at least
``haul_return_points``. Appearance points and bonus are left out: every
starter gets the first, and the second mostly follows the returns.
"""
from __future__ import annotations

import math

from xp_v2 import DEFAULT_RULES, ScoringRules, XpV2Components

# Enough events per kind that the tail beyond is negligible for any
# realistic per-match mean (well under 3).
MAX_EVENTS_COUNTED = 8


def _poisson(count: int, mean: float) -> float:
    return math.exp(-mean) * mean ** count / math.factorial(count)


def _events_per_match(expected_points: float, points_per_event: int, p60: float) -> float:
    if expected_points <= 0 or points_per_event <= 0 or p60 <= 0:
        return 0.0
    return expected_points / (points_per_event * p60)


def haul_probability(
    components: XpV2Components,
    position: int,
    haul_return_points: int,
    rules: ScoringRules = DEFAULT_RULES,
) -> float:
    """P(plays 60+ and scores at least ``haul_return_points`` from goals,
    assists and clean sheets)."""
    p60 = components.p60
    goal_points = rules.goal_pts[position]
    clean_sheet_points = rules.clean_sheet_pts[position]
    goal_mean = _events_per_match(components.goals_xp, goal_points, p60)
    assist_mean = _events_per_match(components.assists_xp, rules.assist_pts, p60)
    clean_sheet_chance = min(1.0, _events_per_match(components.cs_xp, clean_sheet_points, p60))

    events = range(MAX_EVENTS_COUNTED + 1)
    goals = [_poisson(count, goal_mean) for count in events]
    assists = [_poisson(count, assist_mean) for count in events]
    clean_sheet = {0: 1 - clean_sheet_chance, 1: clean_sheet_chance}
    chance = sum(
        goals[g] * assists[a] * clean_sheet[c]
        for g in events for a in events for c in clean_sheet
        if goal_points * g + rules.assist_pts * a + clean_sheet_points * c >= haul_return_points
    )
    return p60 * chance
