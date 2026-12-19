import type { GameweekLiveElement } from '../../api/gameweekLive';
import type { AutoSub } from '../../api/myTeam';
import type { JoinedPlayer } from '../../players/types';

/** Per-row decoration data that's My-Team-specific (captain/bench/this
 *  GW points). Lives alongside the shared JoinedPlayer fields rather
 *  than baking them into the cross-screen type. */
export type MyTeamRow = JoinedPlayer & {
  /** FPL pick slot, 1–15: 1–11 are starters, 12–15 the bench in
   *  substitution order. */
  squadSlot: number;
  isStarter: boolean;
  isCaptain: boolean;
  isViceCaptain: boolean;
  /** This GW's points, provisional bonus included: raw × multiplier
   *  for starters (captain doubled), raw for the bench. null when live
   *  data hasn't arrived. */
  gwPoints: number | null;
  /** This GW's live stats (minutes, goals, bonus, ...); null when live
   *  data hasn't arrived or the row isn't in the squad. */
  gwStats: GameweekLiveElement | null;
  /** Set when FPL auto-subbed the player on or off this gameweek. */
  autoSub: AutoSub | null;
};
