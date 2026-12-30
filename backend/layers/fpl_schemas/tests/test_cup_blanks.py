from __future__ import annotations

import random
from datetime import date

import pytest

from cup_blanks import (
    CupClash,
    advance_probability,
    blank_probabilities,
    clashing_gameweek,
    gameweek_on,
    latest_drawn_round,
    rating_by_club,
    simulate_participants,
)
from cup_ties import CupClub, CupTie
from schemas import Fixture, Gameweek

A, B, C, D = (CupClub(name, 1) for name in "ABCD")
IDS = {A: 1, B: 2, C: 3, D: 4}
OUT_OF_CUP, ALSO_OUT = 5, 6


def _fixture(home: int, away: int, *, gw: int | None = 30, day: str = "2027-03-20",
             score: tuple[int, int] | None = None) -> Fixture:
    return Fixture(id=home * 100 + away, event=gw, kickoff_time=f"{day}T15:00:00Z",
                   team_h=home, team_a=away, finished=score is not None,
                   team_h_score=score and score[0], team_a_score=score and score[1])


def _blanks(fixtures: list[Fixture], ties: list[CupTie], clubs_involved: int = 2):
    return blank_probabilities(fixtures=fixtures, gameweek=30, ties=ties,
                               clubs_involved=clubs_involved, club_ids=IDS, ratings={})


def test_known_finalists_and_their_opponents_blank() -> None:
    fixtures = [_fixture(1, OUT_OF_CUP), _fixture(2, 3), _fixture(4, ALSO_OUT)]
    assert _blanks(fixtures, [CupTie(A, B)]) == {
        1: 1.0, OUT_OF_CUP: 1.0, 2: 1.0, 3: 1.0, 4: 0.0, ALSO_OUT: 0.0}


def test_league_match_between_semi_final_opponents_always_goes() -> None:
    """One of the two is sure to reach the final."""
    ties = [CupTie(A, B, legs=2), CupTie(C, D, legs=2)]
    assert _blanks([_fixture(1, 2)], ties) == {1: 1.0, 2: 1.0}


def test_even_semi_final_is_a_coin_flip() -> None:
    ties = [CupTie(A, B, legs=2), CupTie(C, D, legs=2)]
    assert _blanks([_fixture(1, OUT_OF_CUP)], ties)[1] == pytest.approx(0.5, abs=0.03)


def test_second_match_that_week_saves_a_club_from_blanking() -> None:
    fixtures = [_fixture(1, OUT_OF_CUP), _fixture(OUT_OF_CUP, ALSO_OUT)]
    assert _blanks(fixtures, [CupTie(A, B)]) == {1: 1.0, OUT_OF_CUP: 0.0, ALSO_OUT: 0.0}


def test_match_fpl_already_moved_is_not_predicted() -> None:
    assert _blanks([_fixture(1, OUT_OF_CUP, gw=None)], [CupTie(A, B)]) == {}


def test_played_ties_are_not_replayed() -> None:
    ties = [CupTie(A, B, legs_played=1, winner=B), CupTie(C, D, legs_played=1, winner=C)]
    assert simulate_participants(ties, 2, {}, random.Random(0)) == {B, C}


def test_advance_probability_follows_rating_home_and_first_leg() -> None:
    even = CupTie(A, B, legs=2)
    assert advance_probability(even, {}) == 0.5
    assert advance_probability(CupTie(A, B), {}) > 0.5
    assert advance_probability(even, {A: 1.0}) > 0.5
    assert advance_probability(CupTie(A, B, legs=2, legs_played=1, second_goals=2), {}) < 0.2
    assert advance_probability(CupTie(A, CupClub("Lower", 3)), {}) > 0.8


def test_half_drawn_round_falls_back_to_the_one_before() -> None:
    clash = CupClash(cup="", stage="", article="", day=date(2027, 3, 21), clubs_involved=2,
                     rounds=(("quarter-finals", 2), ("semi-finals", 1)))
    quarters = [CupTie(A, B), CupTie(C, D)]
    assert latest_drawn_round(clash, {"quarter-finals": quarters}) == quarters
    assert latest_drawn_round(clash, {"semi-finals": []}) is None


def test_clashing_gameweek_needs_the_same_weekend() -> None:
    fixtures = [_fixture(1, 2), _fixture(3, 4, gw=31, day="2027-04-10")]
    assert clashing_gameweek(fixtures, date(2027, 3, 21)) == 30
    assert clashing_gameweek(fixtures, date(2027, 4, 3)) is None


def test_rating_is_goal_difference_pulled_toward_average() -> None:
    assert rating_by_club([_fixture(1, 2, score=(7, 0)), _fixture(3, 4)]) == {1: 1.0, 2: -1.0}


def test_gameweek_on_runs_to_the_next_deadline() -> None:
    gameweeks = [
        Gameweek(id=gw, name="", deadline_time=f"2027-04-{day}T11:00:00Z",
                 is_current=False, is_next=False, finished=False)
        for gw, day in ((32, 17), (33, 24))
    ]
    assert gameweek_on(gameweeks, date(2027, 4, 21)) == 32
    assert gameweek_on(gameweeks, date(2027, 4, 24)) == 33
    assert gameweek_on(gameweeks, date(2027, 4, 1)) is None
