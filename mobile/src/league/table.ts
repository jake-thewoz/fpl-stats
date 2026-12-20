import type { LeagueTableClub, LiveMatch, MatchResult } from '../api/leagueTable';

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

export type FormStripItem = { result: MatchResult; live: boolean };

/** The row's form strip: the last few settled results, with a match in
 *  play taking the final slot at its current result. */
export function formStrip(
  club: Pick<LeagueTableClub, 'results' | 'live'>,
  count = RECENT_RESULT_COUNT,
): FormStripItem[] {
  const live = club.live ?? null;
  const settled = recentResults(club.results, live ? count - 1 : count).map((result) => ({
    result,
    live: false,
  }));
  return live ? [...settled, { result: live.result, live: true }] : settled;
}

/** Club short name → its match in play, for clubs playing now. */
export function liveMatches(clubs: readonly LeagueTableClub[]): Map<string, LiveMatch> {
  const matches = new Map<string, LiveMatch>();
  for (const club of clubs) {
    if (club.live) matches.set(club.short_name, club.live);
  }
  return matches;
}

/** "2–1 v AVL" at home, "2–1 @ AVL" away, the club's goals first. */
export function formatLiveScore(live: LiveMatch): string {
  return `${live.scored}–${live.conceded} ${live.home ? 'v' : '@'} ${live.opponent_short_name}`;
}

/** Spoken form of `formatLiveScore`: "playing now, 2–1 at home to AVL". */
export function liveScoreLabel(live: LiveMatch): string {
  const where = live.home ? 'at home to' : 'away at';
  return `playing now, ${live.scored}–${live.conceded} ${where} ${live.opponent_short_name}`;
}

/** How often the League tab polls the table: every `liveMs` while a match
 *  is in play, or while the gameweek is live (so the first kickoff shows
 *  up without a pull), and not at all otherwise. */
export function tableRefetchInterval(
  tableLive: boolean,
  gameweekLive: boolean,
  liveMs: number,
): number | false {
  return tableLive || gameweekLive ? liveMs : false;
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

export type TableSortKey =
  | 'position'
  | 'club'
  | 'played'
  | 'goalDifference'
  | 'points'
  | 'form';
export type TableSortDir = 'asc' | 'desc';
export type TableSort = { key: TableSortKey; dir: TableSortDir };

/** Table order, as the league ranks it. */
export const DEFAULT_TABLE_SORT: TableSort = { key: 'position', dir: 'asc' };

/** The direction a column sorts in on first tap: best first, so position
 *  and club name ascend and the counts descend. */
const NATURAL_DIR: Record<TableSortKey, TableSortDir> = {
  position: 'asc',
  club: 'asc',
  played: 'desc',
  goalDifference: 'desc',
  points: 'desc',
  form: 'desc',
};

const RESULT_POINTS: Record<MatchResult, number> = { W: POINTS_PER_WIN, D: 1, L: 0 };

/** Points from the results the form strip shows: the last five, with a
 *  match in play at its current result. */
export function formPoints(club: Pick<LeagueTableClub, 'results' | 'live'>): number {
  return formStrip(club).reduce((sum, item) => sum + RESULT_POINTS[item.result], 0);
}

/** Tapping the sorted column flips it; tapping another sorts by it in its
 *  natural direction. */
export function nextTableSort(current: TableSort, key: TableSortKey): TableSort {
  if (current.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { key, dir: NATURAL_DIR[key] };
}

function sortValue(club: LeagueTableClub, key: Exclude<TableSortKey, 'club'>): number {
  switch (key) {
    case 'position':
      return club.position;
    case 'played':
      return club.played;
    case 'goalDifference':
      return club.goal_difference;
    case 'points':
      return club.points;
    case 'form':
      return formPoints(club);
  }
}

/** The clubs in the chosen order. Ties keep table order, whichever way the
 *  column runs, so level clubs never swap places on a flip. */
export function sortTable(
  clubs: readonly LeagueTableClub[],
  sort: TableSort,
): LeagueTableClub[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...clubs].sort((a, b) => {
    const compared =
      sort.key === 'club'
        ? a.short_name.localeCompare(b.short_name)
        : sortValue(a, sort.key) - sortValue(b, sort.key);
    return sign * compared || a.position - b.position;
  });
}
