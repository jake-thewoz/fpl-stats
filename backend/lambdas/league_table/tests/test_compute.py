from __future__ import annotations

from datetime import datetime, timedelta, timezone

from compute import (
    DRAW,
    IN_PLAY_LIMIT,
    LOSS,
    POINTS_FOR_DRAW,
    POINTS_FOR_WIN,
    WIN,
    gameweeks_to_refresh,
    in_play,
    last_finished_gameweek,
    league_table,
    overlay_fixtures,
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
             finished_provisional: bool | None = None, started: bool | None = None,
             kickoff: str = "2026-08-16T14:00:00Z") -> Fixture:
    return Fixture(id=fixture_id, event=event, kickoff_time=kickoff, team_h=home,
                   team_a=away, team_h_score=home_score, team_a_score=away_score,
                   finished=finished, finished_provisional=finished_provisional,
                   started=started)


KICKOFF = "2026-12-20T15:00:00Z"
DURING = datetime(2026, 12, 20, 15, 40, tzinfo=timezone.utc)


def _in_play(fixture_id: int, home: int, away: int, home_score: int | None,
             away_score: int | None, **kwargs) -> Fixture:
    return _fixture(fixture_id, home, away, home_score, away_score, finished=False,
                    finished_provisional=False, started=True, kickoff=KICKOFF, **kwargs)


def _by_code(rows: list[dict]) -> dict[str, dict]:
    return {row["short_name"]: row for row in rows}


def _scores(row: dict) -> list[tuple[int, int]]:
    return [(match["scored"], match["conceded"]) for match in row["matches"]]


def test_matches_carry_opponent_venue_and_xg_from_each_side() -> None:
    rows = _by_code(league_table(
        TEAMS, [_fixture(7, ARSENAL, VILLA, 2, 0)], xg_by_fixture={"7": ["1.84", "0.60"]},
    ))
    assert rows["ARS"]["matches"] == [{
        "opponent": "AVL", "is_home": True, "scored": 2, "conceded": 0,
        "xg": 1.84, "xg_conceded": 0.6,
    }]
    assert rows["AVL"]["matches"] == [{
        "opponent": "ARS", "is_home": False, "scored": 0, "conceded": 2,
        "xg": 0.6, "xg_conceded": 1.84,
    }]


def test_a_match_without_xg_yet_has_null_xg() -> None:
    rows = _by_code(league_table(
        TEAMS, [_fixture(8, ARSENAL, VILLA, 1, 1)], xg_by_fixture={"7": ["1.84", "0.60"]},
    ))
    match = rows["ARS"]["matches"][0]
    assert (match["xg"], match["xg_conceded"]) == (None, None)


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
    assert _scores(rows["ARS"]) == [(0, 1), (3, 1)]
    assert _scores(rows["AVL"]) == [(1, 3)]
    assert _scores(rows["BRE"]) == [(1, 0)]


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


def test_match_in_play_counts_at_its_current_score() -> None:
    rows = _by_code(league_table(TEAMS, [
        _fixture(1, VILLA, BRENTFORD, 1, 0),
        _in_play(2, ARSENAL, VILLA, 2, 1),
    ], DURING))
    assert (rows["ARS"]["played"], rows["ARS"]["won"], rows["ARS"]["points"]) == (
        1, 1, POINTS_FOR_WIN)
    assert (rows["ARS"]["goals_for"], rows["ARS"]["goal_difference"]) == (2, 1)
    assert (rows["AVL"]["played"], rows["AVL"]["lost"], rows["AVL"]["points"]) == (
        2, 1, POINTS_FOR_WIN)
    assert (rows["AVL"]["goals_for"], rows["AVL"]["goals_against"]) == (2, 2)


def test_match_in_play_moves_the_order() -> None:
    rows = league_table(TEAMS, [
        _fixture(1, VILLA, BRENTFORD, 1, 0),
        _in_play(2, ARSENAL, BRENTFORD, 3, 0),
    ], DURING)
    assert [row["short_name"] for row in rows] == ["ARS", "AVL", "BRE"]


