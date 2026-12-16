import { useCallback, useEffect, useState } from 'react';
import { loadViewsState, saveViewsState } from '../players/storage';
import {
  activeView,
  deleteView,
  presetViews,
  renameView,
  resetPreset,
  saveActiveViewAs,
  selectView,
  updateActiveView,
  type PlayersView,
  type ViewSettings,
  type ViewsState,
} from '../players/views';

export type PlayersViews = {
  views: readonly PlayersView[];
  active: PlayersView;
  /** False until storage has loaded; the screen shows the first preset
   *  meanwhile. */
  loaded: boolean;
  select: (id: string) => void;
  /** Saves table changes (columns, sort, filters) into the active view. */
  update: (changes: Partial<ViewSettings>) => void;
  saveAs: (name: string) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  reset: (id: string) => void;
};

const FIRST_RENDER_STATE: ViewsState = {
  views: presetViews(),
  activeViewId: presetViews()[0].id,
};

/**
 * The Players tab's saved views, persisted on every change. Players-only,
 * so it loads once rather than on every focus.
 */
export function usePlayersViews(): PlayersViews {
  const [state, setState] = useState<ViewsState>(FIRST_RENDER_STATE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    loadViewsState().then((stored) => {
      if (!alive) return;
      setState(stored);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Saves after the first load only, so the placeholder presets never
  // overwrite what's stored.
  useEffect(() => {
    if (loaded) saveViewsState(state);
  }, [state, loaded]);

  const apply = useCallback(
    (change: (current: ViewsState) => ViewsState) => setState(change),
    [],
  );

  return {
    views: state.views,
    active: activeView(state),
    loaded,
    select: useCallback((id) => apply((s) => selectView(s, id)), [apply]),
    update: useCallback((changes) => apply((s) => updateActiveView(s, changes)), [apply]),
    saveAs: useCallback((name) => apply((s) => saveActiveViewAs(s, name)), [apply]),
    rename: useCallback((id, name) => apply((s) => renameView(s, id, name)), [apply]),
    remove: useCallback((id) => apply((s) => deleteView(s, id)), [apply]),
    reset: useCallback((id) => apply((s) => resetPreset(s, id)), [apply]),
  };
}
