import type { LeagueTableClub, LiveMatch } from '../api/leagueTable';
import {
  RECENT_RESULT_COUNT,
  formStrip,
  formatGoalDifference,
  formatLiveScore,
  liveMatches,
  liveScoreLabel,
  tableRefetchInterval,
  ladderBand,
  ladderRows,
  pointsSpread,
  recentResults,
  tableZone,
  tallestStack,
} from './table';

const club = (shortName: string, points: number): LeagueTableClub => ({
  position: 0,
  id: 0,
  name: shortName,
  short_name: shortName,
  played: 0,
  won: 0,
  drawn: 0,
  lost: 0,
  goals_for: 0,
  goals_against: 0,
  goal_difference: 0,
  points,
  results: [],
});

describe('recentResults', () => {
  it('keeps the latest results, oldest first', () => {
    expect(recentResults(['L', 'W', 'D', 'W', 'W', 'L', 'D'])).toEqual([
      'D',
      'W',
      'W',
      'L',
      'D',
    ]);
  });

  it('returns what there is early in the season', () => {
    expect(recentResults(['W', 'D'])).toHaveLength(2);
    expect(RECENT_RESULT_COUNT).toBe(5);
  });
});

describe('tableZone', () => {
  it('marks the top four and the bottom three of twenty', () => {
    expect(tableZone(4, 20)).toBe('top');
    expect(tableZone(5, 20)).toBeNull();
    expect(tableZone(17, 20)).toBeNull();
    expect(tableZone(18, 20)).toBe('relegation');
  });
});

describe('formatGoalDifference', () => {
  it('signs every non-zero difference', () => {
    expect(formatGoalDifference(3)).toBe('+3');
    expect(formatGoalDifference(0)).toBe('0');
    expect(formatGoalDifference(-4)).toBe('−4');
  });
});

describe('pointsSpread', () => {
  it('stacks clubs level on points and finds the range', () => {
    const spread = pointsSpread([club('ARS', 31), club('BRE', 22), club('CHE', 22)]);
    expect(spread?.low).toBe(22);
    expect(spread?.high).toBe(31);
    expect(spread?.pins.map((pin) => pin.stackIndex)).toEqual([0, 0, 1]);
    expect(spread && tallestStack(spread)).toBe(2);
  });

  it('is null without clubs', () => {
    expect(pointsSpread([])).toBeNull();
  });
});

describe('ladderRows', () => {
  it('has a row for every points total, empty where nobody sits', () => {
    const rows = ladderRows([club('ARS', 31), club('MCI', 27), club('LIV', 27)]);
    expect(rows.map((row) => row.points)).toEqual([31, 30, 29, 28, 27]);
    expect(rows[1].clubs).toEqual([]);
    expect(rows[4].clubs).toEqual(['MCI', 'LIV']);
  });

  it('is empty without clubs', () => {
    expect(ladderRows([])).toEqual([]);
  });
});

describe('ladderBand', () => {
  it('splits rows above and below into one-win and two-win reach', () => {
    expect(ladderBand(23, 22)).toEqual({ direction: 'up', wins: 1 });
    expect(ladderBand(25, 22)).toEqual({ direction: 'up', wins: 1 });
    expect(ladderBand(26, 22)).toEqual({ direction: 'up', wins: 2 });
    expect(ladderBand(28, 22)).toEqual({ direction: 'up', wins: 2 });
    expect(ladderBand(19, 22)).toEqual({ direction: 'down', wins: 1 });
    expect(ladderBand(16, 22)).toEqual({ direction: 'down', wins: 2 });
  });

  it('leaves the selected row and rows out of reach unshaded', () => {
    expect(ladderBand(22, 22)).toBeNull();
    expect(ladderBand(29, 22)).toBeNull();
    expect(ladderBand(15, 22)).toBeNull();
  });
});

const liveMatch = (overrides: Partial<LiveMatch> = {}): LiveMatch => ({
  opponent_id: 2,
  opponent_short_name: 'AVL',
  home: true,
  scored: 2,
  conceded: 1,
  result: 'W',
  ...overrides,
});

describe('formStrip', () => {
  it('shows the last five settled results when not playing', () => {
    expect(formStrip({ results: ['L', 'W', 'D', 'W', 'W', 'L'], live: null })).toEqual(
      ['W', 'D', 'W', 'W', 'L'].map((result) => ({ result, live: false })),
    );
  });

  it('gives the final slot to the match in play', () => {
    const strip = formStrip({
      results: ['L', 'W', 'D', 'W', 'W', 'L'],
      live: liveMatch({ result: 'D' }),
    });
    expect(strip).toHaveLength(RECENT_RESULT_COUNT);
    expect(strip.slice(0, 4).map((item) => item.result)).toEqual(['D', 'W', 'W', 'L']);
    expect(strip[4]).toEqual({ result: 'D', live: true });
  });

  it('works for a first match in play, or a backend without `live`', () => {
    expect(formStrip({ results: [], live: liveMatch() })).toEqual([
      { result: 'W', live: true },
    ]);
    expect(formStrip({ results: ['W'] })).toEqual([{ result: 'W', live: false }]);
  });
});

describe('liveMatches', () => {
  it('maps only the clubs playing now', () => {
    const match = liveMatch();
    const matches = liveMatches([{ ...club('ARS', 3), live: match }, club('BRE', 0)]);
    expect([...matches.keys()]).toEqual(['ARS']);
    expect(matches.get('ARS')).toBe(match);
  });
});

describe('formatLiveScore', () => {
  it('puts the club first, v at home and @ away', () => {
    expect(formatLiveScore(liveMatch())).toBe('2–1 v AVL');
    expect(formatLiveScore(liveMatch({ home: false, scored: 0, conceded: 3 }))).toBe(
      '0–3 @ AVL',
    );
    expect(liveScoreLabel(liveMatch({ home: false }))).toBe(
      'playing now, 2–1 away at AVL',
    );
  });
});

describe('tableRefetchInterval', () => {
  it('polls while a match is in play or the gameweek is live', () => {
    expect(tableRefetchInterval(true, false, 60_000)).toBe(60_000);
    expect(tableRefetchInterval(false, true, 60_000)).toBe(60_000);
    expect(tableRefetchInterval(false, false, 60_000)).toBe(false);
  });
});
