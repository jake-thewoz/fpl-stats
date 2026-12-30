import AsyncStorage from '@react-native-async-storage/async-storage';

const KEPT_PLAYERS_KEY = 'user.keptPlayers';

/** Players the user never wants transfer suggestions to sell. Saved
 *  because backing a player is a call that lasts more than one session. */
export async function getKeptPlayerIds(): Promise<number[]> {
  try {
    const raw = await AsyncStorage.getItem(KEPT_PLAYERS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is number => Number.isInteger(id));
  } catch {
    return [];
  }
}

export async function setKeptPlayerIds(ids: readonly number[]): Promise<void> {
  await AsyncStorage.setItem(KEPT_PLAYERS_KEY, JSON.stringify(ids));
}
