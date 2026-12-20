import { requestJson } from './http';

/** One row from the player-xp analyzer's output. */
export type PlayerXp = {
  player_id: number;
  web_name: string;
  team_id: number;
  position_id: number;
  /** Projected expected points for the upcoming GW (1 fixture). */
  xp: number;
  /** Sum of next 3 GWs of expected points. Null when the writer didn't
   *  store horizon data on this row (legacy / blank-GW edge cases). */
  xp_h3: number | null;
  /** Sum of next 5 GWs of expected points. End-of-season-clamped to
   *  the GWs actually remaining. Null in the same cases as xp_h3. */
  xp_h5: number | null;
  /** Expected points per gameweek, aligned with the response's
   *  `horizon_gw_ids` (first 5). An entry is null for a blank gameweek;
   *  a double gameweek's entry covers both games. Null in the same cases
   *  as xp_h3, and missing from responses served before #291 deployed. */
  xp_by_gw?: (number | null)[] | null;
  /** `xp_by_gw` with each later week weighted by how a player's minutes
   *  tend to drift (#308): regulars fade, fringe players come back. For
   *  ranking chip weeks. Null or missing before the analyzer wrote it. */
  chip_xp_by_gw?: (number | null)[] | null;
};

export type PlayersXpResponse = {
  schema_version: number | null;
  /** Same value across every row in a run; lifted to top level. */
  computed_at: string | null;
  /** Next GW the projection's `xp` field covers. */
  gameweek: number | null;
  /** GW ids the horizon sums cover, ordered ascending. xp_h3 sums
   *  the first 3 entries; xp_h5 sums the first 5 (or fewer if the
   *  season has fewer GWs left). */
  horizon_gw_ids: number[];
  players: PlayerXp[];
};

export async function fetchPlayersXp(signal?: AbortSignal): Promise<PlayersXpResponse> {
  return requestJson<PlayersXpResponse>('/analytics/players/xp', { signal });
}
