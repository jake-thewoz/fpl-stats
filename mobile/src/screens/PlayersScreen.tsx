import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { indexPlayerStats } from '../api/playerStats';
import { useFocusedTeamId } from '../hooks/useFocusedTeamId';
import { useMyTeam } from '../hooks/useMyTeam';
import { useQueryState, useRefetchStaleOnFocus } from '../hooks/useQueryState';
import {
  fixturesUpcomingQuery,
  playerStatsQuery,
  playersQuery,
  playersXpQuery,
} from '../query/queries';
import { indexUpcomingFixtures } from '../fixtures/upcoming';
import { usePlayersViews } from '../hooks/usePlayersViews';
import { usePlayersLayout } from '../hooks/usePlayersLayout';
import { LoadingView } from '../components/LoadingView';
import { ErrorView } from '../components/ErrorView';
import { ActiveFilterChips } from '../components/ActiveFilterChips';
import { ColumnMenuDialog } from '../components/ColumnMenuDialog';
import { ColumnPickerDialog } from '../components/ColumnPickerDialog';
import { ControlButton } from '../components/ControlButton';
import { FilterDialog } from '../components/FilterDialog';
import { PlayerListTable } from '../components/PlayerListTable';
import { PlayerNameCell } from '../components/PlayerNameCell';
import { QuickFilterBar } from '../components/QuickFilterBar';
import { ViewBar } from '../components/ViewBar';
import { ViewDialog, type ViewDialogMode } from '../components/ViewDialog';
import { SegmentedControl, type SegmentOption } from '../components/SegmentedControl';
import {
  FIELD_DEFS,
  columnHeaderSublabels,
  gameweeksPlayedBefore,
} from '../players/fields';
import { applyAll, activeFilterCount } from '../players/apply';
import {
  GRID_TOTAL_FIELD,
  gridColumns,
  gridGameweeks,
  gridHeaderLabels,
} from '../players/gameweeks';
import { toJoinedPlayer } from '../players/join';
import { POSITION_CODES } from '../players/positions';
import { quickFilterChipIds } from '../players/quickFilters';
import type {
  FieldKey,
  FilterState,
  JoinedPlayer,
  PlayersLayout,
  SortState,
} from '../players/types';
import { moveColumn } from '../players/views';
import type { PlayersScreenProps } from '../navigation/types';
import { spacing, useTheme, useThemedStyles, type Colors } from '../theme';

const SEARCH_DEBOUNCE_MS = 300;

const LAYOUT_OPTIONS: readonly SegmentOption<PlayersLayout>[] = [
  { value: 'table', label: 'Table' },
  { value: 'gameweeks', label: 'Gameweeks' },
];

/** The grid's pinned name column is narrower than the table's so five
 *  gameweeks and the total fit a phone without scrolling sideways. */
const GRID_NAME_WIDTH = 128;
const GRID_COLUMN_WIDTHS: Partial<Record<FieldKey, number>> = { [GRID_TOTAL_FIELD]: 56 };

type CombinedData = {
  players: JoinedPlayer[];
  /** Gameweek the xP column projects (the next deadline). */
  xpGameweek: number | null;
  /** Gameweeks the fixtures column covers; undefined until they load. */
  fixtureGameweeks: readonly number[] | undefined;
  /** Gameweeks the gameweek grid shows. */
  gridGameweeks: readonly number[];
};

