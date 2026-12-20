import type { Fixture } from '../../api/gameweekCurrent';
import type { GameweekLiveElement } from '../../api/gameweekLive';
import {
  compositionSegments,
  explainLine,
  fixtureLabel,
  pointsBreakdown,
  statsFromCounts,
  type BreakdownInput,
} from './pointsBreakdown';

function stats(overrides: Partial<GameweekLiveElement> = {}): GameweekLiveElement {
  return {
    id: 1,
    total_points: 0,
    minutes: 0,
    goals_scored: 0,
    assists: 0,
    clean_sheets: 0,
    goals_conceded: 0,
    own_goals: 0,
    penalties_saved: 0,
    penalties_missed: 0,
    yellow_cards: 0,
    red_cards: 0,
    saves: 0,
    bonus: 0,
    bps: 0,
    defensive_contribution_points: 0,
    in_dreamteam: false,
    provisional_bonus: 0,
    ...overrides,
  };
}

const NOW = Date.parse('2025-12-20T17:00:00Z');

function fixture(
  id: number,
  home: string,
  away: string,
  kickoff: string,
  score: [number, number] | null = null,
  finished = false,
): Fixture {
  return {
    id,
    kickoff_time: kickoff,
    started: score != null,
    finished,
    home: { id: 1, short_name: home, name: home, score: score?.[0] ?? null },
    away: { id: 2, short_name: away, name: away, score: score?.[1] ?? null },
  };
}

const FIXTURES = [
  fixture(160, 'MCI', 'HUL', '2025-12-20T15:00:00Z', [2, 1], true),
  fixture(161, 'ARS', 'EVE', '2025-12-20T16:30:00Z', [1, 0]),
  fixture(162, 'CHE', 'AVL', '2025-12-21T20:00:00Z'),
];

function input(
  overrides: Partial<BreakdownInput> & { gwStats?: GameweekLiveElement | null },
) {
  const { gwStats = null, ...rest } = overrides;
  return {
    row: {
      name: 'Haaland',
      team: 'MCI',
      position: 'FWD',
      gwStats,
      gwPoints: gwStats == null ? null : gwStats.total_points,
      isStarter: true,
      autoSub: null,
    },
    isCaptain: false,
    isViceCaptain: false,
    fixtures: FIXTURES,
    now: NOW,
    ...rest,
  } satisfies BreakdownInput;
}

describe('explainLine', () => {
  it('labels known stats and shows the per-item points for repeats', () => {
    expect(
      explainLine({ identifier: 'goals_scored', value: 2, points: 8 }, 'FWD'),
    ).toEqual({
      kind: 'goal',
      label: 'Goals',
      detail: '2 × 4',
      points: 8,
      count: 2,
    });
    // The minutes show in the line's icon, so not again as detail.
    expect(
      explainLine({ identifier: 'minutes', value: 90, points: 2 }, 'FWD'),
    ).toMatchObject({ label: 'Minutes played', detail: null, count: 90 });
  });

  it('names the defensive contribution threshold by position', () => {
    expect(
      explainLine({ identifier: 'defensive_contribution', value: 11, points: 2 }, 'DEF')
        ?.detail,
    ).toBe('11 CBIT');
    expect(
      explainLine({ identifier: 'defensive_contribution', value: 13, points: 2 }, 'MID')
        ?.detail,
    ).toBe('13 CBIRT');
  });

  it('drops a stat with nothing in it and humanizes unknown ones', () => {
    expect(explainLine({ identifier: 'minutes', value: 0, points: 0 }, 'MID')).toBeNull();
    expect(
      explainLine({ identifier: 'mystery_stat', value: 1, points: 1 }, 'MID'),
    ).toMatchObject({
      kind: 'other',
      label: 'Mystery stat',
    });
  });
});

describe('fixtureLabel', () => {
  it('shows the score once there is one', () => {
    expect(fixtureLabel(FIXTURES[0])).toBe('MCI 2–1 HUL');
    expect(fixtureLabel(FIXTURES[2])).toBe('CHE v AVL');
  });
});

