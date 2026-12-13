import type { LeagueTableClub } from '../api/leagueTable';
import {
  RECENT_RESULT_COUNT,
  formatGoalDifference,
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
