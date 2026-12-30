import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../components/Text';
import { useQuery } from '@tanstack/react-query';
import { FREE_HIT_CHIP } from '../../api/myTeam';
import { useMyTeam } from '../../hooks/useMyTeam';
import { useQueryState, useRefetchStaleOnFocus } from '../../hooks/useQueryState';
import { indexUpcomingFixtures } from '../../fixtures/upcoming';
import {
  fixturesUpcomingQuery,
  gameweekCurrentQuery,
  playerStatsQuery,
  playersQuery,
  playersXpQuery,
} from '../../query/queries';
import { indexPlayerStats } from '../../api/playerStats';
import { useFocusedTeamId } from '../../hooks/useFocusedTeamId';
import { useFocusedPlayersConfig } from '../../hooks/useFocusedPlayersConfig';
import { useGridSort } from '../../hooks/useGridSort';
import { EntryNotFoundError } from '../../api/entry';
import { LoadingView } from '../../components/LoadingView';
import { ErrorView } from '../../components/ErrorView';
import { ActiveFilterChips } from '../../components/ActiveFilterChips';
import { ColumnMenuDialog } from '../../components/ColumnMenuDialog';
import { ColumnPickerDialog } from '../../components/ColumnPickerDialog';
import { FilterButton } from '../../components/FilterButton';
import { FilterDialog } from '../../components/FilterDialog';
import { PlayerListTable } from '../../components/PlayerListTable';
import { QuickFilterBar } from '../../components/QuickFilterBar';
import {
  FIELD_DEFS,
  gameweeksPlayedBefore,
  heatCeiling,
  columnHeaderSublabels,
} from '../../players/fields';
import { applyAll, activeFilterCount, nextSort } from '../../players/apply';
import {
  GRID_COLUMN_WIDTHS,
  GRID_NAME_WIDTH,
  gridColumns,
  gridGameweeks,
  gridHeaderLabels,
} from '../../players/gameweeks';
import { POSITION_CODES } from '../../players/positions';
import { quickFilterChipIds } from '../../players/quickFilters';
import type { FieldKey } from '../../players/types';
import { moveColumn } from '../../players/views';
import type { MyTeamScreenProps } from '../../navigation/types';
import { TabHeaderActions } from '../../navigation/stacks/headerOptions';
import { HelpButton } from '../../help/HelpButton';
import {
  DEFAULT_MY_TEAM_VIEW,
  getMyTeamView,
  setMyTeamView,
  type MyTeamView,
} from '../../storage/user';
import { useThemedStyles } from '../../theme';
import { FreeHitBanner, Header, PicksUnavailableNote } from './Header';
import { lineupFromPicks, type LineupSlot, type PitchStat } from './lineup';
import { LineupControls, type LineupSource } from './LineupControls';
import { MyTeamNameCell } from './NameCell';
import {
  EMPTY_SQUAD_MESSAGE,
  gameweekPointsStat,
  poolRows,
  squadBudget,
  squadRows,
} from './rows';
import { PitchSheets, type PitchSheet } from './PitchSheets';
import { PitchView } from './PitchView';
import { decorateLineup } from './tileDecor';
import { makeStyles } from './styles';
import { DEFAULT_LINEUP_METRIC, suggestLineup, type LineupMetric } from './suggestLineup';
import type { MyTeamRow } from './types';
import { ViewSwitch } from './ViewSwitch';
import { buildWildcard, DEFAULT_WILDCARD_METRIC, type WildcardMetric } from './wildcard';

type Props = MyTeamScreenProps;

/** My Team's quick filters: a fifteen-man squad needs only position. */
const QUICK_FILTER_SET = 'position';

export default function MyTeamScreen({ navigation, route }: Props) {
  const teamId = useFocusedTeamId();
  const onRequestHandled = useCallback(
    () => navigation.setParams({ lineup: undefined, wildcardMetric: undefined }),
    [navigation],
  );
  if (teamId === undefined) return <LoadingView />;
  if (teamId === null) {
    return (
      <TeamIdPrompt
        title="No team ID set"
        body="Add your Fantasy Premier League team ID in Settings to see your squad here."
        onOpenSettings={() => navigation.getParent()?.navigate('Settings')}
      />
    );
  }
  return (
    <MyTeamContent
      teamId={teamId}
      navigation={navigation}
      request={route.params}
      onRequestHandled={onRequestHandled}
    />
  );
}

