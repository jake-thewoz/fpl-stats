"""What our club ratings say about an upcoming fixture, from one side.

``analyze_player_xp_v2`` rates the clubs (``team_ratings``) and stores the
result here; the read Lambdas turn it into expected goals and two
difficulties on FPL's familiar 1 (easy) to 5 (hard) scale: one for
attackers, one for defenders and goalkeepers.

A difficulty compares the match with the club's usual one, so it depends
on the opponent and the venue but not on how good the club itself is.
"""
from __future__ import annotations

import logging
import math
from dataclasses import dataclass
from decimal import Decimal
from itertools import pairwise
from typing import Any

from schemas import SCHEMA_VERSION, Fixture, Team
from team_ratings import TeamRatings
from xp_compute import fixtures_in_gw_for_team
from xp_v2 import DEF, GKP

log = logging.getLogger()

CLUB_RATINGS_KEY = {"pk": "analytics#club_ratings", "sk": "latest"}

EASIEST, HARDEST = 1.0, 5.0
# Where one whole difficulty rounds to the next, hardest first for goals
# scored and easiest first for goals conceded, over the club's usual match.
# They split the fixtures of 2022-23 to 2025-26, rated before each gameweek,
# into roughly 10% / 20% / 40% / 20% / 10%.
ATTACK_CUTOFFS = ((0.80, 4.5), (0.90, 3.5), (1.10, 2.5), (1.25, 1.5))
DEFENCE_CUTOFFS = ((0.70, 1.5), (0.85, 2.5), (1.10, 3.5), (1.30, 4.5))


@dataclass(frozen=True)
class FixtureOutlook:
    """One side's view of a fixture."""

    expected_scored: float
    expected_conceded: float
    # Expected goals in this match over what the club usually scores.
    scored_vs_usual: float
    attack_difficulty: float
    defence_difficulty: float

    @property
    def clean_sheet_chance(self) -> float:
        return math.exp(-self.expected_conceded)

    def difficulty_for(self, position_id: int) -> float:
        """Goalkeepers and defenders are after a clean sheet, the rest goals."""
        return self.defence_difficulty if position_id in (GKP, DEF) else self.attack_difficulty


def fixture_outlook(ratings: TeamRatings, club: int, opponent: int, *, at_home: bool) -> FixtureOutlook:
    """Raises ``KeyError`` for an unrated club."""
    home, away = (club, opponent) if at_home else (opponent, club)
    home_goals, away_goals = ratings.expected_goals(home, away)
    scored_vs_usual = ratings.attack_multiplier(club, opponent, at_home=at_home)
    conceded_vs_usual = (
        ratings.concede_multiplier(club, opponent, at_home=at_home) / ratings.defence[club]
    )
    return FixtureOutlook(
        expected_scored=home_goals if at_home else away_goals,
        expected_conceded=away_goals if at_home else home_goals,
        scored_vs_usual=scored_vs_usual,
        attack_difficulty=_difficulty(scored_vs_usual, ATTACK_CUTOFFS),
        defence_difficulty=_difficulty(conceded_vs_usual, DEFENCE_CUTOFFS),
    )


def team_fixture_outlook(
    ratings: TeamRatings, fixture: Fixture, team_id: int, code_by_team_id: dict[int, int],
) -> FixtureOutlook | None:
    """``team_id``'s outlook for ``fixture``, None if either club is unrated."""
    at_home = fixture.team_h == team_id
    opponent_id = fixture.team_a if at_home else fixture.team_h
    club, opponent = code_by_team_id.get(team_id), code_by_team_id.get(opponent_id)
    if club not in ratings.attack or opponent not in ratings.attack:
        return None
    return fixture_outlook(ratings, club, opponent, at_home=at_home)


def average_difficulty_for(
    position_id: int, team_id: int, gameweeks: list[int], fixtures: list[Fixture],
    ratings: TeamRatings, code_by_team_id: dict[int, int],
) -> float | None:
    """Mean difficulty of a player's fixtures over ``gameweeks``. A blank
    gameweek scores nothing, so it counts as the hardest fixture."""
    difficulties = []
    for gameweek in gameweeks:
        team_fixtures = fixtures_in_gw_for_team(fixtures, team_id, gameweek)
        if not team_fixtures:
            difficulties.append(HARDEST)
        for fixture in team_fixtures:
            outlook = team_fixture_outlook(ratings, fixture, team_id, code_by_team_id)
            if outlook is not None:
                difficulties.append(outlook.difficulty_for(position_id))
    return sum(difficulties) / len(difficulties) if difficulties else None


def _difficulty(goals_vs_usual: float, cutoffs: tuple[tuple[float, float], ...]) -> float:
    """Straight lines between the cut-offs, extended past the outer ones."""
    segments = list(pairwise(cutoffs))
    (low, low_value), (high, high_value) = next(
        (segment for segment in segments if goals_vs_usual <= segment[1][0]), segments[-1])
    slope = (high_value - low_value) / (high - low)
    return min(HARDEST, max(EASIEST, low_value + slope * (goals_vs_usual - low)))


def club_codes(teams: list[Team]) -> dict[int, int]:
    return {team.id: team.code for team in teams}


def write_club_ratings(table: Any, ratings: TeamRatings, computed_at: str) -> None:
    table.put_item(Item={
        **CLUB_RATINGS_KEY,
        "schema_version": SCHEMA_VERSION,
        "computed_at": computed_at,
        "league_home_goals": _number(ratings.league_home_goals),
        "league_away_goals": _number(ratings.league_away_goals),
        "attack": {str(club): _number(value) for club, value in ratings.attack.items()},
        "defence": {str(club): _number(value) for club, value in ratings.defence.items()},
    })


def read_club_ratings(table: Any) -> TeamRatings | None:
    """None when they were never written or are from another schema: the
    outlook decorates a response, so its absence mustn't fail one."""
    item = table.get_item(Key=CLUB_RATINGS_KEY).get("Item")
    if not item or item.get("schema_version") != SCHEMA_VERSION:
        log.warning("No usable club ratings, falling back to FPL's difficulty")
        return None
    return TeamRatings(
        league_home_goals=float(item["league_home_goals"]),
        league_away_goals=float(item["league_away_goals"]),
        attack={int(club): float(value) for club, value in item["attack"].items()},
        defence={int(club): float(value) for club, value in item["defence"].items()},
    )


def _number(value: float) -> Decimal:
    return Decimal(str(round(value, 4)))
