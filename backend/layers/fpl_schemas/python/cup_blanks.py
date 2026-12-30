"""How likely each club is to blank because of a cup, before FPL says so.

Two cup weekends land on a league gameweek: the EFL Cup final and the FA
Cup semi-finals. A league match blanks when either side is playing in the
cup instead, so the rest of each cup is simulated from the ties known now.

The advance odds were fitted on 366 ties from 2021-22 to 2025-26
(``scripts/spikes/cup_blanks.py``).
"""
from __future__ import annotations

import math
import random
from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from cup_ties import TOP_TIER, CupClub, CupTie
from schemas import Fixture, Gameweek

DEFAULT_SIMULATIONS = 5000

# Log-odds of going through, per goal a match of rating difference, plus
# the home side's edge.
RATING_WEIGHT = 0.87
HOME_EDGE = 0.25
# Ratings below the top flight, where 0 is an average Premier League club.
LOWER_TIER_RATINGS = {2: -1.73, 3: -2.10}
LOWEST_RATING = -2.35
# Matches of average results mixed into a club's goal difference, so a few
# early-season games don't decide its rating.
RATING_PRIOR_MATCHES = 6
# Log-odds per goal of first-leg lead. Set by hand: five seasons hold only
# ten two-legged ties. A one-goal lead takes an even tie to about 73%.
FIRST_LEG_GOAL_WEIGHT = 1.0

# A cup weekend takes the gameweek whose matches it falls among, or next to.
CLASH_MARGIN = timedelta(days=1)


@dataclass(frozen=True)
class CupClash:
    """A cup stage that takes its clubs out of a league weekend."""

    cup: str
    stage: str
    article: str
    day: date
    # Clubs playing that weekend: 2 in a final, 4 in the semi-finals.
    clubs_involved: int
    # Every round up to it with its number of ties, earliest first.
    rounds: tuple[tuple[str, int], ...]
    # Midweeks the lost league matches could be replayed in, as one day each.
    # A single one means the pattern is clear enough to call a double.
    replay_days: tuple[date, ...] = ()


def rating_by_club(fixtures: Iterable[Fixture]) -> dict[int, float]:
    """Each club's goal difference per match this season, pulled toward 0."""
    goal_difference: Counter[int] = Counter()
    played: Counter[int] = Counter()
    for fixture in fixtures:
        if not fixture.finished or fixture.team_h_score is None or fixture.team_a_score is None:
            continue
        margin = fixture.team_h_score - fixture.team_a_score
        goal_difference[fixture.team_h] += margin
        goal_difference[fixture.team_a] -= margin
        played.update((fixture.team_h, fixture.team_a))
    return {
        club: goal_difference[club] / (played[club] + RATING_PRIOR_MATCHES) for club in played
    }


def advance_probability(tie: CupTie, ratings: Mapping[CupClub, float]) -> float:
    """The chance ``tie.first`` goes through."""
    if tie.winner is not None:
        return 1.0 if tie.winner == tie.first else 0.0
    log_odds = RATING_WEIGHT * (_rating(tie.first, ratings) - _rating(tie.second, ratings))
    if tie.legs == 1:
        log_odds += HOME_EDGE
    elif 0 < tie.legs_played < tie.legs:
        log_odds += FIRST_LEG_GOAL_WEIGHT * (tie.first_goals - tie.second_goals)
    return 1 / (1 + math.exp(-log_odds))


def latest_drawn_round(
    clash: CupClash, rounds: Mapping[str, list[CupTie]],
) -> list[CupTie] | None:
    """The last round drawn in full. A half-listed one is still waiting on
    results, so the round before it is the one to simulate from."""
    for name, tie_count in reversed(clash.rounds):
        ties = rounds.get(name, [])
        if len(ties) == tie_count:
            return ties
    return None


def simulate_participants(
    ties: list[CupTie],
    clubs_involved: int,
    ratings: Mapping[CupClub, float],
    rng: random.Random,
) -> set[CupClub]:
    """Play the cup on until only the clash weekend's clubs are left. Later
    rounds are drawn at random, as they are in both cups."""
    if len(ties) * 2 == clubs_involved:
        return {club for tie in ties for club in (tie.first, tie.second)}
    while True:
        winners = [
            tie.first if rng.random() < advance_probability(tie, ratings) else tie.second
            for tie in ties
        ]
        if len(winners) <= clubs_involved:
            return set(winners)
        rng.shuffle(winners)
        ties = [CupTie(*pair) for pair in zip(winners[::2], winners[1::2])]


def clashing_gameweek(fixtures: Iterable[Fixture], day: date) -> int | None:
    """The gameweek whose matches the cup weekend lands on, if any."""
    days_by_gameweek: dict[int, list[date]] = {}
    for fixture in fixtures:
        if fixture.event is not None and fixture.kickoff_time:
            kickoff = datetime.fromisoformat(fixture.kickoff_time.replace("Z", "+00:00"))
            days_by_gameweek.setdefault(fixture.event, []).append(kickoff.date())
    return next(
        (
            gameweek for gameweek, days in sorted(days_by_gameweek.items())
            if any(abs(match_day - day) <= CLASH_MARGIN for match_day in days)
        ),
        None,
    )


def gameweek_on(gameweeks: Iterable[Gameweek], day: date) -> int | None:
    """The gameweek a match on ``day`` would count toward: the last one
    whose deadline has passed by then."""
    started = [
        gameweek for gameweek in gameweeks
        if datetime.fromisoformat(gameweek.deadline_time.replace("Z", "+00:00")).date() <= day
    ]
    return max((gameweek.id for gameweek in started), default=None)


def blank_probabilities(
    *,
    fixtures: Iterable[Fixture],
    gameweek: int,
    ties: list[CupTie],
    clubs_involved: int,
    club_ids: Mapping[CupClub, int],
    ratings: Mapping[CupClub, float],
    simulations: int = DEFAULT_SIMULATIONS,
    seed: int = 0,
) -> dict[int, float]:
    """Each club's chance of having every ``gameweek`` match called off.

    Only matches FPL still lists count: once it moves one, that blank is
    announced and no longer a prediction. The fixed seed keeps the numbers
    still from one run to the next when nothing has happened."""
    matches = [(f.team_h, f.team_a) for f in fixtures if f.event == gameweek]
    rng = random.Random(seed)
    blanks: Counter[int] = Counter()
    for _ in range(simulations):
        involved = {
            club_ids[club]
            for club in simulate_participants(ties, clubs_involved, ratings, rng)
            if club in club_ids
        }
        still_on = {
            club for match in matches if not involved.intersection(match) for club in match
        }
        blanks.update({club for match in matches for club in match} - still_on)
    return {club: blanks[club] / simulations for match in matches for club in match}


def _rating(club: CupClub, ratings: Mapping[CupClub, float]) -> float:
    if club.tier == TOP_TIER:
        return ratings.get(club, 0.0)
    return LOWER_TIER_RATINGS.get(club.tier, LOWEST_RATING)
