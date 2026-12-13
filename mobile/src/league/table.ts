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
