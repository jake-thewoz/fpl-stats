import {
  captainSplit,
  onlyYouOwn,
  ownershipGrid,
  playerSwings,
  squadPoints,
  waterfall,
  type ManagerPicks,
} from './breakdown';

const SAKA = 1;
const HAALAND = 2;
const BARNES = 3;
const RAYA = 4;
const POINTS: Record<number, number> = {
  [SAKA]: 12,
  [HAALAND]: 5,
  [BARNES]: 3,
  [RAYA]: 6,
};
const pointsOf = (element: number) => POINTS[element] ?? 0;

const manager = (name: string, picks: [number, number][]): ManagerPicks => ({
  id: name,
  name,
  isMe: name === 'You',
  picks: picks.map(([element, multiplier]) => ({ element, multiplier })),
});

const ME = manager('You', [
  [SAKA, 2],
  [HAALAND, 1],
  [RAYA, 0],
]);
const ALEX = manager('Alex', [
  [HAALAND, 2],
  [BARNES, 1],
]);
const SAM = manager('Sam', [
  [SAKA, 1],
  [HAALAND, 2],
  [BARNES, 1],
]);

describe('playerSwings', () => {
  it('weighs points by your multiplier against the average', () => {
    const swings = playerSwings(ME, [ALEX, SAM], pointsOf);
    const byElement = new Map(swings.map((s) => [s.element, s]));
    // You captained Saka (24); they averaged 6 from him.
    expect(byElement.get(SAKA)?.value).toBe(18);
    // You started Haaland (5); both captained him (10 each).
    expect(byElement.get(HAALAND)?.value).toBe(-5);
    expect(byElement.get(HAALAND)?.comparedCaptains).toBe(2);
    expect(byElement.get(BARNES)?.value).toBe(-3);
    expect(byElement.get(BARNES)?.comparedOwners).toBe(2);
    // Raya sat on your bench and nobody else has him: no swing.
    expect(byElement.has(RAYA)).toBe(false);
  });

  it('adds up to the gap between the squads, biggest first', () => {
    const swings = playerSwings(ME, [ALEX, SAM], pointsOf);
    const mine = 24 + 5;
    const theirs = (10 + 3 + (12 + 10 + 3)) / 2;
    expect(swings.reduce((sum, s) => sum + s.value, 0)).toBe(mine - theirs);
    expect(swings.map((s) => s.element)).toEqual([SAKA, HAALAND, BARNES]);
  });

  it('compares with one friend as easily as with everyone', () => {
    const [top] = playerSwings(ME, [ALEX], pointsOf);
    expect(top).toMatchObject({ element: SAKA, value: 24, comparedOwners: 0 });
  });

  it('has nothing to say without anyone to compare with', () => {
    expect(playerSwings(ME, [], pointsOf)).toEqual([]);
  });
});

describe('squadPoints', () => {
  it('counts multipliers, bench as zero', () => {
    // Saka captained (24) + Haaland (5); Raya benched.
    expect(squadPoints(ME, pointsOf)).toBe(29);
  });
});

describe('waterfall', () => {
  it('keeps the biggest gains and losses on both sides', () => {
    const swing = (element: number, value: number) => ({
      element,
      value,
      points: 0,
      myMultiplier: 0,
      comparedOwners: 0,
      comparedCaptains: 0,
    });
    // Big gains, small losses: sorted by size alone, no loss would show.
    const swings = [10, 9, 8, 7, 6, -2, -1].map((value, index) => swing(index, value));
    const result = waterfall(swings, 30);
    expect(result.rows.map((r) => r.value)).toEqual([10, 9, 8, 7, -1, -2]);
    expect(result.rest).toBe(30 - 31);
  });

  it('orders gains before losses and folds the rest into one', () => {
    const swings = playerSwings(ME, [ALEX, SAM], pointsOf);
    const result = waterfall(swings, 12);
    expect(result.rows.map((r) => r.value)).toEqual([18, -3, -5]);
    expect(result.rest).toBe(2);
    expect(result.gap).toBe(12);
  });
});

describe('ownershipGrid', () => {
  it('lists the most-owned players with a mark per manager', () => {
    const [first, second] = ownershipGrid([ME, ALEX, SAM], pointsOf, 2);
    expect(first).toEqual({
      element: HAALAND,
      owners: 3,
      marks: ['owns', 'captain', 'captain'],
    });
    // Saka and Barnes are both owned by two; Saka scored more.
    expect(second.element).toBe(SAKA);
    expect(second.marks).toEqual(['captain', 'none', 'owns']);
  });
});

describe('captainSplit', () => {
  it('counts captains, most popular first, and marks yours', () => {
    expect(captainSplit([ME, ALEX, SAM], ME)).toEqual([
      { element: HAALAND, managers: 2, mine: false },
      { element: SAKA, managers: 1, mine: true },
    ]);
  });
});

describe('onlyYouOwn', () => {
  it('keeps your players no friend owns, bench included', () => {
    expect(onlyYouOwn(ME, [ALEX, SAM])).toEqual([RAYA]);
  });
});
