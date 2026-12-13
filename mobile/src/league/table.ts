import type { LeagueTableClub, MatchResult } from '../api/leagueTable';

/** Results shown in a row's form strip, most recent last. */
export const RECENT_RESULT_COUNT = 5;
/** The Champions League places at the top of the table. */
export const TOP_ZONE_PLACES = 4;
export const RELEGATION_PLACES = 3;

export type TableZone = 'top' | 'relegation' | null;

export function recentResults(
  results: readonly MatchResult[],
  count = RECENT_RESULT_COUNT,
): MatchResult[] {
  return results.slice(-count);
}

export function tableZone(position: number, clubCount: number): TableZone {
  if (position <= TOP_ZONE_PLACES) return 'top';
  if (position > clubCount - RELEGATION_PLACES) return 'relegation';
  return null;
}

/** "+3", "0", "−4": signed with a true minus so the column lines up. */
export function formatGoalDifference(goalDifference: number): string {
  if (goalDifference > 0) return `+${goalDifference}`;
  if (goalDifference < 0) return `−${Math.abs(goalDifference)}`;
  return '0';
}

export type SpreadPin = {
  shortName: string;
  points: number;
  /** 0 for the first club on its points total, 1 for the next, … so
   *  clubs level on points stack instead of covering each other. */
  stackIndex: number;
};

export type Spread = {
  low: number;
  high: number;
  pins: SpreadPin[];
};

/** Every club placed by points, for the spread strip. Null when there are
 *  no clubs. */
export function pointsSpread(clubs: readonly LeagueTableClub[]): Spread | null {
  if (clubs.length === 0) return null;
  const points = clubs.map((club) => club.points);
  const seenAtPoints = new Map<number, number>();
  const pins = clubs.map((club) => {
    const stackIndex = seenAtPoints.get(club.points) ?? 0;
    seenAtPoints.set(club.points, stackIndex + 1);
    return { shortName: club.short_name, points: club.points, stackIndex };
  });
  return { low: Math.min(...points), high: Math.max(...points), pins };
}

/** The deepest stack in a spread: how many clubs share one points total. */
export function tallestStack(spread: Spread): number {
  return Math.max(...spread.pins.map((pin) => pin.stackIndex + 1));
}

export const POINTS_PER_WIN = 3;
/** How many wins' reach the ladder shades above and below a row. */
export const LADDER_WINS_SHOWN = 2;

export type LadderRow = {
  points: number;
  /** Short names of the clubs on these points, in table order. Empty for a
   *  points total nobody has: those rows are the gaps between clubs. */
  clubs: string[];
};

/** One row per points total from the leader's down to the bottom club's,
 *  so the empty rows show how far apart clubs really are. */
export function ladderRows(clubs: readonly LeagueTableClub[]): LadderRow[] {
  if (clubs.length === 0) return [];
  const byPoints = new Map<number, string[]>();
  for (const club of clubs) {
    byPoints.set(club.points, [...(byPoints.get(club.points) ?? []), club.short_name]);
  }
  const points = clubs.map((club) => club.points);
  const rows: LadderRow[] = [];
  for (let total = Math.max(...points); total >= Math.min(...points); total -= 1) {
    rows.push({ points: total, clubs: byPoints.get(total) ?? [] });
  }
  return rows;
}

export type LadderBand = {
  direction: 'up' | 'down';
  /** 1 within one win of the selected row, 2 within two, … */
  wins: number;
};

/** Which band a row falls in, seen from the selected row: clubs above it
 *  that one or two wins could reach, and clubs below that could catch it.
 *  Null for the selected row itself and rows out of reach. */
export function ladderBand(rowPoints: number, selectedPoints: number): LadderBand | null {
  const gap = rowPoints - selectedPoints;
  if (gap === 0) return null;
  const wins = Math.ceil(Math.abs(gap) / POINTS_PER_WIN);
  if (wins > LADDER_WINS_SHOWN) return null;
  return { direction: gap > 0 ? 'up' : 'down', wins };
}
