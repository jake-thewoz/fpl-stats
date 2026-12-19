import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../../theme';

// Geometry of the painted lines, in px. The pitch shows one half, goal at
// the top and the halfway line along the bottom edge.
const INSET = 6;
const LINE_WIDTH = 1.5;
const CORNER = 4;
const STRIPE_HEIGHT = 48;
const BOX_WIDTH = 190;
const BOX_DEPTH = 66;
const SIX_YARD_WIDTH = 76;
const SIX_YARD_DEPTH = 22;
// The penalty spot sits two thirds of the way down the box; the D is the
// part of a circle round it that falls outside the box.
const SPOT_DEPTH = 44;
const D_RADIUS = 32;
const SPOT_RADIUS = 1.5;
const CENTRE_CIRCLE_RADIUS = 44;
// Boxes shrink on narrow pitches so they never crowd the touchlines.
const MAX_BOX_SHARE = 0.55;

type Props = { width: number; height: number };

/**
 * The grass under the starting XI: mown stripes, painted lines (box,
 * six-yard box, D, centre circle) and a floodlight vignette. Drawn once
 * the pitch has been measured; purely decorative.
 */
export function PitchMarkings({ width, height }: Props) {
  const { colors } = useTheme();
  if (width <= 0 || height <= 0) return null;

  const cx = width / 2;
  const scale = Math.min(1, (width * MAX_BOX_SHARE) / BOX_WIDTH);
  const box = { w: BOX_WIDTH * scale, d: BOX_DEPTH * scale };
  const six = { w: SIX_YARD_WIDTH * scale, d: SIX_YARD_DEPTH * scale };
  const spotY = INSET + SPOT_DEPTH * scale;
  const dRadius = D_RADIUS * scale;
  const boxBottom = INSET + box.d;
  const dHalfChord = Math.sqrt(Math.max(0, dRadius ** 2 - (boxBottom - spotY) ** 2));
  const halfway = height - INSET;
  const centre = CENTRE_CIRCLE_RADIUS * scale;
  const stripes = Math.ceil(height / STRIPE_HEIGHT);
  const line = {
    stroke: colors.pitchLine,
    strokeWidth: LINE_WIDTH,
    fill: 'none',
  } as const;

  return (
    <Svg
      width={width}
      height={height}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Defs>
        <RadialGradient id="floodlight" cx="50%" cy="38%" rx="80%" ry="70%">
          <Stop offset="0" stopColor="#ffffff" stopOpacity={0.1} />
          <Stop offset="0.55" stopColor="#000000" stopOpacity={0} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0.3} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill={colors.pitch} />
      {Array.from({ length: stripes }, (_, i) =>
        i % 2 === 1 ? (
          <Rect
            key={i}
            x={0}
            y={i * STRIPE_HEIGHT}
            width={width}
            height={STRIPE_HEIGHT}
            fill={colors.pitchStripe}
          />
        ) : null,
      )}
      <Rect
        x={INSET}
        y={INSET}
        width={width - INSET * 2}
        height={height - INSET * 2}
        rx={CORNER}
        {...line}
      />
      <Path
        d={`M${cx - box.w / 2} ${INSET} V${boxBottom} H${cx + box.w / 2} V${INSET}`}
        {...line}
      />
      <Path
        d={`M${cx - six.w / 2} ${INSET} V${INSET + six.d} H${cx + six.w / 2} V${INSET}`}
        {...line}
      />
      <Circle cx={cx} cy={spotY} r={SPOT_RADIUS} fill={colors.pitchLine} />
      <Path
        d={`M${cx - dHalfChord} ${boxBottom} A${dRadius} ${dRadius} 0 0 0 ${cx + dHalfChord} ${boxBottom}`}
        {...line}
      />
      <Path
        d={`M${cx - centre} ${halfway} A${centre} ${centre} 0 0 1 ${cx + centre} ${halfway}`}
        {...line}
      />
      <Rect x={0} y={0} width={width} height={height} fill="url(#floodlight)" />
    </Svg>
  );
}
