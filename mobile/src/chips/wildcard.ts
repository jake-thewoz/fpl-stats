import type { TransferBundle } from '../api/transferSuggestions';
import { FIELD_DEFS } from '../players/fields';
import { suggestLineupBy } from '../screens/MyTeam/suggestLineup';
import type { MyTeamRow } from '../screens/MyTeam/types';
import { buildWildcard, type WildcardMetric } from '../screens/MyTeam/wildcard';

/** The horizon the indicator rates squads over, and its xP field. */
export const WILDCARD_HORIZON = 3;
export const WILDCARD_INDICATOR_METRIC: WildcardMetric = 'xp_h3';
/**
 * Predicted points over `WILDCARD_HORIZON` weeks a wildcard must add,
 * beyond this week's best transfers, to be worth playing now. From the
 * season replay (`backend/scripts/spikes/wildcard_threshold.py`): the
 * best of the thresholds tried; any from 4 to 16 beat holding the
 * wildcard to its window's last week. 3 weeks was steadier than 5.
 */
export const WILDCARD_WORTH_IT_POINTS = 8;

export type WildcardOutlook = {
  /** Wildcard squad's XI over the horizon minus the best of: the squad
   *  as it is, or after any suggested transfer plan less its hits. */
  gain: number;
  worthIt: boolean;
};

export type WildcardOutlookInput = {
  squad: readonly MyTeamRow[];
  pool: readonly MyTeamRow[];
  /** Squad value plus bank, in £m. */
  budget: number;
  /** The transfer suggestions for `WILDCARD_HORIZON` weeks. */
  bundles: readonly TransferBundle[];
};

/**
 * What a wildcard now adds over what this week's free transfers already
 * achieve, rated as the app rates a wildcard squad: the best XI on xP
 * over the horizon, captain doubled. null when no legal squad fits.
 */
export function wildcardOutlook({
  squad,
  pool,
  budget,
  bundles,
}: WildcardOutlookInput): WildcardOutlook | null {
  const score = (row: MyTeamRow) =>
    FIELD_DEFS[WILDCARD_INDICATOR_METRIC].accessor(row) ?? 0;
  const wildcard = buildWildcard(pool, WILDCARD_INDICATOR_METRIC, budget, squad);
  if (!wildcard) return null;

  const xiScore = (rows: readonly MyTeamRow[]) =>
    suggestLineupBy(rows, score)?.suggestedScore;
  const poolById = new Map(pool.map((row) => [row.id, row]));
  const afterBundle = (bundle: TransferBundle): number | undefined => {
    const outIds = new Set(bundle.moves.map((move) => move.out.player_id));
    const incoming = bundle.moves.map((move) => poolById.get(move.in.player_id));
    if (incoming.some((row) => row == null)) return undefined;
    const rows = [
      ...squad.filter((row) => !outIds.has(row.id)),
      ...(incoming as MyTeamRow[]),
    ];
    const total = xiScore(rows);
    return total == null ? undefined : total - bundle.hit_cost;
  };
  const baselines = [xiScore(squad), ...bundles.map(afterBundle)].filter(
    (total): total is number => total != null,
  );
  if (baselines.length === 0) return null;
  const gain = wildcard.score - Math.max(...baselines);
  return { gain, worthIt: gain >= WILDCARD_WORTH_IT_POINTS };
}
