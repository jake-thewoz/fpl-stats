"""How a player's minutes drift over the weeks ahead (#308).

xP gives every week in the horizon the same chance of playing. In fact
a regular's minutes share falls week by week (injuries, suspensions,
rotation) and a player barely playing now tends to come back. The
multiplier below is the observed minutes share ``k`` weeks out over the
share now, by play rate now, from the four archive seasons
(``backend/scripts/spikes/availability_weighting.py``). Weighting xP by
it ranked bench boost weeks better in 3 of 3 seasons and triple captain
weeks in 2 of 3; it is used for chip weeks only.

A flagged player already recovers toward his play rate in later weeks
(``xp_v2.availability_curve``), so callers skip the drift for him.
"""
from __future__ import annotations

PLAY_RATE_BINS = 10
# Row: play-rate bin (0.0–0.1 first); column: weeks ahead, 0 to 4.
_DRIFT_BY_BIN: tuple[tuple[float, ...], ...] = (
    (1.00, 1.38, 1.66, 1.88, 2.07),
    (1.00, 1.19, 1.32, 1.46, 1.53),
    (1.00, 1.07, 1.13, 1.16, 1.22),
    (1.00, 1.04, 1.08, 1.07, 1.05),
    (1.00, 1.02, 1.03, 1.04, 1.02),
    (1.00, 0.98, 0.96, 0.95, 0.95),
    (1.00, 0.97, 0.94, 0.91, 0.89),
    (1.00, 0.95, 0.91, 0.90, 0.88),
    (1.00, 0.95, 0.91, 0.88, 0.86),
    (1.00, 0.96, 0.93, 0.91, 0.89),
)


def minutes_drift(play_rate: float, weeks_ahead: int) -> float:
    """Multiplier for xP ``weeks_ahead`` weeks out (0 is the next
    gameweek). Beyond the fitted weeks the last one holds."""
    row = _DRIFT_BY_BIN[min(max(int(play_rate * PLAY_RATE_BINS), 0), PLAY_RATE_BINS - 1)]
    return row[min(max(weeks_ahead, 0), len(row) - 1)]
