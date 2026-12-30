"""Unit tests for the v2 Lambda's per-fixture helpers."""
from __future__ import annotations

from datetime import date
from types import SimpleNamespace

import pytest

from compute import (
    LeagueRatings,
    build_fixture_context,
    opp_strength_from_difficulty,
    opponent_team_id,
    player_difficulty,
    rate_league,
)
from schemas import Fixture, Team
from team_ratings import PlayedMatch, TeamRatings


# Clubs 1 and 2 (codes 10 and 20). Club 2 scores twice the average, and
# club 1 concedes half of it.
_LEAGUE = LeagueRatings(
    ratings=TeamRatings(league_home_goals=1.6, league_away_goals=1.2,
                        attack={10: 1.0, 20: 2.0}, defence={10: 0.5, 20: 1.0}),
    code_by_team_id={1: 10, 2: 20},
    team_xgc_by_team_id={1: 1.0, 2: 2.0},
)


def _fx(*, team_h=1, team_a=2, team_h_difficulty=3, team_a_difficulty=3) -> Fixture:
    return Fixture(
        id=1, event=33, kickoff_time="2026-04-24T17:30:00Z",
        team_h=team_h, team_a=team_a, finished=False, started=False,
        team_h_difficulty=team_h_difficulty,
        team_a_difficulty=team_a_difficulty,
    )


# ---------------------------------------------------------------------------
# opp_strength_from_difficulty
# ---------------------------------------------------------------------------


def test_opp_strength_difficulty_3_is_neutral() -> None:
    """Mid-tier opponent → 0.5, leaving fixture factors at 1.0."""
    assert opp_strength_from_difficulty(3) == 0.5


@pytest.mark.parametrize("difficulty,expected", [
    (1, 0.0),
    (2, 0.25),
    (3, 0.5),
    (4, 0.75),
    (5, 1.0),
])
def test_opp_strength_full_range(difficulty: int, expected: float) -> None:
    """Linear mapping across the full 1-5 range."""
    assert opp_strength_from_difficulty(difficulty) == pytest.approx(expected)


def test_opp_strength_none_falls_back_to_neutral() -> None:
    """Missing difficulty → 0.5 (same conservative fallback v1 makes)."""
    assert opp_strength_from_difficulty(None) == 0.5


# ---------------------------------------------------------------------------
# player_difficulty
# ---------------------------------------------------------------------------


def test_player_difficulty_home_returns_team_h_difficulty() -> None:
    fx = _fx(team_h=1, team_a=2, team_h_difficulty=2, team_a_difficulty=4)
    assert player_difficulty(fx, team_id=1) == 2


def test_player_difficulty_away_returns_team_a_difficulty() -> None:
    fx = _fx(team_h=1, team_a=2, team_h_difficulty=2, team_a_difficulty=4)
    assert player_difficulty(fx, team_id=2) == 4


def test_player_difficulty_third_team_returns_none() -> None:
    """Defensive — if a stale row has a team_id that's not in this fixture,
    return None rather than a confident wrong answer."""
    fx = _fx(team_h=1, team_a=2)
    assert player_difficulty(fx, team_id=99) is None


# ---------------------------------------------------------------------------
# build_fixture_context
# ---------------------------------------------------------------------------


def test_build_fixture_context_home() -> None:
    fx = _fx(team_h=1, team_a=2, team_h_difficulty=2, team_a_difficulty=4)
    ctx = build_fixture_context(fx, team_id=1, league=_LEAGUE)
    assert ctx.home is True
    assert ctx.fpl_difficulty == 2
    # difficulty 2 → opp_strength 0.25
    assert ctx.opponent_strength == pytest.approx(0.25)


def test_build_fixture_context_away() -> None:
    fx = _fx(team_h=1, team_a=2, team_h_difficulty=2, team_a_difficulty=4)
    ctx = build_fixture_context(fx, team_id=2, league=_LEAGUE)
    assert ctx.home is False
    assert ctx.fpl_difficulty == 4
    # difficulty 4 → opp_strength 0.75
    assert ctx.opponent_strength == pytest.approx(0.75)


def test_build_fixture_context_missing_difficulty_falls_back() -> None:
    """A fixture with no difficulty field → opp_strength 0.5 (neutral)."""
    fx = _fx(team_h_difficulty=None, team_a_difficulty=None)
    ctx = build_fixture_context(fx, team_id=1, league=_LEAGUE)
    assert ctx.opponent_strength == 0.5
    assert ctx.fpl_difficulty is None


# ---------------------------------------------------------------------------
# opponent_team_id
# ---------------------------------------------------------------------------


def test_opponent_team_id_home() -> None:
    fx = _fx(team_h=1, team_a=2)
    assert opponent_team_id(fx, team_id=1) == 2


def test_opponent_team_id_away() -> None:
    fx = _fx(team_h=1, team_a=2)
    assert opponent_team_id(fx, team_id=2) == 1


# ---------------------------------------------------------------------------
# Club ratings
# ---------------------------------------------------------------------------


def test_context_multiplies_to_the_ratings_expected_goals() -> None:
    """team xGC × concede multiplier = the match's expected goals, in xGC
    units: league mean xGC 1.5 over league goals 1.4."""
    context = build_fixture_context(_fx(team_h=1, team_a=2), team_id=1, league=_LEAGUE)
    away_goals = 1.2 * 2.0 * 0.5
    assert 1.0 * context.concede_multiplier == pytest.approx(away_goals * 1.5 / 1.4)
    assert context.attack_multiplier == pytest.approx(1.6 * 1.0 / 1.4)


def test_concede_multiplier_survives_a_team_with_no_xgc() -> None:
    league = LeagueRatings(_LEAGUE.ratings, _LEAGUE.code_by_team_id, {1: 0.0, 2: 0.0})
    assert league.concede_multiplier(1, 2, at_home=True) == pytest.approx(1.2 * 2.0 * 0.5 / 1.4)


def test_rate_league_counts_finished_matches_up_to_today() -> None:
    teams = [Team(id=i, name=n, short_name=n, code=c) for i, n, c in ((1, "A", 10), (2, "B", 20))]
    past = [PlayedMatch("2024-25", date(2025, 5, 1), 10, 20, 1, 1),
            PlayedMatch("2024-25", date(2025, 5, 8), 20, 10, 1, 1)]

    def fixture(**status) -> Fixture:
        return Fixture(id=1, event=1, kickoff_time="2025-08-16T14:00:00Z", team_h=1, team_a=2,
                       team_h_score=5, team_a_score=0, **status)

    def attack(match: Fixture, history=()) -> float:
        return rate_league(teams=teams, fixtures=[match], history_rows=history, past_results=past,
                           today=date(2025, 8, 16)).attack[10]

    unplayed = attack(fixture(finished=False))
    assert attack(fixture(finished=False, finished_provisional=True)) > unplayed
    # Lucky goals: with xG in, the 5-0 counts for less.
    lucky = [SimpleNamespace(fixture=1, was_home=True, expected_goals=1.0)]
    assert unplayed < attack(fixture(finished=True), lucky) < attack(fixture(finished=True))
