"""Club ratings on small made-up leagues where the answer is known."""
from __future__ import annotations

import json
from dataclasses import replace
from datetime import date, timedelta
from itertools import permutations
from types import SimpleNamespace

import pytest

from schemas import Fixture
from team_ratings import (
    DAYS_BETWEEN_SEASONS,
    DEFAULT_SETTINGS,
    PlayedMatch,
    load_past_results,
    match_xg,
    played_matches,
    rate_teams,
    season_name,
)

SEASON, LAST_SEASON = "2025-26", "2024-25"
START = date(2025, 8, 16)
AS_OF = date(2026, 1, 1)
CLUBS = ("Strong", "Average", "Weak")
# No pull toward the starting point and no ageing, so the maths is exact.
EXACT = replace(DEFAULT_SETTINGS, prior_goals=1e-9, half_life_days=1e9, season_carry=1.0)


def _match(home: str, away: str, home_goals: float, away_goals: float, *,
           day: date = START, season: str = SEASON, **xg) -> PlayedMatch:
    return PlayedMatch(season, day, home, away, home_goals, away_goals, **xg)


def _rate(matches, settings=EXACT, clubs=CLUBS, as_of=AS_OF):
    return rate_teams(matches, season=SEASON, clubs=clubs, as_of=as_of, settings=settings)


def test_recovers_the_ratings_that_made_the_scores():
    attack = {"Strong": 1.5, "Average": 1.0, "Weak": 0.6}
    defence = {"Strong": 0.7, "Average": 1.0, "Weak": 1.4}
    matches = [_match(h, a, 1.6 * attack[h] * defence[a], 1.2 * attack[a] * defence[h])
               for h, a in permutations(CLUBS, 2)]
    ratings = _rate(matches)
    for match in matches:
        assert ratings.expected_goals(match.home, match.away) == pytest.approx(
            (match.home_goals, match.away_goals), rel=0.01)


def test_attack_and_defence_are_told_apart():
    # Same goal difference: one club wins 4-3, the other 1-0.
    matches = [_match("Open", "Average", 4, 3), _match("Average", "Open", 3, 4),
               _match("Tight", "Average", 1, 0), _match("Average", "Tight", 0, 1)]
    ratings = _rate(matches, DEFAULT_SETTINGS, ("Open", "Tight", "Average"))
    assert ratings.attack["Open"] > ratings.attack["Tight"]
    assert ratings.defence["Open"] > ratings.defence["Tight"]


def test_matches_on_or_after_the_date_are_ignored():
    before = [_match(h, a, 1, 1) for h, a in permutations(CLUBS, 2)]
    later = [_match("Weak", "Strong", 9, 0, day=AS_OF),
             _match("Weak", "Strong", 9, 0, day=AS_OF + timedelta(days=30))]
    assert _rate(before + later, DEFAULT_SETTINGS) == _rate(before, DEFAULT_SETTINGS)


def test_recent_matches_count_more():
    old, recent = START, AS_OF - timedelta(days=3)
    improving = [_match("Average", "Weak", 0, 0, day=old), _match("Average", "Weak", 4, 0, day=recent)]
    fading = [_match("Average", "Weak", 4, 0, day=old), _match("Average", "Weak", 0, 0, day=recent)]
    assert (_rate(improving, DEFAULT_SETTINGS).expected_goals("Average", "Weak")[0]
            > _rate(fading, DEFAULT_SETTINGS).expected_goals("Average", "Weak")[0])


def test_the_summer_break_does_not_age_a_match():
    settings = replace(DEFAULT_SETTINGS, season_carry=1.0)
    last_day = START - timedelta(days=DAYS_BETWEEN_SEASONS)
    matches = [_match("Average", "Weak", 4, 0, day=last_day, season=LAST_SEASON),
               _match("Average", "Weak", 0, 0, day=START)]
    ratings = _rate(matches, settings, ("Average", "Weak"), as_of=START + timedelta(days=1))
    assert ratings.league_home_goals == pytest.approx(2.0, abs=0.01)


def test_xg_is_blended_with_goals_only_when_there_is_xg():
    settings = replace(EXACT, xg_share=0.7)
    with_xg = _rate([_match("Average", "Weak", 0, 1, home_xg=2.0, away_xg=1.0)], settings)
    assert with_xg.league_home_goals == pytest.approx(1.4)
    without = _rate([_match("Average", "Weak", 3, 1)], settings)
    assert without.league_home_goals == pytest.approx(3.0)


