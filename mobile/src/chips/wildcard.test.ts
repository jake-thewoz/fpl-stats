import type { TransferBundle } from '../api/transferSuggestions';
import type { PositionCode } from '../players/positions';
import type { MyTeamRow } from '../screens/MyTeam/types';
import { WILDCARD_WORTH_IT_POINTS, wildcardOutlook } from './wildcard';

const SHAPE: readonly PositionCode[] = [
  'GKP',
  'GKP',
  'DEF',
  'DEF',
  'DEF',
  'DEF',
  'DEF',
  'MID',
  'MID',
  'MID',
  'MID',
  'MID',
  'FWD',
  'FWD',
  'FWD',
];
const PRICE = 5;
const WEAK = 1;
const STRONG = 5;
const SQUAD_BUDGET = SHAPE.length * PRICE;
const STRONG_ID_OFFSET = 100;

function row(id: number, position: PositionCode, xpOverThreeWeeks: number): MyTeamRow {
  // Every player on his own club, so the three-per-club rule never binds.
  return {
    id,
    position,
    team: `C${id}`,
    price: PRICE,
    xp_h3: xpOverThreeWeeks,
  } as unknown as MyTeamRow;
}

const squad = SHAPE.map((position, index) => row(index + 1, position, WEAK));
const strong = SHAPE.map((position, index) =>
  row(index + 1 + STRONG_ID_OFFSET, position, STRONG),
);

function bundle(swaps: readonly [number, number][], hitCost = 0): TransferBundle {
  return {
    moves: swaps.map(([out, into]) => ({
      out: { player_id: out },
      in: { player_id: into },
    })),
    hit_cost: hitCost,
  } as unknown as TransferBundle;
}

// Best XI is eleven players with the captain counted twice: twelve scores.
const XI_SCORES = 12;
const midfielder = (index: number) => SHAPE.indexOf('MID') + index + 1;

describe('wildcardOutlook', () => {
  it('is what the best squad adds over keeping this one', () => {
    const outlook = wildcardOutlook({
      squad,
      pool: [...squad, ...strong],
      budget: SQUAD_BUDGET,
      bundles: [],
    });
    expect(outlook?.gain).toBeCloseTo(XI_SCORES * (STRONG - WEAK));
    expect(outlook?.worthIt).toBe(true);
  });

  it('is measured against the best transfer plan, hits taken off', () => {
    const twoUpgrades: [number, number][] = [
      [midfielder(0), midfielder(0) + STRONG_ID_OFFSET],
      [midfielder(1), midfielder(1) + STRONG_ID_OFFSET],
    ];
    const hit = 4;
    const outlook = wildcardOutlook({
      squad,
      pool: [...squad, ...strong],
      budget: SQUAD_BUDGET,
      bundles: [bundle(twoUpgrades, hit)],
    });
    // Two upgraded starters, one of them captain: three scores move up.
    const afterTransfers = XI_SCORES * WEAK + 3 * (STRONG - WEAK) - hit;
    expect(outlook?.gain).toBeCloseTo(XI_SCORES * STRONG - afterTransfers);
  });

  it('ignores a plan buying a player it does not know', () => {
    const outlook = wildcardOutlook({
      squad,
      pool: [...squad, ...strong],
      budget: SQUAD_BUDGET,
      bundles: [bundle([[midfielder(0), 9999]])],
    });
    expect(outlook?.gain).toBeCloseTo(XI_SCORES * (STRONG - WEAK));
  });

  it('is not worth it when nothing better is on offer', () => {
    const outlook = wildcardOutlook({
      squad,
      pool: squad,
      budget: SQUAD_BUDGET,
      bundles: [],
    });
    expect(outlook?.gain).toBeCloseTo(0);
    expect(outlook?.worthIt).toBe(false);
    expect(WILDCARD_WORTH_IT_POINTS).toBeGreaterThan(0);
  });
});
