"""Turning club ratings into what a fixture means for each position."""
from __future__ import annotations

from unittest.mock import MagicMock

import pytest

from fixture_outlook import (
    ATTACK_CUTOFFS,
    DEFENCE_CUTOFFS,
    _difficulty,
    average_difficulty_for,
    fixture_outlook,
    read_club_ratings,
    write_club_ratings,
)
from schemas import Fixture
from team_ratings import TeamRatings

DEFENDER, FORWARD = 2, 4
AVERAGE, LEAKY, STRONG = 10, 20, 30
CODES = {1: AVERAGE, 2: LEAKY, 3: STRONG}
RATINGS = TeamRatings(
    league_home_goals=1.5,
    league_away_goals=1.5,
    attack={AVERAGE: 1.0, LEAKY: 1.4, STRONG: 1.5},
    defence={AVERAGE: 1.0, LEAKY: 1.4, STRONG: 0.6},
)


def _fixture(fixture_id: int, gameweek: int, home: int, away: int) -> Fixture:
    return Fixture(id=fixture_id, event=gameweek, kickoff_time=None, team_h=home, team_a=away,
                   finished=False, started=False, team_h_difficulty=3, team_a_difficulty=3)


@pytest.mark.parametrize("cutoffs", [ATTACK_CUTOFFS, DEFENCE_CUTOFFS])
def test_difficulty_hits_every_cutoff_and_stays_on_the_scale(cutoffs):
    for goals_vs_usual, value in cutoffs:
        assert _difficulty(goals_vs_usual, cutoffs) == pytest.approx(value)
    assert {_difficulty(0.0, cutoffs), _difficulty(3.0, cutoffs)} == {1.0, 5.0}


def test_a_match_can_suit_attackers_and_not_defenders():
    outlook = fixture_outlook(RATINGS, AVERAGE, LEAKY, at_home=True)
    assert outlook.difficulty_for(FORWARD) == 1
    assert outlook.difficulty_for(DEFENDER) == pytest.approx(5)


def test_difficulty_ignores_how_good_the_club_itself_is():
    average = fixture_outlook(RATINGS, AVERAGE, LEAKY, at_home=True)
    strong = fixture_outlook(RATINGS, STRONG, LEAKY, at_home=True)
    assert strong.attack_difficulty == pytest.approx(average.attack_difficulty)
    assert strong.defence_difficulty == pytest.approx(average.defence_difficulty)
    assert strong.clean_sheet_chance > average.clean_sheet_chance


def test_average_counts_doubles_twice_and_a_blank_as_hardest():
    double = [_fixture(1, 5, 1, 2), _fixture(2, 5, 2, 1)]
    assert average_difficulty_for(FORWARD, 1, [5], double, RATINGS, CODES) == 1
    assert average_difficulty_for(FORWARD, 1, [5, 6], double, RATINGS, CODES) == pytest.approx(7 / 3)


def test_an_unrated_club_leaves_no_average():
    assert average_difficulty_for(
        FORWARD, 1, [5], [_fixture(1, 5, 1, 9)], RATINGS, {**CODES, 9: 99}) is None


def test_ratings_survive_storage():
    table = MagicMock()
    write_club_ratings(table, RATINGS, "2026-12-30T00:00:00+00:00")
    table.get_item.return_value = {"Item": table.put_item.call_args.kwargs["Item"]}
    assert read_club_ratings(table) == RATINGS


def test_no_stored_ratings_reads_as_none():
    table = MagicMock()
    table.get_item.return_value = {}
    assert read_club_ratings(table) is None
