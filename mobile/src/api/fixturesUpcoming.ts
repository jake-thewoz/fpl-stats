import { requestJson } from './http';

export type ClubFixture = {
  /** Opponent's short name, e.g. 'ARS'. Null if FPL drops the club. */
  opponent: string | null;
  is_home: boolean;
  /** FPL's fixture difficulty rating from this club's side, 1 (easy) to
   *  5 (hard). Null when FPL hasn't rated the fixture. */
  difficulty: number | null;
  kickoff_time: string | null;
  /** What our club ratings say about the match. Null past the first five
   *  gameweeks, missing from responses saved before it existed. */
  outlook?: FixtureOutlook | null;
};

/** A fixture from one club's side. */
export type FixtureOutlook = {
  expected_scored: number;
  expected_conceded: number;
  /** 0-1. */
  clean_sheet_chance: number;
  /** Expected goals over what the club usually scores, e.g. 1.2 for 20% more. */
  scored_vs_usual: number;
  /** 1 (easy) to 5 (hard) like FPL's rating, but with decimals. */
  attack_difficulty: number;
  /** The same for defenders and goalkeepers. */
  defence_difficulty: number;
};

export type ClubUpcomingFixtures = {
  id: number;
  short_name: string;
  /** One list per entry in `gameweeks`: empty for a blank gameweek, two
   *  fixtures for a double. */
  fixtures: ClubFixture[][];
};

/** Blanks a cup weekend is likely to cause, before FPL announces them. */
export type CupBlanks = {
  cup: string;
  /** The cup round that clashes, e.g. 'semi-finals'. */
  stage: string;
  gameweek: number;
  /** Clubs that may lose their match, with the chance (0-1) of it. */
  clubs: { short_name: string; probability: number }[];
  /** Gameweeks the lost matches could move to, as doubles. One means a
   *  clear pattern, several a guess. Missing from older responses. */
  replay_gameweeks?: number[];
};

export type FixturesUpcomingResponse = {
  schema_version: number;
  /** The next gameweeks whose deadline is still ahead, ascending. */
  gameweeks: number[];
  teams: ClubUpcomingFixtures[];
  /** Missing from responses saved before #312. */
  cup_blanks?: CupBlanks[];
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
