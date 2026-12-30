import { View } from 'react-native';
import { Text } from '../../../components/Text';
import {
  type GameweekFixtureCount,
  type LikelyWeek,
  formatGameweeks,
  unusualGameweeks,
} from '../../../chips/fixtureCounts';
import { mixHex, useTheme, useThemedStyles } from '../../../theme';
import { CALENDAR_COLUMNS, FIXTURE_TINT, chunk, makeStyles } from './styles';

/** Players named per likely week; the rest are only counted. */
const LIKELY_NAMES_SHOWN = 5;

/**
 * The squad's fixtures in every gameweek left (#307): one tile a week
 * with its fixture count, mint where the squad doubles, coral where it
 * blanks, then who. Weeks the cups are likely to change (#312) follow
 * separately, as they're predictions. The long-range bench boost and
 * free hit signal.
 */
export function FixturesCard({
  counts,
  likely,
  squadSize,
}: {
  counts: readonly GameweekFixtureCount[];
  likely: readonly LikelyWeek[];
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
      {likely.length > 0 ? (
        <View style={styles.fixtureList}>
          <Text style={styles.fixtureListTitle}>Likely, not announced</Text>
          {likely.map((week) => (
            <View key={`${week.gameweek}-${week.cause}`} style={styles.fixtureRow}>
              <Text style={styles.fixtureRowWeek}>GW{week.gameweek}</Text>
              <View style={styles.fixtureRowBody}>
                <Text
                  style={
                    week.kind === 'double' ? styles.fixtureDouble : styles.fixtureBlank
                  }
                >
                  About {Math.round(week.expected)} {week.kind}:{' '}
                  <Text style={styles.fixtureNames}>
                    {week.players
                      .slice(0, LIKELY_NAMES_SHOWN)
                      .map(({ name, chance }) => `${name} ${Math.round(chance * 100)}%`)
                      .join(', ')}
                    {week.players.length > LIKELY_NAMES_SHOWN
                      ? ` and ${week.players.length - LIKELY_NAMES_SHOWN} more`
                      : ''}
                  </Text>
                </Text>
                <Text style={styles.muted}>
                  {week.cause}
                  {week.replayGameweeks.length > 0
                    ? `. Replayed as a double in ${formatGameweeks(week.replayGameweeks)}`
                    : ''}
                </Text>
              </View>
            </View>
          ))}
          <Text style={styles.muted}>
            Our estimate from the cup draws. Doubles are less certain than blanks: they
            assume matches move as they did in recent seasons.
          </Text>
        </View>
      ) : null}
    </View>
  );
}
