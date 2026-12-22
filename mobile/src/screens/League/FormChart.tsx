import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { Text } from '../../components/Text';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../../components/ClubShirt';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import {
  describeGap,
  expectedGap,
  formatRate,
  gapColor,
  type ClubForm,
  type GoalRates,
} from '../../league/form';
import {
  fontRole,
  fontSize,
  mixHex,
  spacing,
  radius,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../../theme';
import { FORM_QUADRANTS } from './formQuadrants';

// Height as a share of width: nearly square, so a goal per game is close
// to the same distance on both axes.
const CHART_ASPECT = 0.92;
export const TICK_STEP = 0.5;
// How strongly each corner's hue shows through the chart's surface.
const QUADRANT_TINT = 0.14;
const AVERAGE_LINE_DASH = '4 4';
const AVERAGE_LINE_WIDTH = 1;
// A ring, in the page's colour, lifts the clubs with an arrow off the
// shirts around them.
const RING_SIZE = 26;
const RING_WIDTH = 2;
const PIN_HIT_SLOP = spacing.xs;
// A shorter arrow would be hidden under the shirt it leads to.
const MIN_TRAIL_LENGTH = 16;
// The open dot marking a club's xG, where its arrow starts.
export const XG_DOT_SIZE = 10;
export const XG_DOT_BORDER = 2;
const TRAIL_HEIGHT = 16;
const CHEVRON = '›';
const CHEVRON_SPACING = 10;
const CHEVRON_STEP_MS = 900;
const TICK_LABEL_HEIGHT = 12;
const TICK_OPACITY = 0.75;
// The y-axis caption starts past the tick figures down the left edge.
const Y_CAPTION_INSET = 30;
// The x-axis caption sits above the tick figures along the bottom.
const X_CAPTION_INSET = 18;
// Space between the chart's edge and the plotted range, so a ringed
// shirt at 0 or at the axis maximum isn't cut in half.
const PLOT_INSET = RING_SIZE / 2;

type Point = { x: number; y: number };

type Props = {
  forms: readonly ClubForm[];
  average: GoalRates;
  axisMax: number;
  selected: string | null;
  /** Clubs ringed and given arrows when nothing is selected. */
  highlighted: readonly string[];
  onSelect: (code: string) => void;
};

/** Attack (goals scored per game, across) against defence (goals conceded
 *  per game, down, so the top is tight). The selected club, or else the
 *  highlighted ones, get an arrow from their xG to their goals. */
export function FormChart({
  forms,
  average,
  axisMax,
  selected,
  highlighted,
  onSelect,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const height = width * CHART_ASPECT;
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const march = useMarch();

  const place = (rates: GoalRates): Point => ({
    x:
      PLOT_INSET + (Math.min(rates.scored, axisMax) / axisMax) * (width - 2 * PLOT_INSET),
    y:
      PLOT_INSET +
      (Math.min(rates.conceded, axisMax) / axisMax) * (height - 2 * PLOT_INSET),
  });
  const averagePoint = place(average);
  const ringed = new Set(selected ? [selected] : highlighted);
  const ticks = useMemo(() => {
    const values: number[] = [];
    for (let value = TICK_STEP; value < axisMax; value += TICK_STEP) values.push(value);
    return values;
  }, [axisMax]);

  const quadrantRects = FORM_QUADRANTS.map((quadrant) => {
    const left = quadrant.scoring === 'high' ? averagePoint.x : 0;
    const top = quadrant.conceding === 'high' ? averagePoint.y : 0;
    return {
      key: quadrant.key,
      x: left,
      y: top,
      width: quadrant.scoring === 'high' ? width - averagePoint.x : averagePoint.x,
      height: quadrant.conceding === 'high' ? height - averagePoint.y : averagePoint.y,
      fill: mixHex(colors.surface, quadrant.hue(colors), QUADRANT_TINT),
    };
  });

  const pin = (form: ClubForm) => {
    const point = place(form.actual);
    const isRinged = ringed.has(form.code);
    const gap = expectedGap(form);
    const size = isRinged ? RING_SIZE : CLUB_SHIRT_SIZE.chart;
    return (
      <Pressable
        key={form.code}
        onPress={() => onSelect(form.code)}
        hitSlop={PIN_HIT_SLOP}
        accessibilityRole="button"
        accessibilityState={{ selected: form.code === selected }}
        accessibilityLabel={`${form.code}: ${formatRate(form.actual.scored)} scored, ${formatRate(form.actual.conceded)} conceded per game${gap ? `. ${describeGap(gap)}` : ''}`}
        style={[
          styles.pin,
          {
            left: point.x - size / 2,
            top: point.y - size / 2,
            width: size,
            height: size,
          },
          isRinged && styles.ring,
        ]}
      >
        <ClubShirt teamShort={form.code} size={CLUB_SHIRT_SIZE.chart} />
      </Pressable>
    );
  };

  return (
    <View
      style={[styles.chart, { height }]}
      onLayout={onLayout}
      accessibilityLabel="Goals scored per game across, goals conceded per game down"
    >
      {width > 0 ? (
        <>
          <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
            {quadrantRects.map((rect) => (
              <Rect
                key={rect.key}
                x={rect.x}
                y={rect.y}
                width={rect.width}
                height={rect.height}
                fill={rect.fill}
              />
            ))}
            <Line
              x1={averagePoint.x}
              x2={averagePoint.x}
              y1={0}
              y2={height}
              stroke={colors.textMuted}
              strokeOpacity={TICK_OPACITY}
              strokeWidth={AVERAGE_LINE_WIDTH}
              strokeDasharray={AVERAGE_LINE_DASH}
            />
            <Line
              x1={0}
              x2={width}
              y1={averagePoint.y}
              y2={averagePoint.y}
              stroke={colors.textMuted}
              strokeOpacity={TICK_OPACITY}
              strokeWidth={AVERAGE_LINE_WIDTH}
              strokeDasharray={AVERAGE_LINE_DASH}
            />
          </Svg>
          {ticks.map((value) => (
            <Text
              key={`y${value}`}
              style={[
                styles.tick,
                styles.yTick,
                { top: place({ scored: 0, conceded: value }).y - TICK_LABEL_HEIGHT / 2 },
              ]}
            >
              {value.toFixed(1)}
            </Text>
          ))}
          {ticks.map((value) => (
            <Text
              key={`x${value}`}
              style={[
                styles.tick,
                styles.xTick,
                { left: place({ scored: value, conceded: 0 }).x },
              ]}
            >
              {value.toFixed(1)}
            </Text>
          ))}
          <Text style={[styles.caption, styles.yCaption]}>conceded per game ↓</Text>
          <Text style={[styles.caption, styles.xCaption]}>scored per game →</Text>
          {forms.filter((form) => !ringed.has(form.code)).map(pin)}
          {forms
            .filter((form) => ringed.has(form.code))
            .map((form) => {
              const gap = expectedGap(form);
              if (form.expected == null || gap == null) return null;
              return (
                <GapTrail
                  key={`gap${form.code}`}
                  from={place(form.expected)}
                  to={place(form.actual)}
                  color={gapColor(gap, colors)}
                  march={march}
                />
              );
            })}
          {forms.filter((form) => ringed.has(form.code)).map(pin)}
        </>
      ) : null}
    </View>
  );
}

/** One looping 0 → 1 value shared by every trail, or null when the
 *  device asks for reduced motion. */
function useMarch(): Animated.Value | null {
  const reduceMotion = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: CHEVRON_STEP_MS,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress, reduceMotion]);
  return reduceMotion ? null : progress;
}

