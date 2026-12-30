"""Attack and defence ratings for every club, from past results only (#226).

Each club gets two multipliers around 1.0: ``attack`` (goals it scores
against an average defence) and ``defence`` (goals it concedes to an
average attack, so *lower is better*). A match's expected goals are then

    home side: league home goals × home attack × away defence
    away side: league away goals × away attack × home defence

Goals here are a blend of expected goals (xG) and real goals, or real
goals alone for a match with no xG. Recent matches count more, earlier
seasons count less, and every club is pulled toward a starting point:
average, or weaker for a club that wasn't in the league last season.

Pure: matches in, ratings out. ``rate_teams`` ignores every match on or
after ``as_of``, so a past gameweek can be rated as it stood at the time.
"""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Iterable

from schemas import Fixture
from season_data import SeasonData

DAYS_BETWEEN_SEASONS = 90
# Matches weighing less than this can't move a rating, so they are skipped.
MIN_MATCH_WEIGHT = 0.01
# Attack and defence depend on each other, so they are solved in turns.
# Eight rounds are within 0.001 goals of forty.
SOLVER_ROUNDS = 8
# The archive writes 0 for every player when it has no xG for a match.
MIN_MATCH_XG = 0.05
MIN_EXPECTED_GOALS = 0.05


@dataclass(frozen=True)
class PlayedMatch:
    """A finished match. Clubs are names: FPL's team ids change every season."""

    season: str
    day: date
    home: str
    away: str
    home_goals: int
    away_goals: int
    home_xg: float | None = None
    away_xg: float | None = None


@dataclass(frozen=True)
class RatingSettings:
    """Defaults are chosen by ``spikes/team_ratings.py``."""

    xg_share: float = 0.7
    half_life_days: float = 240.0
    # Weight of the starting point, in goals.
    prior_goals: float = 10.0
    # Extra discount per season boundary, on top of the half-life.
    season_carry: float = 0.5
    # What promoted clubs averaged in 2022-23 to 2025-26.
    newcomer_attack: float = 0.72
    newcomer_defence: float = 1.31


DEFAULT_SETTINGS = RatingSettings()


@dataclass(frozen=True)
class TeamRatings:
    league_home_goals: float
    league_away_goals: float
    attack: dict[str, float]
    defence: dict[str, float]

    def expected_goals(self, home: str, away: str) -> tuple[float, float]:
        """(home goals, away goals). Raises ``KeyError`` for an unrated club."""
        return (
            self.league_home_goals * self.attack[home] * self.defence[away],
            self.league_away_goals * self.attack[away] * self.defence[home],
        )


@dataclass(frozen=True)
class _WeightedMatch:
    home: str
    away: str
    home_goals: float
    away_goals: float
    weight: float


def rate_teams(
    matches: Iterable[PlayedMatch],
    *,
    season: str,
    clubs: Iterable[str],
    as_of: date,
    settings: RatingSettings = DEFAULT_SETTINGS,
) -> TeamRatings:
    """Ratings for ``clubs`` (``season``'s teams) from matches before ``as_of``."""
    earlier = [match for match in matches if match.day < as_of]
    weighted = _weighted_matches(earlier, season, as_of, settings)
    total_weight = sum(match.weight for match in weighted)
    if not total_weight:
        raise ValueError(f"No matches before {as_of} to rate teams from")
    league_home = sum(m.home_goals * m.weight for m in weighted) / total_weight
    league_away = sum(m.away_goals * m.weight for m in weighted) / total_weight

    clubs = set(clubs)
    newcomers = _newcomers(clubs, earlier, season)
    rated = clubs | {club for match in weighted for club in (match.home, match.away)}
    start_attack = {c: settings.newcomer_attack if c in newcomers else 1.0 for c in rated}
    start_defence = {c: settings.newcomer_defence if c in newcomers else 1.0 for c in rated}

    attack, defence = dict(start_attack), dict(start_defence)
    for _ in range(SOLVER_ROUNDS):
        scored: dict[str, float] = defaultdict(float)
        expected: dict[str, float] = defaultdict(float)
        for m in weighted:
            scored[m.home] += m.weight * m.home_goals
            expected[m.home] += m.weight * league_home * defence[m.away]
            scored[m.away] += m.weight * m.away_goals
            expected[m.away] += m.weight * league_away * defence[m.home]
        attack = _shrunk(scored, expected, start_attack, settings.prior_goals)

        conceded: dict[str, float] = defaultdict(float)
        expected = defaultdict(float)
        for m in weighted:
            conceded[m.home] += m.weight * m.away_goals
            expected[m.home] += m.weight * league_away * attack[m.away]
            conceded[m.away] += m.weight * m.home_goals
            expected[m.away] += m.weight * league_home * attack[m.home]
        defence = _shrunk(conceded, expected, start_defence, settings.prior_goals)

    return TeamRatings(
        league_home_goals=league_home,
        league_away_goals=league_away,
        attack={club: attack[club] for club in clubs},
        defence={club: defence[club] for club in clubs},
    )


