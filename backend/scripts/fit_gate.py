"""Checks a fit must pass before its weights are written.

Three layers: sanity checks on the weights themselves (no sign flip,
nothing absurd); the validation check, which compares old and new
weights on the current season's last rounds; and the archive replay
check, which predicts every player in every archive gameweek with both
sets of weights, the way the app does, and compares how well each ranks
players.

The validation pairs only hold players who played, with their real
minutes, so they can't see how the weights behave once the chance of
playing is a guess. The replay can. It ranks by Spearman ρ, not MAE:
most players score 0 in a given week, so MAE rewards predicting low
across the board, and that isn't what picking players needs.
"""
from __future__ import annotations

from dataclasses import dataclass

from backtest import spearman_overall as backtest_spearman_overall
from fit import (
    FIT_COMPONENTS,
    POSITION_NAMES,
    FitPair,
    mae_overall,
    mae_per_position,
    spearman_overall,
    spearman_per_position,
)
from replay_accuracy_report import DEFAULT_FIRST_SCORED_GAMEWEEK, SCORED_MODEL, single_gameweek_rows
from replay_predictions import FixtureStrength
from season_data import SeasonData
from xp_v2 import V2Coefficients
from xp_v2_features import FeatureWindow, PositionPriors

MIN_PLAUSIBLE_WEIGHT = 0.05
MAX_PLAUSIBLE_WEIGHT = 5.0

# Largest relative MAE increase allowed for any single position.
MAX_POSITION_MAE_REGRESSION = 0.01
# Largest drop in overall Spearman ρ allowed.
MAX_SPEARMAN_DROP = 0.005
# The new weights fail if they rank players worse in more than this share
# of archive seasons.
MAX_REPLAY_SEASONS_WORSE_SHARE = 0.5


@dataclass(frozen=True)
class SanityCheck:
    label: str
    ok: bool
    detail: str


@dataclass(frozen=True)
class ValidationMetrics:
    mae_overall: float | None
    spearman_overall: float | None
    mae_by_position: dict[int, float]
    spearman_by_position: dict[int, float]


@dataclass(frozen=True)
class ReplaySeasonComparison:
    """Spearman ρ of every player's single-gameweek prediction against
    actual points over one archive season, with old and new weights."""

    season: str
    spearman_before: float
    spearman_after: float

    @property
    def worse(self) -> bool:
        return self.spearman_after < self.spearman_before


@dataclass(frozen=True)
class ShipGate:
    failures: list[str]

    @property
    def ok(self) -> bool:
        return not self.failures


def validation_metrics(pairs: list[FitPair]) -> ValidationMetrics:
    return ValidationMetrics(
        mae_overall=mae_overall(pairs),
        spearman_overall=spearman_overall(pairs),
        mae_by_position=mae_per_position(pairs),
        spearman_by_position=spearman_per_position(pairs),
    )


def replay_season_comparison(
    *,
    season: SeasonData,
    coefs_before: V2Coefficients,
    coefs_after: V2Coefficients,
    priors: PositionPriors,
    window: FeatureWindow,
    fixture_strength: FixtureStrength,
) -> ReplaySeasonComparison:
    def spearman_with(coefs: V2Coefficients) -> float:
        rows = single_gameweek_rows(
            season=season, first_gameweek=DEFAULT_FIRST_SCORED_GAMEWEEK, coefs=coefs,
            priors=priors, window=window, fixture_strength=fixture_strength,
        )
        return backtest_spearman_overall(rows, model=SCORED_MODEL)

    return ReplaySeasonComparison(
        season=season.season,
        spearman_before=spearman_with(coefs_before),
        spearman_after=spearman_with(coefs_after),
    )


def sanity_checks(before: V2Coefficients, after: V2Coefficients) -> list[SanityCheck]:
    sign_flips: list[str] = []
    extreme: list[str] = []
    for component in FIT_COMPONENTS:
        before_weights = getattr(before, f"{component}_w")
        after_weights = getattr(after, f"{component}_w")
        for position, before_weight in before_weights.items():
            after_weight = after_weights[position]
            if before_weight * after_weight < 0:
                sign_flips.append(f"{component}_w[{position}]: {before_weight}→{after_weight}")
            # Already 0 means an ineligible position (e.g. saves_w[DEF]);
            # a weight that only just reached 0 must still be flagged.
            if after_weight == 0 and before_weight == 0:
                continue
            if not MIN_PLAUSIBLE_WEIGHT <= abs(after_weight) <= MAX_PLAUSIBLE_WEIGHT:
                extreme.append(f"{component}_w[{position}]={after_weight:.3f}")
    return [
        SanityCheck("No weight flipped sign", not sign_flips, ", ".join(sign_flips)),
        SanityCheck(
            f"All weights in plausible range "
            f"({MIN_PLAUSIBLE_WEIGHT} ≤ |w| ≤ {MAX_PLAUSIBLE_WEIGHT:g})",
            not extreme,
            ", ".join(extreme),
        ),
    ]


def evaluate_ship_gate(
    *,
    before: ValidationMetrics,
    after: ValidationMetrics,
    checks: list[SanityCheck],
    replay: list[ReplaySeasonComparison],
) -> ShipGate:
    """Every rule the new weights broke, as a sentence. Empty means ship."""
    failures: list[str] = []

    if before.mae_overall is None or after.mae_overall is None:
        failures.append("No validation rows, so the fit cannot be judged.")
        return ShipGate(failures)

    if after.mae_overall >= before.mae_overall:
        failures.append(
            f"Overall MAE did not improve ({before.mae_overall:.3f} → {after.mae_overall:.3f})."
        )

    for position, mae_before in sorted(before.mae_by_position.items()):
        mae_after = after.mae_by_position.get(position)
        if mae_after is None:
            continue
        if mae_after > mae_before * (1 + MAX_POSITION_MAE_REGRESSION):
            failures.append(
                f"{POSITION_NAMES.get(position, position)} MAE worsened by more than "
                f"{MAX_POSITION_MAE_REGRESSION:.0%} ({mae_before:.3f} → {mae_after:.3f})."
            )

    if before.spearman_overall is not None and after.spearman_overall is not None:
        if after.spearman_overall < before.spearman_overall - MAX_SPEARMAN_DROP:
            failures.append(
                f"Overall Spearman ρ dropped by more than {MAX_SPEARMAN_DROP} "
                f"({before.spearman_overall:.3f} → {after.spearman_overall:.3f})."
            )

    worse_seasons = [comparison.season for comparison in replay if comparison.worse]
    if replay and len(worse_seasons) > len(replay) * MAX_REPLAY_SEASONS_WORSE_SHARE:
        failures.append(
            f"Archive replay ranks players worse in {len(worse_seasons)} of {len(replay)} "
            f"seasons ({', '.join(worse_seasons)})."
        )

    for check in checks:
        if not check.ok:
            failures.append(f"Sanity check failed: {check.label} ({check.detail}).")

    return ShipGate(failures)
