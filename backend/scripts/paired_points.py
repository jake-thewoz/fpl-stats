"""Compare two replays' points week by week (``replay_paired.py``). Pure.

Both sources play the same season from the same starting gameweek, so the
difference in one week's points cancels out what that week was like for
everyone. Replays with different starts share matches and drift toward the
same squads, so they are averaged first: they steady the estimate but don't
count as extra evidence. Nor do neighbouring weeks, whose squads are nearly
the same, so the error comes from blocks of weeks.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from statistics import mean, stdev
from typing import NamedTuple

GAMEWEEKS_IN_A_SEASON = 38
WEEKS_PER_BLOCK = 5
ALL = "all strategies"


class WeekKey(NamedTuple):
    strategy: str
    season: str
    start: int
    gameweek: int


@dataclass(frozen=True)
class PointsGap:
    """Points gained per full season over the baseline."""

    per_season: float
    standard_error: float
    by_season: dict[str, float]


def compare(baseline: dict[WeekKey, int], other: dict[WeekKey, int]) -> dict[str, PointsGap]:
    """strategy -> gap, over the weeks both sources played."""
    gaps: dict[tuple[str, str, int], list[int]] = defaultdict(list)
    for key in baseline.keys() & other.keys():
        gaps[(key.strategy, key.season, key.gameweek)].append(other[key] - baseline[key])
    weekly: dict[str, dict[tuple[str, int], float]] = defaultdict(dict)
    for (strategy, season, gameweek), values in gaps.items():
        weekly[strategy][(season, gameweek)] = mean(values)
    return {strategy: _gap(by_week) for strategy, by_week in sorted(weekly.items())}


def average_gap(baseline: dict[WeekKey, int], other: dict[WeekKey, int]) -> PointsGap:
    """The gap with every strategy counted equally."""
    def merged(points: dict[WeekKey, int]) -> dict[WeekKey, float]:
        values = defaultdict(list)
        for key, value in points.items():
            if key in baseline and key in other:
                values[key._replace(strategy=ALL)].append(value)
        return {key: mean(v) for key, v in values.items()}
    return compare(merged(baseline), merged(other))[ALL]


def _gap(by_week: dict[tuple[str, int], float]) -> PointsGap:
    blocks: dict[tuple[str, int], list[float]] = defaultdict(list)
    seasons: dict[str, list[float]] = defaultdict(list)
    for (season, gameweek), value in by_week.items():
        blocks[(season, gameweek // WEEKS_PER_BLOCK)].append(value)
        seasons[season].append(value)
    overall = mean(by_week.values())
    # Each block's pull on the overall mean; blocks may differ in length.
    pulls = [sum(value - overall for value in block) for block in blocks.values()]
    count = len(pulls)
    error = stdev(pulls) * count ** 0.5 / len(by_week) if count > 1 else float("nan")
    return PointsGap(
        per_season=overall * GAMEWEEKS_IN_A_SEASON,
        standard_error=error * GAMEWEEKS_IN_A_SEASON,
        by_season={s: mean(v) * GAMEWEEKS_IN_A_SEASON for s, v in sorted(seasons.items())},
    )


def render_comparison(baseline: str, gaps: dict[str, dict[str, PointsGap]]) -> str:
    seasons = sorted({season for by_strategy in gaps.values()
                      for gap in by_strategy.values() for season in gap.by_season})
    lines = [
        f"Points per {GAMEWEEKS_IN_A_SEASON}-gameweek season compared with `{baseline}` "
        "(± one standard error):",
        "",
        "| source | strategy | gain | " + " | ".join(seasons) + " |",
        "|---|---|---|" + "---|" * len(seasons),
    ]
    for source, by_strategy in gaps.items():
        for strategy, gap in by_strategy.items():
            cells = " | ".join(f"{gap.by_season[s]:+.0f}" if s in gap.by_season else "—" for s in seasons)
            lines.append(f"| {source} | {strategy} | {gap.per_season:+.0f} ± "
                         f"{gap.standard_error:.0f} | {cells} |")
    return "\n".join(lines)
