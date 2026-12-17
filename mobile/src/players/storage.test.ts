import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_COLUMNS, INTRODUCED_COLUMNS } from './fields';
import {
  insertAtDefaultPositions,
  loadColumns,
  loadViewsState,
  saveColumns,
  saveViewsState,
} from './storage';
import { CARRIED_OVER_VIEW_NAME, presetViews, saveActiveViewAs } from './views';
import { EMPTY_FILTER } from './types';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('insertAtDefaultPositions', () => {
  it('places a new column after its default predecessor', () => {
    expect(insertAtDefaultPositions(['xp', 'form', 'price'], ['fixtures'])).toEqual([
      'xp',
      'fixtures',
      'form',
      'price',
    ]);
  });

  it('puts it first when no predecessor is shown', () => {
    expect(insertAtDefaultPositions(['price'], ['fixtures'])).toEqual([
      'fixtures',
      'price',
    ]);
  });
});

describe('loadColumns', () => {
  it('gives a fresh install the defaults', async () => {
    expect(await loadColumns()).toEqual(DEFAULT_COLUMNS);
  });

  it('adds introduced columns to saved columns once', async () => {
    await saveColumns(['xp', 'price']);
    expect(await loadColumns()).toEqual(['xp', 'fixtures', 'return_rate', 'price']);

    await saveColumns(['xp', 'price']);
    expect(await loadColumns()).toEqual(['xp', 'price']);
  });

  it("doesn't re-add a column a fresh install later removes", async () => {
    await loadColumns();
    await saveColumns(['xp']);
    expect(await loadColumns()).toEqual(['xp']);
  });
});

describe('loadViewsState', () => {
  const PLAYERS_FILTERS_KEY = 'mobile.players.filters.v1';

  it('carries an existing setup over as "My view"', async () => {
    // As on a device that has already been given every introduced column.
    await AsyncStorage.setItem(
      'mobile.columns.introduced.v1',
      JSON.stringify(INTRODUCED_COLUMNS),
    );
    await saveColumns(['form', 'price']);
    await AsyncStorage.setItem(
      PLAYERS_FILTERS_KEY,
      JSON.stringify({ ...EMPTY_FILTER, nailedOnly: true }),
    );
    const state = await loadViewsState();
    const mine = state.views.find((v) => v.id === state.activeViewId);
    expect(mine?.name).toBe(CARRIED_OVER_VIEW_NAME);
    expect(mine?.columns).toEqual(['form', 'price']);
    expect(mine?.filters.nailedOnly).toBe(true);
  });

  it('opens the first preset for an untouched install', async () => {
    const state = await loadViewsState();
    expect(state.views).toEqual(presetViews());
    expect(state.activeViewId).toBe(presetViews()[0].id);
  });

  it('round-trips saved views and drops broken ones', async () => {
    const state = saveActiveViewAs(await loadViewsState(), 'Cheap mids');
    await saveViewsState(state);
    expect(await loadViewsState()).toEqual(state);

    await AsyncStorage.setItem(
      'mobile.players.views.v1',
      JSON.stringify({ views: [{ id: 'x' }, ...state.views], activeViewId: 'gone' }),
    );
    const reloaded = await loadViewsState();
    expect(reloaded.views).toEqual(state.views);
    expect(reloaded.activeViewId).toBe(state.views[0].id);
  });
});
