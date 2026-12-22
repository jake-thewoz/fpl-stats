"""Typed, versioned schema for cached FPL entities.

These pydantic models are the contract between the ingestion Lambda (which
parses the raw FPL API responses) and every reader of the DynamoDB cache.
FPL's unofficial API can change shape mid-season — parsing through these
models means a schema drift surfaces as a validation error in ingestion
logs rather than silently corrupting the cache.

Bumping the schema
------------------
Bump ``SCHEMA_VERSION`` whenever the stored shape changes in a way that
existing readers can't handle. The ``schema_version`` field is written on
every cached item; readers should compare against the version they were
built for and either degrade gracefully or fail loudly.

Guidance:

- **Additive changes** (new optional field on an existing model): no bump
  needed — readers pinned to the old version ignore new fields.
- **Breaking changes** (renaming, removing, or narrowing a field):
  increment ``SCHEMA_VERSION`` and update every reader. Because ingestion
  overwrites the cache every 30 minutes, there's no back-compat window to
  worry about — just ship reader and writer together.
- **FPL-side drift** (FPL adds/renames a field we care about): update the
  relevant model, bump if it's breaking, and re-deploy.

Location note
-------------
This module currently lives inside ``ingest_fpl`` because it's the only
consumer. The first time a read-path Lambda (e.g. GET /players,
GET /gameweek/current) needs to import these models, promote the module
to a Lambda layer or shared-bundling setup.
"""
from __future__ import annotations

from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, Field, field_validator

SCHEMA_VERSION = 1

# Version of the ``fpl#player_stats`` item, kept apart from SCHEMA_VERSION
# so changing the stats shape doesn't 503 every bootstrap reader until the
# next ingest.
PLAYER_STATS_SCHEMA_VERSION = 1

# Per-player return rates, written by ingest_player_history and merged into
# the /players/stats response. Column-wise like ``fpl#player_stats``.
PLAYER_RETURNS_KEY = {"pk": "fpl#player_returns", "sk": "latest"}

# Each finished fixture's xG, ``{fixture id: [home, away]}``, summed from the
# players by ingest_player_history and read by league_table. Strings, as FPL
# ships xG: DynamoDB refuses floats.
FIXTURE_XG_KEY = {"pk": "fpl#fixture_xg", "sk": "latest"}

# FPL prices and price changes are in 0.1m units; the API serves £m.
FPL_PRICE_UNITS_PER_MILLION = 10


def utc_now() -> datetime:
    """Current time, aware UTC. Handlers read the clock through this so
    tests can pin it with ``patch("handler.utc_now", ...)``."""
    return datetime.now(timezone.utc)


def parse_fpl_datetime(raw: str) -> datetime:
    """Parse an FPL timestamp such as ``2025-08-15T19:00:00Z`` into an
    aware UTC datetime. ``fromisoformat`` accepts the trailing ``Z`` on
    Python 3.11+; naive values are assumed to be UTC."""
    parsed = datetime.fromisoformat(raw)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


class Team(BaseModel):
    id: int
    name: str
    short_name: str
    code: int
    # FPL's own 1-5 strength rating used in FDR. Optional so older cached
    # bootstrap rows (written before we started storing it) still parse.
    strength: int | None = None


class Position(BaseModel):
    """One of the four FPL positions — goalkeeper/defender/midfielder/forward."""

    id: int
    singular_name: str
    singular_name_short: str


class Player(BaseModel):
    id: int
    first_name: str
    second_name: str
    web_name: str
    team: int
    element_type: int
    total_points: int
    form: str
    now_cost: int
    # Availability signals used by the captain-EV analyzer. FPL ships these
    # on every element; optional + None default keeps older cached rows
    # parsing while ingest hasn't refreshed yet. ``status`` is one of
    # 'a' (available), 'd' (doubtful), 'i' (injured), 's' (suspended),
    # 'u' (unavailable), 'n' (not in squad). ``chance_of_playing_next_round``
    # is 0/25/50/75/100 or null (FPL leaves it null when there's no doubt).
    status: str | None = None
    chance_of_playing_next_round: int | None = None
    # Official FPL stats surfaced as columns/filters on the mobile player
    # list. All optional + None default so cached rows written before ingest
    # picked these up still parse. FPL ships some as strings (form-style
    # decimals); the read-path Lambdas parse those to float at the boundary.
    # Defcon is the priority signal — defensive contributions became a real
    # FPL scoring lever in 25/26 (DEF 10+ / MID-FWD 12+ per match = +2 pts).
    defensive_contribution: int | None = None
    defensive_contribution_per_90: float | None = None
    selected_by_percent: str | None = None
    points_per_game: str | None = None
    minutes: int | None = None
    goals_scored: int | None = None
    assists: int | None = None
    clean_sheets: int | None = None
    bonus: int | None = None
    bps: int | None = None
    ict_index: str | None = None
    expected_goals: str | None = None
    expected_assists: str | None = None
    # Cost change in the current gameweek, in 0.1m units (e.g. 1 = +£0.1m).
    cost_change_event: int | None = None


