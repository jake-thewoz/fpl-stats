import { requestJson } from './http';

export type ClubFixture = {
  /** Opponent's short name, e.g. 'ARS'. Null if FPL drops the club. */
  opponent: string | null;
  is_home: boolean;
  /** FPL's fixture difficulty rating from this club's side, 1 (easy) to
   *  5 (hard). Null when FPL hasn't rated the fixture. */
  difficulty: number | null;
  kickoff_time: string | null;
};

export type ClubUpcomingFixtures = {
  id: number;
  short_name: string;
  /** One list per entry in `gameweeks`: empty for a blank gameweek, two
   *  fixtures for a double. */
  fixtures: ClubFixture[][];
};

export type FixturesUpcomingResponse = {
  schema_version: number;
  /** The next gameweeks whose deadline is still ahead, ascending. */
  gameweeks: number[];
  teams: ClubUpcomingFixtures[];
};

/** Every gameweek left in the season; the server caps any count at 38. */
export const SEASON_GAMEWEEK_COUNT = 38;

/** `count` asks for more gameweeks than the default five. */
export async function fetchFixturesUpcoming(
  signal?: AbortSignal,
  count?: number,
): Promise<FixturesUpcomingResponse> {
  const query = count == null ? '' : `?count=${count}`;
  return requestJson<FixturesUpcomingResponse>(`/fixtures/upcoming${query}`, { signal });
}
