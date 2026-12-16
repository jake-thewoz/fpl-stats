import { DEFAULT_COLUMNS, DEFAULT_SORT, FIELD_DEFS } from './fields';
import { EMPTY_FILTER } from './types';
import {
  CARRIED_OVER_VIEW_NAME,
  PRESET_VIEWS,
  activeView,
  deleteView,
  initialViewsState,
  isModifiedPreset,
  moveColumn,
  presetViews,
  renameView,
  resetPreset,
  saveActiveViewAs,
  selectView,
  updateActiveView,
} from './views';

const fresh = () =>
  initialViewsState({
    columns: DEFAULT_COLUMNS,
    sort: DEFAULT_SORT,
    filters: EMPTY_FILTER,
  });

describe('presets', () => {
  it('only use real columns and sort by one they show', () => {
    for (const view of presetViews()) {
      for (const key of view.columns) expect(FIELD_DEFS[key]).toBeDefined();
      expect(view.columns).toContain(view.sort.field);
    }
  });

  it('have no Defcon preset', () => {
    expect(presetViews().map((v) => v.name)).toEqual([
      'Transfer targets',
      'Returners',
      'Value',
    ]);
  });
});

describe('initialViewsState', () => {
  it('opens the first preset when the old setup was untouched', () => {
    const state = fresh();
    expect(state.views).toHaveLength(presetViews().length);
    expect(activeView(state).id).toBe('transferTargets');
  });

  it('keeps a customised setup as the active "My view"', () => {
    const state = initialViewsState({
      columns: ['form'],
      sort: DEFAULT_SORT,
      filters: EMPTY_FILTER,
    });
    expect(activeView(state).name).toBe(CARRIED_OVER_VIEW_NAME);
    expect(activeView(state).columns).toEqual(['form']);
  });
});

describe('editing views', () => {
  it('saves table changes into the active view only', () => {
    const state = updateActiveView(fresh(), { columns: ['price'] });
    expect(activeView(state).columns).toEqual(['price']);
    expect(state.views[1]).toEqual(PRESET_VIEWS.returners);
  });

  it('marks a changed preset and resets it', () => {
    const changed = updateActiveView(fresh(), { sort: { field: 'price', dir: 'asc' } });
    expect(isModifiedPreset(activeView(changed))).toBe(true);
    const reset = resetPreset(changed, 'transferTargets');
    expect(activeView(reset)).toEqual(PRESET_VIEWS.transferTargets);
    expect(isModifiedPreset(activeView(reset))).toBe(false);
  });

  it('treats an emptied range as no change', () => {
    const state = updateActiveView(fresh(), {
      filters: { ...EMPTY_FILTER, ranges: { price: { min: null, max: null } } },
    });
    expect(isModifiedPreset(activeView(state))).toBe(false);
  });

  it('saves a copy under a new name and switches to it', () => {
    const state = saveActiveViewAs(selectView(fresh(), 'returners'), '  Cheap mids ');
    const saved = activeView(state);
    expect(saved.name).toBe('Cheap mids');
    expect(saved.presetId).toBeUndefined();
    expect(saved.filters.nailedOnly).toBe(true);
    expect(new Set(state.views.map((v) => v.id)).size).toBe(state.views.length);
  });

  it('renames, ignoring a blank name', () => {
    const state = renameView(fresh(), 'value', 'Bargains');
    expect(state.views[2].name).toBe('Bargains');
    expect(renameView(state, 'value', '   ')).toEqual(state);
  });

  it('deletes saved views but never presets', () => {
    const withMine = saveActiveViewAs(fresh(), 'Mine');
    const mineId = activeView(withMine).id;
    const deleted = deleteView(withMine, mineId);
    expect(deleted.views).toHaveLength(presetViews().length);
    expect(activeView(deleted).id).toBe('transferTargets');
    expect(deleteView(deleted, 'returners')).toEqual(deleted);
  });

  it('ignores selecting a view that no longer exists', () => {
    expect(selectView(fresh(), 'gone')).toEqual(fresh());
  });
});

describe('moveColumn', () => {
  it('swaps a column with its neighbour', () => {
    expect(moveColumn(['xp', 'form', 'price'], 'form', 'left')).toEqual([
      'form',
      'xp',
      'price',
    ]);
    expect(moveColumn(['xp', 'form', 'price'], 'form', 'right')).toEqual([
      'xp',
      'price',
      'form',
    ]);
  });

  it('stays put at either end', () => {
    expect(moveColumn(['xp', 'form'], 'xp', 'left')).toEqual(['xp', 'form']);
    expect(moveColumn(['xp', 'form'], 'form', 'right')).toEqual(['xp', 'form']);
  });
});