class PlayerStats(BaseModel):
    """The FPL per-player stats beyond those on ``Player``, for the extra
    Players-list columns. Cached as their own columnar item rather than on
    ``Player``: adding them there would push the bootstrap item past
    DynamoDB's 400 KB limit.

    Fields FPL ships as numeric strings ("0.45") parse to float, and an
    unparseable one becomes None rather than failing the whole ingest.
    """

    id: int
    event_points: int | None = None
    dreamteam_count: int | None = None
    goals_conceded: int | None = None
    own_goals: int | None = None
    penalties_saved: int | None = None
    penalties_missed: int | None = None
    yellow_cards: int | None = None
    red_cards: int | None = None
    saves: int | None = None
    starts: int | None = None
    tackles: int | None = None
    clearances_blocks_interceptions: int | None = None
    recoveries: int | None = None
    transfers_in: int | None = None
    transfers_out: int | None = None
    transfers_in_event: int | None = None
    transfers_out_event: int | None = None
    expected_goal_involvements: float | None = None
    expected_goals_conceded: float | None = None
    influence: float | None = None
    creativity: float | None = None
    threat: float | None = None
    value_form: float | None = None
    value_season: float | None = None
    ep_next: float | None = None
    expected_goals_per_90: float | None = None
    expected_assists_per_90: float | None = None
    expected_goal_involvements_per_90: float | None = None
    expected_goals_conceded_per_90: float | None = None
    saves_per_90: float | None = None
    goals_conceded_per_90: float | None = None
    clean_sheets_per_90: float | None = None
    starts_per_90: float | None = None
    cost_change_start: int | None = None

    @field_validator(
        "expected_goal_involvements",
        "expected_goals_conceded",
        "influence",
        "creativity",
        "threat",
        "value_form",
        "value_season",
        "ep_next",
        mode="before",
    )
    @classmethod
    def _parse_numeric_string(cls, value: object) -> object:
        if isinstance(value, str):
            try:
                return float(value)
            except ValueError:
                return None
        return value

    def wire_values(self) -> dict[str, int | float | None]:
        """Stat values in API units, keyed by field. Price change moves
        from 0.1m units to £m, matching ``cost_change_event`` on /players."""
        values = self.model_dump(exclude={"id"})
        if self.cost_change_start is not None:
            values["cost_change_start"] = (
                self.cost_change_start / FPL_PRICE_UNITS_PER_MILLION
            )
        return values


PLAYER_STATS_FIELDS: tuple[str, ...] = tuple(
    name for name in PlayerStats.model_fields if name != "id"
)


def player_stats_columns(players: list[PlayerStats]) -> dict:
    """Columnar ``{"ids": [...], "stats": {field: [...]}}``, each stat list
    aligned with ``ids``. Naming each field once rather than per player
    keeps ~700 players × 34 stats small enough for one DynamoDB item."""
    rows = [p.wire_values() for p in players]
    return {
        "ids": [p.id for p in players],
        "stats": {field: [row[field] for row in rows] for field in PLAYER_STATS_FIELDS},
    }


class Gameweek(BaseModel):
    id: int
    name: str
    deadline_time: str
    is_current: bool
    is_next: bool
    finished: bool


class Chip(BaseModel):
    """One chip window from bootstrap ``chips``. Since 2025-26 each chip has
    two windows (GW1/2-19 and GW20-38), so ``name`` repeats with a
    different ``id`` and event range."""

    id: int
    name: str
    number: int
    start_event: int
    stop_event: int
    chip_type: str | None = None


class Bootstrap(BaseModel):
    """Subset of FPL ``/bootstrap-static/`` we cache.

    Input aliases keep us compatible with FPL's legacy field names
    (``events``, ``elements``, ``element_types``) while our stored shape
    uses domain names (``gameweeks``, ``players``, ``positions``).
    """

    model_config = ConfigDict(populate_by_name=True)

    teams: list[Team]
    positions: list[Position] = Field(alias="element_types")
    players: list[Player] = Field(alias="elements")
    gameweeks: list[Gameweek] = Field(alias="events")
    # Defaulted so bootstrap rows cached before chips were stored still parse.
    chips: list[Chip] = []


