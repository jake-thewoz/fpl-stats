/**
 * The Players tab's quick filters (#293): position, a price cap, nailed
 * starters and "hide mine", always on screen. They read and write the
 * same `FilterState` the Filter dialog edits, so the two never disagree.
 */
import {
  HIDE_OWNED_CHIP_ID,
  NAILED_CHIP_ID,
  POSITIONS_CHIP_ID,
  rangeChipId,
} from './chipIds';
import type { FilterState, JoinedPlayer, RangeFilter } from './types';

/** A nailed starter started at least this share of the gameweeks so far. */
export const NAILED_START_SHARE = 0.75;

/** The price cap moves in half-million steps, FPL's usual price gap
 *  between tiers of player. */
export const PRICE_CAP_STEP = 0.5;

/** Which quick filters a screen shows. My Team's squad is fifteen
 *  players, so a price cap, "nailed" and "hide mine" don't apply. */
export type QuickFilterSet = 'all' | 'position';

/** The position control's "no filter" choice. */
export const ALL_POSITIONS = 'All';

/** True when the player started at least `NAILED_START_SHARE` of the
 *  gameweeks played. Before the first gameweek nobody is judged, so
 *  everyone passes; a player whose starts haven't loaded fails. */
export function isNailed(player: JoinedPlayer, gameweeksPlayed: number | null): boolean {
  if (gameweeksPlayed == null || gameweeksPlayed <= 0) return true;
  const starts = player.stats?.starts;
  if (starts == null) return false;
  return starts >= NAILED_START_SHARE * gameweeksPlayed;
}

/** The position the quick control shows: the one filtered on, "All" for
 *  none, or null when the Filter dialog picked several. */
export function quickPosition(f: FilterState): string | null {
  if (f.positions.length === 0) return ALL_POSITIONS;
  return f.positions.length === 1 ? f.positions[0] : null;
}

export function withQuickPosition(f: FilterState, position: string): FilterState {
  return { ...f, positions: position === ALL_POSITIONS ? [] : [position] };
}

/** The price cap the quick control shows, or null with no cap (or a
 *  minimum price set in the Filter dialog, which the control can't show). */
export function priceCap(f: FilterState): number | null {
  const range = f.ranges.price;
  if (range == null || range.min != null) return null;
  return range.max;
}

/** A step down or up from `cap`. Stepping down from no cap starts just
 *  under the dearest player; stepping up past him removes the cap; the
 *  cap never drops below the cheapest. */
export function stepPriceCap(
  cap: number | null,
  direction: 'down' | 'up',
  bounds: { cheapest: number; dearest: number },
): number | null {
  const ceilingStep = Math.ceil(bounds.dearest / PRICE_CAP_STEP) * PRICE_CAP_STEP;
  const floorStep = Math.ceil(bounds.cheapest / PRICE_CAP_STEP) * PRICE_CAP_STEP;
  if (direction === 'up') {
    if (cap == null) return null;
    const next = cap + PRICE_CAP_STEP;
    return next >= ceilingStep ? null : next;
  }
  const start = cap ?? ceilingStep;
  return Math.max(start - PRICE_CAP_STEP, floorStep);
}

export function withPriceCap(f: FilterState, cap: number | null): FilterState {
  const { price: _price, ...otherRanges } = f.ranges;
  if (cap == null) return { ...f, ranges: otherRanges };
  const range: RangeFilter = { min: null, max: cap };
  return { ...f, ranges: { ...otherRanges, price: range } };
}

/** Chips the quick filters already show, so the chip strip and the
 *  Filter badge leave them out. */
export function quickFilterChipIds(
  f: FilterState,
  set: QuickFilterSet = 'all',
): ReadonlySet<string> {
  const ids = new Set<string>();
  if (quickPosition(f) != null) ids.add(POSITIONS_CHIP_ID);
  if (set === 'position') return ids;
  ids.add(NAILED_CHIP_ID);
  ids.add(HIDE_OWNED_CHIP_ID);
  if (priceCap(f) != null) ids.add(rangeChipId('price'));
  return ids;
}
