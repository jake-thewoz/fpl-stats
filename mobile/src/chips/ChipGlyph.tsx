import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import type { ChipName } from '../api/entryChips';
import { Text } from '../components/Text';
import { fontRole, useTheme, useThemedStyles, type Colors } from '../theme';

/**
 * A chip's mark: a line drawing in a gradient of the chip's own app hue
 * (mint bench boost, sky free hit, grape wildcard), and for the triple
 * captain the gold armband from the pitch reading "3C". Each viewBox is
 * cropped to its drawing, so every mark fills the size it's given.
 * Design: https://claude.ai/artifact/3KM6KQfbwxoUY85PTz93VN
 */
const NAMES: Record<ChipName, string> = {
  bboost: 'Bench boost',
  '3xc': 'Triple captain',
  freehit: 'Free hit',
  wildcard: 'Wildcard',
};

type LineMark = {
  viewBox: string;
  ink: keyof Colors['chipInk'];
  paths: readonly string[];
};

const LINE_MARKS: Record<Exclude<ChipName, '3xc'>, LineMark> = {
  bboost: {
    viewBox: '3 3 18 18',
    ink: 'bench',
    paths: ['M4 11.5h16M5.5 14.5h13M7 14.5V19M17 14.5V19', 'm9 7.5 3-3 3 3M12 4.5v4.5'],
  },
  freehit: {
    viewBox: '3 2.5 18 18',
    ink: 'freeHit',
    paths: [
      'M8.5 4 4.5 6.3l1.4 3.4 1.6-.6V19h9V9.1l1.6.6 1.4-3.4L15.5 4c-.6 1.3-1.9 2.1-3.5 2.1S9.1 5.3 8.5 4z',
      'M12.8 10.2 11 13.4h2l-1.6 3.2',
    ],
  },
  wildcard: {
    viewBox: '2.5 2.5 19 19',
    ink: 'wildcard',
    paths: [
      'M8.2 3.5h7.6a2.2 2.2 0 0 1 2.2 2.2v12.6a2.2 2.2 0 0 1-2.2 2.2H8.2A2.2 2.2 0 0 1 6 18.3V5.7a2.2 2.2 0 0 1 2.2-2.2z',
      'm12 8.3 1.1 2.3 2.5.3-1.8 1.7.5 2.5-2.3-1.2-2.3 1.2.5-2.5-1.8-1.7 2.5-.3z',
    ],
  },
};

// Line weight in viewBox units: fine enough to stay crisp large.
const STROKE_WIDTH = 1.6;
// The armband disc and its inner highlight ring, in an 18-unit box.
const ARMBAND_BOX = 18;
const ARMBAND_RADIUS = 8.6;
const ARMBAND_RING_RADIUS = 8;
const ARMBAND_RING_WIDTH = 0.5;
// "3C" fills about half the disc.
const ARMBAND_TEXT_SCALE = 0.42;
// Muted armbands are the gold seen through the muted ink's dimness.
const MUTED_OPACITY = 0.55;
const GRADIENT_START = { x1: '0', y1: '0' };
const GRADIENT_END = { x2: '0.4', y2: '1' };

export function chipName(chip: ChipName): string {
  return NAMES[chip];
}

export function ChipGlyph({
  chip,
  size,
  muted = false,
}: {
  chip: ChipName;
  size: number;
  /** A chip that isn't open yet. */
  muted?: boolean;
}) {
  const { colors, effectiveMode: mode } = useTheme();
  const styles = useThemedStyles(makeStyles);
  if (chip === '3xc') {
    const gradientId = `armband-${mode}`;
    return (
      <View
        style={[{ width: size, height: size }, muted && { opacity: MUTED_OPACITY }]}
        accessibilityRole="image"
        accessibilityLabel={NAMES[chip]}
      >
        <Svg width={size} height={size} viewBox={`0 0 ${ARMBAND_BOX} ${ARMBAND_BOX}`}>
          <Defs>
            <LinearGradient id={gradientId} {...GRADIENT_START} {...GRADIENT_END}>
              <Stop offset="0" stopColor={colors.armband[0]} />
              <Stop offset="1" stopColor={colors.armband[1]} />
            </LinearGradient>
          </Defs>
          <Circle
            cx={ARMBAND_BOX / 2}
            cy={ARMBAND_BOX / 2}
            r={ARMBAND_RADIUS}
            fill={`url(#${gradientId})`}
          />
          <Circle
            cx={ARMBAND_BOX / 2}
            cy={ARMBAND_BOX / 2}
            r={ARMBAND_RING_RADIUS}
            fill="none"
            stroke={colors.chipTileEdge}
            strokeWidth={ARMBAND_RING_WIDTH}
          />
        </Svg>
        <View style={styles.armbandLabel}>
          <Text style={[styles.armbandText, { fontSize: size * ARMBAND_TEXT_SCALE }]}>
            3C
          </Text>
        </View>
      </View>
    );
  }
  const mark = LINE_MARKS[chip];
  const ink = colors.chipInk[muted ? 'muted' : mark.ink];
  const gradientId = `chip-${chip}-${muted ? 'muted' : 'bright'}-${mode}`;
  return (
    <Svg
      width={size}
      height={size}
      viewBox={mark.viewBox}
      accessibilityRole="image"
      accessibilityLabel={NAMES[chip]}
    >
      <Defs>
        <LinearGradient id={gradientId} {...GRADIENT_START} {...GRADIENT_END}>
          <Stop offset="0" stopColor={ink[0]} />
          <Stop offset="1" stopColor={ink[1]} />
        </LinearGradient>
      </Defs>
      {mark.paths.map((d) => (
        <Path
          key={d}
          d={d}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={STROKE_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    armbandLabel: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
    },
    armbandText: {
      ...fontRole.numeric,
      fontWeight: '800',
      color: colors.onWarning,
    },
  });
