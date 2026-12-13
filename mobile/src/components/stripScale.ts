/** Keeps the lowest and highest values clear of a strip's ends, as a
 *  share of its width. */
export const STRIP_EDGE_PERCENT = 6;
const FULL_PERCENT = 100;

/** Where `value` sits along a strip running from `low` to `high`, as a
 *  `left` percentage. Everything sits in the middle when all values tie. */
export function stripPercent(value: number, low: number, high: number): number {
  if (high === low) return FULL_PERCENT / 2;
  const usable = FULL_PERCENT - 2 * STRIP_EDGE_PERCENT;
  return STRIP_EDGE_PERCENT + ((value - low) / (high - low)) * usable;
}
