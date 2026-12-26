import { useCallback, useEffect, useState } from 'react';
import { getKeptPlayerIds, setKeptPlayerIds } from '../storage/keptPlayers';

export type KeptPlayers = {
  /** Undefined until read from storage. */
  keptIds: readonly number[] | undefined;
  setKeptIds: (ids: readonly number[]) => void;
};

/** The players transfer suggestions must not sell, saved on the device. */
export function useKeptPlayers(): KeptPlayers {
  const [keptIds, setState] = useState<readonly number[]>();
  useEffect(() => {
    let alive = true;
    getKeptPlayerIds().then((ids) => {
      if (alive) setState(ids);
    });
    return () => {
      alive = false;
    };
  }, []);
  const setKeptIds = useCallback((ids: readonly number[]) => {
    setState(ids);
    void setKeptPlayerIds(ids);
  }, []);
  return { keptIds, setKeptIds };
}
