import type { GameweekLiveElement } from '../../api/gameweekLive';
import type { AutoSub } from '../../api/myTeam';
import type { Lineup, LineupSlot } from './lineup';

/** Points from which a player counts as having "returned" and glows. */
export const RETURN_POINTS = 5;
/** Icons beyond this many are dropped so the strip fits under a tile. */
export const MAX_TILE_EVENTS = 5;

/** Positions whose clean sheet scores points (a forward's doesn't). */
const CLEAN_SHEET_POSITIONS: readonly string[] = ['GKP', 'DEF', 'MID'];

export type TileEvent =
  | 'goal'
  | 'assist'
  | 'cleanSheet'
  | 'defensiveContribution'
  | 'penaltySave'
  | 'penaltyMiss'
  | 'ownGoal'
  | 'yellowCard'
  | 'redCard';

/** What a pitch tile draws around a player during a gameweek. */
export type TileDecor = {
  /** Match events in display order, one icon each (two goals: two). */
  events: TileEvent[];
  /** Bonus FPL has confirmed: solid pips. */
  bonusConfirmed: number;
  /** Bonus still provisional: hollow pips. */
  bonusProvisional: number;
  /** Highest scorer among the starters (ties all count). */
  isTopScorer: boolean;
  inDreamTeam: boolean;
  /** Scored RETURN_POINTS or more: the shirt glows. */
  returned: boolean;
  autoSub: AutoSub | null;
};

const repeat = (event: TileEvent, count: number): TileEvent[] =>
  Array.from({ length: Math.max(0, count) }, () => event);

/** A player's match events, most notable first, capped at
 *  MAX_TILE_EVENTS. */
export function tileEvents(
  stats: GameweekLiveElement,
  /** Position code, e.g. `'DEF'`, as `Player.position` holds it. */
  position: string,
): TileEvent[] {
  return [
    ...repeat('goal', stats.goals_scored),
    ...repeat('assist', stats.assists),
    ...repeat('penaltySave', stats.penalties_saved),
    ...(stats.clean_sheets > 0 && CLEAN_SHEET_POSITIONS.includes(position)
      ? (['cleanSheet'] as const)
      : []),
    ...(stats.defensive_contribution_points > 0
      ? (['defensiveContribution'] as const)
      : []),
    ...repeat('penaltyMiss', stats.penalties_missed),
    ...repeat('ownGoal', stats.own_goals),
    ...repeat('yellowCard', stats.yellow_cards),
    ...repeat('redCard', stats.red_cards),
  ].slice(0, MAX_TILE_EVENTS);
}

/** Decorations for every player in the picked lineup, keyed by player
 *  id. Players without live stats get none. */
export function decorateLineup(lineup: Lineup): Map<number, TileDecor> {
  const startersPoints = lineup.starters
    .map((slot) => (slot.row.gwPoints == null ? null : rawPoints(slot)))
    .filter((points): points is number => points != null);
  const topPoints = Math.max(0, ...startersPoints);

  const decor = new Map<number, TileDecor>();
  const add = (slot: LineupSlot, isStarter: boolean) => {
    const stats = slot.row.gwStats;
    if (stats == null) return;
    const points = rawPoints(slot);
    const provisional = stats.provisional_bonus ?? 0;
    decor.set(slot.row.id, {
      events: tileEvents(stats, slot.row.position),
      bonusConfirmed: stats.bonus,
      bonusProvisional: provisional,
      isTopScorer: isStarter && topPoints > 0 && points === topPoints,
      inDreamTeam: stats.in_dreamteam,
      returned: points >= RETURN_POINTS,
      autoSub: slot.row.autoSub,
    });
  };
  for (const slot of lineup.starters) add(slot, true);
  for (const slot of lineup.bench) add(slot, false);
  return decor;
}

/** The player's own points (no captain multiplier), provisional bonus
 *  included: what "returned" and "top scorer" are judged on. */
function rawPoints(slot: LineupSlot): number {
  const stats = slot.row.gwStats;
  return stats == null ? 0 : stats.total_points + (stats.provisional_bonus ?? 0);
}

const EVENT_NAMES: Record<TileEvent, [string, string]> = {
  goal: ['goal', 'goals'],
  assist: ['assist', 'assists'],
  cleanSheet: ['clean sheet', 'clean sheets'],
  defensiveContribution: ['defensive contribution', 'defensive contributions'],
  penaltySave: ['penalty save', 'penalty saves'],
  penaltyMiss: ['penalty miss', 'penalty misses'],
  ownGoal: ['own goal', 'own goals'],
  yellowCard: ['yellow card', 'yellow cards'],
  redCard: ['red card', 'red cards'],
};

/** The event strip read aloud, e.g. "2 goals, 1 assist, 3 provisional
 *  bonus". */
export function describeTileDecor(decor: TileDecor): string {
  const counts = new Map<TileEvent, number>();
  for (const event of decor.events) counts.set(event, (counts.get(event) ?? 0) + 1);
  const parts = [...counts].map(
    ([event, n]) => `${n} ${EVENT_NAMES[event][n === 1 ? 0 : 1]}`,
  );
  if (decor.bonusConfirmed > 0) parts.push(`${decor.bonusConfirmed} bonus`);
  if (decor.bonusProvisional > 0)
    parts.push(`${decor.bonusProvisional} provisional bonus`);
  return parts.join(', ');
}
