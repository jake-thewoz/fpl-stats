/**
 * Saved views of the Players table (#294): named setups of columns (in
 * order), sort and filters. Three presets ship; users save their own.
 * Pure logic, so it's testable without storage or React.
 */
import { DEFAULT_COLUMNS, DEFAULT_SORT } from './fields';
import { EMPTY_FILTER, type FieldKey, type FilterState, type SortState } from './types';

export type PresetViewId = 'transferTargets' | 'returners' | 'value';

export type PlayersView = {
  id: string;
  name: string;
  columns: FieldKey[];
  sort: SortState;
  filters: FilterState;
  /** Set on a preset, which can be reset to its definition. */
  presetId?: PresetViewId;
};

export type ViewsState = {
  views: PlayersView[];
  activeViewId: string;
};

/** The parts of a view the table edits. */
export type ViewSettings = Pick<PlayersView, 'columns' | 'sort' | 'filters'>;

/** Presets in chip order. Each id doubles as the preset's view id. */
export const PRESET_VIEWS: Record<PresetViewId, PlayersView> = {
  transferTargets: {
    id: 'transferTargets',
    presetId: 'transferTargets',
    name: 'Transfer targets',
    columns: ['xp_h5', 'fixtures', 'return_rate', 'form', 'price'],
    sort: { field: 'xp_h5', dir: 'desc' },
    filters: EMPTY_FILTER,
  },
  returners: {
    id: 'returners',
    presetId: 'returners',
    name: 'Returners',
    columns: ['return_rate', 'starts', 'return_rate_easy', 'return_rate_hard', 'xp_h5'],
    sort: { field: 'return_rate', dir: 'desc' },
    filters: { ...EMPTY_FILTER, nailedOnly: true },
  },
  value: {
    id: 'value',
    presetId: 'value',
    name: 'Value',
    columns: ['value_season', 'xp_h5', 'price', 'selected_by_percent'],
    sort: { field: 'value_season', dir: 'desc' },
    filters: EMPTY_FILTER,
  },
};

const PRESET_ORDER: readonly PresetViewId[] = ['transferTargets', 'returners', 'value'];

/** Name of the view a first load builds from the user's existing setup. */
export const CARRIED_OVER_VIEW_NAME = 'My view';
const CARRIED_OVER_VIEW_ID = 'mine';
const CUSTOM_VIEW_ID_PREFIX = 'custom-';

export function presetViews(): PlayersView[] {
  return PRESET_ORDER.map((id) => PRESET_VIEWS[id]);
}

/**
 * Views for a first load. The setup the user already had becomes "My
 * view" and stays active, so nothing changes until they pick a preset.
 * A setup still on the app's defaults isn't worth keeping: the first
 * preset opens instead.
 */
export function initialViewsState(existing: ViewSettings): ViewsState {
  const presets = presetViews();
  const untouched =
    sameColumns(existing.columns, DEFAULT_COLUMNS) &&
    sameSort(existing.sort, DEFAULT_SORT) &&
    sameFilters(existing.filters, EMPTY_FILTER);
  if (untouched) return { views: presets, activeViewId: presets[0].id };
  const mine: PlayersView = {
    id: CARRIED_OVER_VIEW_ID,
    name: CARRIED_OVER_VIEW_NAME,
    ...existing,
  };
  return { views: [mine, ...presets], activeViewId: mine.id };
}

export function activeView(state: ViewsState): PlayersView {
  return state.views.find((v) => v.id === state.activeViewId) ?? state.views[0];
}

export function selectView(state: ViewsState, id: string): ViewsState {
  return state.views.some((v) => v.id === id) ? { ...state, activeViewId: id } : state;
}

/** Changes to the table save into the active view. */
export function updateActiveView(
  state: ViewsState,
  changes: Partial<ViewSettings>,
): ViewsState {
  return {
    ...state,
    views: state.views.map((v) =>
      v.id === state.activeViewId ? { ...v, ...changes } : v,
    ),
  };
}

/** A copy of the active view under a new name, made active. */
export function saveActiveViewAs(state: ViewsState, name: string): ViewsState {
  const { columns, sort, filters } = activeView(state);
  const view: PlayersView = {
    id: uniqueCustomId(state),
    name: name.trim(),
    columns,
    sort,
    filters,
  };
  return { views: [...state.views, view], activeViewId: view.id };
}

export function renameView(state: ViewsState, id: string, name: string): ViewsState {
  const trimmed = name.trim();
  if (trimmed === '') return state;
  return {
    ...state,
    views: state.views.map((v) => (v.id === id ? { ...v, name: trimmed } : v)),
  };
}

/** Removes a saved view; presets stay. Deleting the active view opens
 *  the first one left. */
export function deleteView(state: ViewsState, id: string): ViewsState {
  const target = state.views.find((v) => v.id === id);
  if (target == null || target.presetId != null) return state;
  const views = state.views.filter((v) => v.id !== id);
  const activeViewId = state.activeViewId === id ? views[0].id : state.activeViewId;
  return { views, activeViewId };
}

/** Puts a preset back to how it ships, keeping its place in the list. */
export function resetPreset(state: ViewsState, id: string): ViewsState {
  return {
    ...state,
    views: state.views.map((v) =>
      v.presetId != null && v.id === id ? PRESET_VIEWS[v.presetId] : v,
    ),
  };
}

/** True when a preset differs from how it ships. */
export function isModifiedPreset(view: PlayersView): boolean {
  if (view.presetId == null) return false;
  const preset = PRESET_VIEWS[view.presetId];
  return (
    view.name !== preset.name ||
    !sameColumns(view.columns, preset.columns) ||
    !sameSort(view.sort, preset.sort) ||
    !sameFilters(view.filters, preset.filters)
  );
}

/** Moves `key` one place left or right; at an end it stays put. */
export function moveColumn(
  columns: readonly FieldKey[],
  key: FieldKey,
  direction: 'left' | 'right',
): FieldKey[] {
  const from = columns.indexOf(key);
  const to = direction === 'left' ? from - 1 : from + 1;
  if (from < 0 || to < 0 || to >= columns.length) return [...columns];
  const moved = [...columns];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  return moved;
}

function uniqueCustomId(state: ViewsState): string {
  const taken = new Set(state.views.map((v) => v.id));
  let n = state.views.length;
  while (taken.has(`${CUSTOM_VIEW_ID_PREFIX}${n}`)) n += 1;
  return `${CUSTOM_VIEW_ID_PREFIX}${n}`;
}

function sameColumns(a: readonly FieldKey[], b: readonly FieldKey[]): boolean {
  return a.length === b.length && a.every((key, i) => key === b[i]);
}

function sameSort(a: SortState, b: SortState): boolean {
  return a.field === b.field && a.dir === b.dir;
}

function sameFilters(a: FilterState, b: FilterState): boolean {
  return JSON.stringify(normaliseFilters(a)) === JSON.stringify(normaliseFilters(b));
}

/** Drops empty ranges and orders lists, so equal filters compare equal. */
function normaliseFilters(f: FilterState): FilterState {
  const ranges = Object.fromEntries(
    Object.entries(f.ranges)
      .filter(([, r]) => r != null && (r.min != null || r.max != null))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return {
    positions: [...f.positions].sort(),
    teams: [...f.teams].sort(),
    ranges,
    nailedOnly: f.nailedOnly,
    hideOwned: f.hideOwned,
  };
}
