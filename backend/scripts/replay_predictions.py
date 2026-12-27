"""Point-in-time xP for every player: "standing just before gameweek G,
using only what was known then, what would we have predicted for G,
G+1, …?" The engine the season replay runs on.

Nothing from round ``as_of_gw`` or later influences a prediction except
the fixture list, which is public in advance. The feature functions
already ignore rows with ``round >= as_of_gw``; this module keeps
everything else (minutes, club) to earlier rounds too.

Chance of playing is the player's play rate before ``as_of_gw``
(``play_rate_at_gw``: recency-weighted by default, see the window). The archive has no historical injury or
suspension flags, so that is the whole availability signal here: a
player injured last week looks as available as his minutes say.

The horizon goes through ``xp_for_horizon``, the same function the
nightly analyzer uses. With no injury flags, availability starts and
recovers at the play rate, so it stays flat across the horizon, as it
does in production for an unflagged player.

Known limits: a player counts from his first row (registration) and
keeps counting after he leaves the league, damped only by his falling
play rate, because departures are not in the data.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from functools import partial
from typing import Callable, Protocol

from flag_history import FlagState
from schemas import Fixture, PlayerHistoryRow
from season_data import SeasonData
from xp_compute import is_expected_back, minutes_probability_from_flag
from xp_v2 import FixtureContext, V2Coefficients, XpV2Components, xp_for_horizon
from xp_v2_features import (
    FeatureWindow,
    PositionPriors,
    compute_rates_at_gw,
    compute_team_xgc_at_gw,
    merge_team_xgc,
    play_rate_at_gw,
)

NEUTRAL_OPPONENT_STRENGTH = 0.5
# FPL difficulty runs 1 (easiest) to 5 (hardest); mapped linearly onto
# 0..1, the same formula as ``opp_strength_from_difficulty`` in
# lambdas/analyze_player_xp_v2/compute.py.
EASIEST_FPL_DIFFICULTY = 1
FPL_DIFFICULTY_SPAN = 4


@dataclass(frozen=True)
class GoalMultipliers:
    """This match's expected goals for one side, as multiples of a
    baseline: ``attack`` against the side's usual; ``concede`` against
    its usual, or against the league's average when ``concede_vs_league``
    (then it is scaled by the league's average goals-conceded rate over
    the team's own, so the odds' view of the defence replaces ours)."""

    concede: float
    attack: float
    concede_vs_league: bool = False


class FixtureStrength(Protocol):
    def strength(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                 as_of_gw: int | None = None) -> float:
        """Opponent strength in 0..1 from the given side's point of view,
        standing just before ``as_of_gw`` (None: no time limit)."""
        ...

    def goal_multipliers(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                         as_of_gw: int | None = None) -> GoalMultipliers | None:
        """Per-match goal multipliers for xP, or None to use the strength alone."""
        ...


@dataclass(frozen=True)
class NeutralStrength:
    """Every opponent is mid-table: what the offline scripts used before."""

    def strength(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                 as_of_gw: int | None = None) -> float:
        return NEUTRAL_OPPONENT_STRENGTH

    def goal_multipliers(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                         as_of_gw: int | None = None) -> GoalMultipliers | None:
        return None


@dataclass(frozen=True)
class FplDifficultyStrength:
    """FPL's published 1–5 fixture difficulty, mapped onto 0..1."""

    def strength(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                 as_of_gw: int | None = None) -> float:
        difficulty = fixture.team_h_difficulty if for_home_team else fixture.team_a_difficulty
        if difficulty is None:
            return NEUTRAL_OPPONENT_STRENGTH
        return (difficulty - EASIEST_FPL_DIFFICULTY) / FPL_DIFFICULTY_SPAN

    def goal_multipliers(self, season: SeasonData, fixture: Fixture, for_home_team: bool,
                         as_of_gw: int | None = None) -> GoalMultipliers | None:
        return None


def predict_horizon(
    season: SeasonData,
    as_of_gw: int,
    horizon: int,
    coefs: V2Coefficients,
    priors: PositionPriors,
    window: FeatureWindow,
    fixture_strength: FixtureStrength,
    flag_of: Callable[[int], FlagState] | None = None,
) -> dict[int, dict[int, float]]:
    """player_id -> {gameweek -> predicted points}; see ``predict_components``."""
    return {
        player_id: {gameweek: components.total for gameweek, components in by_gameweek.items()}
        for player_id, by_gameweek in predict_components(
            season, as_of_gw, horizon, coefs, priors, window, fixture_strength, flag_of,
        ).items()
    }


