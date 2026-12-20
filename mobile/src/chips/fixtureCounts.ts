import type { FixturesUpcomingResponse } from '../api/fixturesUpcoming';

export type SquadMember = { name: string; team: string };

export type GameweekFixtureCount = {
  gameweek: number;
  /** Fixtures the whole squad plays this gameweek. */
  fixtures: number;
  /** Squad players with two or more fixtures. */
  doubles: string[];
  /** Squad players with none. */
  blanks: string[];
};

/**
 * The squad's fixtures in every gameweek the fixtures cover, with who
 * doubles and who blanks: the long-range bench boost and free hit signal.
 * A player whose club FPL doesn't list counts as blank.
 */
export function squadFixtureCounts(
  squad: readonly SquadMember[],
  fixtures: FixturesUpcomingResponse,
): GameweekFixtureCount[] {
  const countsByClub = new Map(
    fixtures.teams.map((club) => [
      club.short_name,
      club.fixtures.map((week) => week.length),
    ]),
  );
  return fixtures.gameweeks.map((gameweek, index) => {
    const week = squad.map((player) => ({
      name: player.name,
      count: countsByClub.get(player.team)?.[index] ?? 0,
    }));
    return {
      gameweek,
      fixtures: week.reduce((total, player) => total + player.count, 0),
      doubles: week.filter((player) => player.count > 1).map((player) => player.name),
      blanks: week.filter((player) => player.count === 0).map((player) => player.name),
    };
  });
}

/** Only the gameweeks with a double or a blank in the squad. */
export function unusualGameweeks(
  counts: readonly GameweekFixtureCount[],
): GameweekFixtureCount[] {
  return counts.filter((week) => week.doubles.length > 0 || week.blanks.length > 0);
}
