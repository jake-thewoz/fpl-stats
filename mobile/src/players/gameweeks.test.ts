import type { FixturesUpcomingResponse } from '../api/fixturesUpcoming';
import { indexUpcomingFixtures } from '../fixtures/upcoming';
import { FIELD_DEFS } from './fields';
import {
  GAMEWEEK_FIELD_KEYS,
  GRID_TOTAL_FIELD,
  gameweekCells,
  gridColumns,
  gridGameweeks,
  gridHeaderLabels,
} from './gameweeks';
import type { JoinedPlayer } from './types';

const FIXTURES: FixturesUpcomingResponse = {
  schema_version: 1,
  gameweeks: [17, 18, 19],
  teams: [
    {
      id: 1,
      short_name: 'ARS',
      fixtures: [
        [{ opponent: 'MUN', is_home: true, difficulty: 3, kickoff_time: null }],
        [],
        [
          { opponent: 'LEE', is_home: true, difficulty: 2, kickoff_time: null },
          { opponent: 'BOU', is_home: false, difficulty: 3, kickoff_time: null },
        ],
      ],
    },
  ],
};

describe('gridGameweeks', () => {
  it('keeps at most one gameweek per grid column', () => {
    expect(gridGameweeks([17, 18, 19, 20, 21, 22])).toEqual([17, 18, 19, 20, 21]);
    expect(gridGameweeks([37, 38])).toEqual([37, 38]);
  });
});

describe('gridColumns', () => {
  it('has a column per gameweek, then the total', () => {
    expect(gridColumns(GAMEWEEK_FIELD_KEYS.length)).toEqual([
      ...GAMEWEEK_FIELD_KEYS,
      GRID_TOTAL_FIELD,
    ]);
    expect(gridColumns(2)).toEqual(['gw_1', 'gw_2', GRID_TOTAL_FIELD]);
  });
});

describe('gridHeaderLabels', () => {
  it('names each column after its gameweek', () => {
    expect(gridHeaderLabels([17, 18])).toEqual({ gw_1: 'GW17', gw_2: 'GW18' });
  });
});

describe('gameweekCells', () => {
  const upcoming = indexUpcomingFixtures(FIXTURES);

  it('pairs each gameweek with its xP and fixtures', () => {
    const cells = gameweekCells([17, 18, 19], [5.2, null, 9.1], upcoming, 'ARS');
    expect(cells.map((c) => c.xp)).toEqual([5.2, null, 9.1]);
    expect(cells.map((c) => c.fixtures?.length)).toEqual([1, 0, 2]);
  });

  it('leaves xP empty when the response carries no breakdown', () => {
    const cells = gameweekCells([17], undefined, upcoming, 'ARS');
    expect(cells).toEqual([
      { gameweek: 17, xp: null, fixtures: FIXTURES.teams[0].fixtures[0] },
    ]);
  });

  it('sorts through the field accessor', () => {
    const cells = gameweekCells([17, 18], [5.2, 6.4], upcoming, 'ARS');
    const player = { gameweeks: cells } as unknown as JoinedPlayer;
    expect(FIELD_DEFS.gw_2.accessor(player)).toBe(6.4);
    expect(FIELD_DEFS.gw_3.accessor(player)).toBeNull();
  });
});
