import { useCallback, useEffect, useState } from 'react';
import { loadPlayersLayout, savePlayersLayout } from '../players/storage';
import { PLAYERS_LAYOUTS, type PlayersLayout, type SortState } from '../players/types';
import { useGridSort } from './useGridSort';

export type PlayersLayoutState = {
  layout: PlayersLayout;
  gridSort: SortState;
  setLayout: (next: PlayersLayout) => void;
  setGridSort: (next: SortState) => void;
};

/**
 * The Players tab's Table/Gameweeks choice and the gameweek grid's sort,
 * remembered between visits. Players-only, so it loads once rather than
 * on every focus.
 */
export function usePlayersLayout(): PlayersLayoutState {
  const [layout, setLayoutState] = useState<PlayersLayout>(PLAYERS_LAYOUTS[0]);
  const [gridSort, setGridSort] = useGridSort('players');

  useEffect(() => {
    let alive = true;
    loadPlayersLayout().then((stored) => {
      if (alive) setLayoutState(stored);
    });
    return () => {
      alive = false;
    };
  }, []);

  const setLayout = useCallback((next: PlayersLayout) => {
    setLayoutState(next);
    savePlayersLayout(next);
  }, []);

  return { layout, gridSort, setLayout, setGridSort };
}
