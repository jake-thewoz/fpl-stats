/**
 * What decided a gameweek between you and your friends, from everyone's
 * picks and each player's points. Pure, so the arithmetic is tested
 * without rendering.
 *
 * A player's swing is his points × (your multiplier − the comparison's
 * average multiplier). Multipliers already count the bench (0), captain
 * (2) and Triple Captain (3), so the swings over every player add up to
 * the gap between your squad's points and the comparison's.
 */

export type SquadPick = { element: number; multiplier: number };

export type ManagerPicks = {
  id: string;
  /** "You" for your own team. */
  name: string;
  isMe: boolean;
  picks: readonly SquadPick[];
};

/** Rows the waterfall shows before folding the rest into one. */
export const WATERFALL_ROWS = 8;
/** Players in the ownership grid. */
export const OWNERSHIP_ROWS = 8;
// Swings that round to zero would show as "0" rows.
const MIN_SWING = 0.5;
/** A captain's multiplier, or more for a Triple Captain. */
export const CAPTAIN_MULTIPLIER = 2;

export type Swing = {
  element: number;
  /** Points gained (positive) or lost against the comparison. */
  value: number;
  points: number;
  myMultiplier: number;
  /** Of the managers compared with: how many own him, and captained him. */
  comparedOwners: number;
  comparedCaptains: number;
};

function multiplierOf(manager: ManagerPicks, element: number): number {
  return manager.picks.find((pick) => pick.element === element)?.multiplier ?? 0;
}

function owns(manager: ManagerPicks, element: number): boolean {
  return manager.picks.some((pick) => pick.element === element);
}

function everyElement(managers: readonly ManagerPicks[]): number[] {
  return [...new Set(managers.flatMap((m) => m.picks.map((pick) => pick.element)))];
}

/** Every player who moved the gap, biggest swing first either way. */
export function playerSwings(
  me: ManagerPicks,
  compared: readonly ManagerPicks[],
  pointsOf: (element: number) => number,
): Swing[] {
  if (compared.length === 0) return [];
  return everyElement([me, ...compared])
    .map((element): Swing => {
      const points = pointsOf(element);
      const myMultiplier = multiplierOf(me, element);
      const theirs =
        compared.reduce((sum, m) => sum + multiplierOf(m, element), 0) / compared.length;
      return {
        element,
        value: points * (myMultiplier - theirs),
        points,
        myMultiplier,
        comparedOwners: compared.filter((m) => owns(m, element)).length,
        comparedCaptains: compared.filter(
          (m) => multiplierOf(m, element) >= CAPTAIN_MULTIPLIER,
        ).length,
      };
    })
    .filter((swing) => Math.abs(swing.value) >= MIN_SWING)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

export type Waterfall = {
  /** The biggest swings, gains first then losses, each largest first. */
  rows: Swing[];
  /** Everything not shown, so the rows and this add up to `gap`. It also
   *  absorbs what picks can't see, like transfer hits. */
  rest: number;
  gap: number;
};

/** `gap` is your score minus the comparison's (average) score, as FPL
 *  counts them, so the total matches the scores shown elsewhere. */
export function waterfall(swings: readonly Swing[], gap: number): Waterfall {
  const rows = swings.slice(0, WATERFALL_ROWS).sort((a, b) => b.value - a.value);
  const shown = rows.reduce((sum, row) => sum + row.value, 0);
  return { rows, rest: gap - shown, gap };
}

export type OwnershipMark = 'captain' | 'owns' | 'none';

export type OwnershipRow = {
  element: number;
  owners: number;
  /** One mark per manager, in the order given. */
  marks: OwnershipMark[];
};

/** The players most of the group owns, most-owned first; ties go to the
 *  bigger scorer. */
export function ownershipGrid(
  managers: readonly ManagerPicks[],
  pointsOf: (element: number) => number,
  rows = OWNERSHIP_ROWS,
): OwnershipRow[] {
  const ownerCount = (element: number) => managers.filter((m) => owns(m, element)).length;
  return everyElement(managers)
    .sort((a, b) => ownerCount(b) - ownerCount(a) || pointsOf(b) - pointsOf(a))
    .slice(0, rows)
    .map((element) => ({
      element,
      owners: ownerCount(element),
      marks: managers.map((m): OwnershipMark => {
        if (multiplierOf(m, element) >= CAPTAIN_MULTIPLIER) return 'captain';
        return owns(m, element) ? 'owns' : 'none';
      }),
    }));
}

export type CaptainShare = { element: number; managers: number; mine: boolean };

/** Who the group captained, most popular first. */
export function captainSplit(
  managers: readonly ManagerPicks[],
  me: ManagerPicks | null,
): CaptainShare[] {
  const counts = new Map<number, number>();
  for (const manager of managers) {
    const captain = manager.picks.find((pick) => pick.multiplier >= CAPTAIN_MULTIPLIER);
    if (captain) counts.set(captain.element, (counts.get(captain.element) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([element, count]) => ({
      element,
      managers: count,
      mine: me != null && multiplierOf(me, element) >= CAPTAIN_MULTIPLIER,
    }));
}

/** Players in your squad that no friend owns. */
export function onlyYouOwn(me: ManagerPicks, friends: readonly ManagerPicks[]): number[] {
  return me.picks
    .map((pick) => pick.element)
    .filter((element) => friends.every((friend) => !owns(friend, element)));
}
