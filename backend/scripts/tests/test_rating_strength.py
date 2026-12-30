"""Rating-based and dated fixture strengths, on a tiny made-up league."""
from __future__ import annotations

from datetime import date, timedelta
from itertools import permutations
from types import SimpleNamespace

import pytest

from rating_strength import (
    DatedDifficultyStrength,
    RatingsStrength,
    day_before_which,
    first_day_by_gameweek,
)
from replay_predictions import NEUTRAL_OPPONENT_STRENGTH, NeutralStrength
from schemas import Fixture
from team_ratings import PlayedMatch

SEASON = SimpleNamespace(season="2025-26")
CLUBS = {1: "Strong", 2: "Average", 3: "Weak"}
FIRST_DAY = {1: date(2025, 8, 16), 2: date(2025, 8, 23), 4: date(2025, 9, 13)}


def _fixture(home: int, away: int, gameweek: int = 4) -> Fixture:
    return Fixture(id=1, event=gameweek, team_h=home, team_a=away, finished=False)


def _strength(**overrides) -> RatingsStrength:
    goals = {"Strong": 3, "Average": 1, "Weak": 0}
    played = [PlayedMatch("2025-26", FIRST_DAY[1] + timedelta(days=i), h, a, goals[h], goals[a])
              for i, (h, a) in enumerate(permutations(CLUBS.values(), 2))] * 3
    settings = dict(played=played, club_by_team_id=CLUBS, first_day=FIRST_DAY,
                    other_components=NeutralStrength())
    return RatingsStrength(**(settings | overrides))


def test_first_day_is_the_earliest_kickoff_and_gaps_step_back():
    fixtures = [Fixture(id=i, event=event, team_h=1, team_a=2, finished=False, kickoff_time=kickoff)
                for i, (event, kickoff) in enumerate([
                    (1, "2025-08-17T14:00:00Z"), (1, "2025-08-15T19:00:00Z"),
                    (3, "2025-08-30T14:00:00Z"), (None, None)])]
    first_day = first_day_by_gameweek(fixtures)
    assert first_day == {1: date(2025, 8, 15), 3: date(2025, 8, 30)}
    assert day_before_which(first_day, 2) == date(2025, 8, 15)


@pytest.mark.parametrize("concede_vs_league", [True, False])
def test_a_stronger_opponent_means_more_conceded_and_fewer_scored(concede_vs_league):
    strength = _strength(concede_vs_league=concede_vs_league)
    hard = strength.goal_multipliers(SEASON, _fixture(2, 1), True, 4)
    easy = strength.goal_multipliers(SEASON, _fixture(2, 3), True, 4)
    assert hard.concede > easy.concede
    assert hard.attack < easy.attack
    assert hard.concede_vs_league is concede_vs_league


def test_own_defence_only_counts_against_the_league():
    # Strong and Weak both host Average: same opponent, same venue.
    def concede(team: int, vs_league: bool) -> float:
        return _strength(concede_vs_league=vs_league).goal_multipliers(
            SEASON, _fixture(team, 2), True, 4).concede
    assert concede(1, False) == pytest.approx(concede(3, False))
    assert concede(1, True) < concede(3, True)


def test_ratings_ignore_matches_after_the_prediction_date():
    late = PlayedMatch("2025-26", FIRST_DAY[4], "Weak", "Strong", 9, 0)
    base = _strength()
    with_late = _strength(played=[*base.played, late])
    fixture = _fixture(3, 1)
    assert (with_late.goal_multipliers(SEASON, fixture, True, 4)
            == base.goal_multipliers(SEASON, fixture, True, 4))


def test_other_components_keep_their_own_strength():
    assert _strength().strength(SEASON, _fixture(2, 1), True, 4) == NEUTRAL_OPPONENT_STRENGTH


def test_dated_difficulty_uses_the_last_copy_before_the_gameweek():
    strength = DatedDifficultyStrength(
        versions={date(2025, 8, 20): {1: (1, 5)}, FIRST_DAY[4]: {1: (5, 1)}}, first_day=FIRST_DAY)
    fixture = _fixture(1, 2)
    assert strength.strength(SEASON, fixture, True, 4) == 0.0
    assert strength.strength(SEASON, fixture, False, 4) == 1.0
    # Before any copy exists, the first one stands in.
    assert strength.strength(SEASON, fixture, True, 1) == 0.0
    assert strength.goal_multipliers(SEASON, fixture, True, 4) is None
