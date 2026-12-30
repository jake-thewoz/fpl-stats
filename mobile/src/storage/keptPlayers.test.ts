import AsyncStorage from '@react-native-async-storage/async-storage';
import { getKeptPlayerIds, setKeptPlayerIds } from './keptPlayers';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('kept players', () => {
  it('starts empty', async () => {
    expect(await getKeptPlayerIds()).toEqual([]);
  });

  it('round-trips the saved ids', async () => {
    await setKeptPlayerIds([12, 7]);
    expect(await getKeptPlayerIds()).toEqual([12, 7]);
  });

  it.each(['not json', '{"a":1}', 'null'])('falls back to empty on %s', async (raw) => {
    await AsyncStorage.setItem('user.keptPlayers', raw);
    expect(await getKeptPlayerIds()).toEqual([]);
  });
});
