import { View } from 'react-native';
import { Text } from '../../../components/Text';
import {
  type GameweekFixtureCount,
  unusualGameweeks,
} from '../../../chips/fixtureCounts';
import { mixHex, useTheme, useThemedStyles } from '../../../theme';
import { CALENDAR_COLUMNS, FIXTURE_TINT, chunk, makeStyles } from './styles';

/**
 * The squad's fixtures in every gameweek left (#307): one tile a week
 * with its fixture count, mint where the squad doubles, coral where it
 * blanks, then who. The long-range bench boost and free hit signal.
 */
export function FixturesCard({
  counts,
  squadSize,
}: {
  counts: readonly GameweekFixtureCount[];
  squadSize: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  if (counts.length === 0) return null;
  const unusual = unusualGameweeks(counts);
  const last = counts[counts.length - 1].gameweek;

  const tint = (week: GameweekFixtureCount) =>
    week.fixtures > squadSize
      ? mixHex(colors.surfaceRaised, colors.good, FIXTURE_TINT)
      : week.fixtures < squadSize
        ? mixHex(colors.surfaceRaised, colors.bad, FIXTURE_TINT)
        : colors.background;

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.title}>Doubles & blanks</Text>
        <Text style={styles.muted}>fixtures to GW{last}</Text>
      </View>
      <View style={styles.setBlock}>
        {chunk(counts, CALENDAR_COLUMNS).map((row) => (
          <View key={row[0].gameweek} style={styles.calendarRow}>
            {row.map((week) => (
              <View
                key={week.gameweek}
                style={[styles.fixtureCell, { backgroundColor: tint(week) }]}
                accessibilityLabel={`Gameweek ${week.gameweek}: ${week.fixtures} fixtures`}
              >
                <Text style={styles.fixtureWeek}>{week.gameweek}</Text>
                <Text style={styles.calendarText}>{week.fixtures}</Text>
              </View>
            ))}
            {Array.from({ length: CALENDAR_COLUMNS - row.length }, (_, spacer) => (
              <View key={`spacer-${spacer}`} style={styles.calendarSpacer} />
            ))}
          </View>
        ))}
      </View>
      {unusual.length === 0 ? (
        <Text style={styles.muted}>
          No doubles or blanks announced for your squad yet. They appear when cup games
          push league matches around.
        </Text>
      ) : (
        <View style={styles.fixtureList}>
          {unusual.map((week) => (
            <View key={week.gameweek} style={styles.fixtureRow}>
              <Text style={styles.fixtureRowWeek}>GW{week.gameweek}</Text>
              <View style={styles.fixtureRowBody}>
                {week.doubles.length > 0 ? (
                  <Text style={styles.fixtureDouble}>
                    Double:{' '}
                    <Text style={styles.fixtureNames}>{week.doubles.join(', ')}</Text>
                  </Text>
                ) : null}
                {week.blanks.length > 0 ? (
                  <Text style={styles.fixtureBlank}>
                    Blank:{' '}
                    <Text style={styles.fixtureNames}>{week.blanks.join(', ')}</Text>
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
          <Text style={styles.muted}>
            Doubles suit a bench boost; a big blank is a free hit week.
          </Text>
        </View>
      )}
    </View>
  );
}
