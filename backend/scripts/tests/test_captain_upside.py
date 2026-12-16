"""Haul probability worked out by hand."""
from __future__ import annotations

import math

import pytest

from captain_upside import haul_probability
from xp_v2 import DEF, FWD, MID, XpV2Components

ALWAYS_PLAYS = 1.0


def _components(*, p60: float = ALWAYS_PLAYS, goals_xp: float = 0.0, assists_xp: float = 0.0,
                cs_xp: float = 0.0) -> XpV2Components:
    return XpV2Components(
        minutes_prob=p60, p60=p60, appearance_xp=2 * p60, goals_xp=goals_xp,
        assists_xp=assists_xp, cs_xp=cs_xp, concede_xp=0.0, saves_xp=0.0, bonus_xp=0.0,
        defcon_xp=0.0, discipline_xp=0.0, total=0.0,
    )


def test_one_goal_is_enough_when_it_reaches_the_threshold():
    # MID goal = 5 points; 0.5 goals a match: P(at least one) = 1 − e^−0.5.
    components = _components(goals_xp=5 * 0.5)
    assert haul_probability(components, MID, haul_return_points=5) == pytest.approx(
        1 - math.exp(-0.5))


def test_needs_two_goals_when_one_falls_short():
    # FWD goal = 4 points; threshold 8 needs two: 1 − e^−λ(1 + λ).
    rate = 0.6
    components = _components(goals_xp=4 * rate)
    assert haul_probability(components, FWD, haul_return_points=8) == pytest.approx(
        1 - math.exp(-rate) * (1 + rate))


def test_clean_sheet_and_assist_combine():
    # DEF: clean sheet 4 + assist 3 = 7. A clean sheet happens at most
    # once, so threshold 7 needs it plus an assist, or three assists (9).
    cs_chance, assist_rate = 0.4, 0.2
    components = _components(cs_xp=4 * cs_chance, assists_xp=3 * assist_rate)
    with_clean_sheet = cs_chance * (1 - math.exp(-assist_rate))
    three_assists_without = (1 - cs_chance) * (
        1 - math.exp(-assist_rate) * (1 + assist_rate + assist_rate ** 2 / 2))
    assert haul_probability(components, DEF, haul_return_points=7) == pytest.approx(
        with_clean_sheet + three_assists_without)


def test_scales_with_the_chance_of_playing_60():
    full = haul_probability(_components(goals_xp=5 * 0.5), MID, haul_return_points=5)
    half = haul_probability(_components(p60=0.5, goals_xp=5 * 0.5 * 0.5), MID,
                            haul_return_points=5)
    assert half == pytest.approx(0.5 * full)


def test_never_plays_never_hauls():
    assert haul_probability(_components(p60=0.0), MID, haul_return_points=5) == 0.0
