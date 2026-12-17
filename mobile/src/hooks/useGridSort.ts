import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_GRID_SORT } from '../players/gameweeks';
import { loadGridSort, saveGridSort, type GridScreen } from '../players/storage';
import type { SortState } from '../players/types';

/** A screen's gameweek grid sort, remembered between visits. */
export function useGridSort(screen: GridScreen): [SortState, (next: SortState) => void] {
  const [gridSort, setGridSortState] = useState<SortState>(DEFAULT_GRID_SORT);

  useEffect(() => {
    let alive = true;
    loadGridSort(screen).then((stored) => {
      if (alive) setGridSortState(stored);
    });
    return () => {
      alive = false;
    };
  }, [screen]);

  const setGridSort = useCallback(
    (next: SortState) => {
      setGridSortState(next);
      saveGridSort(screen, next);
    },
    [screen],
  );

  return [gridSort, setGridSort];
}
