import type { PositionCode } from '../players/positions';
import type { MyTeamRow } from '../screens/MyTeam/types';
import { chipOutlook } from './outlook';

const PRICE = 5;

function row(id: number, position: PositionCode): MyTeamRow {
  return {
    id,
    name: `P${id}`,
    team: `C${id}`,
    position,
    price: PRICE,
    xp: 1,
    squadSlot: id,
    isStarter: id <= 11,
    isCaptain: false,
    isViceCaptain: false,
  } as unknown as MyTeamRow;
}

// One gameweek's xP per squad player: two keepers, five defenders, five
// midfielders, three forwards.
const SQUAD_XP: [PositionCode, number][] = [
  ['GKP', 4],
  ['GKP', 1],
  ['DEF', 5],
  ['DEF', 4],
  ['DEF', 3],
  ['DEF', 2],
  ['DEF', 1],
  ['MID', 6],
  ['MID', 5],
  ['MID', 4],
  ['MID', 3],
  ['MID', 2],
  ['FWD', 7],
  ['FWD', 3],
  ['FWD', 1],
];
const SQUAD = SQUAD_XP.map(([position], index) => row(index + 1, position));
const STAR = row(99, 'MID');
const STAR_XP = 10;
const GAMEWEEK = 17;

const xpById = new Map<number, { xp_by_gw: number[] }>([
  ...SQUAD_XP.map(([, xp], index): [number, { xp_by_gw: number[] }] => [
    index + 1,
    { xp_by_gw: [xp] },
  ]),
  [STAR.id, { xp_by_gw: [STAR_XP] }],
]);

describe('chipOutlook', () => {
  const [week] = chipOutlook({
    squad: SQUAD,
    pool: [...SQUAD, STAR],
    xpById,
    gameweeks: [GAMEWEEK],
    budget: SQUAD.length * PRICE,
  });

  it('counts the best captain once more for a triple captain', () => {
    expect(week.gameweek).toBe(GAMEWEEK);
    expect(week.captain?.id).toBe(13);
    expect(week.tripleCaptain).toBe(7);
  });

  it('adds up the bench the best XI leaves out for a bench boost', () => {
    // XI: 4 + (7+6+5+5+4+4+3+3+3+2) = 46; bench: 1 + 2 + 1 + 1.
    expect(week.benchBoost).toBe(5);
  });

  it('compares the best one-week squad with the best XI for a free hit', () => {
    // The star replaces the 2-point midfielder and takes the armband:
    // 46 − 2 + 10, captain 10 → 64, against 46 + captain 7 → 53.
    expect(week.freeHit).toBeCloseTo(11);
  });

  it('skips the free hit without a player pool', () => {
    const [noPool] = chipOutlook({
      squad: SQUAD,
      xpById,
      gameweeks: [GAMEWEEK],
      budget: 0,
    });
    expect(noPool.freeHit).toBeNull();
  });
});

describe('chipOutlook with the chip series', () => {
  it('reads the minutes-drift series over plain xP when a row has it', () => {
    const drifted = new Map(
      [...xpById].map(([id, row]) => [
        id,
        { ...row, chip_xp_by_gw: row.xp_by_gw.map((xp) => xp / 2) },
      ]),
    );
    const input = { squad: SQUAD, gameweeks: [GAMEWEEK], budget: SQUAD.length * PRICE };
    const plain = chipOutlook({ ...input, xpById });
    const halved = chipOutlook({ ...input, xpById: drifted });
    expect(halved[0].tripleCaptain).toBeCloseTo(plain[0].tripleCaptain / 2);
  });
});
