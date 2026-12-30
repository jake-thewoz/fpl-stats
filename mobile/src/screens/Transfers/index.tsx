import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, UIManager, View } from 'react-native';
import { Text } from '../../components/Text';
import { ControlButton } from '../../components/ControlButton';
import { useQuery } from '@tanstack/react-query';
import type { TransferSuggestionsResponse } from '../../api/transferSuggestions';
import type { Player } from '../../api/players';
import { useQueryState, type FetchState } from '../../hooks/useQueryState';
import { playersQuery, transferSuggestionsQuery } from '../../query/queries';
import { useKeptPlayers } from '../../hooks/useKeptPlayers';
import { useMyTeam } from '../../hooks/useMyTeam';
import { useFocusedTeamId } from '../../hooks/useFocusedTeamId';
import { LoadingView } from '../../components/LoadingView';
import { ErrorView } from '../../components/ErrorView';
import { POSITIONS_WITH_LABELS } from '../../players/positions';
import {
  MAX_TRANSFER_OPTIONS,
  countActiveFilters,
  freeTransfersOverrideFor,
  toggleId,
  DEFAULT_TRANSFER_SETTINGS,
  type TransferSettings,
} from '../../transfers/settings';
import { SegmentedControl, type SegmentOption } from '../../components/SegmentedControl';
import type { TransfersScreenProps } from '../../navigation/types';
import { useThemedStyles } from '../../theme';
import { MessageState, NoTeamIdState, PicksNotFoundState } from './EmptyStates';
import { SuggestionsList } from './SuggestionsList';
import { TransferFilterDialog, type Position } from './TransferFilterDialog';
import { makeStyles } from './styles';
import { ChipsView } from './Chips';
import { WILDCARD_INDICATOR_METRIC } from '../../chips/wildcard';

// Android needs LayoutAnimation explicitly enabled. Once-per-app call,
// safe to leave at module scope — the runtime guards against re-enable.
// SuggestionsList uses LayoutAnimation.configureNext for card-expand
// animations; this enables that on Android.
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type PlanSegment = 'transfers' | 'chips';
const PLAN_SEGMENTS: readonly SegmentOption<PlanSegment>[] = [
  { value: 'transfers', label: 'Transfers' },
  { value: 'chips', label: 'Chips' },
];

const HORIZONS = [1, 3, 5] as const;
type Horizon = (typeof HORIZONS)[number];
const DEFAULT_HORIZON: Horizon = 3;

const HORIZON_CHIPS: readonly SegmentOption<Horizon>[] = HORIZONS.map((h) => ({
  value: h,
  label: `${h} GW${h === 1 ? '' : 's'}`,
}));
const MAX_TRANSFER_CHIPS: readonly SegmentOption<number>[] = MAX_TRANSFER_OPTIONS.map(
  (n) => ({ value: n, label: String(n) }),
);

// TransferFilterDialog wants the legacy `Position` shape (id + label),
// derived from the canonical players/positions module.
const POSITIONS: readonly Position[] = POSITIONS_WITH_LABELS.map(({ id, label }) => ({
  id,
  label,
}));

type CombinedData = {
  response: TransferSuggestionsResponse;
  // player_id -> resolved metadata. The transfer endpoint returns
  // team_id/position_id, but /players is the canonical source of
  // resolved short names; joining keeps us decoupled from a per-season
  // hardcoded team mapping.
  playersById: Map<number, Player>;
};

export default function TransfersScreen({ navigation }: TransfersScreenProps) {
  const teamId = useFocusedTeamId();
  const [horizon, setHorizon] = useState<Horizon>(DEFAULT_HORIZON);
  const [positionFilter, setPositionFilter] = useState<readonly number[]>([]);
  const [settings, setSettings] = useState<TransferSettings>(DEFAULT_TRANSFER_SETTINGS);
  const { keptIds, setKeptIds } = useKeptPlayers();
  const [filterOpen, setFilterOpen] = useState(false);

  const styles = useThemedStyles(makeStyles);
  const [segment, setSegment] = useState<PlanSegment>('transfers');

  if (teamId === undefined || keptIds === undefined) return <LoadingView />;
  if (teamId === null) {
    return (
      <NoTeamIdState
        onOpenSettings={() => navigation.getParent()?.navigate('Settings')}
      />
    );
  }
  return (
    <View style={styles.container}>
      <View style={styles.segmentBar}>
        <SegmentedControl options={PLAN_SEGMENTS} value={segment} onChange={setSegment} />
      </View>
      {segment === 'chips' ? (
        <ChipsView
          teamId={teamId}
          onOpenWildcard={() =>
            navigation.getParent()?.navigate('MyTeamTab', {
              screen: 'MyTeam',
              params: { lineup: 'wildcard', wildcardMetric: WILDCARD_INDICATOR_METRIC },
            })
          }
        />
      ) : (
        <TransfersSegment
          teamId={teamId}
          horizon={horizon}
          positionFilter={positionFilter}
          settings={settings}
          setHorizon={setHorizon}
          setPositionFilter={setPositionFilter}
          setSettings={setSettings}
          keptIds={keptIds}
          setKeptIds={setKeptIds}
          filterOpen={filterOpen}
          setFilterOpen={setFilterOpen}
          onOpenMyTeam={() => navigation.getParent()?.navigate('MyTeamTab')}
        />
      )}
    </View>
  );
}

