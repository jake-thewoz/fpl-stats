/**
 * The Players tab's gameweek grid (#292): one column per upcoming
 * gameweek, each cell a club's fixtures that week and our xP for them.
 * The columns are ordinary `FieldKey`s, so the grid sorts and filters
 * through the same pipeline as the table.
 */
import type { PlayerXp } from '../api/playersXp';
import { clubFixturesInGameweek, type UpcomingFixtures } from '../fixtures/upcoming';
import type { FieldKey, GameweekCell, SortState } from './types';

/** One key per grid column, nearest gameweek first. Their count is the
 *  most gameweeks the grid shows. */
export const GAMEWEEK_FIELD_KEYS = ['gw_1', 'gw_2', 'gw_3', 'gw_4', 'gw_5'] as const;
export type GameweekFieldKey = (typeof GAMEWEEK_FIELD_KEYS)[number];

/** The total column after the gameweeks: xP over the next five. */
export const GRID_TOTAL_FIELD: FieldKey = 'xp_h5';

/** The grid's pinned name column is narrower than the table's so five
 *  gameweeks and the total fit a phone without scrolling sideways. */
export const GRID_NAME_WIDTH = 128;
export const GRID_COLUMN_WIDTHS: Partial<Record<FieldKey, number>> = {
  [GRID_TOTAL_FIELD]: 56,
};

export const DEFAULT_GRID_SORT: SortState = { field: GRID_TOTAL_FIELD, dir: 'desc' };

export function isGameweekField(key: FieldKey): key is GameweekFieldKey {
  return (GAMEWEEK_FIELD_KEYS as readonly FieldKey[]).includes(key);
}

export function gameweekFieldIndex(key: GameweekFieldKey): number {
  return GAMEWEEK_FIELD_KEYS.indexOf(key);
}

/** The grid's gameweeks: the first ones xP projects. */
export function gridGameweeks(horizonGameweeks: readonly number[]): readonly number[] {
  return horizonGameweeks.slice(0, GAMEWEEK_FIELD_KEYS.length);
}

/** Grid columns for `gameweekCount` gameweeks, then the total. */
export function gridColumns(gameweekCount: number): FieldKey[] {
  return [...GAMEWEEK_FIELD_KEYS.slice(0, gameweekCount), GRID_TOTAL_FIELD];
}

/** "GW17" over each gameweek column. */
export function gridHeaderLabels(
  gameweeks: readonly number[],
): Partial<Record<FieldKey, string>> {
  const labels: Partial<Record<FieldKey, string>> = {};
  gameweeks.forEach((gameweek, index) => {
    const key = GAMEWEEK_FIELD_KEYS[index];
    if (key != null) labels[key] = `GW${gameweek}`;
  });
  return labels;
}

/** A player's grid cells, one per gameweek in `gameweeks`. `xpByGameweek`
 *  is aligned with `gameweeks`, as the xP endpoint sends it. */
export function gameweekCells(
  gameweeks: readonly number[],
  xpByGameweek: PlayerXp['xp_by_gw'],
  upcoming: UpcomingFixtures | undefined,
  club: string,
): GameweekCell[] {
  return gameweeks.map((gameweek, index) => ({
    gameweek,
    xp: xpByGameweek?.[index] ?? null,
    fixtures: clubFixturesInGameweek(upcoming, club, gameweek),
  }));
}
