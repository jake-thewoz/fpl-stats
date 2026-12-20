/**
 * The one-line summaries above the pitch for the Suggested and Wildcard
 * lineups. The full detail lives in the sheet the line opens.
 */
import { FIELD_DEFS } from '../../players/fields';
import type { Lineup } from './lineup';
import type { LineupMetric, LineupSuggestion } from './suggestLineup';
import type { WildcardMetric, WildcardSuggestion } from './wildcard';

export const formatPrice = (millions: number) => `£${millions.toFixed(1)}m`;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Bench players the lineup starts and starters it benches, by name. */
export function lineupChanges(lineup: Lineup): { starts: string[]; benches: string[] } {
  const all = [...lineup.starters, ...lineup.bench];
  return {
    starts: all.filter((slot) => slot.change === 'in').map((slot) => slot.row.name),
    benches: all.filter((slot) => slot.change === 'out').map((slot) => slot.row.name),
  };
}

/** e.g. "GW 17 · +6.7 xP vs yours · 2 changes". */
export function suggestedSummary(
  suggestion: LineupSuggestion,
  metric: LineupMetric,
  targetGameweek: number | null,
): string {
  const { format, shortLabel } = FIELD_DEFS[metric];
  const gain = suggestion.suggestedScore - suggestion.currentScore;
  const { starts } = lineupChanges(suggestion.lineup);
  return [
    targetGameweek != null ? `GW ${targetGameweek}` : null,
    // Anything that rounds to 0.0 on screen reads as "no change".
    format(gain) === format(0)
      ? `Same ${shortLabel} as yours`
      : `+${format(gain)} ${shortLabel} vs yours`,
    starts.length > 0 ? plural(starts.length, 'change', 'changes') : 'no changes',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** e.g. "83.6 xP·5 · 11 transfers · £99.5m". No gameweek, unlike the
 *  Suggested line: a horizon metric would push it past one line, and
 *  the details sheet says where it starts. */
export function wildcardSummary(
  suggestion: WildcardSuggestion,
  metric: WildcardMetric,
): string {
  const { format, shortLabel } = FIELD_DEFS[metric];
  const transfers = suggestion.outgoing.length;
  return [
    `${format(suggestion.score)} ${shortLabel}`,
    transfers > 0 ? plural(transfers, 'transfer', 'transfers') : 'no transfers',
    formatPrice(suggestion.cost),
  ].join(' · ');
}
