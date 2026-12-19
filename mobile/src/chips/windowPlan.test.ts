import type { ChipWindow } from '../api/entryChips';
import type { GameweekChipValues } from './outlook';
import { availableChips, bestChipOrder, closingWindow } from './windowPlan';

const values = (
  gameweek: number,
  freeHit: number,
  benchBoost: number,
  tripleCaptain: number,
): GameweekChipValues => ({
  gameweek,
  freeHit,
  benchBoost,
  tripleCaptain,
  captain: null,
});

// A real squad's numbers for GW17–20, December 2026.
const OUTLOOK = [
  values(17, 9.3, 6.9, 5.2),
  values(18, 9.4, 7.2, 5.2),
  values(19, 11.0, 7.9, 5.5),
  values(20, 9.0, 7.8, 5.3),
];

const window = (
  id: number,
  name: ChipWindow['name'],
  start: number,
  stop: number,
  used: number | null = null,
): ChipWindow => ({
  id,
  name,
  number: 1,
  start_event: start,
  stop_event: stop,
  used_event: used,
});

// This season's rules: two of each chip, split at GW19/20.
const SEASON = [
  window(1, 'wildcard', 2, 19, 9),
  window(2, 'wildcard', 20, 38),
  window(3, 'freehit', 2, 19),
  window(4, 'bboost', 1, 19),
  window(5, '3xc', 1, 19),
  window(6, 'freehit', 20, 38),
  window(7, 'bboost', 20, 38),
  window(8, '3xc', 20, 38),
];

describe('closingWindow', () => {
  it('finds the first-half chips closing at GW19', () => {
    expect(closingWindow(SEASON, [17, 18, 19, 20, 21])).toEqual({
      stopEvent: 19,
      gameweeks: [17, 18, 19],
      chips: ['freehit', 'bboost', '3xc'],
      wildcardAlsoCloses: false,
    });
  });

  it('flags an unused wildcard closing with them', () => {
    const unusedWildcard = SEASON.map((w) =>
      w.id === 1 ? { ...w, used_event: null } : w,
    );
    expect(closingWindow(unusedWildcard, [17, 18, 19])?.wildcardAlsoCloses).toBe(true);
  });

  it('is null when no window ends in view', () => {
    expect(closingWindow(SEASON, [21, 22, 23, 24, 25])).toBeNull();
  });

  it('skips chips already played', () => {
    const played = SEASON.map((w) => (w.id === 4 ? { ...w, used_event: 16 } : w));
    expect(closingWindow(played, [17, 18, 19])?.chips).toEqual(['freehit', '3xc']);
  });
});

describe('availableChips', () => {
  it('lists unused chips open that week', () => {
    expect(availableChips(SEASON, 19).map((w) => w.id)).toEqual([3, 4, 5]);
    expect(availableChips(SEASON, 20).map((w) => w.id)).toEqual([2, 6, 7, 8]);
  });
});

describe('bestChipOrder', () => {
  it('plays one chip a week for the most extra points', () => {
    const order = bestChipOrder(OUTLOOK.slice(0, 3), ['freehit', 'bboost', '3xc']);
    expect(order?.picks).toEqual([
      { gameweek: 17, chip: '3xc', gain: 5.2 },
      { gameweek: 18, chip: 'bboost', gain: 7.2 },
      { gameweek: 19, chip: 'freehit', gain: 11.0 },
    ]);
    expect(order?.total).toBeCloseTo(23.4);
    expect(order?.worstTotal).toBeCloseTo(21.8);
  });

  it('drops the least valuable chip when weeks run short', () => {
    const order = bestChipOrder(OUTLOOK.slice(1, 3), ['freehit', 'bboost', '3xc']);
    expect(order?.picks.map((pick) => pick.chip)).toEqual(['bboost', 'freehit']);
  });

  it('may skip a week when there are more weeks than chips', () => {
    const order = bestChipOrder(OUTLOOK, ['freehit']);
    expect(order?.picks).toEqual([{ gameweek: 19, chip: 'freehit', gain: 11.0 }]);
  });

  it('leaves out a chip with no number that week', () => {
    const noFreeHit = OUTLOOK.slice(0, 1).map((v) => ({ ...v, freeHit: null }));
    expect(bestChipOrder(noFreeHit, ['freehit', '3xc'])?.picks).toEqual([
      { gameweek: 17, chip: '3xc', gain: 5.2 },
    ]);
  });

  it('is null with nothing to play', () => {
    expect(bestChipOrder(OUTLOOK, [])).toBeNull();
  });
});
