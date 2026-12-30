/**
 * The next few gameweeks of fixtures per club, joined onto player rows
 * by club short name. Feeds the fixture strip column on Players and My
 * Team, and maps an FPL entry's `favourite_team` id to a club.
 */
import type { ClubFixture, FixturesUpcomingResponse } from '../api/fixturesUpcoming';
import type { PositionCode } from '../players/positions';

/** One slot per upcoming gameweek: empty for a blank, two for a double. */
export type GameweekFixtures = readonly ClubFixture[];

export type UpcomingFixtures = {
  gameweeks: readonly number[];
  byClub: ReadonlyMap<string, readonly GameweekFixtures[]>;
  clubShortNameById: ReadonlyMap<number, string>;
};

/** The fixture strip column shows the first few of the gameweeks the
 *  response covers; the gameweek grid shows them all. */
export const FIXTURE_STRIP_GAMEWEEKS = 3;

/** Hardest rating on the 1–5 scale. A blank gameweek scores no points, so
 *  it counts as the hardest possible fixture when averaging a run. */
export const HARDEST_DIFFICULTY = 5;

export function indexUpcomingFixtures(
  response: FixturesUpcomingResponse,
): UpcomingFixtures {
  return {
    gameweeks: response.gameweeks,
    byClub: new Map(response.teams.map((team) => [team.short_name, team.fixtures])),
    clubShortNameById: new Map(response.teams.map((team) => [team.id, team.short_name])),
  };
}

const CLEAN_SHEET_POSITIONS: readonly string[] = ['GKP', 'DEF'] satisfies PositionCode[];

/** How hard a fixture is for a position, 1 (easy) to 5 (hard): keeping a
 *  clean sheet for goalkeepers and defenders, scoring for the rest, and the
 *  mean of the two for a whole club (`position` null). FPL's own rating
 *  stands in for a fixture without an outlook. */
export function fixtureDifficulty(
  fixture: Pick<ClubFixture, 'difficulty' | 'outlook'>,
  position: string | null,
): number | null {
  const { outlook } = fixture;
  if (outlook == null) return fixture.difficulty;
  if (position == null)
    return (outlook.attack_difficulty + outlook.defence_difficulty) / 2;
  return CLEAN_SHEET_POSITIONS.includes(position)
    ? outlook.defence_difficulty
    : outlook.attack_difficulty;
}

/** Whether there is any detail to show for a gameweek's fixtures. */
export function hasOutlook(fixtures: GameweekFixtures | null): boolean {
  return fixtures?.some((fixture) => fixture.outlook != null) ?? false;
}

/** Mean difficulty of a club's run for a position, null with no gameweeks to rate.
 *  Unrated fixtures are skipped; a blank gameweek counts as the hardest. */
export function averageDifficulty(
  run: readonly GameweekFixtures[],
  position: string | null,
): number | null {
  const ratings: number[] = [];
  for (const gameweek of run) {
    if (gameweek.length === 0) {
      ratings.push(HARDEST_DIFFICULTY);
      continue;
    }
    for (const fixture of gameweek) {
      const difficulty = fixtureDifficulty(fixture, position);
      if (difficulty != null) ratings.push(difficulty);
    }
  }
  if (ratings.length === 0) return null;
  return ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
}

/** The fixture strip fields of a `JoinedPlayer` for a player at `club`:
 *  the first `FIXTURE_STRIP_GAMEWEEKS`. Null while fixtures are loading or
 *  when the club isn't in the response. */
export function playerFixtureFields(
  upcoming: UpcomingFixtures | undefined,
  club: string,
  position: string,
): { fixtures: readonly GameweekFixtures[] | null; fixture_difficulty: number | null } {
  const run = upcoming?.byClub.get(club)?.slice(0, FIXTURE_STRIP_GAMEWEEKS);
  if (run == null) return { fixtures: null, fixture_difficulty: null };
  return { fixtures: run, fixture_difficulty: averageDifficulty(run, position) };
}

/** A club's fixtures in one gameweek, or null when that gameweek or the
 *  club isn't in the response. */
export function clubFixturesInGameweek(
  upcoming: UpcomingFixtures | undefined,
  club: string,
  gameweek: number,
): GameweekFixtures | null {
  const index = upcoming?.gameweeks.indexOf(gameweek) ?? -1;
  if (upcoming == null || index < 0) return null;
  return upcoming.byClub.get(club)?.[index] ?? null;
}

/** FPL's own convention: capitals for a home game, lower case away. */
export function opponentLabel(
  fixture: Pick<ClubFixture, 'opponent' | 'is_home'>,
): string {
  const opponent = fixture.opponent ?? '?';
  return fixture.is_home ? opponent.toUpperCase() : opponent.toLowerCase();
}

/** "GW7–9" for a run, "GW38" for a single gameweek, null for none. */
export function gameweekRangeLabel(gameweeks: readonly number[]): string | null {
  if (gameweeks.length === 0) return null;
  const first = gameweeks[0];
  const last = gameweeks[gameweeks.length - 1];
  return first === last ? `GW${first}` : `GW${first}–${last}`;
}