describe('pointsBreakdown', () => {
  it("doubles a captain's points and itemises FPL's explain", () => {
    const gwStats = stats({
      total_points: 13,
      minutes: 90,
      goals_scored: 2,
      bonus: 3,
      explain: [
        {
          fixture: 160,
          stats: [
            { identifier: 'minutes', value: 90, points: 2 },
            { identifier: 'goals_scored', value: 2, points: 8 },
            { identifier: 'bonus', value: 3, points: 3 },
          ],
        },
      ],
    });
    const result = pointsBreakdown({
      ...input({ gwStats }),
      row: { ...input({ gwStats }).row, gwPoints: 26 },
      isCaptain: true,
    });
    expect(result.raw).toBe(13);
    expect(result.multiplier).toBe(2);
    expect(result.counted).toBe(26);
    expect(result.role).toBe('captain');
    expect(result.fixtures).toHaveLength(1);
    expect(result.fixtures[0]).toMatchObject({
      label: 'MCI 2–1 HUL',
      status: 'done',
      subtotal: 13,
    });
    expect(result.fixtures[0].lines.map((l) => l.kind)).toEqual([
      'minutes',
      'goal',
      'bonus',
    ]);
    expect(compositionSegments(result)).toEqual([
      { group: 'minutes', points: 2 },
      { group: 'attack', points: 8 },
      { group: 'bonus', points: 3 },
      { group: 'captain', points: 13 },
    ]);
  });

  it('uses triple captain when FPL has no points to read the multiplier from', () => {
    const result = pointsBreakdown({ ...input({}), isCaptain: true, activeChip: '3xc' });
    expect(result.multiplier).toBe(3);
  });

  it('adds provisional bonus as its own line with a note', () => {
    const gwStats = stats({
      total_points: 3,
      minutes: 61,
      provisional_bonus: 2,
      explain: [
        { fixture: 161, stats: [{ identifier: 'minutes', value: 61, points: 2 }] },
      ],
    });
    const result = pointsBreakdown({
      ...input({ gwStats }),
      row: { ...input({ gwStats }).row, team: 'ARS', name: 'Gabriel', position: 'DEF' },
    });
    expect(result.raw).toBe(5);
    const lines = result.fixtures[0].lines;
    // The explain's 2 against a total of 3 leaves a 1-point gap.
    expect(lines.map((l) => [l.kind, l.points])).toEqual([
      ['minutes', 2],
      ['other', 1],
      ['provisionalBonus', 2],
    ]);
    expect(result.fixtures[0].status).toBe('live');
    expect(result.notes[0]).toMatch(/2 provisional bonus/);
  });

  it('rebuilds lines from counts when the response has no explain', () => {
    const gwStats = stats({
      total_points: 16,
      minutes: 90,
      goals_scored: 1,
      clean_sheets: 1,
      bonus: 2,
      defensive_contribution_points: 2,
    });
    const result = pointsBreakdown({
      ...input({ gwStats }),
      row: { ...input({ gwStats }).row, team: 'BHA', name: 'De Cuyper', position: 'DEF' },
      fixtures: [],
    });
    expect(result.fixtures).toHaveLength(1);
    expect(result.fixtures[0].label).toBeNull();
    expect(result.fixtures[0].subtotal).toBe(16);
    expect(result.fixtures[0].lines.some((l) => l.kind === 'other')).toBe(false);
  });

  it('shows an unplayed fixture with no lines', () => {
    const result = pointsBreakdown({
      ...input({ gwStats: stats() }),
      row: {
        ...input({}).row,
        team: 'CHE',
        name: 'João Pedro',
        gwStats: stats(),
        gwPoints: 0,
      },
    });
    expect(result.played).toBe(false);
    expect(result.fixtures).toEqual([
      expect.objectContaining({ label: 'CHE v AVL', status: 'upcoming', lines: [] }),
    ]);
  });

  it("explains a bench player's points don't count", () => {
    const gwStats = stats({ total_points: 10, minutes: 90 });
    const result = pointsBreakdown({
      ...input({ gwStats }),
      row: { ...input({ gwStats }).row, isStarter: false, name: 'Silva', team: 'BOU' },
    });
    expect(result.role).toBe('bench');
    expect(result.counts).toBe(false);
    expect(result.counted).toBe(0);
    expect(result.notes.join(' ')).toMatch(/only count if FPL auto-subs Silva on/);
  });

  it('counts the bench under Bench Boost and an auto-sub on', () => {
    const gwStats = stats({ total_points: 4, minutes: 90 });
    const bench = { ...input({ gwStats }).row, isStarter: false };
    expect(
      pointsBreakdown({ ...input({ gwStats }), row: bench, activeChip: 'bboost' })
        .counted,
    ).toBe(4);
    expect(
      pointsBreakdown({ ...input({ gwStats }), row: { ...bench, autoSub: 'in' } })
        .counted,
    ).toBe(4);
    expect(
      pointsBreakdown({
        ...input({ gwStats }),
        row: { ...bench, autoSub: 'out', isStarter: true },
      }).counted,
    ).toBe(0);
  });

  it('notes a double gameweek', () => {
    const fixtures = [
      fixture(1, 'MCI', 'HUL', '2025-12-20T15:00:00Z', [2, 1], true),
      fixture(2, 'LIV', 'MCI', '2025-12-23T15:00:00Z'),
    ];
    const result = pointsBreakdown({ ...input({ gwStats: stats() }), fixtures });
    expect(result.fixtures.map((f) => f.fixtureId)).toEqual([1, 2]);
    expect(result.notes).toContain('Double gameweek: points from both matches add up.');
  });
});

describe('statsFromCounts', () => {
  it('applies position scoring and drops empty stats', () => {
    const rebuilt = statsFromCounts(
      stats({
        minutes: 90,
        goals_scored: 1,
        clean_sheets: 1,
        goals_conceded: 0,
        saves: 7,
      }),
      'GKP',
    );
    expect(rebuilt).toEqual([
      { identifier: 'minutes', value: 90, points: 2 },
      { identifier: 'goals_scored', value: 1, points: 10 },
      { identifier: 'clean_sheets', value: 1, points: 4 },
      { identifier: 'saves', value: 7, points: 2 },
    ]);
  });

  it('takes a point per two conceded from defenders only', () => {
    const def = statsFromCounts(stats({ minutes: 45, goals_conceded: 3 }), 'DEF');
    expect(def).toContainEqual({ identifier: 'goals_conceded', value: 3, points: -1 });
    expect(def).toContainEqual({ identifier: 'minutes', value: 45, points: 1 });
    const mid = statsFromCounts(stats({ minutes: 45, goals_conceded: 3 }), 'MID');
    expect(mid.find((s) => s.identifier === 'goals_conceded')).toBeUndefined();
  });
});