/** The xG dot at `from` and the arrow leading from it to `to`. */
function GapTrail(props: {
  from: Point;
  to: Point;
  color: string;
  march: Animated.Value | null;
}) {
  const styles = useThemedStyles(makeStyles);
  const { from, color } = props;
  return (
    <>
      <Trail {...props} />
      <View
        pointerEvents="none"
        style={[
          styles.xgDot,
          {
            left: from.x - XG_DOT_SIZE / 2,
            top: from.y - XG_DOT_SIZE / 2,
            borderColor: color,
          },
        ]}
      />
    </>
  );
}

/** A line of chevrons from `from` to `to`, drifting toward `to`. */
function Trail({
  from,
  to,
  color,
  march,
}: {
  from: Point;
  to: Point;
  color: string;
  march: Animated.Value | null;
}) {
  const styles = useThemedStyles(makeStyles);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length < MIN_TRAIL_LENGTH) return null;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  // The view rotates about its centre, so centre it on the segment's midpoint.
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const chevrons = Math.ceil(length / CHEVRON_SPACING) + 1;
  const drift = march
    ? march.interpolate({ inputRange: [0, 1], outputRange: [0, CHEVRON_SPACING] })
    : 0;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.trail,
        {
          left: middle.x - length / 2,
          top: middle.y - TRAIL_HEIGHT / 2,
          width: length,
          transform: [{ rotate: `${angle}rad` }],
        },
      ]}
    >
      <Animated.View style={[styles.chevrons, { transform: [{ translateX: drift }] }]}>
        {Array.from({ length: chevrons }, (_, index) => (
          <Text key={index} style={[styles.chevron, { color }]}>
            {CHEVRON}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    chart: {
      width: '100%',
      borderRadius: radius.base,
      backgroundColor: colors.surface,
      overflow: 'hidden',
    },
    pin: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
    ring: {
      borderRadius: RING_SIZE / 2,
      borderWidth: RING_WIDTH,
      borderColor: colors.accentText,
      backgroundColor: colors.background,
    },
    tick: {
      ...fontRole.numeric,
      position: 'absolute',
      fontSize: fontSize.xs,
      lineHeight: TICK_LABEL_HEIGHT,
      color: colors.textMuted,
      opacity: TICK_OPACITY,
    },
    yTick: { left: spacing.sm },
    xTick: { bottom: spacing.xs, transform: [{ translateX: -spacing.md }] },
    caption: { position: 'absolute', fontSize: fontSize.xs, color: colors.textMuted },
    yCaption: { left: Y_CAPTION_INSET, top: spacing.sm },
    xCaption: { right: spacing.md, bottom: X_CAPTION_INSET },
    xgDot: {
      position: 'absolute',
      width: XG_DOT_SIZE,
      height: XG_DOT_SIZE,
      borderRadius: XG_DOT_SIZE / 2,
      borderWidth: XG_DOT_BORDER,
      backgroundColor: colors.background,
    },
    trail: { position: 'absolute', height: TRAIL_HEIGHT, overflow: 'hidden' },
    chevrons: {
      position: 'absolute',
      left: -CHEVRON_SPACING,
      top: 0,
      flexDirection: 'row',
    },
    chevron: {
      ...fontRole.numeric,
      width: CHEVRON_SPACING,
      textAlign: 'center',
      fontSize: fontSize.base,
      lineHeight: TRAIL_HEIGHT,
      fontWeight: '800',
    },
  });