def test_a_promoted_club_starts_weaker():
    last_season = [_match(h, a, 1, 1, day=date(2025, 4, 1), season=LAST_SEASON)
                   for h, a in permutations(("Strong", "Average"), 2)]
    ratings = _rate(last_season, DEFAULT_SETTINGS, ("Strong", "Average", "Promoted"), as_of=START)
    assert ratings.attack["Promoted"] == pytest.approx(DEFAULT_SETTINGS.newcomer_attack)
    assert ratings.defence["Promoted"] == pytest.approx(DEFAULT_SETTINGS.newcomer_defence)
    assert ratings.attack["Average"] == pytest.approx(1.0, abs=0.05)


def test_without_last_season_nobody_counts_as_promoted():
    ratings = _rate([_match("Strong", "Average", 1, 1)], DEFAULT_SETTINGS)
    assert ratings.attack["Weak"] == 1.0


def test_only_this_seasons_clubs_are_returned_and_no_matches_is_an_error():
    relegated = _match("Strong", "Relegated", 2, 0, season=LAST_SEASON, day=date(2025, 4, 1))
    assert set(_rate([relegated], DEFAULT_SETTINGS).attack) == set(CLUBS)
    with pytest.raises(ValueError):
        _rate([])


def test_played_matches_skips_unplayed_fixtures_and_sorts_by_day():
    def fixture(fixture_id, day, score):
        return Fixture(id=fixture_id, team_h=1, team_a=2, finished=score is not None,
                       kickoff_time=f"{day}T15:00:00Z", team_h_score=score, team_a_score=score)
    matches = played_matches(SEASON, [fixture(1, "2025-09-01", 2), fixture(2, "2025-08-20", 0),
                                      fixture(3, "2026-05-01", None)],
                             {1: "A", 2: "B"}, {1: (1.5, 0.5)})
    assert [(m.day.isoformat(), m.home_goals, m.home_xg) for m in matches] == [
        ("2025-08-20", 0, None), ("2025-09-01", 2, 1.5)]


def test_match_xg_sums_each_side_and_drops_matches_without_xg():
    def row(fixture, home, xg):
        return SimpleNamespace(fixture=fixture, was_home=home, expected_goals=xg)
    rows = [row(1, True, 0.5), row(1, True, 0.25), row(1, False, 0.1),
            row(2, True, 0.0), row(2, False, None)]
    assert match_xg(rows) == {1: (0.75, 0.1)}


def test_multipliers_are_expected_goals_over_the_usual():
    matches = [_match(h, a, {"Strong": 3, "Average": 1, "Weak": 0}[h], {"Strong": 2, "Average": 1, "Weak": 0}[a])
               for h, a in permutations(CLUBS, 2)]
    ratings = _rate(matches, DEFAULT_SETTINGS)
    home_goals, away_goals = ratings.expected_goals("Average", "Strong")
    usual = ratings.league_goals * ratings.attack["Average"]
    assert ratings.attack_multiplier("Average", "Strong", at_home=True) == pytest.approx(home_goals / usual)
    assert ratings.concede_multiplier("Average", "Strong", at_home=True) == pytest.approx(
        away_goals / ratings.league_goals)
    assert ratings.concede_multiplier("Strong", "Average", at_home=False) == pytest.approx(
        home_goals / ratings.league_goals)


def test_season_name_comes_from_the_first_kickoff():
    fixtures = [Fixture(id=i, team_h=1, team_a=2, finished=False, kickoff_time=kickoff)
                for i, kickoff in enumerate(["2027-05-30T15:00:00Z", None, "2026-08-21T19:00:00Z"])]
    assert season_name(fixtures) == "2026-27"
    with pytest.raises(ValueError):
        season_name([])


def test_load_past_results_reads_the_exported_shape(tmp_path):
    path = tmp_path / "results.json"
    path.write_text(json.dumps({"matches_by_season": {
        LAST_SEASON: [["2025-05-25", 3, 8, 2, 1, 1.8, 0.9], ["2025-05-25", 8, 3, 0, 0, None, None]]}}))
    first, second = load_past_results(path)
    assert first == PlayedMatch(LAST_SEASON, date(2025, 5, 25), 3, 8, 2, 1, 1.8, 0.9)
    assert second.home_xg is None


def test_bundled_results_are_whole_seasons():
    by_season: dict[str, list[PlayedMatch]] = {}
    for match in load_past_results():
        by_season.setdefault(match.season, []).append(match)
    assert len(by_season) == 2
    for matches in by_season.values():
        assert len(matches) == 380
        assert len({match.home for match in matches}) == 20
        assert all(match.home_xg is not None for match in matches)
