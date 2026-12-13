from __future__ import annotations

from compute import (
    DRAW,
    LOSS,
    POINTS_FOR_DRAW,
    POINTS_FOR_WIN,
    WIN,
    last_finished_gameweek,
    league_table,
)
from schemas import Fixture, Team

ARSENAL, VILLA, BRENTFORD = 1, 2, 3
TEAMS = [
    Team(id=ARSENAL, name="Arsenal", short_name="ARS", code=3),
    Team(id=VILLA, name="Aston Villa", short_name="AVL", code=7),
    Team(id=BRENTFORD, name="Brentford", short_name="BRE", code=94),
]


def _fixture(fixture_id: int, home: int, away: int, home_score: int | None,
             away_score: int | None, *, event: int = 1, finished: bool = True,
             finished_provisional: bool | None = None,
             kickoff: str = "2026-08-16T14:00:00Z") -> Fixture:
    return Fixture(id=fixture_id, event=event, kickoff_time=kickoff, team_h=home,
                   team_a=away, team_h_score=home_score, team_a_score=away_score,
                   finished=finished, finished_provisional=finished_provisional)


def _by_code(rows: list[dict]) -> dict[str, dict]:
    return {row["short_name"]: row for row in rows}


def test_win_draw_loss_points_and_goals() -> None:
    rows = _by_code(league_table(TEAMS, [
        _fixture(1, ARSENAL, VILLA, 2, 0),
        _fixture(2, VILLA, BRENTFORD, 1, 1),
    ]))
    assert (rows["ARS"]["won"], rows["ARS"]["points"]) == (1, POINTS_FOR_WIN)
    assert rows["AVL"]["played"] == 2
    assert (rows["AVL"]["drawn"], rows["AVL"]["lost"]) == (1, 1)
    assert rows["AVL"]["points"] == POINTS_FOR_DRAW
    assert (rows["AVL"]["goals_for"], rows["AVL"]["goals_against"]) == (1, 3)
    assert rows["AVL"]["goal_difference"] == -2


def test_unfinished_and_unscored_fixtures_do_not_count() -> None:
    rows = _by_code(league_table(TEAMS, [
        _fixture(1, ARSENAL, VILLA, 1, 0, finished=False),
        _fixture(2, ARSENAL, BRENTFORD, None, None),
    ]))
    assert all(row["played"] == 0 for row in rows.values())


def test_order_is_points_then_goal_difference_then_goals_scored() -> None:
    rows = league_table(TEAMS, [
        _fixture(1, ARSENAL, BRENTFORD, 1, 0),
        _fixture(2, VILLA, BRENTFORD, 3, 2),
    ])
    # ARS and AVL both on 3 points and +1; AVL has scored more.
    assert [row["short_name"] for row in rows] == ["AVL", "ARS", "BRE"]
    assert [row["position"] for row in rows] == [1, 2, 3]


def test_results_are_oldest_first_by_kickoff() -> None:
    rows = _by_code(league_table(TEAMS, [
        _fixture(2, VILLA, ARSENAL, 1, 1, kickoff="2026-08-23T14:00:00Z"),
        _fixture(1, ARSENAL, BRENTFORD, 0, 1, kickoff="2026-08-16T14:00:00Z"),
        _fixture(3, ARSENAL, BRENTFORD, 2, 0, kickoff="2026-08-30T14:00:00Z"),
    ]))
    assert rows["ARS"]["results"] == [LOSS, DRAW, WIN]


def test_scores_line_up_with_results_from_each_side() -> None:
    rows = _by_code(league_table(TEAMS, [
        _fixture(2, VILLA, ARSENAL, 1, 3, kickoff="2026-08-23T14:00:00Z"),
        _fixture(1, ARSENAL, BRENTFORD, 0, 1, kickoff="2026-08-16T14:00:00Z"),
    ]))
    assert rows["ARS"]["scores"] == [[0, 1], [3, 1]]
    assert rows["AVL"]["scores"] == [[1, 3]]
    assert rows["BRE"]["scores"] == [[1, 0]]


def test_match_counts_from_the_final_whistle() -> None:
    """FPL sets ``finished`` only once the gameweek's bonus is confirmed;
    the table shouldn't wait for that."""
    rows = _by_code(league_table(TEAMS, [
        _fixture(1, ARSENAL, VILLA, 1, 0, finished=False, finished_provisional=True),
        _fixture(2, VILLA, BRENTFORD, 1, 1, finished=False, finished_provisional=False),
    ]))
    assert rows["ARS"]["points"] == POINTS_FOR_WIN
    assert rows["BRE"]["played"] == 0


def test_fixture_with_unknown_club_is_skipped() -> None:
    rows = _by_code(league_table(TEAMS, [_fixture(1, ARSENAL, 99, 1, 0)]))
    assert rows["ARS"]["played"] == 0


def test_last_finished_gameweek() -> None:
    assert last_finished_gameweek([
        _fixture(1, ARSENAL, VILLA, 1, 0, event=3),
        _fixture(2, ARSENAL, VILLA, None, None, event=4, finished=False),
    ]) == 3
    assert last_finished_gameweek([]) is None
