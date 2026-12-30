import type { FixturesUpcomingResponse } from '../api/fixturesUpcoming';
import { squadFixtureCounts, squadLikelyBlanks, unusualGameweeks } from './fixtureCounts';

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

describe('squadLikelyBlanks', () => {
  const withCup = (clubs: { short_name: string; probability: number }[]) => ({
    ...fixtures,
    cup_blanks: [{ cup: 'EFL Cup', stage: 'final', gameweek: 22, clubs }],
  });

  it('names the players at risk, likeliest first, and counts everyone', () => {
    const [week] = squadLikelyBlanks(
      squad,
      withCup([
        { short_name: 'CHE', probability: 0.3 },
        { short_name: 'LIV', probability: 0.7 },
        { short_name: 'ARS', probability: 0.1 },
      ]),
    );
    expect(week).toMatchObject({ gameweek: 22, cause: 'EFL Cup final' });
    expect(week.players.map((player) => player.name)).toEqual(['Salah', 'Palmer']);
    expect(week.expected).toBeCloseTo(1.2);
  });

  it('skips a weekend that barely touches the squad', () => {
    expect(
      squadLikelyBlanks(squad, withCup([{ short_name: 'ARS', probability: 0.1 }])),
    ).toEqual([]);
  });

  it('copes with a saved response from before the predictions', () => {
    expect(squadLikelyBlanks(squad, fixtures)).toEqual([]);
  });
});
