import type { PlayerXp } from '../api/playersXp';
import { CAPTAIN_MULTIPLIER, suggestLineupBy } from '../screens/MyTeam/suggestLineup';
import type { MyTeamRow } from '../screens/MyTeam/types';
import { bestSquadBy } from '../screens/MyTeam/wildcard';

/** A free hit squad plays one week, so its bench only matters through
 *  auto-subs: money goes on the XI. */
const FREE_HIT_BENCH_WEIGHT = 0;
const TRIPLE_CAPTAIN_MULTIPLIER = 3;

/** What each chip adds over a normal week, in expected points, for the
 *  user's current squad (no transfers). */
export type GameweekChipValues = {
  gameweek: number;
  /** Triple captain: the best captain's xP counted once more. */
  tripleCaptain: number;
  captain: MyTeamRow | null;
  /** Bench boost: the xP of the four players the best XI leaves out. */
  benchBoost: number;
  /** Free hit: the best one-week squad within budget, minus the user's
   *  best XI, both with the captain doubled. null when not worked out. */
  freeHit: number | null;
};

export type ChipOutlookInput = {
  squad: readonly MyTeamRow[];
  /** Every player, for the free hit squad. Omit to skip the free hit. */
  pool?: readonly MyTeamRow[];
  /** `/analytics/players/xp`'s rows by player id. */
  xpById: ReadonlyMap<number, Pick<PlayerXp, 'xp_by_gw' | 'chip_xp_by_gw'>>;
  /** The xP response's `horizon_gw_ids`, aligned with each `xp_by_gw`. */
  gameweeks: readonly number[];
  /** Free hit budget in £m: squad value plus bank. */
  budget: number;
};

/** Chip values for each gameweek in the xP horizon. A gameweek whose
 *  squad can't field a legal XI is left out. */
export function chipOutlook(input: ChipOutlookInput): GameweekChipValues[] {
  const { squad, pool, xpById, gameweeks, budget } = input;
  return gameweeks.flatMap((gameweek, index) => {
    // The chip series weighs later weeks by minutes drift (#308); rows
    // from before it existed fall back to plain xP.
    const score = (row: MyTeamRow) => {
      const xp = xpById.get(row.id);
      return (xp?.chip_xp_by_gw ?? xp?.xp_by_gw)?.[index] ?? 0;
    };
    const suggestion = suggestLineupBy(squad, score);
    if (!suggestion) return [];
    const { lineup, suggestedScore } = suggestion;
    const captain = lineup.starters.find((slot) => slot.isCaptain)?.row ?? null;
    const benchBoost = lineup.bench.reduce((sum, slot) => sum + score(slot.row), 0);
    const freeHitSquad =
      pool &&
      bestSquadBy(
        pool.filter((row) => score(row) > 0),
        score,
        budget,
        squad,
        { benchWeight: FREE_HIT_BENCH_WEIGHT },
      );
    return [
      {
        gameweek,
        tripleCaptain: captain
          ? score(captain) * (TRIPLE_CAPTAIN_MULTIPLIER - CAPTAIN_MULTIPLIER)
          : 0,
        captain,
        benchBoost,
        // The user's own XI is always a candidate when it fits the budget,
        // so a negative gain only means rounding; clamp it to none.
        freeHit: freeHitSquad ? Math.max(0, freeHitSquad.score - suggestedScore) : null,
      },
    ];
  });
}
