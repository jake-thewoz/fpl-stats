import type { GameweekLiveElement } from '../../api/gameweekLive';
import type { Lineup, LineupSlot } from './lineup';
import {
  decorateLineup,
  describeTileDecor,
  MAX_TILE_EVENTS,
  tileEvents,
} from './tileDecor';
import type { MyTeamRow } from './types';

function stats(overrides: Partial<GameweekLiveElement> = {}): GameweekLiveElement {
  return {
    id: 0,
    total_points: 0,
    minutes: 90,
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

let nextId = 1;
function slot(
  position: string,
  gwStats: GameweekLiveElement | null,
  autoSub: MyTeamRow['autoSub'] = null,
): LineupSlot {
  // Only the fields decorateLineup reads matter here.
  const row = {
    id: nextId++,
    position,
    gwStats,
    gwPoints: gwStats == null ? null : gwStats.total_points,
    autoSub,
  } as MyTeamRow;
  return { row, isCaptain: false, isViceCaptain: false };
}

describe('tileEvents', () => {
  it('lists one icon per event, goals first', () => {
    const events = tileEvents(
      stats({ goals_scored: 2, assists: 1, yellow_cards: 1 }),
      'FWD',
    );
    expect(events).toEqual(['goal', 'goal', 'assist', 'yellowCard']);
  });

  it("shows a clean sheet only where it scores: not a forward's", () => {
    expect(tileEvents(stats({ clean_sheets: 1 }), 'DEF')).toEqual(['cleanSheet']);
    expect(tileEvents(stats({ clean_sheets: 1 }), 'FWD')).toEqual([]);
  });

  it('shows a defensive contribution once it has scored', () => {
    expect(tileEvents(stats({ defensive_contribution_points: 2 }), 'MID')).toEqual([
      'defensiveContribution',
    ]);
  });

  it('caps the strip so it fits under a tile', () => {
    expect(tileEvents(stats({ goals_scored: 4, assists: 3 }), 'FWD')).toHaveLength(
      MAX_TILE_EVENTS,
    );
  });
});

describe('decorateLineup', () => {
  it('crowns the top scorer, judged on raw points with provisional bonus', () => {
    // 10 + 3 provisional beats a flat 12.
    const haaland = slot('FWD', stats({ total_points: 10, provisional_bonus: 3 }));
    const salah = slot('MID', stats({ total_points: 12 }));
    const decor = decorateLineup({ starters: [haaland, salah], bench: [] });
    expect(decor.get(haaland.row.id)?.isTopScorer).toBe(true);
    expect(decor.get(salah.row.id)?.isTopScorer).toBe(false);
  });

  it('crowns every starter tied on top, but never a bench player', () => {
    const a = slot('MID', stats({ total_points: 8 }));
    const b = slot('MID', stats({ total_points: 8 }));
    const bench = slot('FWD', stats({ total_points: 15 }));
    const decor = decorateLineup({ starters: [a, b], bench: [bench] });
    expect(decor.get(a.row.id)?.isTopScorer).toBe(true);
    expect(decor.get(b.row.id)?.isTopScorer).toBe(true);
    expect(decor.get(bench.row.id)?.isTopScorer).toBe(false);
  });

  it('crowns nobody before anyone scores', () => {
    const a = slot('MID', stats({ total_points: 0 }));
    expect(decorateLineup({ starters: [a], bench: [] }).get(a.row.id)?.isTopScorer).toBe(
      false,
    );
  });

  it('glows from 5 points, counting provisional bonus', () => {
    const four = slot('DEF', stats({ total_points: 4 }));
    const fourPlusOne = slot('DEF', stats({ total_points: 4, provisional_bonus: 1 }));
    const decor = decorateLineup({ starters: [four, fourPlusOne], bench: [] });
    expect(decor.get(four.row.id)?.returned).toBe(false);
    expect(decor.get(fourPlusOne.row.id)?.returned).toBe(true);
  });

  it('splits bonus into confirmed and provisional pips', () => {
    const confirmed = slot('FWD', stats({ total_points: 9, bonus: 2 }));
    const provisional = slot('FWD', stats({ total_points: 6, provisional_bonus: 3 }));
    const decor = decorateLineup({ starters: [confirmed, provisional], bench: [] });
    expect(decor.get(confirmed.row.id)).toMatchObject({
      bonusConfirmed: 2,
      bonusProvisional: 0,
    });
    expect(decor.get(provisional.row.id)).toMatchObject({
      bonusConfirmed: 0,
      bonusProvisional: 3,
    });
  });

  it('carries Dream Team and auto-subs, and skips players without live stats', () => {
    const star = slot('MID', stats({ total_points: 12, in_dreamteam: true }), 'out');
    const unknown = slot('DEF', null);
    const lineup: Lineup = { starters: [star, unknown], bench: [] };
    const decor = decorateLineup(lineup);
    expect(decor.get(star.row.id)).toMatchObject({ inDreamTeam: true, autoSub: 'out' });
    expect(decor.has(unknown.row.id)).toBe(false);
  });
});

describe('describeTileDecor', () => {
  it('reads the strip as one phrase', () => {
    expect(
      describeTileDecor({
        events: ['goal', 'goal', 'assist'],
        bonusConfirmed: 0,
        bonusProvisional: 3,
        isTopScorer: true,
        inDreamTeam: false,
        returned: true,
        autoSub: null,
      }),
    ).toBe('2 goals, 1 assist, 3 provisional bonus');
  });
});
