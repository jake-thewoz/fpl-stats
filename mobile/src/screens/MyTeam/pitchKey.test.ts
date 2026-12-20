import type { Lineup, LineupSlot } from './lineup';
import { formatHolders, PITCH_KEY, pitchKeyHolders, splitPitchKey } from './pitchKey';
import type { TileDecor } from './tileDecor';
import type { MyTeamRow } from './types';

function slot(id: number, name: string, team: string, extra: Partial<LineupSlot> = {}) {
  return {
    row: { id, name, team } as MyTeamRow,
    isCaptain: false,
    isViceCaptain: false,
    ...extra,
  } satisfies LineupSlot;
}

function decor(overrides: Partial<TileDecor> = {}): TileDecor {
  return {
    events: [],
    bonusConfirmed: 0,
    bonusProvisional: 0,
    isTopScorer: false,
    inDreamTeam: false,
    returned: false,
    autoSub: null,
    ...overrides,
  };
}

const lineup: Lineup = {
  starters: [
    slot(1, 'Haaland', 'MCI', { isCaptain: true }),
    slot(2, 'De Cuyper', 'BHA'),
    slot(3, 'Gabriel', 'ARS'),
  ],
  bench: [slot(4, 'Silva', 'BOU')],
};

const decorById = new Map<number, TileDecor>([
  [
    1,
    decor({
      events: ['goal', 'goal'],
      bonusConfirmed: 3,
      returned: true,
      inDreamTeam: true,
    }),
  ],
  [2, decor({ events: ['goal', 'cleanSheet'], isTopScorer: true, returned: true })],
  [3, decor({ bonusProvisional: 2 })],
  [4, decor({ events: ['goal'], returned: true })],
]);

describe('pitchKeyHolders', () => {
  it('lists who carries each symbol once, starters first', () => {
    const holders = pitchKeyHolders(
      lineup,
      decorById,
      new Map([
        ['ARS', 'live'],
        ['MCI', 'done'],
      ]),
    );
    expect(holders.get('goal')).toEqual(['Haaland', 'De Cuyper', 'Silva']);
    expect(holders.get('captain')).toEqual(['Haaland']);
    expect(holders.get('bonusProvisional')).toEqual(['Gabriel']);
    expect(holders.get('live')).toEqual(['Gabriel']);
    expect(holders.get('done')).toEqual(['Haaland']);
    expect(holders.has('redCard')).toBe(false);
  });
});

describe('splitPitchKey', () => {
  it('puts every key entry in exactly one group, in key order', () => {
    const { onPitch, others } = splitPitchKey(pitchKeyHolders(lineup, decorById));
    expect(onPitch.length + others.length).toBe(PITCH_KEY.length);
    expect(onPitch.map((e) => e.symbol)).toEqual([
      'goal',
      'cleanSheet',
      'bonusConfirmed',
      'bonusProvisional',
      'captain',
      'topScorer',
      'dreamTeam',
      'returned',
    ]);
  });

  it('has unique symbols', () => {
    const symbols = PITCH_KEY.map((e) => e.symbol);
    expect(new Set(symbols).size).toBe(symbols.length);
  });
});

describe('formatHolders', () => {
  it.each([
    [[], ''],
    [['A'], 'A'],
    [['A', 'B'], 'A and B'],
    [['A', 'B', 'C'], 'A, B and C'],
    [['A', 'B', 'C', 'D', 'E'], 'A, B, C and 2 more'],
  ])('%j → %s', (names, expected) => {
    expect(formatHolders(names)).toBe(expected);
  });
});