class Fixture(BaseModel):
    id: int
    event: int | None = None
    kickoff_time: str | None = None
    team_h: int
    team_a: int
    team_h_score: int | None = None
    team_a_score: int | None = None
    finished: bool
    # Set at the final whistle; ``finished`` waits until FPL confirms the
    # whole gameweek's bonus, often a day or more later. Optional so older
    # cached rows still parse.
    finished_provisional: bool | None = None
    started: bool | None = None
    # FPL's pre-computed 1-5 fixture difficulty per side. Optional so older
    # cached rows still parse; the analyzer degrades gracefully when absent.
    team_h_difficulty: int | None = None
    team_a_difficulty: int | None = None


class Entry(BaseModel):
    """Subset of FPL ``/entry/{id}/`` we cache per-team."""

    id: int
    name: str
    player_first_name: str
    player_last_name: str
    started_event: int
    favourite_team: int | None = None
    summary_overall_points: int | None = None
    summary_overall_rank: int | None = None
    summary_event_points: int | None = None
    summary_event_rank: int | None = None
    current_event: int | None = None
    last_deadline_value: int | None = None
    last_deadline_bank: int | None = None
    last_deadline_total_transfers: int | None = None


class EntryPick(BaseModel):
    """One of the 15 squad slots for a given gameweek."""

    element: int
    position: int
    multiplier: int
    is_captain: bool
    is_vice_captain: bool


class EntryHistory(BaseModel):
    """Per-gameweek score + bank/value snapshot for an entry."""

    event: int
    points: int
    total_points: int
    rank: int | None = None
    overall_rank: int | None = None
    bank: int | None = None
    value: int | None = None
    event_transfers: int | None = None
    event_transfers_cost: int | None = None
    points_on_bench: int | None = None


class AutomaticSub(BaseModel):
    """One substitution FPL made for a starter who didn't play. FPL fills
    these in once the gameweek's matches are done, not during them."""

    element_in: int
    element_out: int


class EntryPicks(BaseModel):
    """Subset of FPL ``/entry/{id}/event/{gw}/picks/`` we cache per (team, gw)."""

    active_chip: str | None = None
    picks: list[EntryPick]
    entry_history: EntryHistory
    # Defaulted so rows cached before it was kept still parse.
    automatic_subs: list[AutomaticSub] = []


class EntryChip(BaseModel):
    """One chip usage on an entry. Returned by ``/entry/{id}/history/`` in
    the ``chips`` array. The ``name`` matches ``EntryPicks.active_chip``
    string values: 'wildcard', 'freehit', '3xc', 'bboost'."""

    name: str
    event: int


class EntryFullHistory(BaseModel):
    """Subset of FPL ``/entry/{id}/history/`` — the fields we use for FT
    derivation and chip-state surfacing.

    ``current`` lists per-GW entries for completed GWs (entries match
    ``EntryHistory``, but the full history response provides them as a
    list rather than the single entry on ``EntryPicks.entry_history``).

    ``chips`` lists chip activations across the season; we cross-reference
    by ``event`` to know which GWs used Wildcard / Free Hit (the two chips
    that affect the FT-balance walk).
    """

    current: list[EntryHistory]
    chips: list[EntryChip] = []


class ExplainStat(BaseModel):
    """One scoring line from FPL's per-fixture ``explain``: e.g. 2 goals
    worth 10 points. FPL omits zero-point stats other than minutes."""

    identifier: str
    value: int = 0
    points: int = 0


class FixtureExplain(BaseModel):
    """How a player's points in one fixture were made up. A double
    gameweek has two of these."""

    fixture: int
    stats: list[ExplainStat] = Field(default_factory=list)


class GameweekLiveElement(BaseModel):
    """Per-player live stats for a gameweek: points, minutes and the match
    events My Team draws under each player. Everything past ``minutes`` has
    a default, so rows cached before a field existed still parse and new
    fields need no schema bump."""

    id: int
    total_points: int
    minutes: int
    goals_scored: int = 0
    assists: int = 0
    clean_sheets: int = 0
    goals_conceded: int = 0
    own_goals: int = 0
    penalties_saved: int = 0
    penalties_missed: int = 0
    yellow_cards: int = 0
    red_cards: int = 0
    saves: int = 0
    # Confirmed bonus, already inside ``total_points``.
    bonus: int = 0
    bps: int = 0
    # Points from defensive contributions (CBIT/CBIRT), read from FPL's
    # per-fixture ``explain``, so the client needn't know the thresholds.
    defensive_contribution_points: int = 0
    in_dreamteam: bool = False
    # Bonus a player is in line for from BPS in fixtures whose bonus FPL
    # hasn't added yet: NOT inside ``total_points``. 0 once it's confirmed;
    # None when the fixtures couldn't be read to work it out.
    provisional_bonus: int | None = None
    # FPL's own per-fixture scoring breakdown, passed through so the app's
    # points sheet shows exactly what FPL counted. Empty on rows cached
    # before it existed.
    explain: list[FixtureExplain] = Field(default_factory=list)


