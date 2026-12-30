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

/** Below this chance a possible blank isn't worth naming. */
const LIKELY_BLANK_MIN_CHANCE = 0.25;

export type LikelyBlanks = {
  gameweek: number;
  /** What causes them, e.g. 'EFL Cup final'. */
  cause: string;
  /** How many of the squad should blank, on average. */
  expected: number;
  /** The players most at risk, likeliest first. */
  players: { name: string; chance: number }[];
};

/** Blanks the cups are likely to hand the squad that FPL hasn't announced
 *  yet (#312). A cup weekend that barely touches the squad is left out. */
export function squadLikelyBlanks(
  squad: readonly SquadMember[],
  fixtures: FixturesUpcomingResponse,
): LikelyBlanks[] {
  return (fixtures.cup_blanks ?? []).flatMap(({ cup, stage, gameweek, clubs }) => {
    const chanceByClub = new Map(
      clubs.map((club) => [club.short_name, club.probability]),
    );
    const chances = squad.map((player) => ({
      name: player.name,
      chance: chanceByClub.get(player.team) ?? 0,
    }));
    const players = chances
      .filter((player) => player.chance >= LIKELY_BLANK_MIN_CHANCE)
      .sort((a, b) => b.chance - a.chance);
    if (players.length === 0) return [];
    const expected = chances.reduce((total, player) => total + player.chance, 0);
    return [{ gameweek, cause: `${cup} ${stage}`, expected, players }];
  });
}
