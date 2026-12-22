import type { ClubMatch, LeagueTableClub } from '../api/leagueTable';
import { darkColors, lightColors } from '../theme/colors';
import {
  FULL_COLOR_GAP,
  biggestGaps,
  clubForms,
  describeGap,
  expectedGap,
  formAxisMax,
  gapAngle,
  gapColor,
  isAwaitingXg,
  leagueAverage,
  longestFormWindow,
  type ClubForm,
  type ExpectedGap,
  type GoalRates,
} from './form';

/** `[scored, conceded, xG, xG conceded]`; leave the xG out for a match
 *  still waiting for it. */
type Match = [number, number, number?, number?];

const club = (shortName: string, matches: Match[]): LeagueTableClub => ({
  position: 0,
  id: 0,
  name: shortName,
  short_name: shortName,
  played: matches.length,
  won: 0,
  drawn: 0,
  lost: 0,
  goals_for: 0,
  goals_against: 0,
  goal_difference: 0,
  points: 0,
  results: [],
  matches: matches.map(
    ([scored, conceded, xg, xgConceded]): ClubMatch => ({
      opponent: 'BHA',
      is_home: true,
      scored,
      conceded,
      xg: xg ?? null,
      xg_conceded: xgConceded ?? null,
    }),
  ),
});

const form = (
  code: string,
  actual: GoalRates,
  expected: GoalRates | null = null,
): ClubForm => ({ code, actual, expected, matches: [] });

const gap = (attack: number, defence: number): ExpectedGap => ({
  attack,
  defence,
  size: Math.hypot(attack, defence),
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

  it('is zero before the season, or without matches from an older backend', () => {
    expect(longestFormWindow([])).toBe(0);
    expect(longestFormWindow([{ ...club('ARS', []), matches: undefined }])).toBe(0);
  });

  it('leaves out a match still waiting for its xG', () => {
    const clubs = [
      club('ARS', [
        [1, 0, 1.2, 0.4],
        [2, 0],
      ]),
    ];
    expect(longestFormWindow(clubs)).toBe(1);
    expect(isAwaitingXg(clubs)).toBe(true);
  });
});

describe('clubForms', () => {
  const arsenal = club('ARS', [
    [0, 2, 1, 1],
    [1, 1, 1, 2],
    [3, 0, 2, 1],
  ]);

  it('averages goals and xG over the last games, listing them newest first', () => {
    const [ars] = clubForms([arsenal], 2);
    expect(ars.actual).toEqual({ scored: 2, conceded: 0.5 });
    expect(ars.expected).toEqual({ scored: 1.5, conceded: 1.5 });
    expect(ars.matches.map((match) => match.scored)).toEqual([3, 1]);
  });

  it('covers the same games with goals as with xG', () => {
    const [ars] = clubForms(
      [
        club('ARS', [
          [1, 0, 1, 1],
          [9, 0],
        ]),
      ],
      1,
    );
    expect(ars.actual.scored).toBe(1);
  });

  it('falls back to goals alone when no match has xG', () => {
    const clubs = [club('ARS', [[2, 1]])];
    expect(clubForms(clubs, 1)[0]).toMatchObject({
      actual: { scored: 2, conceded: 1 },
      expected: null,
    });
    expect(isAwaitingXg(clubs)).toBe(false);
  });

  it('leaves out clubs without a game', () => {
    expect(clubForms([club('AVL', [])], 4)).toEqual([]);
  });
});

describe('leagueAverage', () => {
  it('is the mean of every club', () => {
    const forms = clubForms([club('ARS', [[2, 0]]), club('AVL', [[0, 1]])], 1);
    expect(leagueAverage(forms)).toEqual({ scored: 1, conceded: 0.5 });
  });
});

describe('expectedGap', () => {
  it('is positive both ways when results beat the chances', () => {
    const result = expectedGap(
      form('HUL', { scored: 2, conceded: 1 }, { scored: 1, conceded: 2 }),
    );
    expect(result).toEqual(gap(1, 1));
  });

  it('is null without xG', () => {
    expect(expectedGap(form('HUL', { scored: 2, conceded: 1 }))).toBeNull();
  });
});

describe('biggestGaps', () => {
  it('ranks by distance, so gaps at both ends do not cancel out', () => {
    const level = { scored: 1, conceded: 1 };
    const forms = [
      form('LEV', level, level),
      form('ONE', { scored: 1.5, conceded: 1 }, level),
      form('BOTH', { scored: 2, conceded: 2 }, level),
      form('NONE', level),
    ];
    expect(biggestGaps(forms).map(({ code }) => code)).toEqual(['BOTH', 'ONE']);
    expect(biggestGaps(forms, 1).map(({ code }) => code)).toEqual(['BOTH']);
  });
});

describe('formAxisMax', () => {
  const axisMax = (actual: GoalRates, expected?: GoalRates) =>
    formAxisMax([form('A', actual, expected)], 2.5, 0.5);

  it('keeps the minimum, or reaches past the largest rate to the next step', () => {
    expect(axisMax({ scored: 1, conceded: 1 })).toBe(2.5);
    expect(axisMax({ scored: 3.2, conceded: 0 })).toBe(3.5);
    expect(axisMax({ scored: 0, conceded: 3 })).toBe(3.5);
  });

  it('makes room for xG too', () => {
    expect(axisMax({ scored: 1, conceded: 1 }, { scored: 1, conceded: 2.6 })).toBe(3);
  });
});

describe('gapAngle', () => {
  it('turns clockwise from right, as on screen', () => {
    expect(gapAngle(gap(1, 0))).toBeCloseTo(0);
    expect(gapAngle(gap(0, 1))).toBeCloseTo(-Math.PI / 2);
    expect(gapAngle(gap(0, -1))).toBeCloseTo(Math.PI / 2);
  });
});

describe('gapColor', () => {
  it.each([
    ['inForm', 1, 1],
    ['endToEnd', 1, -1],
    ['struggling', -1, -1],
    ['solid', -1, 1],
  ] as const)('takes the %s hue pointing at that corner', (corner, attack, defence) => {
    for (const colors of [darkColors, lightColors]) {
      expect(gapColor(gap(attack, defence), colors)).toBe(
        colors.formArrow[corner].toLowerCase(),
      );
    }
  });

  it('gives any direction a valid colour, blending between corners', () => {
    const upwards = gapColor(gap(0, FULL_COLOR_GAP), darkColors);
    expect(upwards).toMatch(/^#[0-9a-f]{6}$/);
    expect(upwards).not.toBe(darkColors.formArrow.inForm);
    expect(gapColor(gap(-1, 0), darkColors)).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('fades as the gap shrinks', () => {
    expect(gapColor(gap(0.1, 0.1), darkColors)).not.toBe(gapColor(gap(1, 1), darkColors));
  });
});

describe('describeGap', () => {
  it('says each end in words', () => {
    expect(describeGap(gap(0.55, 0.8))).toBe(
      'Scoring 0.6 more and conceding 0.8 fewer than xG says',
    );
    expect(describeGap(gap(-0.4, -0.7))).toBe(
      'Scoring 0.4 fewer and conceding 0.7 more than xG says',
    );
    expect(describeGap(gap(0.01, 0.8))).toBe(
      'Scoring about the same and conceding 0.8 fewer than xG says',
    );
    expect(describeGap(gap(0.01, -0.02))).toBe('Right in line with their xG');
  });
});