function MyTeamContent({
  teamId,
  navigation,
  request,
  onRequestHandled,
}: {
  teamId: string;
  navigation: Props['navigation'];
  /** Another screen asking for a lineup, e.g. the Plan tab's wildcard. */
  request: Props['route']['params'];
  onRequestHandled: () => void;
}) {
  const styles = useThemedStyles(makeStyles);

  const myTeamQuery = useMyTeam(teamId);
  const xpQuery = useQuery(playersXpQuery());
  // Fixtures and the extra stats decorate the list but don't gate it: the
  // screen renders without them and fills them in when they arrive.
  const fixturesQuery = useQuery(fixturesUpcomingQuery());
  const statsQuery = useQuery(playerStatsQuery());
  // Same cache useMyTeam already fills; the wildcard view picks from it.
  const playersPoolQuery = useQuery(playersQuery());
  // The fixtures the points sheet labels lines with; the provider already
  // keeps this fresh for the whole app.
  const gameweekCurrent = useQuery(gameweekCurrentQuery()).data;
  useRefetchStaleOnFocus([fixturesQuery, statsQuery]);
  const myTeamData = myTeamQuery.data;
  const xpResp = xpQuery.data;
  const fixturesResp = fixturesQuery.data;
  const statsResp = statsQuery.data;
  const data = useMemo(() => {
    if (myTeamData === undefined || xpResp === undefined) return undefined;
    const xpById = new Map(xpResp.players.map((p) => [p.player_id, p]));
    const upcoming = fixturesResp && indexUpcomingFixtures(fixturesResp);
    const statsById = statsResp && indexPlayerStats(statsResp);
    const gameweeks = gridGameweeks(xpResp.horizon_gw_ids);
    const rows = squadRows(myTeamData.squad, xpById, upcoming, statsById, gameweeks);
    return {
      myTeam: myTeamData,
      rows,
      xpById,
      upcoming,
      statsById,
      xpGameweek: xpResp.gameweek,
      fixtureGameweeks: upcoming?.gameweeks,
      gridGameweeks: gameweeks,
    };
  }, [myTeamData, xpResp, fixturesResp, statsResp]);
  const { state, refreshing, onRefresh, onRetry } = useQueryState(
    [...myTeamQuery.queries, xpQuery],
    data,
  );

  // My Team's own list config; the hook re-reads it on focus.
  const { columns, filters, sort, setColumns, setFilters, setSort } =
    useFocusedPlayersConfig();
  const [gridSort, setGridSort] = useGridSort('myTeam');

  const [view, setView] = useState<MyTeamView>(DEFAULT_MY_TEAM_VIEW);
  // A requested lineup wins over the stored view, even if storage
  // answers after the request was shown.
  const viewRequested = useRef(false);
  useEffect(() => {
    let alive = true;
    getMyTeamView().then((stored) => {
      if (alive && !viewRequested.current) setView(stored);
    });
    return () => {
      alive = false;
    };
  }, []);
  const onChangeView = useCallback((next: MyTeamView) => {
    setView(next);
    setMyTeamView(next);
  }, []);
  // The view switch lives in the header, beside help, so the space above
  // the pitch is left for the lineup.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TabHeaderActions>
          <ViewSwitch value={view} onChange={onChangeView} />
          <HelpButton topic="myTeam" />
        </TabHeaderActions>
      ),
    });
  }, [navigation, view, onChangeView]);
  const [sheet, setSheet] = useState<PitchSheet | null>(null);

  const showGrid = view === 'gameweeks';
  const activeSort = showGrid ? gridSort : sort;
  const setActiveSort = showGrid ? setGridSort : setSort;

  const [columnsOpen, setColumnsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuField, setMenuField] = useState<FieldKey | null>(null);
  const [filterFocus, setFilterFocus] = useState<FieldKey | null>(null);
  const quickChips = useMemo(
    () => quickFilterChipIds(filters, QUICK_FILTER_SET),
    [filters],
  );

  const rows = useMemo<MyTeamRow[]>(
    () => (state.status === 'ok' ? state.data.rows : []),
    [state],
  );

  const availableTeams = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) set.add(r.team);
    return [...set].sort();
  }, [rows]);

  const [lineupSource, setLineupSource] = useState<LineupSource>('yours');
  const [lineupMetric, setLineupMetric] = useState<LineupMetric>(DEFAULT_LINEUP_METRIC);
  const [wildcardMetric, setWildcardMetric] = useState<WildcardMetric>(
    DEFAULT_WILDCARD_METRIC,
  );
  // The pitch shows a requested lineup once; the stored view preference
  // is left alone.
  useEffect(() => {
    if (!request?.lineup) return;
    viewRequested.current = true;
    setView('pitch');
    setLineupSource(request.lineup);
    if (request.wildcardMetric) setWildcardMetric(request.wildcardMetric);
    onRequestHandled();
  }, [request, onRequestHandled]);
  // null until the user nudges it: follows the squad's value + bank.
  const [budgetOverride, setBudgetOverride] = useState<number | null>(null);
  const bank = data?.myTeam.entry.last_deadline_bank ?? null;
  const defaultBudget = useMemo(() => squadBudget(rows, bank), [rows, bank]);
  const budget = budgetOverride ?? defaultBudget;
  const playersPool = playersPoolQuery.data?.players;
  const wildcard = useMemo(() => {
    if (lineupSource !== 'wildcard' || !data || !playersPool) return null;
    const { xpById, upcoming, statsById } = data;
    const pool = poolRows(playersPool, xpById, upcoming, statsById);
    return buildWildcard(pool, wildcardMetric, budget, rows);
  }, [lineupSource, data, playersPool, wildcardMetric, budget, rows]);
  const pickedLineup = useMemo(() => lineupFromPicks(rows), [rows]);
  const pickedDecor = useMemo(() => decorateLineup(pickedLineup), [pickedLineup]);
  const suggestion = useMemo(
    () => suggestLineup(rows, lineupMetric),
    [rows, lineupMetric],
  );
  const showSuggestion = lineupSource === 'suggested' && suggestion != null;
  const showWildcard = lineupSource === 'wildcard' && wildcard != null;
  const gameweeksPlayed = gameweeksPlayedBefore(xpResp?.gameweek ?? null);
  const statFor = useCallback(
    (metric: LineupMetric | WildcardMetric) =>
      (slot: LineupSlot): PitchStat => {
        const { accessor, format, shortLabel } = FIELD_DEFS[metric];
        const value = accessor(slot.row);
        return {
          text: `${format(value)} ${shortLabel}`,
          value,
          heatCeiling: heatCeiling(metric, gameweeksPlayed),
        };
      },
    [gameweeksPlayed],
  );
  const metricStat = useMemo(() => statFor(lineupMetric), [statFor, lineupMetric]);
  const wildcardStat = useMemo(() => statFor(wildcardMetric), [statFor, wildcardMetric]);

  const filteredSorted = useMemo(
    // Empty search: rely only on filters + sort.
    () => applyAll(rows, '', filters, activeSort) as MyTeamRow[],
    [rows, filters, activeSort],
  );

  const onTapColumnHeader = useCallback(
    (key: FieldKey) => setActiveSort(nextSort(activeSort, key)),
    [activeSort, setActiveSort],
  );

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') {
    if (myTeamQuery.queries.some((query) => query.error instanceof EntryNotFoundError)) {
      return (
        <TeamIdPrompt
          title="FPL team not found"
          body={`No FPL team has the ID ${teamId}. Check the number in Settings.`}
          onOpenSettings={() => navigation.getParent()?.navigate('Settings')}
        />
      );
    }
    return (
      <ErrorView
        title="Couldn't load your team"
        message={state.message}
        onRetry={onRetry}
      />
    );
  }

  const { myTeam, xpGameweek, fixtureGameweeks } = state.data;
  const showTable = view !== 'pitch';
  // Only this gameweek's fixtures label the points sheet.
  const sheetFixtures =
    gameweekCurrent?.gameweek != null && gameweekCurrent.gameweek.id === myTeam.gameweek
      ? gameweekCurrent.fixtures
      : [];
  const showingYours = !showWildcard && !showSuggestion;

  return (
    <View style={styles.container}>
      <Header
        entry={myTeam.entry}
        gameweek={myTeam.gameweek}
        activeChip={myTeam.picks?.active_chip}
        provisionalBonus={myTeam.provisionalBonusPoints}
        previousOverallRank={myTeam.previousOverallRank}
      />
      {myTeam.picksError ? <PicksUnavailableNote message={myTeam.picksError} /> : null}
      {myTeam.picks?.active_chip === FREE_HIT_CHIP ? (
        <FreeHitBanner showingPersistentSquad={myTeam.showingPersistentSquad} />
      ) : null}
      {/* Filters shape the list and grid only; the pitch always shows the
          full fifteen. Columns are picked from the header menu: a third
          view leaves no room for a Columns button. */}
      {showTable ? (
        <View style={styles.tableControls}>
          <QuickFilterBar
            filters={filters}
            onChange={setFilters}
            positions={POSITION_CODES}
            priceBounds={null}
            set={QUICK_FILTER_SET}
            trailing={
              <FilterButton
                count={activeFilterCount(filters, quickChips)}
                onPress={() => {
                  setFilterFocus(null);
                  setFiltersOpen(true);
                }}
              />
            }
          />
          <ActiveFilterChips
            filters={filters}
            onChange={setFilters}
            hidden={quickChips}
          />
        </View>
      ) : null}
      {view === 'pitch' ? (
        rows.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyBody}>{EMPTY_SQUAD_MESSAGE}</Text>
          </View>
        ) : (
          <>
            <LineupControls
              source={lineupSource}
              onChangeSource={setLineupSource}
              metric={lineupMetric}
              onChangeMetric={setLineupMetric}
              suggestion={suggestion}
              squadGameweek={myTeam.gameweek}
              targetGameweek={xpGameweek}
              wildcard={{
                metric: wildcardMetric,
                onChangeMetric: setWildcardMetric,
                budget,
                onChangeBudget: setBudgetOverride,
                suggestion: wildcard,
              }}
            />
            <PitchView
              lineup={
                showWildcard
                  ? wildcard.lineup
                  : showSuggestion
                    ? suggestion.lineup
                    : pickedLineup
              }
              getStat={
                showWildcard
                  ? wildcardStat
                  : showSuggestion
                    ? metricStat
                    : gameweekPointsStat
              }
              // Live decorations, the points sheet and its key belong to
              // the lineup being played only.
              decor={showingYours ? pickedDecor : undefined}
              onPressPlayer={
                showingYours ? (slot) => setSheet({ kind: 'player', slot }) : undefined
              }
              onOpenKey={
                showingYours ? () => setSheet({ kind: 'key', from: null }) : undefined
              }
              refreshing={refreshing}
              onRefresh={onRefresh}
            />
            <PitchSheets
              sheet={showingYours ? sheet : null}
              onChange={setSheet}
              lineup={pickedLineup}
              decor={pickedDecor}
              fixtures={sheetFixtures}
              activeChip={myTeam.picks?.active_chip}
            />
          </>
        )
      ) : (
        <PlayerListTable
          data={filteredSorted}
          columns={showGrid ? gridColumns(state.data.gridGameweeks.length) : columns}
          sort={activeSort}
          onTapHeader={onTapColumnHeader}
          // The grid's columns are fixed, so only the list offers the menu.
          onLongPressHeader={showGrid ? undefined : setMenuField}
          headerLabels={showGrid ? gridHeaderLabels(state.data.gridGameweeks) : undefined}
          columnWidths={showGrid ? GRID_COLUMN_WIDTHS : undefined}
          nameWidth={showGrid ? GRID_NAME_WIDTH : undefined}
          headerSublabels={columnHeaderSublabels(xpGameweek, fixtureGameweeks)}
          gameweeksPlayed={gameweeksPlayed}
          getId={(r) => r.id}
          renderNameCell={(row) => <MyTeamNameCell row={row} />}
          // Bench rows dimmed to de-emphasise non-starters; matches the
          // pressedSubtle dim by coincidence but the semantics are
          // different — leaving inline so a tweak to one doesn't move the
          // other.
          getRowStyle={(r) => (r.isStarter ? undefined : { opacity: 0.6 })}
          refreshing={refreshing}
          onRefresh={onRefresh}
          emptyMessage={
            rows.length === 0
              ? EMPTY_SQUAD_MESSAGE
              : 'No players match your filter. Try widening it.'
          }
        />
      )}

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
        onChooseColumns={() => setColumnsOpen(true)}
        onClose={() => setMenuField(null)}
      />
    </View>
  );
}

/** Shown when the saved team ID is missing or matches no team. */
function TeamIdPrompt({
  title,
  body,
  onOpenSettings,
}: {
  title: string;
  body: string;
  onOpenSettings: () => void;
}) {
  const styles = useThemedStyles(makeStyles);

  return (
    <View style={styles.emptyContainer}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyBody}>{body}</Text>
      <Pressable
        onPress={onOpenSettings}
        style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={styles.primaryBtnText}>Go to Settings</Text>
      </Pressable>
    </View>
  );
}
