from __future__ import annotations

import pytest

from cup_ties import CupClub, fpl_club_name, parse_rounds

CITY = CupClub("Manchester City", 1)
EVERTON = CupClub("Everton", 1)


def _box(home: str, away: str, score: str = "", penalties: str = "",
         template: str = "Football box") -> str:
    return (f"{{{{{template}\n| date = 12 January 2027\n| score = {score}\n"
            f"|team1={home}\n| goals1 =\n| team2 = {away}\n|penaltyscore={penalties}\n}}}}\n")


CITY_LINK = "[[Manchester City F.C.|Man City]] (1)"
EVERTON_LINK = "'''[[Everton F.C.|Everton]] (1)'''"


def _only_tie(body: str):
    (tie,) = parse_rounds(f"==Semi-finals==\n{body}")["semi-finals"]
    return tie


def test_unplayed_tie_has_no_winner() -> None:
    tie = _only_tie(_box(CITY_LINK, EVERTON_LINK, template="Football box collapsible"))
    assert (tie.first, tie.second, tie.legs, tie.legs_played, tie.winner) == (
        CITY, EVERTON, 1, 0, None)


def test_penalties_settle_a_draw() -> None:
    assert _only_tie(_box(CITY_LINK, EVERTON_LINK, "1–1", "3–4")).winner == EVERTON


def test_two_legs_are_one_tie_decided_on_aggregate() -> None:
    tie = _only_tie(_box(CITY_LINK, EVERTON_LINK, "2–0") + _box(EVERTON_LINK, CITY_LINK, "3–0"))
    assert (tie.legs, tie.first_goals, tie.second_goals, tie.winner) == (2, 2, 3, EVERTON)


def test_after_one_leg_the_tie_is_still_open() -> None:
    tie = _only_tie(_box(CITY_LINK, EVERTON_LINK, "2–0") + _box(EVERTON_LINK, CITY_LINK))
    assert (tie.legs_played, tie.first_goals, tie.winner) == (1, 2, None)


def test_second_leg_penalties_follow_the_club_not_the_side() -> None:
    tie = _only_tie(
        _box(CITY_LINK, EVERTON_LINK, "1–0") + _box(EVERTON_LINK, CITY_LINK, "1–0", "5–4"))
    assert tie.winner == EVERTON


def test_match_waiting_on_a_club_is_left_out() -> None:
    assert parse_rounds("==Final==\n" + _box(CITY_LINK, "Winner of semi-final 2")) == {}


def test_subsections_belong_to_their_round() -> None:
    rounds = parse_rounds("==Third round==\n===Northern section===\n"
                          + _box(CITY_LINK, EVERTON_LINK) + "==References==\n")
    assert list(rounds) == ["third round"]


@pytest.mark.parametrize(
    ("cup_name", "expected"),
    [("Manchester City", "Man City"), ("Brighton & Hove Albion", "Brighton"),
     ("Ipswich Town", "Ipswich Town"), ("Bournemouth", "Bournemouth"),
     ("Leicester City", None), ("Nottingham Forest", None)],
)
def test_fpl_club_name(cup_name: str, expected: str | None) -> None:
    names = {"Man City", "Brighton", "Ipswich Town", "Bournemouth"}
    assert fpl_club_name(cup_name, names) == expected


def test_club_prefix_and_suffix_are_dropped() -> None:
    tie = _only_tie(_box("[[AFC Bournemouth]] (1)", "[[Sunderland A.F.C.|Sunderland]] (1)"))
    assert (tie.first.name, tie.second.name) == ("Bournemouth", "Sunderland")
