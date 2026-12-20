import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useTheme, useThemedStyles, type Colors } from '../../theme';
import { describeTileDecor, type TileDecor, type TileEvent } from './tileDecor';
import { makeStyles } from './styles';

// Icon geometry: one-off sizes below the spacing scale, drawn to read at
// a glance under a 30px shirt.
const ICON_SIZE = 12;
const CARD_WIDTH = 8;
const CARD_HEIGHT = 11;
const ICON_STROKE = 1;
const RING_STROKE = 1.5;
// A football's centre patch.
const BALL_PATCH = 'M6 3.6 L8.2 5.2 L7.4 7.8 H4.6 L3.8 5.2 Z';
const BOOT =
  'M1.5 8.5 C1.5 6 3 4.5 4.5 4 L4.5 1.5 H7 L7 4.2 C8.5 5 10.5 6.2 10.5 8.5 V10.5 H1.5 Z';
const SHIELD = 'M6 1 L11 3 V6.5 C11 9.5 8.8 11.3 6 12.2 C3.2 11.3 1 9.5 1 6.5 V3 Z';

/**
 * The strip under a pitch tile: an icon per match event (goal, assist,
 * clean sheet, defensive contribution, cards, ...) then gold bonus pips,
 * solid once FPL confirms them and hollow while provisional. Read out
 * as one summary rather than icon by icon.
 */
export function TileEvents({ decor }: { decor: TileDecor }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const pips = [
    ...Array.from({ length: decor.bonusConfirmed }, () => true),
    ...Array.from({ length: decor.bonusProvisional }, () => false),
  ];
  if (decor.events.length === 0 && pips.length === 0) return null;

  return (
    <View
      style={styles.tileEvents}
      accessible
      accessibilityLabel={describeTileDecor(decor)}
    >
      {decor.events.map((event, i) => (
        <EventIcon key={i} event={event} colors={colors} />
      ))}
      {pips.length > 0 ? (
        <BonusPips
          confirmed={decor.bonusConfirmed}
          provisional={decor.bonusProvisional}
        />
      ) : null}
    </View>
  );
}

/** Gold bonus pips: solid once confirmed, hollow while provisional. */
export function BonusPips({
  confirmed,
  provisional,
}: {
  confirmed: number;
  provisional: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const pips = [
    ...Array.from({ length: confirmed }, () => true),
    ...Array.from({ length: provisional }, () => false),
  ];
  return (
    <View style={styles.tilePips}>
      {pips.map((solid, i) => (
        <View
          key={i}
          style={[
            styles.tilePip,
            solid ? styles.tilePipConfirmed : styles.tilePipProvisional,
          ]}
        />
      ))}
    </View>
  );
}

/** One match event's icon, as drawn under a pitch tile. */
export function EventIcon({ event, colors }: { event: TileEvent; colors: Colors }) {
  const ink = colors.onGood;
  switch (event) {
    case 'goal':
    case 'ownGoal':
    case 'penaltySave':
    case 'penaltyMiss': {
      const fill = event === 'ownGoal' ? colors.bad : colors.onHero;
      const ring =
        event === 'penaltySave'
          ? colors.good
          : event === 'penaltyMiss'
            ? colors.bad
            : null;
      return (
        <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 12 12">
          <Circle
            cx={6}
            cy={6}
            r={ring ? 4.4 : 5.2}
            fill={fill}
            stroke={ink}
            strokeWidth={ICON_STROKE}
          />
          <Path d={BALL_PATCH} fill={ink} scale={ring ? 0.8 : 1} origin="6, 6" />
          {ring ? (
            <Circle
              cx={6}
              cy={6}
              r={5.4}
              fill="none"
              stroke={ring}
              strokeWidth={RING_STROKE}
            />
          ) : null}
        </Svg>
      );
    }
    case 'assist':
      return (
        <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 12 12">
          <Path
            d={BOOT}
            fill={colors.onHero}
            stroke={ink}
            strokeWidth={ICON_STROKE}
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'cleanSheet':
    case 'defensiveContribution':
      return (
        <Svg width={ICON_SIZE} height={ICON_SIZE + 1} viewBox="0 0 12 13">
          <Path
            d={SHIELD}
            fill={event === 'cleanSheet' ? colors.good : colors.calm}
            stroke={ink}
            strokeWidth={ICON_STROKE}
          />
        </Svg>
      );
    case 'yellowCard':
    case 'redCard':
      return (
        <Svg width={CARD_WIDTH} height={CARD_HEIGHT} viewBox="0 0 8 11">
          <Rect
            x={0.5}
            y={0.5}
            width={7}
            height={10}
            rx={1.5}
            fill={event === 'yellowCard' ? colors.warning : colors.bad}
            stroke={ink}
            strokeWidth={ICON_STROKE}
          />
        </Svg>
      );
  }
}
