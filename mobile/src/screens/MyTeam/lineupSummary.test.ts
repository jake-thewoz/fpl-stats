import type { Lineup, LineupSlot } from './lineup';
import {
  formatPrice,
  lineupChanges,
  suggestedSummary,
  wildcardSummary,
} from './lineupSummary';
import type { MyTeamRow } from './types';
import type { WildcardSuggestion } from './wildcard';

const slot = (name: string, change?: LineupSlot['change']): LineupSlot => ({
  row: { name } as MyTeamRow,
  isCaptain: false,
  isViceCaptain: false,
  change,
});

const lineup: Lineup = {
  starters: [slot('Haaland'), slot('Tzolakis', 'in'), slot('Silva', 'in')],
  bench: [slot('Trafford', 'out'), slot('João Pedro', 'out')],
};

describe('lineupChanges', () => {
  it('names who starts and who is benched', () => {
    expect(lineupChanges(lineup)).toEqual({
      starts: ['Tzolakis', 'Silva'],
      benches: ['Trafford', 'João Pedro'],
    });
  });
});

describe('suggestedSummary', () => {
  it('leads with the gameweek and the gain', () => {
    expect(
      suggestedSummary({ lineup, suggestedScore: 63.1, currentScore: 56.4 }, 'xp', 17),
    ).toBe('GW 17 · +6.7 xP vs yours · 2 changes');
  });

  it('says so when the XI is already the best', () => {
    const same = { starters: [slot('Haaland')], bench: [] };
    expect(
      suggestedSummary(
        { lineup: same, suggestedScore: 50, currentScore: 50 },
        'xp',
        null,
      ),
    ).toBe('Same xP as yours · no changes');
  });
});

describe('wildcardSummary', () => {
  it('counts transfers and shows the cost', () => {
    const suggestion: WildcardSuggestion = {
      lineup,
      cost: 99.5,
      score: 83.6,
      incoming: [],
      outgoing: Array.from({ length: 11 }, () => ({}) as MyTeamRow),
      optimal: true,
    };
    expect(wildcardSummary(suggestion, 'xp_h5')).toBe(
      '83.6 xP·5 · 11 transfers · £99.5m',
    );
    expect(wildcardSummary(suggestion, 'form')).toMatch(/^[\d.]+ Form · 11 transfers/);
  });
});

it('formats prices to one decimal', () => {
  expect(formatPrice(102.4)).toBe('£102.4m');
});
