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

/** Below this chance a possible blank or double isn't worth naming. */
const LIKELY_MIN_CHANCE = 0.25;

export type LikelyWeek = {
  gameweek: number;
  kind: 'blank' | 'double';
  /** What causes it, e.g. 'EFL Cup final'. */
  cause: string;
  /** How many of the squad it should hit, on average. */
  expected: number;
  /** The players it's likeliest to hit, likeliest first. */
  players: { name: string; chance: number }[];
  /** For a blank whose match could be replayed in any of several weeks. */
  replayGameweeks: number[];
};

/**
 * Blanks and doubles the cups are likely to hand the squad that FPL hasn't
 * announced yet (#312), soonest first. A match lost to a cup comes back as
 * a double, so where the replay week is clear the same players get a
 * double there. A cup weekend that barely touches the squad is left out.
 */
export function squadLikelyWeeks(
  squad: readonly SquadMember[],
  fixtures: FixturesUpcomingResponse,
): LikelyWeek[] {
  const weeks = (fixtures.cup_blanks ?? []).flatMap((prediction): LikelyWeek[] => {
    const { cup, stage, gameweek, clubs, replay_gameweeks: replays = [] } = prediction;
    const chanceByClub = new Map(
      clubs.map((club) => [club.short_name, club.probability]),
    );
    const chances = squad.map((player) => ({
      name: player.name,
      chance: chanceByClub.get(player.team) ?? 0,
    }));
    const players = chances
      .filter((player) => player.chance >= LIKELY_MIN_CHANCE)
      .sort((a, b) => b.chance - a.chance);
    if (players.length === 0) return [];
    const expected = chances.reduce((total, player) => total + player.chance, 0);
    const cause = `${cup} ${stage}`;
    const blank: LikelyWeek = {
      gameweek,
      kind: 'blank',
      cause,
      expected,
      players,
      replayGameweeks: replays.length > 1 ? replays : [],
    };
    if (replays.length !== 1) return [blank];
    return [
      blank,
      {
        gameweek: replays[0],
        kind: 'double',
        cause: `Moved from GW${gameweek} by the ${cause}`,
        expected,
        players,
        replayGameweeks: [],
      },
    ];
  });
  return weeks.sort((a, b) => a.gameweek - b.gameweek);
}

/** Gameweeks as text, runs joined: [25, 32, 33, 34] is 'GW25 or GW32–34'. */
export function formatGameweeks(gameweeks: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const gameweek of gameweeks) {
    const run = runs[runs.length - 1];
    if (run && gameweek === run[1] + 1) run[1] = gameweek;
    else runs.push([gameweek, gameweek]);
  }
  return runs
    .map(([first, last]) => (first === last ? `GW${first}` : `GW${first}–${last}`))
    .join(' or ');
}
