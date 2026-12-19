import type { ChipName, ChipWindow } from '../api/entryChips';
import type { GameweekChipValues } from './outlook';
import { bestBets, nextGameweekAt, seasonCalendar } from './plan';

const FIRST_SET_END = 19;
const LAST_GAMEWEEK = 38;

function window(
  id: number,
  name: ChipName,
  set: 1 | 2,
  usedEvent: number | null = null,
): ChipWindow {
  return {
    id,
    name,
    number: 1,
    // As FPL has it: the first wildcard opens a week after the others.
    start_event: set === 1 ? (name === 'wildcard' ? 2 : 1) : FIRST_SET_END + 1,
    stop_event: set === 1 ? FIRST_SET_END : LAST_GAMEWEEK,
    used_event: usedEvent,
  };
}

const WINDOWS: ChipWindow[] = [
  window(1, 'wildcard', 1, 12),
  window(2, 'bboost', 1),
  window(3, '3xc', 1),
  window(4, 'freehit', 1),
  window(5, 'wildcard', 2),
  window(6, 'bboost', 2),
  window(7, '3xc', 2),
  window(8, 'freehit', 2),
];

function values(
  gameweek: number,
  benchBoost: number,
  tripleCaptain: number,
  freeHit: number,
): GameweekChipValues {
  return { gameweek, benchBoost, tripleCaptain, freeHit, captain: null };
}

const OUTLOOK = [
  values(17, 11.1, 6.3, 2.1),
  values(18, 10.1, 6.3, 2.2),
  values(19, 9.3, 6.8, 3.2),
  values(20, 9.1, 5.9, 2.0),
];

describe('bestBets', () => {
  it('plans every open chip inside its set, one a week', () => {
    const plan = bestBets(WINDOWS, OUTLOOK, 17);

    expect(plan?.bets.map((bet) => [bet.chip, bet.gameweek])).toEqual([
      ['bboost', 17],
      ['3xc', 18],
      ['freehit', 19],
    ]);
    expect(plan?.total).toBeCloseTo(20.6);
    expect(plan?.stopEvent).toBe(FIRST_SET_END);
    expect(plan?.deadlinesLeft).toBe(3);
    expect(plan?.urgency).toBe('noSpare');
    expect(plan?.played).toEqual([{ chip: 'wildcard', gameweek: 12 }]);
  });

  it('lists the wildcard without a week, after the weekly chips', () => {
    const plan = bestBets(WINDOWS, OUTLOOK, FIRST_SET_END + 1);

    expect(plan?.bets.map((bet) => bet.chip)).toEqual([
      'bboost',
      'wildcard',
      'freehit',
      '3xc',
    ]);
    expect(plan?.bets[1]).toEqual({ chip: 'wildcard', gameweek: null, gain: null });
    expect(plan?.urgency).toBe('relaxed');
  });

  it('flags the last chip on the last deadline', () => {
    const lastOne = WINDOWS.map((w) =>
      w.id === 2 ? { ...w, used_event: 17 } : w.id === 3 ? { ...w, used_event: 18 } : w,
    );

    const plan = bestBets(lastOne, OUTLOOK, FIRST_SET_END);

    expect(plan?.bets).toEqual([{ chip: 'freehit', gameweek: 19, gain: 3.2 }]);
    expect(plan?.urgency).toBe('lastChance');
  });

  it('warns when there are more chips than deadlines', () => {
    expect(bestBets(WINDOWS, OUTLOOK, 18)?.urgency).toBe('expiring');
  });

  it('is null once the set is spent', () => {
    const spent = WINDOWS.map((w) =>
      w.stop_event === FIRST_SET_END ? { ...w, used_event: 5 } : w,
    );
    expect(bestBets(spent, OUTLOOK, 17)).toBeNull();
  });
});

describe('seasonCalendar', () => {
  const gameweeks = Array.from({ length: LAST_GAMEWEEK }, (_, i) => ({
    event: i + 1,
    deadline_time: '2026-08-15T10:00:00Z',
  }));
  const points = Array.from({ length: 16 }, (_, i) => ({ event: i + 1, points: 50 + i }));

  const sets = seasonCalendar({
    windows: WINDOWS,
    gameweeks,
    points,
    liveGameweek: 16,
    nextGameweek: 17,
    planned: [
      { chip: 'bboost', gameweek: 17, gain: 11.1 },
      { chip: 'wildcard', gameweek: null, gain: null },
    ],
  });

  it('splits the season into the chip sets', () => {
    expect(sets.map((set) => [set.first, set.last, set.current])).toEqual([
      [1, FIRST_SET_END, true],
      [FIRST_SET_END + 1, LAST_GAMEWEEK, false],
    ]);
  });

  it('marks played, chip, live, planned and future weeks', () => {
    const [first] = sets;
    expect(first.cells[0]).toEqual({
      gameweek: 1,
      status: 'played',
      points: 50,
      chip: null,
    });
    expect(first.cells[11]).toEqual({
      gameweek: 12,
      status: 'played',
      points: 61,
      chip: 'wildcard',
    });
    expect(first.cells[15]).toEqual({ gameweek: 16, status: 'live', chip: null });
    expect(first.cells[16]).toEqual({ gameweek: 17, status: 'planned', chip: 'bboost' });
    expect(first.cells[17]).toEqual({ gameweek: 18, status: 'future' });
  });
});

describe('nextGameweekAt', () => {
  const deadlines = [
    { event: 16, deadline_time: '2026-12-19T11:00:00Z' },
    { event: 17, deadline_time: '2026-12-26T11:00:00Z' },
  ];

  it('is the first deadline still ahead', () => {
    expect(nextGameweekAt(deadlines, Date.parse('2026-12-20T00:00:00Z'))).toBe(17);
    expect(nextGameweekAt(deadlines, Date.parse('2026-12-27T00:00:00Z'))).toBeNull();
  });
});
