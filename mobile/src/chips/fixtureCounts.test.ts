import type { FixturesUpcomingResponse } from '../api/fixturesUpcoming';
import { squadFixtureCounts, unusualGameweeks } from './fixtureCounts';

const match = { opponent: 'X', is_home: true, difficulty: 3, kickoff_time: null };

// GW20 normal, GW21 ARS doubles and CHE blanks, GW22 normal.
const fixtures = {
  schema_version: 1,
  gameweeks: [20, 21, 22],
  teams: [
    { id: 1, short_name: 'ARS', fixtures: [[match], [match, match], [match]] },
    { id: 2, short_name: 'CHE', fixtures: [[match], [], [match]] },
    { id: 3, short_name: 'LIV', fixtures: [[match], [match], [match]] },
  ],
} as FixturesUpcomingResponse;

const squad = [
  { name: 'Saka', team: 'ARS' },
  { name: 'Rice', team: 'ARS' },
  { name: 'Palmer', team: 'CHE' },
  { name: 'Salah', team: 'LIV' },
];

describe('squadFixtureCounts', () => {
  const counts = squadFixtureCounts(squad, fixtures);

  it('counts every fixture the squad plays each gameweek', () => {
    expect(counts.map((week) => week.fixtures)).toEqual([4, 5, 4]);
  });

  it('names who doubles and who blanks', () => {
    expect(counts[1]).toMatchObject({
      gameweek: 21,
      doubles: ['Saka', 'Rice'],
      blanks: ['Palmer'],
    });
  });

  it('counts a player from a club it does not know as blank', () => {
    const [week] = squadFixtureCounts([{ name: 'Nobody', team: 'ZZZ' }], fixtures);
    expect(week).toMatchObject({ fixtures: 0, blanks: ['Nobody'] });
  });

  it('keeps only the gameweeks with a double or a blank', () => {
    expect(unusualGameweeks(counts).map((week) => week.gameweek)).toEqual([21]);
  });
});