class GameweekLive(BaseModel):
    """Subset of FPL ``/event/{gw}/live/`` we cache per gameweek."""

    elements: list[GameweekLiveElement]


class LeagueInfo(BaseModel):
    """Minimal classic-league metadata we surface to clients."""

    id: int
    name: str


class LeagueMember(BaseModel):
    """One entry in a classic league's standings. ``entry`` is the FPL
    team ID used everywhere else; ``entry_name`` is that team's name;
    ``player_name`` is the manager."""

    entry: int
    entry_name: str
    player_name: str
    rank: int
    total: int


class LeagueStandings(BaseModel):
    """Subset of FPL ``/leagues-classic/{id}/standings/`` we cache per league.
    MVP keeps only page 1 (FPL paginates 50-per-page); ``has_more`` flags
    when the upstream had additional pages we didn't fetch."""

    league: LeagueInfo
    members: list[LeagueMember]
    has_more: bool = False


class PlayerHistoryRow(BaseModel):
    """One per-fixture row from FPL ``/element-summary/{id}/`` ``history[]``.

    DGW: a player's two fixtures in the same gameweek surface as two rows
    sharing ``round`` but differing in ``fixture`` / ``opponent_team``.

    ``defensive_contribution`` is the FPL-pre-computed count comparable to
    the position threshold: CBI+T for DEF, CBI+T+R for MID/FWD. The +2
    defcon points trigger when this value reaches the position threshold
    (10 for DEF, 12 for MID/FWD in 25/26). Per-component stats
    (``clearances_blocks_interceptions``, ``tackles``, ``recoveries``)
    populated for 25/26 onward; pre-25/26 rows have these as 0 even though
    the season aggregate ``defensive_contribution`` may be non-zero
    (FPL retrospectively reports the count).
    """

    element: int
    fixture: int
    opponent_team: int
    was_home: bool
    round: int
    minutes: int
    goals_scored: int
    assists: int
    clean_sheets: int
    goals_conceded: int
    saves: int
    bonus: int
    bps: int
    yellow_cards: int
    red_cards: int
    own_goals: int
    penalties_saved: int
    penalties_missed: int
    total_points: int
    # FPL ships these as decimal strings ("0.42"), not numbers.
    expected_goals: str | None = None
    expected_assists: str | None = None
    expected_goal_involvements: str | None = None
    expected_goals_conceded: str | None = None
    influence: str | None = None
    creativity: str | None = None
    threat: str | None = None
    ict_index: str | None = None
    starts: int | None = None
    # 25/26+
    defensive_contribution: int | None = None
    clearances_blocks_interceptions: int | None = None
    tackles: int | None = None
    recoveries: int | None = None
    # Price in 0.1m units and ownership count at that match. Optional because
    # rows cached before these were stored don't carry them.
    value: int | None = None
    selected: int | None = None


class PlayerHistoryPast(BaseModel):
    """One per-season row from FPL ``/element-summary/{id}/`` ``history_past[]``.

    Per-component defcon stats (``clearances_blocks_interceptions``,
    ``tackles``, ``recoveries``) appear here as 0 even when defcon itself
    is non-zero — FPL only preserves the season-aggregate count.
    """

    season_name: str
    element_code: int
    minutes: int
    goals_scored: int
    assists: int
    clean_sheets: int
    goals_conceded: int
    saves: int
    bonus: int
    bps: int
    yellow_cards: int
    red_cards: int
    own_goals: int
    penalties_saved: int
    penalties_missed: int
    total_points: int
    starts: int | None = None
    expected_goals: str | None = None
    expected_assists: str | None = None
    expected_goal_involvements: str | None = None
    expected_goals_conceded: str | None = None
    influence: str | None = None
    creativity: str | None = None
    threat: str | None = None
    ict_index: str | None = None
    defensive_contribution: int | None = None
    clearances_blocks_interceptions: int | None = None
    tackles: int | None = None
    recoveries: int | None = None


class PlayerHistory(BaseModel):
    """Subset of FPL ``/element-summary/{id}/`` we cache per player.

    The endpoint also returns an ``fixtures`` array of upcoming fixtures
    for the player. We don't capture that here — fixtures are kept in the
    canonical ``fpl#fixtures, sk=latest`` row written by the bootstrap
    ingest, and storing a per-player projection would just duplicate that
    data with a less useful key.
    """

    history: list[PlayerHistoryRow]
    history_past: list[PlayerHistoryPast]
