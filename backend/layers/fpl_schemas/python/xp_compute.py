"""Shared GW + fixtures helpers used by the v2 analyzers.

This module used to host the v1 xP formula (``form × easiness × minutes
× num_fixtures``) plus its supporting math; that code was retired
alongside the v1 analyzer Lambda when the v2 cutover landed (#118 +
follow-up). What remains is the pure GW/fixtures plumbing the v2
writer needs:

- ``open_gameweek_ids`` / ``upcoming_gameweek_ids``: the GWs a manager
  can still plan for (deadline not yet passed), optionally capped to N
- ``current_and_next_gameweek``: the live-or-latest GW and the next one
- ``fixtures_in_gw_for_team``: filter a fixtures list to one team's GW
- ``minutes_probability``: P(plays this GW) from FPL's ``status`` /
  ``chance_of_playing_next_round`` fields

The v2 model's per-component math lives in ``xp_v2.py``; the v2 fixture-
context derivation (FPL difficulty → ``opp_strength``) lives next to its
consumer in ``analyze_player_xp_v2/compute.py`` and
``analyze_transfer_suggestions/v2_horizon.py``.
"""
from __future__ import annotations

from datetime import datetime
from typing import Iterable

from schemas import Fixture, Gameweek, Player, parse_fpl_datetime

AVAILABLE_STATUS = "a"
# FPL's chance of playing is a percentage; 100 also doubles as "no concern".
FULL_CHANCE_OF_PLAYING = 100


def open_gameweek_ids(
    gameweeks: Iterable[Gameweek],
    now: datetime,
) -> list[int]:
    """Gameweek ids still open for planning, ascending: not finished and
    deadline still ahead of ``now``.

    The deadline check is what matters. A live gameweek (deadline passed,
    matches still being played) isn't finished, yet its lineup and
    transfers are locked, so planning must target the GW after it.
    """
    return sorted(
        gw.id for gw in gameweeks
        if not gw.finished and parse_fpl_datetime(gw.deadline_time) > now
    )


def current_and_next_gameweek(
    gameweeks: Iterable[Gameweek],
    now: datetime,
) -> tuple[Gameweek | None, Gameweek | None]:
    """The latest gameweek whose deadline has passed (live or most
    recently played) and the first one whose deadline is still ahead.

    Deadline-derived rather than FPL's ``is_current`` / ``is_next`` flags,
    which flip at the deadline upstream but reach our cache only on the
    next ingest tick, up to 30 minutes later.
    """
    by_id = sorted(gameweeks, key=lambda gw: gw.id)
    current = None
    upcoming = None
    for gw in by_id:
        if parse_fpl_datetime(gw.deadline_time) <= now:
            current = gw
        elif upcoming is None:
            upcoming = gw
    return current, upcoming


def upcoming_gameweek_ids(
    gameweeks: Iterable[Gameweek],
    horizon: int,
    now: datetime,
) -> list[int]:
    """Return up to ``horizon`` gameweek ids still open for planning, in
    ascending order. Used by horizon-based analyzers (transfer suggester)
    to know which GWs to project xP across.

    Naturally clamps to remaining season: at GW37 with two GWs left and
    horizon=3, returns [37, 38].
    """
    return open_gameweek_ids(gameweeks, now)[:horizon]


def fixtures_in_gw_for_team(
    fixtures: Iterable[Fixture],
    team_id: int,
    gw: int,
) -> list[Fixture]:
    """Fixtures the team plays in this specific gameweek. Usually 0 or 1;
    can be 2 in a double gameweek. Skips fixtures with finished=True so
    a re-run after kickoff doesn't double-count a result."""
    return [
        fx for fx in fixtures
        if fx.event == gw
        and not fx.finished
        and team_id in (fx.team_h, fx.team_a)
    ]


