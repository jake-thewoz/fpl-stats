import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_GRID_SORT } from '../players/gameweeks';
import {
  loadGridSort,
  loadPlayersLayout,
  saveGridSort,
  savePlayersLayout,
} from '../players/storage';
import { PLAYERS_LAYOUTS, type PlayersLayout, type SortState } from '../players/types';

export type PlayersLayoutState = {
  layout: PlayersLayout;
  gridSort: SortState;
  setLayout: (next: PlayersLayout) => void;
  setGridSort: (next: SortState) => void;
};

/**
 * The Players tab's Table/Gameweeks choice and the gameweek grid's sort,
 * remembered between visits. Players-only, so unlike the shared column
 * config it loads once rather than on every focus.
 */
export function usePlayersLayout(): PlayersLayoutState {
  const [layout, setLayoutState] = useState<PlayersLayout>(PLAYERS_LAYOUTS[0]);
  const [gridSort, setGridSortState] = useState<SortState>(DEFAULT_GRID_SORT);

  useEffect(() => {
    let alive = true;
    Promise.all([loadPlayersLayout(), loadGridSort()]).then(([l, s]) => {
      if (!alive) return;
      setLayoutState(l);
      setGridSortState(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  const setLayout = useCallback((next: PlayersLayout) => {
    setLayoutState(next);
    savePlayersLayout(next);
  }, []);
  const setGridSort = useCallback((next: SortState) => {
    setGridSortState(next);
    saveGridSort(next);
  }, []);

  return { layout, gridSort, setLayout, setGridSort };
}
