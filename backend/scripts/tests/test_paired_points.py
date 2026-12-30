"""Paired comparison of replay points, worked out by hand."""
from __future__ import annotations

import pytest

from paired_points import (
    ALL,
    GAMEWEEKS_IN_A_SEASON,
    WeekKey,
    average_gap,
    compare,
    render_comparison,
)


def _points(value_of, *, strategies=("xp",), starts=(5, 7), weeks=range(5, 25)):
    return {WeekKey(st, season, start, week): value_of(st, season, start, week)
            for st in strategies for season in ("2023-24", "2024-25")
            for start in starts for week in weeks if week >= start}


def test_a_constant_gain_has_no_error():
    base = _points(lambda *key: 50 + key[3])
    gap = compare(base, {key: value + 2 for key, value in base.items()})["xp"]
    assert gap.per_season == pytest.approx(2 * GAMEWEEKS_IN_A_SEASON)
    assert gap.standard_error == pytest.approx(0)


def test_seasons_are_reported_apart():
    base = _points(lambda *_: 50)
    other = _points(lambda _st, season, *_: 51 if season == "2023-24" else 50)
    gap = compare(base, other)["xp"]
    assert gap.by_season == {"2023-24": pytest.approx(38), "2024-25": pytest.approx(0)}


def test_repeating_a_replay_with_more_starts_is_not_extra_evidence():
    def swing(_st, _season, _start, week):
        return 50 + (10 if (week // 5) % 2 else -10)
    weeks = range(10, 30)
    few, many = ((5, 7), (1, 2, 3, 4, 5, 6, 7, 8))
    gaps = [compare(_points(lambda *_: 50, starts=s, weeks=weeks),
                    _points(swing, starts=s, weeks=weeks))["xp"] for s in (few, many)]
    assert gaps[0].standard_error > 0
    assert gaps[0] == gaps[1]


def test_strategies_are_averaged_and_rendered():
    base = _points(lambda *_: 50, strategies=("a", "b"))
    other = _points(lambda st, *_: 53 if st == "a" else 51, strategies=("a", "b"))
    average = average_gap(base, other)
    assert average.per_season == pytest.approx(2 * GAMEWEEKS_IN_A_SEASON)
    report = render_comparison("base", {"other": compare(base, other) | {ALL: average}})
    assert f"| other | {ALL} | +76 ± 0 |" in report
