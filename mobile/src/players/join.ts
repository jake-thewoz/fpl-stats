/**
 * Builds the `JoinedPlayer` view model both Players and My Team render:
 * `/players` joined with xP, upcoming fixtures and the extra stats. Each
 * source is optional, so a screen renders before the slower ones load.
 */
import type { PlayerStatValues } from '../api/playerStats';
import type { Player } from '../api/players';
import type { PlayerXp } from '../api/playersXp';
import { playerFixtureFields, type UpcomingFixtures } from '../fixtures/upcoming';
import { gameweekCells } from './gameweeks';
import type { JoinedPlayer } from './types';

export type JoinSources = {
  xp?: Pick<PlayerXp, 'xp' | 'xp_h3' | 'xp_h5' | 'xp_by_gw'>;
  upcoming?: UpcomingFixtures;
  stats?: PlayerStatValues;
  /** The gameweeks the gameweek grid shows. Omitted, it's empty. */
  gridGameweeks?: readonly number[];
};

export function toJoinedPlayer(
  player: Player,
  { xp, upcoming, stats, gridGameweeks = [] }: JoinSources,
): JoinedPlayer {
  // FPL ships `form` as a stringified decimal; coerce to number for sort.
  const formNumber = parseFloat(player.form);
  return {
    id: player.id,
    name: player.name,
    team: player.team,
    position: player.position,
    price: player.price,
    total_points: player.total_points,
    form: Number.isNaN(formNumber) ? 0 : formNumber,
    xp: xp?.xp ?? null,
    xp_h3: xp?.xp_h3 ?? null,
    xp_h5: xp?.xp_h5 ?? null,
    defcon: player.defcon,
    defcon_per_90: player.defcon_per_90,
    selected_by_percent: player.selected_by_percent,
    points_per_game: player.points_per_game,
    minutes: player.minutes,
    goals_scored: player.goals_scored,
    assists: player.assists,
    clean_sheets: player.clean_sheets,
    bonus: player.bonus,
    bps: player.bps,
    ict_index: player.ict_index,
    expected_goals: player.expected_goals,
    expected_assists: player.expected_assists,
    cost_change_event: player.cost_change_event,
    ...playerFixtureFields(upcoming, player.team, player.position),
    gameweeks: gameweekCells(gridGameweeks, xp?.xp_by_gw, upcoming, player.team),
    stats: stats ?? null,
  };
}
