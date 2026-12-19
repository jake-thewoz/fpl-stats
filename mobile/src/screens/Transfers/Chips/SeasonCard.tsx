import { View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '../../../components/Text';
import { ChipGlyph, chipName } from '../../../chips/ChipGlyph';
import type { CalendarCell, CalendarSet } from '../../../chips/plan';
import { HEAT_CEILING, mixHex, useTheme, useThemedStyles } from '../../../theme';
import {
  CALENDAR_COLUMNS,
  CALENDAR_GLYPH_SIZE,
  TINT_FLOOR,
  TINT_RANGE,
  makeStyles,
} from './styles';

// Planned chips are still only plans: a step back from played ones.
const PLANNED_GLYPH_OPACITY = 0.85;

function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

/**
 * The whole season as a calendar, one tile a gameweek, per chip set:
 * played weeks filled with the score, chip weeks outlined with the
 * chip's mark, the live week ringed, planned chips dashed in gold.
 */
export function SeasonCard({
  sets,
  deadlinesLeft,
  deadlineDay,
}: {
  sets: readonly CalendarSet[];
  /** Deadlines left in the current set. */
  deadlinesLeft: number | null;
  deadlineDay: (gameweek: number) => string;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const cells = sets.flatMap((set) => set.cells);
  const played = cells.filter((cell) => cell.status === 'played').length;
  const currentIndex = sets.findIndex((set) => set.current);

  const setNote = (set: CalendarSet, index: number): string => {
    if (set.current) {
      return deadlinesLeft == null
        ? ''
        : `${deadlinesLeft} deadline${deadlinesLeft === 1 ? '' : 's'} left`;
    }
    if (currentIndex >= 0 && index > currentIndex)
      return `opens ${deadlineDay(set.first)}`;
    return 'done';
  };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.title}>Your season</Text>
        <Text style={styles.muted}>
          <Text style={styles.strong}>{played}</Text> of {cells.length} played
        </Text>
      </View>
      {sets.map((set, index) => (
        <View key={set.first} style={styles.setBlock}>
          <View style={styles.setHeader}>
            <Text style={styles.setRange}>
              GW{set.first}–{set.last}
            </Text>
            <Text style={[styles.setNote, set.current && styles.setNoteCurrent]}>
              {setNote(set, index)}
            </Text>
          </View>
          {chunk(set.cells, CALENDAR_COLUMNS).map((row) => (
            <View key={row[0].gameweek} style={styles.calendarRow}>
              {row.map((cell) => (
                <CalendarTile key={cell.gameweek} cell={cell} />
              ))}
              {Array.from({ length: CALENDAR_COLUMNS - row.length }, (_, spacer) => (
                <View key={`spacer-${spacer}`} style={styles.calendarSpacer} />
              ))}
            </View>
          ))}
        </View>
      ))}
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View
            style={[
              styles.legendSwatch,
              {
                backgroundColor: mixHex(
                  colors.surfaceRaised,
                  colors.accent,
                  TINT_FLOOR + TINT_RANGE,
                ),
              },
            ]}
          />
          <Text style={styles.muted}>your points</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.legendChip]} />
          <Text style={styles.muted}>chip played</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.legendDashed]} />
          <Text style={styles.muted}>planned</Text>
        </View>
      </View>
    </View>
  );
}

function CalendarTile({ cell }: { cell: CalendarCell }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const label = `Gameweek ${cell.gameweek}`;

  if (cell.status === 'future') {
    return (
      <View
        style={[styles.calendarCell, styles.calendarFuture]}
        accessibilityLabel={label}
      >
        <Text style={styles.calendarFutureText}>{cell.gameweek}</Text>
      </View>
    );
  }
  if (cell.status === 'planned') {
    return (
      <View
        style={[styles.calendarCell, styles.calendarPlanned]}
        accessibilityLabel={`${label}: ${chipName(cell.chip)} planned`}
      >
        <View style={{ opacity: PLANNED_GLYPH_OPACITY }}>
          <ChipGlyph chip={cell.chip} size={CALENDAR_GLYPH_SIZE} />
        </View>
      </View>
    );
  }
  if (cell.chip) {
    return (
      <LinearGradient
        colors={colors.chipTile}
        style={[
          styles.calendarCell,
          styles.calendarChip,
          cell.status === 'live' && styles.calendarLive,
        ]}
        accessible
        accessibilityLabel={`${label}: ${chipName(cell.chip)}${cell.status === 'played' ? `, ${cell.points} points` : ', live'}`}
      >
        <ChipGlyph chip={cell.chip} size={CALENDAR_GLYPH_SIZE} />
      </LinearGradient>
    );
  }
  if (cell.status === 'live') {
    return (
      <View
        style={[styles.calendarCell, styles.calendarLive]}
        accessibilityLabel={`${label}: live`}
      >
        <Text style={styles.calendarText}>live</Text>
      </View>
    );
  }
  // Deepens with the score, full strength at a big team score.
  const fraction = Math.min(Math.max(cell.points, 0) / HEAT_CEILING.teamPoints, 1);
  const tint = TINT_FLOOR + TINT_RANGE * fraction;
  return (
    <View
      style={[
        styles.calendarCell,
        { backgroundColor: mixHex(colors.surfaceRaised, colors.accent, tint) },
      ]}
      accessibilityLabel={`${label}: ${cell.points} points`}
    >
      <Text style={styles.calendarText}>{cell.points}</Text>
    </View>
  );
}
