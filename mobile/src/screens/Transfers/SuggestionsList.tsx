import { useCallback, useState } from 'react';
import { FlatList, LayoutAnimation, View } from 'react-native';
import { Text } from '../../components/Text';
import type { Player } from '../../api/players';
import type { TransferSuggestionsResponse } from '../../api/transferSuggestions';
import { useThemedStyles } from '../../theme';
import { pluralize } from '../../transfers/settings';
import { PullToRefresh } from '../../components/PullToRefresh';
import { BundleCard, bundleKey } from './BundleCard';
import { makeStyles } from './styles';

/**
 * The bundle-card list itself, wrapped in a FlatList with the header
 * pinned to the top and pull-to-refresh on the scroll. Owns the
 * "one card expanded at a time" state.
 */
export function SuggestionsList({
  response,
  playersById,
  keptPlayers,
  onKeepPlayer,
  refreshing,
  onRefresh,
}: {
  response: TransferSuggestionsResponse;
  playersById: Map<number, Player>;
  /** Squad players the suggestions were told not to sell. */
  keptPlayers: readonly Player[];
  onKeepPlayer: (id: number) => void;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
}) {
  const styles = useThemedStyles(makeStyles);
  // Stable per-bundle key (joined out-in pairs) survives data refreshes —
  // if the same bundle is still in the list after a refresh, it stays
  // expanded.
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const toggleExpand = useCallback((key: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedKey((prev) => (prev === key ? null : key));
  }, []);

  return (
    <FlatList
      data={response.bundles}
      keyExtractor={bundleKey}
      renderItem={({ item, index }) => {
        const key = bundleKey(item);
        return (
          <BundleCard
            bundle={item}
            playersById={playersById}
            isTopRanked={index === 0}
            isExpanded={expandedKey === key}
            onToggle={() => toggleExpand(key)}
            onKeepPlayer={onKeepPlayer}
          />
        );
      }}
      ListHeaderComponent={
        <Header
          horizonGwIds={response.horizon_gw_ids}
          currentSquadXp={response.current_squad_xp}
          freeTransfers={response.free_transfers}
          freeTransfersEdited={
            response.free_transfers !== response.derived_free_transfers
          }
          maxTransfers={response.max_transfers_considered}
          freehitActive={response.freehit_active}
          keptPlayers={keptPlayers}
        />
      }
      contentContainerStyle={styles.listContent}
      refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />}
    />
  );
}

function Header({
  horizonGwIds,
  currentSquadXp,
  freeTransfers,
  freeTransfersEdited,
  maxTransfers,
  freehitActive,
  keptPlayers,
}: {
  horizonGwIds: number[];
  currentSquadXp: number | undefined;
  freeTransfers: number;
  freeTransfersEdited: boolean;
  maxTransfers: number;
  freehitActive: boolean;
  keptPlayers: readonly Player[];
}) {
  const styles = useThemedStyles(makeStyles);

  if (horizonGwIds.length === 0) return null;
  const range =
    horizonGwIds.length === 1
      ? `GW ${horizonGwIds[0]}`
      : `GWs ${horizonGwIds[0]}–${horizonGwIds[horizonGwIds.length - 1]}`;
  const ftLabel =
    pluralize(freeTransfers, 'free transfer', 'free transfers') +
    (freeTransfersEdited ? ' (edited)' : '');
  const movesLabel = `up to ${pluralize(maxTransfers, 'move', 'moves')}`;
  return (
    <View style={styles.header}>
      <Text style={styles.headerLine}>Top transfers across {range}</Text>
      <Text style={styles.headerSub}>
        {ftLabel} · {movesLabel}
        {typeof currentSquadXp === 'number'
          ? ` · your squad as it is: ${currentSquadXp.toFixed(1)} xP`
          : ''}
      </Text>
      {keptPlayers.length > 0 ? (
        <Text style={styles.headerSub}>
          Keeping {keptPlayers.map((p) => p.name).join(', ')}
        </Text>
      ) : null}
      <Text style={styles.headerHint}>
        Tap a card to compare the players. Net gains already include any points hit.
      </Text>
      {freehitActive ? (
        <Text style={styles.headerFreehitNote}>
          Free Hit active — suggestions are for your persistent squad (not the temporary
          FH eleven), so they apply once your real team reappears at the next deadline.
        </Text>
      ) : null}
    </View>
  );
}
