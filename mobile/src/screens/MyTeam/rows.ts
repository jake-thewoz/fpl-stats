import type { SquadEntry } from '../../api/myTeam';
import type { PlayerStatValues } from '../../api/playerStats';
import type { Player } from '../../api/players';
import type { PlayerXp as PlayerXpRow } from '../../api/playersXp';
import type { UpcomingFixtures } from '../../fixtures/upcoming';
import { toJoinedPlayer, type JoinSources } from '../../players/join';
import { HEAT_CEILING } from '../../theme/heat';
import type { LineupSlot, PitchStat } from './lineup';
import type { MyTeamRow } from './types';

export const EMPTY_SQUAD_MESSAGE = 'No squad data available yet for this gameweek.';

type PlayerXp = Pick<PlayerXpRow, 'xp' | 'xp_h3' | 'xp_h5' | 'xp_by_gw'>;
type KnownPlayerEntry = SquadEntry & { player: NonNullable<SquadEntry['player']> };

/** Pitch tiles show this gameweek's points, captain multiplier and
 *  provisional bonus included, matching the GW total in the header. The
 *  bare number: the tile's place says it's points. */
export function gameweekPointsStat(slot: LineupSlot): PitchStat {
  const points = slot.row.gwPoints;
  const text = points == null ? '–' : String(points);
  return { text, value: points, heatCeiling: HEAT_CEILING.playerPoints };
}

/** Squad entries as table/pitch rows. Players missing from `/players`
 *  are dropped; xP, fixture, gameweek grid and extra stat columns stay
 *  empty when their data is omitted. */
export function squadRows(
  squad: readonly SquadEntry[],
  xpById?: ReadonlyMap<number, PlayerXp>,
  upcoming?: UpcomingFixtures,
  statsById?: ReadonlyMap<number, PlayerStatValues>,
  gridGameweeks?: readonly number[],
): MyTeamRow[] {
  return squad
    .filter((s): s is KnownPlayerEntry => s.player != null)
    .map((s) =>
      toMyTeamRow(s, {
        xp: xpById?.get(s.player.id),
        upcoming,
        stats: statsById?.get(s.player.id),
        gridGameweeks,
      }),
    );
}

/** Every player as a row, for building a squad from scratch (the
 *  wildcard view). Squad-only fields are blank. */
// Prices are in £m with one decimal; FPL's bank is in tenths of £m.
const TENTHS_PER_MILLION = 10;

/** What the squad could be rebuilt for, in £m: its players' prices plus
 *  the bank (FPL's tenths). Summed in tenths so decimals don't drift. */
export function squadBudget(rows: readonly MyTeamRow[], bank: number | null): number {
  const tenths = rows.reduce((sum, row) => sum + row.price * TENTHS_PER_MILLION, 0);
  return Math.round(tenths + (bank ?? 0)) / TENTHS_PER_MILLION;
}

export function poolRows(
  players: readonly Player[],
  xpById?: ReadonlyMap<number, PlayerXp>,
  upcoming?: UpcomingFixtures,
  statsById?: ReadonlyMap<number, PlayerStatValues>,
): MyTeamRow[] {
  return players.map((player) => ({
    ...toJoinedPlayer(player, {
      xp: xpById?.get(player.id),
      upcoming,
      stats: statsById?.get(player.id),
    }),
    squadSlot: 0,
    isStarter: false,
    isCaptain: false,
    isViceCaptain: false,
    gwPoints: null,
    gwStats: null,
    autoSub: null,
  }));
}

function toMyTeamRow(s: KnownPlayerEntry, sources: JoinSources): MyTeamRow {
  return {
    ...toJoinedPlayer(s.player, sources),
    squadSlot: s.pick.position,
    isStarter: s.isStarter,
    isCaptain: s.pick.is_captain,
    isViceCaptain: s.pick.is_vice_captain,
    gwPoints: s.gwPoints,
    gwStats: s.gwStats,
    autoSub: s.autoSub,
  };
}

/** The gameweek part of a List-view row's sub-line, most important
 *  first since the column truncates: points with how much of them is
 *  provisional bonus, then minutes played, e.g. `['8 pts (2 prov.)',
 *  "67'"]`. Minutes appear once the player has played. */
export function gameweekSubline(row: Pick<MyTeamRow, 'gwPoints' | 'gwStats'>): string[] {
  const parts: string[] = [];
  const stats = row.gwStats;
  if (row.gwPoints != null) {
    const pending = stats?.provisional_bonus ?? 0;
    parts.push(`${row.gwPoints} pts${pending > 0 ? ` (${pending} prov.)` : ''}`);
  }
  if (stats != null && stats.minutes > 0) parts.push(`${stats.minutes}'`);
  return parts;
}
