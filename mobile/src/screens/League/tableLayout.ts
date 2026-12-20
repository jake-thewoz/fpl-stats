import type { TableSortKey } from '../../league/table';

export type TableColumn = TableSortKey;

/** Left to right. */
export const TABLE_COLUMNS: readonly TableColumn[] = [
  'position',
  'club',
  'played',
  'goalDifference',
  'points',
  'form',
];

export type TableLayout = {
  widths: Record<TableColumn, number>;
  /** The whole row: columns plus `fixed`. Wider than the space given only
   *  when the minimums don't fit, and then the table scrolls sideways. */
  width: number;
  scrolls: boolean;
};

/**
 * Column widths that fill `available`. Each column keeps at least its
 * minimum; space beyond the minimums is shared by `grow` weight. When the
 * minimums don't fit, they're used as they are and the table scrolls.
 * `fixed` is everything in a row that isn't a column: the zone edge and
 * the gaps.
 */
export function tableLayout(
  available: number,
  fixed: number,
  min: Record<TableColumn, number>,
  grow: Record<TableColumn, number>,
): TableLayout {
  const minTotal = fixed + TABLE_COLUMNS.reduce((sum, key) => sum + min[key], 0);
  const spare = Math.max(0, available - minTotal);
  const totalGrow = TABLE_COLUMNS.reduce((sum, key) => sum + grow[key], 0);
  const widths = { ...min };
  if (spare > 0 && totalGrow > 0) {
    for (const key of TABLE_COLUMNS) {
      widths[key] = min[key] + (spare * grow[key]) / totalGrow;
    }
  }
  return {
    widths,
    width: Math.max(available, minTotal),
    scrolls: available < minTotal,
  };
}
