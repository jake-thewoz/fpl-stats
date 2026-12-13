import { requestJson } from './http';

export type MatchResult = 'W' | 'D' | 'L';

export type LeagueTableClub = {
  position: number;
  id: number;
  name: string;
  /** Three-letter code, e.g. 'ARS'. */
  short_name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_difference: number;
  points: number;
  /** Every result this season, oldest first. */
  results: MatchResult[];
  /** Every match's `[scored, conceded]`, oldest first, matching `results`.
   *  Optional because the web app can ship a few minutes before the
   *  backend that sends it. */
  scores?: [number, number][];
};

export type LeagueTableResponse = {
  schema_version: number;
  /** The latest gameweek with a finished match, or null before the season. */
  gameweek: number | null;
  /** In table order. */
  teams: LeagueTableClub[];
};

export async function fetchLeagueTable(
  signal?: AbortSignal,
): Promise<LeagueTableResponse> {
  return requestJson<LeagueTableResponse>('/league/table', { signal });
}
