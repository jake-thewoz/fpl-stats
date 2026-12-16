import type { ClubFixture, FixturesUpcomingResponse } from '../api/fixturesUpcoming';
import {
  HARDEST_DIFFICULTY,
  FIXTURE_STRIP_GAMEWEEKS,
  averageDifficulty,
  clubFixturesInGameweek,
  gameweekRangeLabel,
  indexUpcomingFixtures,
  opponentLabel,
  playerFixtureFields,
} from './upcoming';

function fixture(
  opponent: string,
  difficulty: number | null,
  isHome = true,
): ClubFixture {
  return { opponent, is_home: isHome, difficulty, kickoff_time: null };
}

const RESPONSE: FixturesUpcomingResponse = {
  schema_version: 1,
  gameweeks: [7, 8, 9, 10, 11],
  teams: [
    {
      id: 1,
      short_name: 'ARS',
      fixtures: [
        [fixture('MUN', 4)],
        [fixture('MCI', 4, false)],
        [],
        [fixture('LEE', 2), fixture('BOU', 3, false)],
        [fixture('CHE', 4)],
      ],
    },
    {
      id: 13,
      short_name: 'MCI',
      fixtures: [
        [fixture('BUR', 1)],
        [fixture('ARS', 4)],
        [fixture('FUL', 2)],
        [fixture('LIV', 5)],
        [fixture('LIV', 5)],
      ],
    },
  ],
};

describe('averageDifficulty', () => {
  it('averages every fixture in the run', () => {
    expect(
      averageDifficulty([[fixture('BUR', 1)], [fixture('ARS', 4)], [fixture('FUL', 2)]]),
    ).toBeCloseTo(7 / 3);
  });

  it('counts each fixture of a double gameweek', () => {
    expect(averageDifficulty([[fixture('BUR', 1), fixture('FUL', 3)]])).toBe(2);
  });

  it('counts a blank gameweek as the hardest fixture', () => {
    expect(averageDifficulty([[fixture('BUR', 1)], []])).toBe(
      (1 + HARDEST_DIFFICULTY) / 2,
    );
  });

  it('skips unrated fixtures and is null with nothing to rate', () => {
    expect(averageDifficulty([[fixture('BUR', null)], [fixture('FUL', 2)]])).toBe(2);
    expect(averageDifficulty([])).toBeNull();
  });
});

describe('playerFixtureFields', () => {
  const upcoming = indexUpcomingFixtures(RESPONSE);

  it("joins a player to the first gameweeks of their club's run", () => {
    const fields = playerFixtureFields(upcoming, 'MCI');
    expect(fields.fixtures).toHaveLength(FIXTURE_STRIP_GAMEWEEKS);
    expect(fields.fixture_difficulty).toBeCloseTo(7 / 3);
  });

  it('is empty while fixtures load or for an unknown club', () => {
    const empty = { fixtures: null, fixture_difficulty: null };
    expect(playerFixtureFields(undefined, 'MCI')).toEqual(empty);
    expect(playerFixtureFields(upcoming, 'XYZ')).toEqual(empty);
  });

  it('maps club ids to short names', () => {
    expect(upcoming.clubShortNameById.get(13)).toBe('MCI');
  });
});

describe('clubFixturesInGameweek', () => {
  const upcoming = indexUpcomingFixtures(RESPONSE);

  it("finds a club's fixtures by gameweek, past the fixture strip", () => {
    expect(clubFixturesInGameweek(upcoming, 'ARS', 10)).toHaveLength(2);
    expect(clubFixturesInGameweek(upcoming, 'ARS', 9)).toEqual([]);
  });

  it('is null for a gameweek or club the response lacks', () => {
    expect(clubFixturesInGameweek(upcoming, 'ARS', 12)).toBeNull();
    expect(clubFixturesInGameweek(upcoming, 'XYZ', 7)).toBeNull();
    expect(clubFixturesInGameweek(undefined, 'ARS', 7)).toBeNull();
  });
});

describe('opponentLabel', () => {
  it('capitalises home games and lower-cases away games', () => {
    expect(opponentLabel(fixture('MUN', 4, true))).toBe('MUN');
    expect(opponentLabel(fixture('MUN', 4, false))).toBe('mun');
  });
});

describe('gameweekRangeLabel', () => {
  it('names the run of gameweeks', () => {
    expect(gameweekRangeLabel([7, 8, 9])).toBe('GW7–9');
    expect(gameweekRangeLabel([38])).toBe('GW38');
    expect(gameweekRangeLabel([])).toBeNull();
  });
});