def test_live_block_names_opponent_and_score_from_each_side() -> None:
    rows = _by_code(league_table(TEAMS, [_in_play(1, ARSENAL, VILLA, 0, 1)], DURING))
    assert rows["ARS"]["live"] == {
        "opponent_id": VILLA, "opponent_short_name": "AVL", "home": True,
        "scored": 0, "conceded": 1, "result": LOSS,
    }
    assert rows["AVL"]["live"] == {
        "opponent_id": ARSENAL, "opponent_short_name": "ARS", "home": False,
        "scored": 1, "conceded": 0, "result": WIN,
    }
    assert rows["BRE"]["live"] is None


def test_match_in_play_stays_out_of_results_and_scores() -> None:
    """The form strip and Form view read settled matches only."""
    rows = _by_code(league_table(TEAMS, [
        _fixture(1, ARSENAL, BRENTFORD, 1, 0),
        _in_play(2, ARSENAL, VILLA, 0, 0),
    ], DURING))
    assert rows["ARS"]["results"] == [WIN]
    assert _scores(rows["ARS"]) == [(1, 0)]
    assert rows["ARS"]["played"] == 2


def test_unscored_match_in_play_reads_nil_nil() -> None:
    rows = _by_code(league_table(TEAMS, [_in_play(1, ARSENAL, VILLA, None, None)], DURING))
    assert rows["ARS"]["live"]["result"] == DRAW
    assert rows["ARS"]["points"] == POINTS_FOR_DRAW


def test_without_now_nothing_is_in_play() -> None:
    rows = _by_code(league_table(TEAMS, [_in_play(1, ARSENAL, VILLA, 1, 0)]))
    assert rows["ARS"]["played"] == 0
    assert rows["ARS"]["live"] is None


def test_in_play_needs_started_and_unfinished() -> None:
    assert in_play(_in_play(1, ARSENAL, VILLA, 1, 0), DURING)
    assert not in_play(_fixture(1, ARSENAL, VILLA, None, None, finished=False,
                                started=False, kickoff=KICKOFF), DURING)
    assert not in_play(_fixture(1, ARSENAL, VILLA, 1, 0, finished=False,
                                finished_provisional=True, started=True,
                                kickoff=KICKOFF), DURING)


def test_match_stuck_in_play_drops_out_after_the_limit() -> None:
    fixture = _in_play(1, ARSENAL, VILLA, 1, 0)
    kickoff = datetime(2026, 12, 20, 15, tzinfo=timezone.utc)
    assert in_play(fixture, kickoff + IN_PLAY_LIMIT - timedelta(minutes=1))
    assert not in_play(fixture, kickoff + IN_PLAY_LIMIT)


def test_gameweeks_to_refresh_follow_the_live_window() -> None:
    upcoming = _fixture(1, ARSENAL, VILLA, None, None, event=17, finished=False,
                        started=False, kickoff=KICKOFF)
    kickoff = datetime(2026, 12, 20, 15, tzinfo=timezone.utc)
    assert gameweeks_to_refresh([upcoming], kickoff - timedelta(minutes=1)) == set()
    assert gameweeks_to_refresh([upcoming], kickoff) == {17}
    assert gameweeks_to_refresh([upcoming], kickoff + timedelta(hours=3)) == set()


def test_gameweeks_to_refresh_include_a_match_running_late() -> None:
    late = _in_play(1, ARSENAL, VILLA, 1, 1, event=17)
    later = datetime(2026, 12, 20, 17, 30, tzinfo=timezone.utc)  # past the 2h window
    assert gameweeks_to_refresh([late], later) == {17}


def test_overlay_swaps_matching_fixtures_by_id() -> None:
    cached = [_fixture(1, ARSENAL, VILLA, None, None, finished=False),
              _fixture(2, VILLA, BRENTFORD, 1, 0)]
    fresh = [_in_play(1, ARSENAL, VILLA, 2, 0), _in_play(99, BRENTFORD, ARSENAL, 0, 0)]
    merged = overlay_fixtures(cached, fresh)
    assert [f.id for f in merged] == [1, 2]
    assert merged[0].team_h_score == 2
    assert merged[1] is cached[1]