def predict_components(
    season: SeasonData,
    as_of_gw: int,
    horizon: int,
    coefs: V2Coefficients,
    priors: PositionPriors,
    window: FeatureWindow,
    fixture_strength: FixtureStrength,
    flag_of: Callable[[int], FlagState] | None = None,
) -> dict[int, dict[int, XpV2Components]]:
    """player_id -> {gameweek -> xP components}, for as_of_gw .. as_of_gw + horizon - 1.

    ``flag_of`` gives each player's injury flag before ``as_of_gw``'s
    deadline. With it, the first week's chance of playing follows
    production's rule (the flag's chance when set, else the play rate)
    and later weeks recover toward the play rate. Without it, every week
    uses the play rate."""
    target_gameweeks = range(as_of_gw, as_of_gw + horizon)
    rows_by_player: dict[int, list[PlayerHistoryRow]] = defaultdict(list)
    rows_by_team: dict[int, list[PlayerHistoryRow]] = defaultdict(list)
    for row in season.rows:
        rows_by_player[row.element].append(row)
        team_id = season.team_by_player_round.get((row.element, row.round))
        if team_id is not None and row.round < as_of_gw:
            rows_by_team[team_id].append(row)

    fixtures_by_team_gameweek: dict[tuple[int, int], list[Fixture]] = defaultdict(list)
    for fixture in season.fixtures:
        if fixture.event in target_gameweeks:
            fixtures_by_team_gameweek[(fixture.team_h, fixture.event)].append(fixture)
            fixtures_by_team_gameweek[(fixture.team_a, fixture.event)].append(fixture)

    team_xgc_by_team = {
        team_id: compute_team_xgc_at_gw(
            team_history_rows=team_rows, as_of_gw=as_of_gw, priors=priors, window=window,
        )
        for team_id, team_rows in rows_by_team.items()
    }
    league_mean_xgc = (sum(team_xgc_by_team.values()) / len(team_xgc_by_team)
                       if team_xgc_by_team else None)
    predictions: dict[int, dict[int, XpV2Components]] = {}
    for player_id, player_rows in rows_by_player.items():
        position = season.position_by_player.get(player_id)
        if position is None or min(row.round for row in player_rows) > as_of_gw:
            continue
        team_id = _club_before(season, player_rows, as_of_gw)
        if team_id is None:
            continue

        if team_id not in team_xgc_by_team:
            team_xgc_by_team[team_id] = compute_team_xgc_at_gw(
                team_history_rows=rows_by_team[team_id],
                as_of_gw=as_of_gw, priors=priors, window=window,
            )
        league_vs_team_xgc = (league_mean_xgc / team_xgc_by_team[team_id]
                              if league_mean_xgc and team_xgc_by_team[team_id] else 1.0)
        rates = merge_team_xgc(
            compute_rates_at_gw(
                history=player_rows, position=position,
                as_of_gw=as_of_gw, priors=priors, window=window,
            ),
            team_xgc_by_team[team_id],
        )
        play_rate = partial(
            play_rate_at_gw,
            history=player_rows,
            season_minutes=sum(row.minutes for row in player_rows if row.round < as_of_gw),
            as_of_gw=as_of_gw,
            gws_completed=as_of_gw - 1,
            window=window,
        )
        minutes_prob = play_rate()
        fixtures_by_gw = {
            gameweek: [
                _fixture_context(season, fixture, team_id, fixture_strength, as_of_gw,
                                 league_vs_team_xgc)
                for fixture in fixtures_by_team_gameweek[(team_id, gameweek)]
            ]
            for gameweek in target_gameweeks
        }
        base_minutes_prob = minutes_prob
        recovered_minutes_prob = minutes_prob
        if flag_of is not None:
            flag = flag_of(player_id)
            base_minutes_prob = minutes_probability_from_flag(
                status=flag.status, chance_of_playing=flag.chance, season_play_rate=minutes_prob,
            )
            if is_expected_back(flag.chance):
                recovered_minutes_prob = play_rate(is_returning=True)
        components_by_gw = xp_for_horizon(
            position=position, rates=rates, fixtures_by_gw=fixtures_by_gw,
            base_minutes_prob=base_minutes_prob, recovered_minutes_prob=recovered_minutes_prob, coefs=coefs,
        )
        predictions[player_id] = components_by_gw
    return predictions


def _club_before(
    season: SeasonData, player_rows: list[PlayerHistoryRow], as_of_gw: int,
) -> int | None:
    """The player's club in his last round before ``as_of_gw``, else his
    first known club."""
    earlier = [row.round for row in player_rows if row.round < as_of_gw]
    club_round = max(earlier) if earlier else min(row.round for row in player_rows)
    return season.team_by_player_round.get((player_rows[0].element, club_round))


def _fixture_context(
    season: SeasonData, fixture: Fixture, team_id: int, fixture_strength: FixtureStrength,
    as_of_gw: int, league_vs_team_xgc: float,
) -> FixtureContext:
    is_home = fixture.team_h == team_id
    multipliers = fixture_strength.goal_multipliers(season, fixture, for_home_team=is_home,
                                                    as_of_gw=as_of_gw)
    return FixtureContext(
        home=is_home,
        opponent_strength=fixture_strength.strength(season, fixture, for_home_team=is_home,
                                                    as_of_gw=as_of_gw),
        fpl_difficulty=fixture.team_h_difficulty if is_home else fixture.team_a_difficulty,
        concede_multiplier=(
            None if multipliers is None
            else multipliers.concede * league_vs_team_xgc if multipliers.concede_vs_league
            else multipliers.concede
        ),
        attack_multiplier=multipliers.attack if multipliers else None,
    )