def minutes_probability(player: Player) -> float:
    """Probability the player plays meaningful minutes this GW.

    FPL's ``chance_of_playing_next_round`` is the source of truth when set
    (0/25/50/75/100). It's left null when there's no doubt — fall back to
    1.0 for available players, 0.0 for everyone else (injured, suspended,
    etc.). Conservative on availability: a flagged player should never
    rank highly on the back of historical form alone.

    Use ``minutes_probability_with_selection`` for the v2 analyzer path:
    that variant additionally dampens by the player's season selection
    rate, which closes the "fringe player who's available but never
    picked" gap that this function alone can't see.
    """
    cop = player.chance_of_playing_next_round
    if cop is not None:
        return max(0.0, min(1.0, cop / FULL_CHANCE_OF_PLAYING))
    if player.status == AVAILABLE_STATUS:
        return 1.0
    return 0.0


def minutes_probability_with_selection(
    player: Player,
    season_play_rate: float,
) -> float:
    """Like ``minutes_probability`` but dampens by an empirical "the
    manager actually picks them" signal when FPL has no specific
    availability flag.

    Why: FPL surfaces injury / suspension / squad-status via ``status``
    + ``chance_of_playing_next_round`` (cop), but doesn't expose
    "rotation risk". A fringe bench player who's technically available
    has ``status='a'`` and either ``cop=null`` or — confusingly —
    ``cop=100``: an FPL-shipped "explicit no concern" value that
    covers about 60% of the available pool, never-picked fringes
    included (sampled 2026-04-30: 319 ``a/100`` vs 209 ``a/null``).
    So plain ``minutes_probability`` returns 1.0 for both genuine
    starters and never-picked fringes, and a Double Gameweek pushes
    the fringes to the top of the transfer list.

    Behaviour:
    - ``cop`` set AND ``cop < 100``: trust FPL verbatim — that's a real
      doubt (cop=0 unavailable, 25/50/75 returning-from-doubt). We don't
      want a long-absence ``season_play_rate`` to override "FPL says
      they're returning at 75%".
    - ``cop=null`` OR ``cop=100`` + ``status='a'``: dampen by
      ``season_play_rate``. For a starter this is ~0.85+, near-no-op;
      for a fringe player (50 mins after 30 GWs ≈ 0.018) the xP
      collapses appropriately.
    - Anything else (status='i'/'s'/'u'/None, or cop=0 explicitly):
      returns 0.0.
    """
    return minutes_probability_from_flag(
        status=player.status,
        chance_of_playing=player.chance_of_playing_next_round,
        season_play_rate=season_play_rate,
    )


def has_availability_flag(status: str | None, chance_of_playing: int | None) -> bool:
    """FPL doubts the player: not available, or a chance below 100."""
    return status != AVAILABLE_STATUS or (
        chance_of_playing is not None and chance_of_playing < FULL_CHANCE_OF_PLAYING
    )


def is_expected_back(chance_of_playing: int | None) -> bool:
    """FPL gives the player some chance of playing next, but not a full
    one: a doubt, or an injured player close to a return. A chance of 0
    says nothing about when he'll be back."""
    return chance_of_playing is not None and 0 < chance_of_playing < FULL_CHANCE_OF_PLAYING


def minutes_probability_from_flag(
    *,
    status: str | None,
    chance_of_playing: int | None,
    season_play_rate: float,
) -> float:
    """``minutes_probability_with_selection`` on the bare flag fields, for
    callers that hold a flag rather than a ``Player`` (the season replay
    reads flags from snapshot history, #261)."""
    if chance_of_playing is not None and chance_of_playing < FULL_CHANCE_OF_PLAYING:
        # Real availability flag — 0 (unavailable), 25/50/75 (doubt).
        return max(0.0, min(1.0, chance_of_playing / FULL_CHANCE_OF_PLAYING))
    # No chance, or 100 (FPL's "no concern" filler): both reduce to "no
    # specific FPL signal". Dampen by season selection rate.
    if status == AVAILABLE_STATUS:
        return max(0.0, min(1.0, season_play_rate))
    return 0.0
