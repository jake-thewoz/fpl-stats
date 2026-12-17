import { activeFilterChips, activeFilterCount, applyFilters } from './apply';
import { FIELD_DEFS } from './fields';
import {
  ALL_POSITIONS,
  isNailed,
  priceCap,
  quickFilterChipIds,
  quickPosition,
  stepPriceCap,
  withPriceCap,
  withQuickPosition,
} from './quickFilters';
import { EMPTY_FILTER, type JoinedPlayer } from './types';

function player(id: number, starts: number | null, extra: Partial<JoinedPlayer> = {}) {
  return {
    id,
    name: `P${id}`,
    team: 'ARS',
    position: 'MID',
    price: 6,
    stats: starts == null ? null : { starts },
    ...extra,
  } as JoinedPlayer;
}

const BOUNDS = { cheapest: 3.9, dearest: 14.6 };

describe('isNailed', () => {
  it('needs starts in at least three gameweeks of four', () => {
    expect(isNailed(player(1, 12), 16)).toBe(true);
    expect(isNailed(player(1, 11), 16)).toBe(false);
  });

  it('passes everyone before the first gameweek', () => {
    expect(isNailed(player(1, 0), 0)).toBe(true);
    expect(isNailed(player(1, 0), null)).toBe(true);
  });

  it('fails a player whose starts have not loaded', () => {
    expect(isNailed(player(1, null), 16)).toBe(false);
  });
});

describe('applyFilters with quick filters', () => {
  const players = [player(1, 15), player(2, 4), player(3, 15)];

  it('keeps only nailed starters', () => {
    const nailed = applyFilters(
      players,
      { ...EMPTY_FILTER, nailedOnly: true },
      { gameweeksPlayed: 16 },
    );
    expect(nailed.map((p) => p.id)).toEqual([1, 3]);
  });

  it('hides owned players, and nobody without a squad', () => {
    const filters = { ...EMPTY_FILTER, hideOwned: true };
    expect(
      applyFilters(players, filters, { ownedIds: new Set([3]) }).map((p) => p.id),
    ).toEqual([1, 2]);
    expect(applyFilters(players, filters, { ownedIds: null })).toHaveLength(3);
  });
});

describe('position control', () => {
  it('shows All, one position, or nothing for several', () => {
    expect(quickPosition(EMPTY_FILTER)).toBe(ALL_POSITIONS);
    expect(quickPosition({ ...EMPTY_FILTER, positions: ['DEF'] })).toBe('DEF');
    expect(quickPosition({ ...EMPTY_FILTER, positions: ['DEF', 'MID'] })).toBeNull();
  });

  it('All clears the position filter', () => {
    const def = withQuickPosition(EMPTY_FILTER, 'DEF');
    expect(def.positions).toEqual(['DEF']);
    expect(withQuickPosition(def, ALL_POSITIONS).positions).toEqual([]);
  });
});

describe('price cap', () => {
  it('steps down from no cap to just under the dearest player', () => {
    expect(stepPriceCap(null, 'down', BOUNDS)).toBe(14.5);
    expect(stepPriceCap(8, 'down', BOUNDS)).toBe(7.5);
  });

  it('never drops below the cheapest player', () => {
    expect(stepPriceCap(4, 'down', BOUNDS)).toBe(4);
  });

  it('removes the cap when stepping past the dearest player', () => {
    expect(stepPriceCap(14.5, 'up', BOUNDS)).toBeNull();
    expect(stepPriceCap(8, 'up', BOUNDS)).toBe(8.5);
    expect(stepPriceCap(null, 'up', BOUNDS)).toBeNull();
  });

  it('reads and writes the price range filter', () => {
    const capped = withPriceCap(EMPTY_FILTER, 8);
    expect(capped.ranges.price).toEqual({ min: null, max: 8 });
    expect(priceCap(capped)).toBe(8);
    expect(withPriceCap(capped, null).ranges.price).toBeUndefined();
  });

  it("doesn't claim a range with a minimum from the Filter dialog", () => {
    expect(
      priceCap({ ...EMPTY_FILTER, ranges: { price: { min: 5, max: 8 } } }),
    ).toBeNull();
  });
});

describe('quickFilterChipIds', () => {
  it('hides chips the quick filters show, and keeps the rest counted', () => {
    const filters = {
      ...withPriceCap(withQuickPosition(EMPTY_FILTER, 'MID'), 8),
      teams: ['ARS'],
      nailedOnly: true,
    };
    expect(activeFilterChips(filters)).toHaveLength(4);
    expect(activeFilterCount(filters, quickFilterChipIds(filters))).toBe(1);
  });

  it('hides only the position chip when the screen shows only position', () => {
    const filters = {
      ...withPriceCap(withQuickPosition(EMPTY_FILTER, 'MID'), 8),
      nailedOnly: true,
    };
    expect(activeFilterCount(filters, quickFilterChipIds(filters, 'position'))).toBe(2);
  });
});

describe('return rate sample', () => {
  it('shows returns out of starts under the rate', () => {
    const p = player(1, 15, {
      stats: { return_rate: 67, returns: 10, return_starts: 15 },
    });
    expect(FIELD_DEFS.return_rate.sample?.(p)).toBe('10/15');
  });

  it('is blank before the counts load', () => {
    const p = player(1, 15, { stats: { return_rate: 67 } });
    expect(FIELD_DEFS.return_rate.sample?.(p)).toBeNull();
  });
});
