/**
 * AsyncStorage persistence for the unified columns + filters + sort.
 *
 * Single global keys — both Players and My Team read/write the same
 * settings so a column the user pinned on one screen shows on the
 * other automatically. Per-screen storage keys were the original
 * design but were over-engineering: the whole point of the rebuild
 * is "see the same view on both", and forcing the user to configure
 * twice fights that.
 *
 * Garbage stored values fall back to defaults silently — a corrupt
 * entry shouldn't brick either screen.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  PLAYERS_LAYOUTS,
  type FieldKey,
  type FilterState,
  type PlayersLayout,
  type SortState,
} from './types';
import { DEFAULT_GRID_SORT } from './gameweeks';
import { EMPTY_FILTER } from './types';
import { DEFAULT_COLUMNS, DEFAULT_SORT, FIELD_DEFS, INTRODUCED_COLUMNS } from './fields';

const KEY_COLUMNS = 'mobile.columns.v1';
const KEY_FILTERS = 'mobile.filters.v1';
const KEY_SORT = 'mobile.sort.v1';
const KEY_INTRODUCED_COLUMNS = 'mobile.columns.introduced.v1';
const KEY_PLAYERS_LAYOUT = 'mobile.players.layout.v1';
const KEY_GRID_SORT = 'mobile.players.gridSort.v1';
const KEY_PLAYERS_FILTERS = 'mobile.players.filters.v1';

function isFieldKey(value: unknown): value is FieldKey {
  return typeof value === 'string' && value in FIELD_DEFS;
}

export async function loadColumns(): Promise<FieldKey[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_COLUMNS);
    const introduced = await takeUnseenIntroducedColumns();
    if (!raw) return DEFAULT_COLUMNS;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_COLUMNS;
    const valid = parsed.filter(isFieldKey);
    if (valid.length === 0) return DEFAULT_COLUMNS;
    const added = introduced.filter((key) => !valid.includes(key));
    if (added.length === 0) return valid;
    const withIntroduced = insertAtDefaultPositions(valid, added);
    await saveColumns(withIntroduced);
    return withIntroduced;
  } catch {
    return DEFAULT_COLUMNS;
  }
}

/** Introduced columns this install hasn't been given yet, marked as given
 *  from now on. A fresh install gets them through `DEFAULT_COLUMNS`. */
async function takeUnseenIntroducedColumns(): Promise<FieldKey[]> {
  const raw = await AsyncStorage.getItem(KEY_INTRODUCED_COLUMNS);
  const parsed: unknown = raw ? JSON.parse(raw) : [];
  const seen = Array.isArray(parsed) ? parsed.filter(isFieldKey) : [];
  const unseen = INTRODUCED_COLUMNS.filter((key) => !seen.includes(key));
  if (unseen.length > 0) {
    await AsyncStorage.setItem(
      KEY_INTRODUCED_COLUMNS,
      JSON.stringify(INTRODUCED_COLUMNS),
    );
  }
  return unseen;
}

/** Places each added column after the column that precedes it in
 *  `DEFAULT_COLUMNS`, or first when none of its predecessors are shown. */
export function insertAtDefaultPositions(
  columns: readonly FieldKey[],
  added: readonly FieldKey[],
): FieldKey[] {
  const result = [...columns];
  for (const key of added) {
    const defaultIndex = DEFAULT_COLUMNS.indexOf(key);
    const predecessors = DEFAULT_COLUMNS.slice(0, Math.max(defaultIndex, 0));
    const anchor = [...predecessors].reverse().find((p) => result.includes(p));
    result.splice(anchor == null ? 0 : result.indexOf(anchor) + 1, 0, key);
  }
  return result;
}

export async function saveColumns(columns: FieldKey[]): Promise<void> {
  await AsyncStorage.setItem(KEY_COLUMNS, JSON.stringify(columns));
}

function parseFilters(raw: string): FilterState {
  const parsed = JSON.parse(raw) as Partial<FilterState>;
  return {
    positions: Array.isArray(parsed.positions) ? parsed.positions : [],
    teams: Array.isArray(parsed.teams) ? parsed.teams : [],
    ranges:
      typeof parsed.ranges === 'object' && parsed.ranges != null ? parsed.ranges : {},
    nailedOnly: parsed.nailedOnly === true,
    hideOwned: parsed.hideOwned === true,
  };
}

export async function loadFilters(): Promise<FilterState> {
  try {
    const raw = await AsyncStorage.getItem(KEY_FILTERS);
    return raw ? parseFilters(raw) : EMPTY_FILTER;
  } catch {
    return EMPTY_FILTER;
  }
}

/** The Players tab's own filters. Its quick filters change often, and
 *  sharing them would filter My Team too. The first load starts from
 *  the shared filters, so nothing a user had set disappears. */
export async function loadPlayersFilters(): Promise<FilterState> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PLAYERS_FILTERS);
    return raw ? parseFilters(raw) : await loadFilters();
  } catch {
    return EMPTY_FILTER;
  }
}

export async function savePlayersFilters(filters: FilterState): Promise<void> {
  await AsyncStorage.setItem(KEY_PLAYERS_FILTERS, JSON.stringify(filters));
}

export async function saveFilters(filters: FilterState): Promise<void> {
  await AsyncStorage.setItem(KEY_FILTERS, JSON.stringify(filters));
}

async function loadSortFrom(key: string, fallback: SortState): Promise<SortState> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SortState>;
    if (!isFieldKey(parsed.field)) return fallback;
    if (parsed.dir !== 'asc' && parsed.dir !== 'desc') return fallback;
    return { field: parsed.field, dir: parsed.dir };
  } catch {
    return fallback;
  }
}

export function loadSort(): Promise<SortState> {
  return loadSortFrom(KEY_SORT, DEFAULT_SORT);
}

export async function saveSort(sort: SortState): Promise<void> {
  await AsyncStorage.setItem(KEY_SORT, JSON.stringify(sort));
}

/** The gameweek grid keeps its own sort: its columns aren't the table's,
 *  and the table's sort is shared with My Team. */
export function loadGridSort(): Promise<SortState> {
  return loadSortFrom(KEY_GRID_SORT, DEFAULT_GRID_SORT);
}

export async function saveGridSort(sort: SortState): Promise<void> {
  await AsyncStorage.setItem(KEY_GRID_SORT, JSON.stringify(sort));
}

export async function loadPlayersLayout(): Promise<PlayersLayout> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PLAYERS_LAYOUT);
    return PLAYERS_LAYOUTS.find((layout) => layout === raw) ?? PLAYERS_LAYOUTS[0];
  } catch {
    return PLAYERS_LAYOUTS[0];
  }
}

export async function savePlayersLayout(layout: PlayersLayout): Promise<void> {
  await AsyncStorage.setItem(KEY_PLAYERS_LAYOUT, layout);
}