function TransfersSegment({
  teamId,
  horizon,
  positionFilter,
  settings,
  setHorizon,
  setPositionFilter,
  setSettings,
  keptIds,
  setKeptIds,
  filterOpen,
  setFilterOpen,
  onOpenMyTeam,
}: {
  teamId: string;
  horizon: Horizon;
  positionFilter: readonly number[];
  settings: TransferSettings;
  setHorizon: (h: Horizon) => void;
  setPositionFilter: (positions: readonly number[]) => void;
  setSettings: (settings: TransferSettings) => void;
  keptIds: readonly number[];
  setKeptIds: (ids: readonly number[]) => void;
  filterOpen: boolean;
  setFilterOpen: (open: boolean) => void;
  onOpenMyTeam: () => void;
}) {
  return (
    <SuggestionsView
      teamId={teamId}
      horizon={horizon}
      positionFilter={positionFilter}
      settings={settings}
      onChangeHorizon={setHorizon}
      onChangePositionFilter={setPositionFilter}
      onChangeSettings={setSettings}
      keptIds={keptIds}
      onChangeKeptIds={setKeptIds}
      filterOpen={filterOpen}
      onOpenFilter={() => setFilterOpen(true)}
      onCloseFilter={() => setFilterOpen(false)}
      onOpenMyTeam={onOpenMyTeam}
    />
  );
}

function SuggestionsView({
  teamId,
  horizon,
  positionFilter,
  settings,
  onChangeHorizon,
  onChangePositionFilter,
  onChangeSettings,
  keptIds,
  onChangeKeptIds,
  filterOpen,
  onOpenFilter,
  onCloseFilter,
  onOpenMyTeam,
}: {
  teamId: string;
  horizon: Horizon;
  positionFilter: readonly number[];
  settings: TransferSettings;
  onChangeHorizon: (h: Horizon) => void;
  onChangePositionFilter: (positions: readonly number[]) => void;
  onChangeSettings: (settings: TransferSettings) => void;
  keptIds: readonly number[];
  onChangeKeptIds: (ids: readonly number[]) => void;
  filterOpen: boolean;
  onOpenFilter: () => void;
  onCloseFilter: () => void;
  onOpenMyTeam: () => void;
}) {
  const styles = useThemedStyles(makeStyles);

  const suggestionsQuery = useQuery(
    transferSuggestionsQuery(teamId, {
      horizon,
      positions: positionFilter,
      maxTransfers: settings.maxTransfers,
      freeTransfers: settings.freeTransfersOverride,
      keep: keptIds,
    }),
  );
  const playersQueryResult = useQuery(playersQuery());
  const response = suggestionsQuery.data;
  const playersResp = playersQueryResult.data;
  const data = useMemo<CombinedData | undefined>(() => {
    if (response === undefined || playersResp === undefined) return undefined;
    const playersById = new Map(playersResp.players.map((p) => [p.id, p]));
    return { response, playersById };
  }, [response, playersResp]);
  const { state, refreshing, onRefresh, onRetry } = useQueryState(
    [suggestionsQuery, playersQueryResult],
    data,
  );

  // Held across refetches: changing a setting starts a new query with no
  // data yet, and the dialog's FT picker shouldn't vanish while it loads.
  const [derivedFreeTransfers, setDerivedFreeTransfers] = useState<number>();
  useEffect(() => {
    if (response !== undefined) setDerivedFreeTransfers(response.derived_free_transfers);
  }, [response]);

  // For the dialog's list of players to keep. Suggestions don't wait on it.
  const squad = useMyTeam(teamId).data?.squad;
  const squadPlayers = useMemo(
    () => (squad ?? []).flatMap(({ player }) => (player ? [player] : [])),
    [squad],
  );
  // A kept player who has since been sold stays saved but isn't shown or
  // counted, since the dialog has no row to untick him on.
  const keptPlayers = squadPlayers.filter((p) => keptIds.includes(p.id));

  const activeFilterCount = countActiveFilters(
    positionFilter,
    settings,
    keptPlayers.map((p) => p.id),
  );

  return (
    <View style={styles.container}>
      <Controls
        horizon={horizon}
        onChangeHorizon={onChangeHorizon}
        maxTransfers={settings.maxTransfers}
        onChangeMaxTransfers={(maxTransfers) =>
          onChangeSettings({ ...settings, maxTransfers })
        }
        onOpenFilter={onOpenFilter}
        filterCount={activeFilterCount}
      />
      <Body
        state={state}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onRetry={onRetry}
        onOpenMyTeam={onOpenMyTeam}
        filterActive={positionFilter.length > 0 || keptPlayers.length > 0}
        keptPlayers={keptPlayers}
        onKeepPlayer={(id) => onChangeKeptIds([...keptIds, id])}
      />
      <TransferFilterDialog
        visible={filterOpen}
        onClose={onCloseFilter}
        freeTransfers={settings.freeTransfersOverride ?? derivedFreeTransfers}
        derivedFreeTransfers={derivedFreeTransfers}
        onChangeFreeTransfers={(picked) =>
          onChangeSettings({
            ...settings,
            freeTransfersOverride: freeTransfersOverrideFor(picked, derivedFreeTransfers),
          })
        }
        positions={POSITIONS}
        selectedPositions={positionFilter}
        onTogglePosition={(id) => onChangePositionFilter(toggleId(positionFilter, id))}
        squadPlayers={squadPlayers}
        keptIds={keptIds}
        onToggleKept={(id) => onChangeKeptIds(toggleId(keptIds, id))}
        hasActiveFilters={activeFilterCount > 0}
        onClearAll={() => {
          onChangePositionFilter([]);
          onChangeKeptIds([]);
          onChangeSettings({
            ...settings,
            freeTransfersOverride: DEFAULT_TRANSFER_SETTINGS.freeTransfersOverride,
          });
        }}
      />
    </View>
  );
}

