import { useState } from 'react';
import { Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '../../components/Text';
import { PullToRefresh } from '../../components/PullToRefresh';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../../components/ClubShirt';
import { MatchStatusGlyph } from '../../gameweek/MatchStatusGlyph';
import { heatColor, useTheme, useThemedStyles } from '../../theme';
import {
  formationLabel,
  startersByPosition,
  type Lineup,
  type LineupChange,
  type LineupSlot,
  type PitchStat,
} from './lineup';
import { CrownBadge, StarBadge } from './PitchBadges';
import { PitchMarkings } from './PitchMarkings';
import { makeStyles } from './styles';
import type { TileDecor } from './tileDecor';
import { TileEvents } from './TileEvents';

type Props = {
  lineup: Lineup;
  /** The number under each player's name, e.g. "8" points or "5.2 xP". */
  getStat: (slot: LineupSlot) => PitchStat;
  /** Live gameweek decorations by player id: events, bonus pips, crown,
   *  Dream Team star, glow and auto-subs. Omit for a lineup that isn't
   *  the one being played (a suggestion). */
  decor?: ReadonlyMap<number, TileDecor>;
  refreshing: boolean;
  onRefresh: () => void;
  /** Tap a tile: opens the player's points breakdown. Omit to leave the
   *  tiles inert (a suggestion has no points to explain). */
  onPressPlayer?: (slot: LineupSlot) => void;
  /** Shows a Key pill on the pitch that opens the symbol guide. */
  onOpenKey?: () => void;
};

type Marker = { glyph: string; label: string };

const CHANGE_MARKERS: Record<LineupChange, Marker> = {
  in: { glyph: '↑', label: 'moved into the starting XI' },
  out: { glyph: '↓', label: 'dropped to the bench' },
  new: { glyph: '+', label: 'not in your squad' },
};

const AUTO_SUB_MARKERS: Record<NonNullable<TileDecor['autoSub']>, Marker> = {
  in: { glyph: '↑', label: 'auto-subbed on' },
  out: { glyph: '↓', label: 'auto-subbed off' },
};

/** Starting XI laid out by position on a pitch, bench card below. */
export function PitchView({
  lineup,
  getStat,
  decor,
  refreshing,
  onRefresh,
  onPressPlayer,
  onOpenKey,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const bands = startersByPosition(lineup);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height },
    );
  };

  return (
    <ScrollView
      contentContainerStyle={styles.pitchScrollBody}
      refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.pitch} onLayout={onLayout}>
        <PitchMarkings width={size.width} height={size.height} />
        <Text style={styles.formationLabel}>{formationLabel(lineup)}</Text>
        {onOpenKey ? (
          <Pressable
            onPress={onOpenKey}
            hitSlop={8}
            style={({ pressed }) => [styles.keyPill, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Pitch key: what the symbols mean"
          >
            <Text style={styles.keyPillText}>Key</Text>
          </Pressable>
        ) : null}
        {bands.map((band) => (
          <View key={band.position} style={styles.pitchBand}>
            {band.slots.map((slot) => (
              <PlayerTile
                key={slot.row.id}
                slot={slot}
                stat={getStat(slot)}
                decor={decor?.get(slot.row.id)}
                onPitch
                onPress={onPressPlayer}
              />
            ))}
          </View>
        ))}
      </View>
      {lineup.bench.length > 0 ? (
        <View style={styles.bench}>
          <Text style={styles.benchLabel}>Bench</Text>
          <View style={styles.benchRow}>
            {lineup.bench.map((slot) => (
              <PlayerTile
                key={slot.row.id}
                slot={slot}
                stat={getStat(slot)}
                decor={decor?.get(slot.row.id)}
                onPitch={false}
                onPress={onPressPlayer}
              />
            ))}
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}

function PlayerTile({
  slot,
  stat,
  decor,
  onPitch,
  onPress,
}: {
  slot: LineupSlot;
  stat: PitchStat;
  decor: TileDecor | undefined;
  /** Starters sit on the grass with a glass name plate; the bench sits
   *  on a surface card with a raised one. */
  onPitch: boolean;
  onPress?: (slot: LineupSlot) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const armband = slot.isCaptain ? 'C' : slot.isViceCaptain ? 'V' : null;
  const change = slot.change ? CHANGE_MARKERS[slot.change] : null;
  const autoSub = decor?.autoSub ? AUTO_SUB_MARKERS[decor.autoSub] : null;
  const heat =
    stat.value != null && stat.heatCeiling != null
      ? heatColor(stat.value, stat.heatCeiling, colors)
      : null;

  const tileStyle = [styles.tile, decor?.autoSub === 'out' ? styles.tileSubbedOff : null];
  const body = (
    <>
      <View style={styles.shirt}>
        {decor?.returned ? <View style={styles.tileGlow} /> : null}
        {/* Wrapped so it stacks above the glow: on web an absolutely
            placed sibling otherwise paints over a plain one. */}
        <View>
          <ClubShirt teamShort={slot.row.team} size={CLUB_SHIRT_SIZE.pitch} />
        </View>
        {decor?.isTopScorer ? (
          <CrownBadge
            style={styles.tileCrown}
            accessibilityLabel="top scorer in your team"
          />
        ) : null}
        {decor?.inDreamTeam ? (
          <StarBadge style={styles.tileStar} accessibilityLabel="in FPL's Dream Team" />
        ) : null}
        {change ? (
          <Text
            style={[
              styles.changeMarker,
              slot.change !== 'out' ? styles.changeMarkerIn : styles.changeMarkerOut,
            ]}
            accessibilityLabel={change.label}
          >
            {change.glyph}
          </Text>
        ) : null}
        {autoSub ? (
          <Text
            style={[
              styles.changeMarker,
              styles.autoSubMarker,
              decor?.autoSub === 'in' ? styles.changeMarkerIn : styles.changeMarkerOut,
            ]}
            accessibilityLabel={autoSub.label}
          >
            {autoSub.glyph}
          </Text>
        ) : null}
        {armband ? (
          <Text
            style={[
              styles.armband,
              onPitch ? styles.armbandOnPitch : styles.armbandOnBench,
            ]}
            accessibilityLabel={slot.isCaptain ? 'captain' : 'vice-captain'}
          >
            {armband}
          </Text>
        ) : null}
      </View>
      <Text
        style={[
          styles.tileName,
          onPitch ? styles.tileNameOnPitch : styles.tileNameOnBench,
        ]}
        numberOfLines={1}
      >
        <MatchStatusGlyph teamShort={slot.row.team} onDarkPlate={onPitch} />
        {slot.row.name}
      </Text>
      <Text
        style={[
          styles.tileStat,
          heat ? { backgroundColor: heat.background, color: heat.text } : null,
        ]}
        numberOfLines={1}
      >
        {stat.text}
      </Text>
      {decor ? <TileEvents decor={decor} /> : null}
    </>
  );
  if (onPress == null) return <View style={tileStyle}>{body}</View>;
  return (
    <Pressable
      onPress={() => onPress(slot)}
      style={({ pressed }) => [tileStyle, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${slot.row.name}, ${stat.text}`}
      accessibilityHint="Shows how these points were scored"
    >
      {body}
    </Pressable>
  );
}
