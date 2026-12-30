import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../../components/ClubShirt';
import { useFixtureSheet } from '../../components/FixtureSheet';
import { FixtureStrip } from '../../components/FixtureStrip';
import type { ClubMatch } from '../../api/leagueTable';
import { opponentLabel, type UpcomingFixtures } from '../../fixtures/upcoming';
import {
  describeGap,
  expectedGap,
  formatRate,
  type ClubForm,
  type GoalRates,
} from '../../league/form';
import {
  fontRole,
  fontSize,
  mixHex,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../../theme';
import { GapArrow } from './GapArrow';

const RESULT_CELL_WIDTH = 52;
// How strongly a win's mint or a loss's coral shows through the cell.
const RESULT_TINT = 0.3;

type Props = {
  form: ClubForm;
  /** Undefined while fixtures load. */
  upcoming: UpcomingFixtures | undefined;
};

/** The selected club: goals against xG, who it played in the window, and
 *  who it plays next. */
export function FormClubCard({ form, upcoming }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { openFixtures, fixtureSheet } = useFixtureSheet();
  const gap = expectedGap(form);
  const nextFixtures = upcoming?.byClub.get(form.code);
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <ClubShirt teamShort={form.code} size={CLUB_SHIRT_SIZE.listRow} />
        <View style={styles.headerText}>
          <Text style={styles.rates}>
            <Text style={styles.figure}>{form.code}</Text> · Goals{' '}
            <Text style={styles.figure}>{formatRates(form.actual)}</Text>
            {form.expected ? (
              <>
                {' '}
                · xG <Text style={styles.figure}>{formatRates(form.expected)}</Text>
              </>
            ) : null}{' '}
            per game
          </Text>
          {gap ? (
            <View style={styles.gap}>
              <GapArrow gap={gap} />
              <Text style={styles.gapText}>{describeGap(gap)}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>
          Newest first{form.expected ? ', xG below the score' : ''}
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.results}
        >
          {form.matches.map((match, index) => (
            <ResultCell key={index} match={match} />
          ))}
        </ScrollView>
      </View>

      {upcoming && nextFixtures && nextFixtures.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.label}>Next {nextFixtures.length}</Text>
          <View style={styles.gameweeks}>
            {upcoming.gameweeks.map((gameweek) => (
              <Text key={gameweek} style={styles.gameweek}>
                GW{gameweek}
              </Text>
            ))}
          </View>
          <FixtureStrip
            fixtures={nextFixtures}
            position={null}
            onPressFixtures={(fixtures) => openFixtures(form.code, fixtures)}
          />
        </View>
      ) : null}
      {fixtureSheet}
    </View>
  );
}

function ResultCell({ match }: { match: ClubMatch }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const margin = match.scored - match.conceded;
  const backgroundColor =
    margin === 0
      ? colors.surfaceRaised
      : mixHex(colors.surfaceRaised, margin > 0 ? colors.good : colors.bad, RESULT_TINT);
  return (
    <View style={[styles.result, { backgroundColor }]}>
      <Text style={styles.opponent}>{opponentLabel(match)}</Text>
      <Text style={styles.score}>
        {match.scored}–{match.conceded}
      </Text>
      {match.xg != null && match.xg_conceded != null ? (
        <Text style={styles.xg}>
          {formatRates({ scored: match.xg, conceded: match.xg_conceded })}
        </Text>
      ) : null}
    </View>
  );
}

function formatRates({ scored, conceded }: GoalRates): string {
  return `${formatRate(scored)}–${formatRate(conceded)}`;
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    card: { gap: spacing.base },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    headerText: { flex: 1, gap: spacing.hairline },
    rates: { fontSize: fontSize.sm2, color: colors.textPrimary },
    figure: { ...fontRole.numeric, fontWeight: '700' },
    gap: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    gapText: {
      flex: 1,
      fontSize: fontSize.sm,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    section: { gap: spacing.xs },
    label: { fontSize: fontSize.sm, color: colors.textMuted },
    results: { gap: spacing.xs },
    result: {
      width: RESULT_CELL_WIDTH,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
      alignItems: 'center',
    },
    opponent: { fontSize: fontSize.xs, fontWeight: '600', color: colors.textPrimary },
    score: {
      ...fontRole.numeric,
      fontSize: fontSize.md,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    xg: { ...fontRole.numeric, fontSize: fontSize.xs, color: colors.textPrimary },
    gameweeks: { flexDirection: 'row', gap: spacing.hairline },
    gameweek: {
      flex: 1,
      textAlign: 'center',
      fontSize: fontSize.xs,
      color: colors.textMuted,
    },
  });
