import type { LeagueTableClub } from '../api/leagueTable';
import {
  clubForms,
  comparedWithFewer,
  formAxisMax,
  formMovers,
  formatRateChange,
  leagueAverage,
  longestFormWindow,
  swingColor,
  type ClubForm,
} from './form';
import { darkColors } from '../theme/colors';

const club = (shortName: string, scores: [number, number][]): LeagueTableClub => ({
  position: 0,
  id: 0,
  name: shortName,
  short_name: shortName,
  played: scores.length,
  won: 0,
  drawn: 0,
  lost: 0,
  goals_for: 0,
  goals_against: 0,
  goal_difference: 0,
  points: 0,
  results: [],
  scores,
});

const form = (code: string, swing: number | null): ClubForm => ({
  code,
  now: { scored: 1, conceded: 1 },
  before: swing == null ? null : { scored: 1, conceded: 1 },
  beforeCount: swing == null ? 0 : 2,
  swing,
});

describe('longestFormWindow', () => {
  it('is the fewest games any club has played', () => {
    expect(
      longestFormWindow([
        club('ARS', [
          [1, 0],
          [2, 2],
        ]),
        club('AVL', [[0, 1]]),
      ]),
    ).toBe(1);
  });

  it('is zero before the season, or without scores from an older backend', () => {
    expect(longestFormWindow([])).toBe(0);
    expect(longestFormWindow([{ ...club('ARS', []), scores: undefined }])).toBe(0);
  });
});

describe('clubForms', () => {
  const arsenal = club('ARS', [
    [0, 2],
    [1, 1],
    [3, 0],
    [2, 0],
  ]);

  it('averages the window and the same number of games before it', () => {
    const [ars] = clubForms([arsenal], 2);
    expect(ars.now).toEqual({ scored: 2.5, conceded: 0 });
    expect(ars.before).toEqual({ scored: 0.5, conceded: 1.5 });
    expect(ars.beforeCount).toBe(2);
    // Goal difference per game went from −1 to +2.5.
    expect(ars.swing).toBeCloseTo(3.5);
  });

  it('compares with fewer earlier games when the season is short', () => {
    const [ars] = clubForms([arsenal], 3);
    expect(ars.beforeCount).toBe(1);
    expect(ars.before).toEqual({ scored: 0, conceded: 2 });
    expect(comparedWithFewer(ars, 3)).toBe(true);
    expect(comparedWithFewer(clubForms([arsenal], 2)[0], 2)).toBe(false);
  });

  it('has nothing to compare when the window covers the whole season', () => {
    const [ars] = clubForms([arsenal], 4);
    expect(ars.before).toBeNull();
    expect(ars.swing).toBeNull();
    expect(comparedWithFewer(ars, 4)).toBe(false);
  });

  it('leaves out clubs without a game', () => {
    expect(clubForms([club('AVL', [])], 4)).toEqual([]);
  });
});

describe('leagueAverage', () => {
  it('is the mean of every club now', () => {
    const forms = clubForms([club('ARS', [[2, 0]]), club('AVL', [[0, 1]])], 1);
    expect(leagueAverage(forms)).toEqual({ scored: 1, conceded: 0.5 });
  });
});

describe('formMovers', () => {
  it('takes the biggest swings each way, biggest first', () => {
    const movers = formMovers(
      [form('A', 2), form('B', -1), form('C', 0.5), form('D', -3), form('E', null)],
      2,
    );
    expect(movers.risers.map((m) => m.code)).toEqual(['A', 'C']);
    expect(movers.fallers.map((m) => m.code)).toEqual(['D', 'B']);
  });

  it('never lists a club that did not move that way', () => {
    const movers = formMovers([form('A', 1), form('B', 0)], 3);
    expect(movers.risers.map((m) => m.code)).toEqual(['A']);
    expect(movers.fallers).toEqual([]);
  });
});

describe('formAxisMax', () => {
  it('keeps the minimum, or reaches past the largest rate to the next step', () => {
    expect(formAxisMax([form('A', 0)], 2.5, 0.5)).toBe(2.5);
    const busy: ClubForm = { ...form('B', 0), now: { scored: 3.2, conceded: 0 } };
    expect(formAxisMax([busy], 2.5, 0.5)).toBe(3.5);
    const onAStep: ClubForm = { ...form('C', 0), now: { scored: 0, conceded: 3 } };
    expect(formAxisMax([onAStep], 2.5, 0.5)).toBe(3.5);
  });
});

describe('formatRateChange', () => {
  it('signs with a true minus and drops the sign at zero', () => {
    expect(formatRateChange(1.46)).toBe('+1.5');
    expect(formatRateChange(-0.3)).toBe('−0.3');
    expect(formatRateChange(-0.01)).toBe('0.0');
  });
});

describe('swingColor', () => {
  it('is muted without a change, and full mint or coral past the full swing', () => {
    expect(swingColor(null, darkColors)).toBe(darkColors.textMuted);
    expect(swingColor(0, darkColors)).toBe(darkColors.textMuted);
    expect(swingColor(5, darkColors)).toBe(darkColors.goodText);
    expect(swingColor(-5, darkColors)).toBe(darkColors.badText);
  });
});
