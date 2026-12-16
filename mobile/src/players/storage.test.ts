import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_COLUMNS } from './fields';
import {
  insertAtDefaultPositions,
  loadColumns,
  loadFilters,
  loadPlayersFilters,
  saveColumns,
  saveFilters,
  savePlayersFilters,
} from './storage';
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

describe('loadPlayersFilters', () => {
  it('starts from the shared filters, then keeps its own', async () => {
    const shared = { ...EMPTY_FILTER, positions: ['DEF'] };
    await saveFilters(shared);
    expect(await loadPlayersFilters()).toEqual(shared);

    await savePlayersFilters({ ...shared, nailedOnly: true });
    expect((await loadPlayersFilters()).nailedOnly).toBe(true);
    expect((await loadFilters()).nailedOnly).toBe(false);
  });
});
