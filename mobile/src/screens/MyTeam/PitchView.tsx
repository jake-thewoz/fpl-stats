import { useState } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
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

// Badge artwork, sized to sit on a 30px shirt.
const CROWN_WIDTH = 18;
const CROWN_HEIGHT = 14;
const CROWN = 'M1 12 L2 3 L6 7 L9 1 L12 7 L16 3 L17 12 Z';
const STAR_SIZE = 14;
const STAR =
  'M12 2 L14.9 8.6 L22 9.3 L16.6 14 L18.2 21 L12 17.3 L5.8 21 L7.4 14 L2 9.3 L9.1 8.6 Z';

/** Starting XI laid out by position on a pitch, bench card below. */
export function PitchView({ lineup, getStat, decor, refreshing, onRefresh }: Props) {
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
        {bands.map((band) => (
          <View key={band.position} style={styles.pitchBand}>
            {band.slots.map((slot) => (
              <PlayerTile
                key={slot.row.id}
                slot={slot}
                stat={getStat(slot)}
                decor={decor?.get(slot.row.id)}
                onPitch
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
}: {
  slot: LineupSlot;
  stat: PitchStat;
  decor: TileDecor | undefined;
  /** Starters sit on the grass with a glass name plate; the bench sits
   *  on a surface card with a raised one. */
  onPitch: boolean;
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

  return (
    <View style={[styles.tile, decor?.autoSub === 'out' ? styles.tileSubbedOff : null]}>
      <View style={styles.shirt}>
        {decor?.returned ? <View style={styles.tileGlow} /> : null}
        {/* Wrapped so it stacks above the glow: on web an absolutely
            placed sibling otherwise paints over a plain one. */}
        <View>
          <ClubShirt teamShort={slot.row.team} size={CLUB_SHIRT_SIZE.pitch} />
        </View>
        {decor?.isTopScorer ? (
          <Svg
            width={CROWN_WIDTH}
            height={CROWN_HEIGHT}
            viewBox="0 0 18 14"
            style={styles.tileCrown}
            accessibilityLabel="top scorer in your team"
          >
            <Path
              d={CROWN}
              fill={colors.warning}
              stroke={colors.onWarning}
              strokeWidth={1}
              strokeLinejoin="round"
            />
          </Svg>
        ) : null}
        {decor?.inDreamTeam ? (
          <Svg
            width={STAR_SIZE}
            height={STAR_SIZE}
            viewBox="0 0 24 24"
            style={styles.tileStar}
            accessibilityLabel="in FPL's Dream Team"
          >
            <Path
              d={STAR}
              fill={colors.calm}
              stroke={colors.onHero}
              strokeWidth={1.6}
              strokeLinejoin="round"
            />
          </Svg>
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
    </View>
  );
}