def _shrunk(actual: dict[str, float], expected: dict[str, float],
            start: dict[str, float], prior_goals: float) -> dict[str, float]:
    return {
        club: (actual.get(club, 0.0) + prior_goals * start[club])
        / (expected.get(club, 0.0) + prior_goals)
        for club in start
    }


def _newcomers(clubs: set[str], matches: list[PlayedMatch], season: str) -> set[str]:
    """Clubs that weren't in the league last season. Nobody, when there are
    no matches from last season to tell."""
    last_season = {
        club for match in matches if _seasons_between(match.season, season) == 1
        for club in (match.home, match.away)
    }
    return clubs - last_season if last_season else set()


def _weighted_matches(matches: list[PlayedMatch], season: str, as_of: date,
                      settings: RatingSettings) -> list[_WeightedMatch]:
    weighted = []
    for match in matches:
        seasons_ago = _seasons_between(match.season, season)
        # The summer break has no football, so it doesn't age a match.
        age_days = (as_of - match.day).days - DAYS_BETWEEN_SEASONS * seasons_ago
        weight = (0.5 ** (max(age_days, 0) / settings.half_life_days)
                  * settings.season_carry ** seasons_ago)
        if weight < MIN_MATCH_WEIGHT:
            continue
        weighted.append(_WeightedMatch(
            match.home, match.away,
            _blend(match.home_goals, match.home_xg, settings.xg_share),
            _blend(match.away_goals, match.away_xg, settings.xg_share),
            weight,
        ))
    return weighted


def _blend(goals: int, xg: float | None, xg_share: float) -> float:
    return goals if xg is None else xg_share * xg + (1 - xg_share) * goals


def _seasons_between(earlier: str, later: str) -> int:
    return int(later.split("-")[0]) - int(earlier.split("-")[0])


def played_matches(
    season: str,
    fixtures: Iterable[Fixture],
    club_by_team_id: dict[int, str],
    xg_by_fixture: dict[int, tuple[float, float]] | None = None,
) -> list[PlayedMatch]:
    """The finished matches among ``fixtures``, oldest first."""
    matches = []
    for fixture in fixtures:
        if (fixture.team_h_score is None or fixture.team_a_score is None
                or fixture.kickoff_time is None):
            continue
        home_xg, away_xg = (xg_by_fixture or {}).get(fixture.id, (None, None))
        matches.append(PlayedMatch(
            season=season, day=kickoff_day(fixture),
            home=club_by_team_id[fixture.team_h], away=club_by_team_id[fixture.team_a],
            home_goals=fixture.team_h_score, away_goals=fixture.team_a_score,
            home_xg=home_xg, away_xg=away_xg,
        ))
    return sorted(matches, key=lambda match: match.day)


def match_xg(season: SeasonData) -> dict[int, tuple[float, float]]:
    """fixture id -> (home xG, away xG), summed over the players. Matches the
    archive has no xG for are left out."""
    home: dict[int, float] = defaultdict(float)
    away: dict[int, float] = defaultdict(float)
    for row in season.rows:
        side = home if row.was_home else away
        side[row.fixture] += float(row.expected_goals or 0)
    return {
        fixture_id: (home[fixture_id], away[fixture_id])
        for fixture_id in home.keys() | away.keys()
        if home[fixture_id] + away[fixture_id] > MIN_MATCH_XG
    }


def kickoff_day(fixture: Fixture) -> date:
    return date.fromisoformat(fixture.kickoff_time[:len("YYYY-MM-DD")])


def goal_deviance(expected: float, goals: int) -> float:
    """Poisson deviance: how badly ``expected`` predicted ``goals``. Lower
    is better, 0 is perfect."""
    expected = max(expected, MIN_EXPECTED_GOALS)
    log_term = goals * math.log(goals / expected) if goals else 0.0
    return 2 * (log_term - (goals - expected))
