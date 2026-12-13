"""Pure league-table computation for GET /league/table.

A match counts from the final whistle (``finished_provisional``), not from
``finished``, which FPL only sets once the whole gameweek's bonus points
are confirmed.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from schemas import Fixture, Team

POINTS_FOR_WIN = 3
POINTS_FOR_DRAW = 1
WIN, DRAW, LOSS = "W", "D", "L"


@dataclass
class ClubRecord:
    team: Team
    goals_for: int = 0
    goals_against: int = 0
    results: list[str] = field(default_factory=list)
    scores: list[list[int]] = field(default_factory=list)

    def add(self, scored: int, conceded: int) -> None:
        self.goals_for += scored
        self.goals_against += conceded
        self.results.append(WIN if scored > conceded else LOSS if scored < conceded else DRAW)
        self.scores.append([scored, conceded])

    @property
    def points(self) -> int:
        return (POINTS_FOR_WIN * self.results.count(WIN)
                + POINTS_FOR_DRAW * self.results.count(DRAW))

    @property
    def goal_difference(self) -> int:
        return self.goals_for - self.goals_against


def _counts(fixture: Fixture) -> bool:
    return ((fixture.finished or bool(fixture.finished_provisional))
            and fixture.team_h_score is not None
            and fixture.team_a_score is not None)


def league_table(teams: list[Team], fixtures: list[Fixture]) -> list[dict]:
    """One row per club, in table order: points, then goal difference,
    then goals scored, then name. The Premier League's later tie-breaks
    (head-to-head) only matter at the season's end, so they're left out.

    ``results`` lists every result oldest first, and ``scores`` the matching
    ``[scored, conceded]`` pairs, so the app can show the last five and work
    out form over any window without another endpoint.
    """
    records = {team.id: ClubRecord(team) for team in teams}
    played = sorted(
        (f for f in fixtures if _counts(f)),
        key=lambda f: (f.kickoff_time is None, f.kickoff_time or ""),
    )
    for fixture in played:
        home, away = records.get(fixture.team_h), records.get(fixture.team_a)
        if home is None or away is None:
            continue
        home.add(fixture.team_h_score, fixture.team_a_score)
        away.add(fixture.team_a_score, fixture.team_h_score)

    ordered = sorted(
        records.values(),
        key=lambda r: (-r.points, -r.goal_difference, -r.goals_for, r.team.name),
    )
    return [
        {
            "position": position,
            "id": record.team.id,
            "name": record.team.name,
            "short_name": record.team.short_name,
            "played": len(record.results),
            "won": record.results.count(WIN),
            "drawn": record.results.count(DRAW),
            "lost": record.results.count(LOSS),
            "goals_for": record.goals_for,
            "goals_against": record.goals_against,
            "goal_difference": record.goal_difference,
            "points": record.points,
            "results": record.results,
            "scores": record.scores,
        }
        for position, record in enumerate(ordered, start=1)
    ]


def last_finished_gameweek(fixtures: list[Fixture]) -> int | None:
    """The latest gameweek with at least one finished fixture."""
    events = [f.event for f in fixtures if _counts(f) and f.event is not None]
    return max(events, default=None)
