/**
 * Shared types for the unified players + my-team list UX.
 *
 * Both screens project their underlying data onto the same `JoinedPlayer`
 * shape and consume the same `FieldKey` enum, so columns and filters
 * behave identically on both — that's the whole point of the rebuild
 * (#73).
 */
import type { GameweekFixtures } from '../fixtures/upcoming';
import type { PlayerStatKey, PlayerStatValues } from '../api/playerStats';
import type { GameweekFieldKey } from './gameweeks';

/** One cell of the gameweek grid: a club's fixtures that gameweek and
 *  the player's xP for them. */
export type GameweekCell = {
  gameweek: number;
  /** Null when xP for that gameweek isn't available. */
  xp: number | null;
  /** Empty for a blank gameweek, two for a double; null while fixtures
   *  load or if the club is missing from them. */
  fixtures: GameweekFixtures | null;
};

/** Common per-player view model used on both Players and My Team. */
export type JoinedPlayer = {
  /** FPL element id. Stable across the season. */
  id: number;
  /** web_name (short display name). */
  name: string;
  /** Team short_name (e.g. 'ARS'). */
  team: string;
  /** Position short (GKP / DEF / MID / FWD). */
  position: string;
  /** £m, e.g. 9.5. */
  price: number;
  /** Season-to-date total. */
  total_points: number;
  /** FPL form score (parsed to number). */
  form: number;
  /** Projected xP for the upcoming GW. null when the analyzer hasn't
   *  scored this player (e.g. fresh deploy, position not in xp output). */
  xp: number | null;
  /** Sum of next 3 GWs of xP. Null when the analyzer hasn't stored
   *  horizon data on this player. */
  xp_h3: number | null;
  /** Sum of next 5 GWs of xP (clamped to remaining GWs). */
  xp_h5: number | null;
  /** Defensive contributions — a 25/26 scoring lever (DEF 10+ / MID-FWD 12+
   *  per match = +2 pts). null when ingest hasn't picked it up. */
  defcon: number | null;
  defcon_per_90: number | null;
  selected_by_percent: number | null;
  points_per_game: number | null;
  minutes: number | null;
  goals_scored: number | null;
  assists: number | null;
  clean_sheets: number | null;
  bonus: number | null;
  bps: number | null;
  ict_index: number | null;
  expected_goals: number | null;
  expected_assists: number | null;
  /** Cost change this GW in £m units (positive = price up). */
  cost_change_event: number | null;
  /** The club's next few gameweeks of fixtures, one slot per gameweek.
   *  null while fixtures load or if the club is missing from them. */
  fixtures: readonly GameweekFixtures[] | null;
  /** Average difficulty of `fixtures` for this position, for sorting and filtering. */
  fixture_difficulty: number | null;
  /** The gameweek grid's cells, nearest gameweek first. Empty when the
   *  screen doesn't show the grid. */
  gameweeks: readonly GameweekCell[];
  /** The rest of FPL's per-player stats, from `/players/stats`. null
   *  while they load; the table renders without them. */
  stats: PlayerStatValues | null;
};

/** The set of column/filter keys the UI knows about. */
export type FieldKey =
  | 'xp'
  | 'xp_h3'
  | 'xp_h5'
  | 'fixtures'
  | 'form'
  | 'price'
  | 'total_points'
  | 'defcon'
  | 'defcon_per_90'
  | 'selected_by_percent'
  | 'points_per_game'
  | 'minutes'
  | 'goals_scored'
  | 'assists'
  | 'clean_sheets'
  | 'bonus'
  | 'bps'
  | 'ict_index'
  | 'expected_goals'
  | 'expected_assists'
  | 'cost_change_event'
  | GameweekFieldKey
  | PlayerStatKey;

/** Numeric-range filter (min and/or max nullable for "no bound"). */
export type RangeFilter = {
  min: number | null;
  max: number | null;
};

/** The full filter state for a list. */
export type FilterState = {
  /** Position short_name set. Empty = no position filter. */
  positions: string[];
  /** Team short_name set. Empty = no team filter. */
  teams: string[];
  /** One range entry per numeric field key. */
  ranges: Partial<Record<FieldKey, RangeFilter>>;
  /** Only players who start most of their club's matches. */
  nailedOnly: boolean;
  /** Drop players in the user's squad. */
  hideOwned: boolean;
};

export const EMPTY_FILTER: FilterState = {
  positions: [],
  teams: [],
  ranges: {},
  nailedOnly: false,
  hideOwned: false,
};

export type SortDir = 'asc' | 'desc';

/** How the Players tab lays out the list; the first is the default. */
export const PLAYERS_LAYOUTS = ['table', 'gameweeks'] as const;
export type PlayersLayout = (typeof PLAYERS_LAYOUTS)[number];

export type SortState = {
  /** Which column the user is sorting by. */
  field: FieldKey;
  dir: SortDir;
};