function Body({
  state,
  refreshing,
  onRefresh,
  onRetry,
  onOpenMyTeam,
  filterActive,
  keptPlayers,
  onKeepPlayer,
}: {
  state: FetchState<CombinedData>;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
  onRetry: () => void;
  onOpenMyTeam: () => void;
  filterActive: boolean;
  keptPlayers: readonly Player[];
  onKeepPlayer: (id: number) => void;
}) {
  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') {
    if (state.message.includes('Picks not found')) {
      return <PicksNotFoundState onOpenMyTeam={onOpenMyTeam} />;
    }
    if (state.message.includes('Entry not found')) {
      return (
        <ErrorView
          title="FPL team not found"
          message="Double-check your team ID in Settings."
          onRetry={onRetry}
        />
      );
    }
    return (
      <ErrorView
        title="Couldn't load suggestions"
        message={state.message}
        onRetry={onRetry}
      />
    );
  }

  const { response, playersById } = state.data;

  if (response.season_over) {
    return <MessageState title="Season's over" body="No more transfers to plan." />;
  }
  if (response.preseason) {
    return (
      <MessageState
        title="Season hasn't started"
        body="Suggestions will appear once the season begins."
      />
    );
  }
  if (response.bundles.length === 0) {
    if (filterActive) {
      return (
        <MessageState
          title="No suggestions for this filter"
          body="No valid swaps with these positions and kept players. Try widening the filter."
        />
      );
    }
    return (
      <MessageState
        title="No suggestions"
        body="Every valid swap has lower projected xP than what you already have. That's a good sign — your squad's well-tuned for the next few gameweeks."
      />
    );
  }

  return (
    <SuggestionsList
      response={response}
      playersById={playersById}
      keptPlayers={keptPlayers}
      onKeepPlayer={onKeepPlayer}
      refreshing={refreshing}
      onRefresh={onRefresh}
    />
  );
}

/** The two search inputs worth changing often, horizon and plan size,
 *  sit on the screen; the rarer ones live behind Filter. */
function Controls({
  horizon,
  onChangeHorizon,
  maxTransfers,
  onChangeMaxTransfers,
  onOpenFilter,
  filterCount,
}: {
  horizon: Horizon;
  onChangeHorizon: (h: Horizon) => void;
  maxTransfers: number;
  onChangeMaxTransfers: (n: number) => void;
  onOpenFilter: () => void;
  filterCount: number;
}) {
  const styles = useThemedStyles(makeStyles);

  return (
    <View style={styles.controls}>
      <View style={styles.controlsRow}>
        <ChipGroup
          options={HORIZON_CHIPS}
          value={horizon}
          onChange={onChangeHorizon}
          accessibilityLabel="Gameweeks to plan for"
        />
        <ControlButton
          label={filterCount > 0 ? `Filter (${filterCount})` : 'Filter'}
          active={filterCount > 0}
          onPress={onOpenFilter}
        />
      </View>
      <View style={styles.controlsRow}>
        <Text style={styles.controlLabel}>Max moves</Text>
        <ChipGroup
          options={MAX_TRANSFER_CHIPS}
          value={maxTransfers}
          onChange={onChangeMaxTransfers}
          accessibilityLabel="Most transfers in one plan"
        />
      </View>
    </View>
  );
}

function ChipGroup<T extends number>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  accessibilityLabel: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      style={styles.chipGroup}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.chip,
              active && styles.chipActive,
              pressed && !active && styles.chipPressed,
            ]}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.chipText, active && styles.chipTextActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
