"""Fixture strength for the replay from sources that change during a
season: our own club ratings (``team_ratings``) and FPL's difficulty as
it was shown at the time (#226). Both only know what was known before the
gameweek the prediction is made in.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Sequence

from replay_predictions import (
    FixtureStrength,
    FplDifficultyStrength,
    GoalMultipliers,
)
from schemas import Fixture
from season_data import SeasonData
from team_ratings import (
    DEFAULT_SETTINGS,
    PlayedMatch,
    RatingSettings,
    TeamRatings,
    kickoff_day,
    rate_teams,
)

# day -> {fixture id: (home side's difficulty, away side's)}
DifficultyVersions = dict[date, dict[int, tuple[int, int]]]


def first_day_by_gameweek(fixtures: Sequence[Fixture]) -> dict[int, date]:
    first_day: dict[int, date] = {}
    for fixture in fixtures:
        if fixture.event is not None and fixture.kickoff_time is not None:
            day = kickoff_day(fixture)
            first_day[fixture.event] = min(first_day.get(fixture.event, day), day)
    return first_day


def day_before_which(first_day: dict[int, date], gameweek: int) -> date:
    """The day ``gameweek`` starts: only what happened earlier is known. A
    gameweek without matches uses the last one before it that had some."""
    return first_day[max(gw for gw in first_day if gw <= gameweek)]


@dataclass(frozen=True)
class DatedDifficultyStrength:
    """FPL's 1-5 difficulty from the last copy saved before the gameweek
    (the first copy when none is older)."""

    versions: DifficultyVersions
    first_day: dict[int, date]

    def strength(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                 as_of_gw: int | None = None) -> float:
        cutoff = day_before_which(self.first_day, as_of_gw or fixture.event)
        day = max((d for d in self.versions if d < cutoff), default=min(self.versions))
        home, away = self.versions[day][fixture.id]
        dated = fixture.model_copy(update={"team_h_difficulty": home, "team_a_difficulty": away})
        return FplDifficultyStrength().strength(season, dated, for_home_team)

    def goal_multipliers(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                         as_of_gw: int | None = None) -> GoalMultipliers | None:
        return None


@dataclass(frozen=True)
class RatingsStrength:
    """Expected goals from our club ratings, for every week ahead.

    They drive goals, assists, clean sheets and goals conceded. Saves, bonus
    and defensive contributions keep using ``other_components``.
    ``concede_vs_league`` lets the ratings' view of a club's own defence
    replace the player model's; otherwise only the opponent and venue count.
    """

    played: Sequence[PlayedMatch]
    club_by_team_id: dict[int, str]
    first_day: dict[int, date]
    other_components: FixtureStrength
    concede_vs_league: bool = True
    settings: RatingSettings = DEFAULT_SETTINGS
    _ratings_cache: dict[date, TeamRatings] = field(default_factory=dict, repr=False, compare=False)

    def ratings(self, season: str, as_of_gw: int) -> TeamRatings:
        as_of = day_before_which(self.first_day, as_of_gw)
        if as_of not in self._ratings_cache:
            self._ratings_cache[as_of] = rate_teams(
                self.played, season=season, clubs=self.club_by_team_id.values(),
                as_of=as_of, settings=self.settings,
            )
        return self._ratings_cache[as_of]

    def strength(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                 as_of_gw: int | None = None) -> float:
        return self.other_components.strength(season, fixture, for_home_team, as_of_gw)

    def goal_multipliers(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                         as_of_gw: int | None = None) -> GoalMultipliers | None:
        ratings = self.ratings(season.season, as_of_gw or fixture.event)
        home_goals, away_goals = ratings.expected_goals(
            self.club_by_team_id[fixture.team_h], self.club_by_team_id[fixture.team_a])
        scored, conceded = (home_goals, away_goals) if for_home_team else (away_goals, home_goals)
        club = self.club_by_team_id[fixture.team_h if for_home_team else fixture.team_a]
        league = (ratings.league_home_goals + ratings.league_away_goals) / 2
        own_defence = 1.0 if self.concede_vs_league else ratings.defence[club]
        return GoalMultipliers(
            concede=conceded / (league * own_defence),
            attack=scored / (league * ratings.attack[club]),
            concede_vs_league=self.concede_vs_league,
        )
