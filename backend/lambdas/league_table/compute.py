"""Pure league-table computation for GET /league/table.

A match counts from the final whistle (``finished_provisional``), not from
``finished``, which FPL only sets once the whole gameweek's bonus points
are confirmed.

A match in play counts too, at its current score, so the table reads as it
stands right now, the way broadcasters show a live table. It moves played,
won/drawn/lost, goals and points, and the club row carries a ``live`` block
naming the opponent and score. It is kept out of ``results`` and
``matches``, which list settled matches only, so the form strip and the Form
view don't swing with every goal.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Mapping, Sequence

from match_window import LIVE_WINDOW
from schemas import Fixture, Team, parse_fpl_datetime

POINTS_FOR_WIN = 3
POINTS_FOR_DRAW = 1
WIN, DRAW, LOSS = "W", "D", "L"


# A match FPL marks started but never finished (abandoned, or a stale flag)
# stops counting as in play this long after kickoff, so it can't keep the
# table polling FPL for ever.
IN_PLAY_LIMIT = timedelta(hours=4)


# The home and away xG of a match the overnight ingest hasn't reached.
NO_XG = (None, None)


def _number(xg: str | None) -> float | None:
    return None if xg is None else float(xg)


def _result(scored: int, conceded: int) -> str:
    return WIN if scored > conceded else LOSS if scored < conceded else DRAW


@dataclass
class LiveMatch:
    opponent: Team
    home: bool
    scored: int
    conceded: int

    def as_dict(self) -> dict:
        return {
            "opponent_id": self.opponent.id,
            "opponent_short_name": self.opponent.short_name,
            "home": self.home,
            "scored": self.scored,
            "conceded": self.conceded,
            "result": _result(self.scored, self.conceded),
        }


@dataclass
class ClubRecord:
    team: Team
    goals_for: int = 0
    goals_against: int = 0
    results: list[str] = field(default_factory=list)
    matches: list[dict] = field(default_factory=list)
    live: LiveMatch | None = None

    def add(self, opponent: Team, home: bool, scored: int, conceded: int,
            xg: str | None, xg_conceded: str | None) -> None:
        self.goals_for += scored
        self.goals_against += conceded
        self.results.append(_result(scored, conceded))
        self.matches.append({
            "opponent": opponent.short_name,
            "is_home": home,
            "scored": scored,
            "conceded": conceded,
            "xg": _number(xg),
            "xg_conceded": _number(xg_conceded),
        })

    def add_live(self, opponent: Team, home: bool, scored: int, conceded: int) -> None:
        self.live = LiveMatch(opponent, home, scored, conceded)

    def _standing_results(self) -> list[str]:
        """Settled results plus the match in play at its current score."""
        if self.live is None:
            return self.results
        return [*self.results, _result(self.live.scored, self.live.conceded)]

    @property
    def played(self) -> int:
        return len(self._standing_results())

    def count(self, result: str) -> int:
        return self._standing_results().count(result)

    @property
    def total_for(self) -> int:
        return self.goals_for + (self.live.scored if self.live else 0)

    @property
    def total_against(self) -> int:
        return self.goals_against + (self.live.conceded if self.live else 0)

    @property
    def points(self) -> int:
        return POINTS_FOR_WIN * self.count(WIN) + POINTS_FOR_DRAW * self.count(DRAW)

    @property
    def goal_difference(self) -> int:
        return self.total_for - self.total_against


def _counts(fixture: Fixture) -> bool:
    return ((fixture.finished or bool(fixture.finished_provisional))
            and fixture.team_h_score is not None
            and fixture.team_a_score is not None)


def _kickoff(fixture: Fixture) -> datetime | None:
    return None if fixture.kickoff_time is None else parse_fpl_datetime(fixture.kickoff_time)


def in_play(fixture: Fixture, now: datetime) -> bool:
    """Kicked off and not yet over. Needs ``now`` so a match FPL never
    marked finished drops out after ``IN_PLAY_LIMIT``."""
    if not fixture.started or _counts(fixture) or fixture.finished:
        return False
    kickoff = _kickoff(fixture)
    return kickoff is None or kickoff + IN_PLAY_LIMIT > now


def league_table(teams: list[Team], fixtures: list[Fixture],
                 now: datetime | None = None,
                 xg_by_fixture: Mapping[str, Sequence[str]] | None = None) -> list[dict]:
    """One row per club, in table order: points, then goal difference,
    then goals scored, then name. The Premier League's later tie-breaks
    (head-to-head) only matter at the season's end, so they're left out.

    ``results`` lists every settled result oldest first, and ``matches`` the
    matching opponents, scores and xG, so the app can show the last five and
    work out form over any window without another endpoint. xG comes from
    ``xg_by_fixture`` (``{fixture id: [home, away]}``) and is None for a match
    it doesn't hold yet: the history ingest runs overnight. Matches in
    play (only when ``now`` is given) count toward the standings and show
    in ``live``; ``live`` is None for a club not playing.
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
        home_xg, away_xg = (xg_by_fixture or {}).get(str(fixture.id), NO_XG)
        home.add(away.team, True, fixture.team_h_score, fixture.team_a_score,
                 home_xg, away_xg)
        away.add(home.team, False, fixture.team_a_score, fixture.team_h_score,
                 away_xg, home_xg)

    if now is not None:
        for fixture in fixtures:
            if not in_play(fixture, now):
                continue
            home, away = records.get(fixture.team_h), records.get(fixture.team_a)
            if home is None or away is None:
                continue
            # FPL sets both scores to 0 at kickoff; None only on a lagging row.
            home_score, away_score = fixture.team_h_score or 0, fixture.team_a_score or 0
            home.add_live(away.team, True, home_score, away_score)
            away.add_live(home.team, False, away_score, home_score)

    ordered = sorted(
        records.values(),
        key=lambda r: (-r.points, -r.goal_difference, -r.total_for, r.team.name),
    )
    return [
        {
            "position": position,
            "id": record.team.id,
            "name": record.team.name,
            "short_name": record.team.short_name,
            "played": record.played,
            "won": record.count(WIN),
            "drawn": record.count(DRAW),
            "lost": record.count(LOSS),
            "goals_for": record.total_for,
            "goals_against": record.total_against,
            "goal_difference": record.goal_difference,
            "points": record.points,
            "results": record.results,
            "matches": record.matches,
            "live": record.live.as_dict() if record.live else None,
        }
        for position, record in enumerate(ordered, start=1)
    ]


def last_finished_gameweek(fixtures: list[Fixture]) -> int | None:
    """The latest gameweek with at least one finished fixture."""
    events = [f.event for f in fixtures if _counts(f) and f.event is not None]
    return max(events, default=None)


def gameweeks_to_refresh(fixtures: list[Fixture], now: datetime) -> set[int]:
    """Gameweeks whose fixtures should be fetched fresh from FPL: those with
    a match inside its live window (kickoff to two hours after), or one
    still in play past it, say after a long delay. Empty between matches,
    when the 30-minute ingest is fresh enough."""
    gameweeks: set[int] = set()
    for fixture in fixtures:
        if fixture.event is None:
            continue
        kickoff = _kickoff(fixture)
        in_window = kickoff is not None and kickoff <= now < kickoff + LIVE_WINDOW
        if in_window or in_play(fixture, now):
            gameweeks.add(fixture.event)
    return gameweeks


def overlay_fixtures(fixtures: list[Fixture], fresh: list[Fixture]) -> list[Fixture]:
    """``fixtures`` with each one also in ``fresh`` swapped for that newer
    copy, matched by id."""
    by_id = {fixture.id: fixture for fixture in fresh}
    return [by_id.get(fixture.id, fixture) for fixture in fixtures]
