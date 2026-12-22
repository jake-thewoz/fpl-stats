import type { ClubFixture } from './fixturesUpcoming';
import { requestJson } from './http';

export type MatchResult = 'W' | 'D' | 'L';

/** A club's match in play, at its current score from the club's side. */
export type LiveMatch = {
  opponent_id: number;
  opponent_short_name: string;
  home: boolean;
  scored: number;
  conceded: number;
  /** The result if it ended now. */
  result: MatchResult;
};

/** A settled match, from the club's side. */
export type ClubMatch = Pick<ClubFixture, 'opponent' | 'is_home'> & {
  scored: number;
  conceded: number;
  /** Null until the overnight history ingest has the match's xG. */
  xg: number | null;
  xg_conceded: number | null;
};

export type LeagueTableClub = {
  position: number;
  id: number;
  name: string;
  /** Three-letter code, e.g. 'ARS'. */
  short_name: string;
  /** Played, won, drawn, lost, goals and points count a match in play at
   *  its current score: the table as it stands. */
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_difference: number;
  points: number;
  /** Every settled result this season, oldest first. A match in play is
   *  left out: it's in `live`. */
  results: MatchResult[];
  /** Every settled match, oldest first, matching `results`. Optional
   *  because the web app can ship a few minutes before the backend that
   *  sends it. */
  matches?: ClubMatch[];
  /** The club's match in play, or null. Optional for the same reason as
   *  `matches`. */
  live?: LiveMatch | null;
};

export type LeagueTableResponse = {
  schema_version: number;
  /** The latest gameweek with a finished match, or null before the season. */
  gameweek: number | null;
  /** A match is in play, so the table moves: poll it. Optional because
   *  older backends don't send it. */
  live?: boolean;
  /** In table order. */
  teams: LeagueTableClub[];
};

export async function fetchLeagueTable(
  signal?: AbortSignal,
): Promise<LeagueTableResponse> {
  return requestJson<LeagueTableResponse>('/league/table', { signal });
}
