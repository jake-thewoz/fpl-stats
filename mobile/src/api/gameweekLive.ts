import { requestJson } from './http';

/** One scoring line from FPL's own breakdown, e.g. 2 goals worth 10. */
export type ExplainStat = {
  /** FPL's stat id, e.g. `'goals_scored'`, `'defensive_contribution'`. */
  identifier: string;
  value: number;
  points: number;
};

/** How a player's points in one fixture were made up. Two in a double
 *  gameweek. */
export type FixtureExplain = {
  fixture: number;
  stats: ExplainStat[];
};

export type GameweekLiveElement = {
  id: number;
  total_points: number;
  minutes: number;
  goals_scored: number;
  assists: number;
  clean_sheets: number;
  goals_conceded: number;
  own_goals: number;
  penalties_saved: number;
  penalties_missed: number;
  yellow_cards: number;
  red_cards: number;
  saves: number;
  /** Confirmed bonus, already inside `total_points`. */
  bonus: number;
  bps: number;
  /** Points from defensive contributions this gameweek. */
  defensive_contribution_points: number;
  in_dreamteam: boolean;
  /** Bonus the player is in line for from BPS but FPL hasn't added yet:
   *  NOT inside `total_points`. 0 once confirmed; null when the backend
   *  couldn't work it out. */
  provisional_bonus: number | null;
  /** FPL's per-fixture scoring breakdown. Absent from responses saved
   *  before the backend passed it through; empty when the backend's
   *  cached copy predates it. */
  explain?: FixtureExplain[];
};

export type GameweekLiveResponse = {
  schema_version: number;
  gameweek: number;
  elements: GameweekLiveElement[];
  fetched_at: number;
  cache: 'hit' | 'miss' | 'stale';
};

export class GameweekLiveNotFoundError extends Error {
  constructor(gameweek: number) {
    super(`Live data for GW ${gameweek} not found`);
    this.name = 'GameweekLiveNotFoundError';
  }
}

export async function fetchGameweekLive(
  gameweek: number,
  signal?: AbortSignal,
): Promise<GameweekLiveResponse> {
  return requestJson<GameweekLiveResponse>(`/gameweek/${gameweek}/live`, {
    signal,
    mapStatus: (status) =>
      status === 404 ? new GameweekLiveNotFoundError(gameweek) : undefined,
  });
}
