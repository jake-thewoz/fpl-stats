/**
 * FPL rank / point formatting helpers used by the Friends screen.
 *
 * Ranks compact above 10k so a 2.7M overall rank still fits in the
 * narrow column. Below 10k the full localized number reads cleanly.
 */

/** Ranks at or above this format as `1.2M`. */
export const RANK_MILLIONS_MIN = 1_000_000;
/** Ranks at or above this (and below `RANK_MILLIONS_MIN`) format as `123k`. */
export const RANK_THOUSANDS_MIN = 10_000;

export function formatRank(n: number | null): string {
  return formatCompact(n);
}

/** Any large count (e.g. transfers in), compacted like a rank. */
export function formatCompact(n: number | null): string {
  if (n == null) return '—';
  if (n >= RANK_MILLIONS_MIN) return `${(n / RANK_MILLIONS_MIN).toFixed(1)}M`;
  if (n >= RANK_THOUSANDS_MIN) return `${Math.round(n / 1000)}k`;
  return n.toLocaleString();
}

export function formatInt(n: number | null): string {
  if (n == null) return '—';
  return n.toLocaleString();
}

export type RankMovement = {
  direction: 'up' | 'down';
  /** How many places it moved, always positive. */
  places: number;
};

/** How an overall rank moved since last gameweek. A smaller number is
 *  better, so 1.6M → 1.2M is `up`. Null when either rank is unknown or
 *  nothing changed. */
export function rankMovement(
  current: number | null,
  previous: number | null,
): RankMovement | null {
  if (current == null || previous == null || current === previous) return null;
  return {
    direction: current < previous ? 'up' : 'down',
    places: Math.abs(current - previous),
  };
}