export default function PlayersScreen(_props: PlayersScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const ownedRowStyle = useMemo(
    () => ({ backgroundColor: colors.accentSoft }),
    [colors.accentSoft],
  );

  // /players + /analytics/players/xp joined by id.
  const playersQueryResult = useQuery(playersQuery());
  const xpQuery = useQuery(playersXpQuery());
  // Fixtures and the extra stats decorate the list but don't gate it: the
  // screen renders without them and fills them in when they arrive.
  const fixturesQuery = useQuery(fixturesUpcomingQuery());
  const statsQuery = useQuery(playerStatsQuery());
  useRefetchStaleOnFocus([fixturesQuery, statsQuery]);
  const playersResp = playersQueryResult.data;
  const xpResp = xpQuery.data;
  const fixturesResp = fixturesQuery.data;
  const statsResp = statsQuery.data;
  const data = useMemo<CombinedData | undefined>(() => {
    if (playersResp === undefined || xpResp === undefined) return undefined;
    const xpById = new Map(xpResp.players.map((p) => [p.player_id, p]));
    const upcoming = fixturesResp && indexUpcomingFixtures(fixturesResp);
    const statsById = statsResp && indexPlayerStats(statsResp);
    const gameweeks = gridGameweeks(xpResp.horizon_gw_ids);
    const players: JoinedPlayer[] = playersResp.players.map((p) =>
      toJoinedPlayer(p, {
        xp: xpById.get(p.id),
        upcoming,
        stats: statsById?.get(p.id),
        gridGameweeks: gameweeks,
      }),
    );
    return {
      players,
      xpGameweek: xpResp.gameweek,
      fixtureGameweeks: upcoming?.gameweeks,
      gridGameweeks: gameweeks,
    };
  }, [playersResp, xpResp, fixturesResp, statsResp]);
  const { state, refreshing, onRefresh, onRetry } = useQueryState(
    [playersQueryResult, xpQuery],
    data,
  );

  // Saved views (#294) hold the table's columns, sort and filters; every
  // change saves into the active view. My Team keeps its own config.
  const views = usePlayersViews();
  const { columns, sort, filters } = views.active;
  const { update: updateView } = views;
  const setColumns = useCallback(
    (next: FieldKey[]) => updateView({ columns: next }),
    [updateView],
  );
  const setSort = useCallback(
    (next: SortState) => updateView({ sort: next }),
    [updateView],
  );
  const setFilters = useCallback(
    (next: FilterState) => updateView({ filters: next }),
    [updateView],
  );
  const [viewDialog, setViewDialog] = useState<ViewDialogMode | null>(null);
  const [menuField, setMenuField] = useState<FieldKey | null>(null);
  const [filterFocus, setFilterFocus] = useState<FieldKey | null>(null);
  const { layout, gridSort, setLayout, setGridSort } = usePlayersLayout();
  const showGrid = layout === 'gameweeks';
  const activeSort = showGrid ? gridSort : sort;
  const setActiveSort = showGrid ? setGridSort : setSort;

  // Owned-player decoration (#99): rows for players in the user's current
  // squad are tinted, so they're easy to skip when hunting for a transfer.
  // A tint rather than a check mark, which would sit next to the live
  // gameweek's "match finished" check. Shares My Team's cached queries, so a
  // team-ID change in Settings or a fresh squad after a transfer shows
  // up on focus. Failure modes (no team ID set, fetch error) leave
  // ownedIds null and the list renders normally.
  const teamId = useFocusedTeamId();
  const myTeamQuery = useMyTeam(teamId ?? null);
  useRefetchStaleOnFocus(myTeamQuery.queries);
  const myTeam = myTeamQuery.data;
  const ownedIds = useMemo<Set<number> | null>(() => {
    if (myTeam === undefined) return null;
    const ids = new Set<number>();
    for (const s of myTeam.squad) {
      if (s.player) ids.add(s.player.id);
    }
    return ids;
  }, [myTeam]);

  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => {
    const handle = setTimeout(
      () => setSearchQuery(searchInput.trim()),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(handle);
  }, [searchInput]);

  const [columnsOpen, setColumnsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const players = useMemo<JoinedPlayer[]>(
    () => (state.status === 'ok' ? state.data.players : []),
    [state],
  );

  const availableTeams = useMemo(() => {
    const set = new Set<string>();
    for (const p of players) set.add(p.team);
    return [...set].sort();
  }, [players]);

  const gameweeksPlayed =
    state.status === 'ok' ? gameweeksPlayedBefore(state.data.xpGameweek) : null;
  const priceBounds = useMemo(() => {
    if (players.length === 0) return null;
    const prices = players.map((p) => p.price);
    return { cheapest: Math.min(...prices), dearest: Math.max(...prices) };
  }, [players]);
  const quickChips = useMemo(() => quickFilterChipIds(filters), [filters]);

  const filteredSorted = useMemo(
    () =>
      applyAll(players, searchQuery, filters, activeSort, { ownedIds, gameweeksPlayed }),
    [players, searchQuery, filters, activeSort, ownedIds, gameweeksPlayed],
  );

  const onTapColumnHeader = useCallback(
    (key: FieldKey) => setActiveSort(nextSort(activeSort, key)),
    [activeSort, setActiveSort],
  );

  if (state.status === 'loading' || !views.loaded) return <LoadingView />;
  if (state.status === 'error') {
    return (
      <ErrorView
        title="Couldn't load players"
        message={state.message}
        onRetry={onRetry}
      />
    );
  }

  return (
    <View style={styles.container}>
      <ViewBar
        views={views.views}
        activeId={views.active.id}
        onSelect={views.select}
        onEdit={(id) => {
          const view = views.views.find((v) => v.id === id);
          if (view != null) setViewDialog({ kind: 'edit', view });
        }}
        onSaveNew={() => setViewDialog({ kind: 'save', suggestedName: '' })}
        search={searchInput}
        onSearchChange={setSearchInput}
      />
      <ControlBar
        layout={layout}
        onChangeLayout={setLayout}
        filterCount={activeFilterCount(filters, quickChips)}
        onOpenFilter={() => {
          setFilterFocus(null);
          setFiltersOpen(true);
        }}
        onOpenColumns={showGrid ? undefined : () => setColumnsOpen(true)}
      />
      <QuickFilterBar
        filters={filters}
        onChange={setFilters}
        positions={POSITION_CODES}
        priceBounds={priceBounds}
      />
      <ActiveFilterChips filters={filters} onChange={setFilters} hidden={quickChips} />
      <PlayerListTable
        data={filteredSorted}
        columns={showGrid ? gridColumns(state.data.gridGameweeks.length) : columns}
        sort={activeSort}
        onTapHeader={onTapColumnHeader}
        // The grid's columns are fixed, so only the table offers the menu.
        onLongPressHeader={showGrid ? undefined : setMenuField}
        headerLabels={showGrid ? gridHeaderLabels(state.data.gridGameweeks) : undefined}
        columnWidths={showGrid ? GRID_COLUMN_WIDTHS : undefined}
        nameWidth={showGrid ? GRID_NAME_WIDTH : undefined}
        headerSublabels={columnHeaderSublabels(
          state.data.xpGameweek,
          state.data.fixtureGameweeks,
        )}
        gameweeksPlayed={gameweeksPlayed}
        getId={(p) => p.id}
        renderNameCell={(p) => (
          <PlayerNameCell
            team={p.team}
            name={p.name}
            subline={`${p.team} · ${p.position}`}
          />
        )}
        getRowStyle={
          ownedIds == null
            ? undefined
            : (p) => (ownedIds.has(p.id) ? ownedRowStyle : undefined)
        }
        refreshing={refreshing}
        onRefresh={onRefresh}
        emptyMessage="No players match your filter. Try widening it."
      />

      <ColumnPickerDialog
        visible={columnsOpen}
        selected={columns}
        onToggle={(key) =>
          setColumns(
            columns.includes(key) ? columns.filter((c) => c !== key) : [...columns, key],
          )
        }
        onClose={() => setColumnsOpen(false)}
      />
      <FilterDialog
        visible={filtersOpen}
        filter={filters}
        positions={[...POSITION_CODES]}
        teams={availableTeams}
        onApply={setFilters}
        onClose={() => setFiltersOpen(false)}
        focusField={filterFocus}
      />
      <ColumnMenuDialog
        field={menuField}
        columns={columns}
        sort={sort}
        onSort={(dir) => menuField != null && setSort({ field: menuField, dir })}
        onFilter={() => {
          setFilterFocus(menuField);
          setFiltersOpen(true);
        }}
        onMove={(direction) =>
          menuField != null && setColumns(moveColumn(columns, menuField, direction))
        }
        onHide={() =>
          menuField != null && setColumns(columns.filter((c) => c !== menuField))
        }
        onClose={() => setMenuField(null)}
      />
      <ViewDialog
        mode={viewDialog}
        onSaveAs={views.saveAs}
        onRename={views.rename}
        onReset={views.reset}
        onDelete={views.remove}
        onClose={() => setViewDialog(null)}
      />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Subcomponents
// ---------------------------------------------------------------------------

/** Tapping the sorted column flips its direction; tapping another
 *  sorts by it in its natural direction. */
function nextSort(current: SortState, key: FieldKey): SortState {
  if (current.field === key) {
    return { field: key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  }
  return { field: key, dir: FIELD_DEFS[key].defaultSortDir };
}

function ControlBar({
  layout,
  onChangeLayout,
  filterCount,
  onOpenFilter,
  onOpenColumns,
}: {
  layout: PlayersLayout;
  onChangeLayout: (next: PlayersLayout) => void;
  filterCount: number;
  onOpenFilter: () => void;
  /** Omitted when the layout's columns are fixed. */
  onOpenColumns?: () => void;
}) {
  const styles = useThemedStyles(makeStyles);

  return (
    <View style={styles.controlBar}>
      <View style={styles.layoutToggle}>
        <SegmentedControl
          options={LAYOUT_OPTIONS}
          value={layout}
          onChange={onChangeLayout}
        />
      </View>
      <View style={styles.controlButtons}>
        <ControlButton
          label={filterCount > 0 ? `Filter (${filterCount})` : 'Filter'}
          active={filterCount > 0}
          onPress={onOpenFilter}
        />
        {onOpenColumns ? <ControlButton label="Columns" onPress={onOpenColumns} /> : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },

    controlBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    layoutToggle: { flex: 1 },
    controlButtons: { flexDirection: 'row', gap: spacing.md },
  });
