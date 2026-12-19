import type { GameweekLiveElement } from '../../api/gameweekLive';
import { gameweekSubline } from './rows';

function stats(overrides: Partial<GameweekLiveElement>): GameweekLiveElement {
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

describe('gameweekSubline', () => {
  it('is empty before live data arrives', () => {
    expect(gameweekSubline({ gwPoints: null, gwStats: null })).toEqual([]);
  });

  it('shows only points for a player yet to play', () => {
    expect(gameweekSubline({ gwPoints: 0, gwStats: stats({}) })).toEqual(['0 pts']);
  });

  it('adds minutes once the player has played', () => {
    expect(gameweekSubline({ gwPoints: 2, gwStats: stats({ minutes: 67 }) })).toEqual([
      '2 pts',
      "67'",
    ]);
  });

  it('says how much of the points is bonus still to be confirmed', () => {
    const row = { gwPoints: 8, gwStats: stats({ minutes: 90, provisional_bonus: 2 }) };
    expect(gameweekSubline(row)).toEqual(['8 pts (2 prov.)', "90'"]);
  });

  it('leaves out unknown provisional bonus', () => {
    const row = { gwPoints: 8, gwStats: stats({ minutes: 90, provisional_bonus: null }) };
    expect(gameweekSubline(row)).toEqual(['8 pts', "90'"]);
  });
});
