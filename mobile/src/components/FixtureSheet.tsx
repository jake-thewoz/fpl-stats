import { useCallback, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { BottomSheet } from './dialog/BottomSheet';
import type { ClubFixture, FixtureOutlook } from '../api/fixturesUpcoming';
import type { GameweekFixtures } from '../fixtures/upcoming';
import { formatDeadline } from '../format/datetime';
import {
  describeGoalChange,
  difficultyLabel,
  fixtureDifficultyColor,
} from '../transfers/scoring';
import {
  fontRole,
  fontSize,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../theme';

type Tapped = { club: string; fixtures: GameweekFixtures };

/**
 * The detail behind a fixture's colour. Returns the sheet to render and
 * what opens it for one gameweek of a club's fixtures.
 */
export function useFixtureSheet(): {
  openFixtures: (club: string, fixtures: GameweekFixtures) => void;
  fixtureSheet: ReactElement;
} {
  // Kept after closing, so the sheet doesn't empty while it slides away.
  const [tapped, setTapped] = useState<Tapped | null>(null);
  const [visible, setVisible] = useState(false);
  const openFixtures = useCallback((club: string, fixtures: GameweekFixtures) => {
    setTapped({ club, fixtures });
    setVisible(true);
  }, []);
  return {
    openFixtures,
    fixtureSheet: (
      <FixtureSheet tapped={tapped} visible={visible} onClose={() => setVisible(false)} />
    ),
  };
}

function FixtureSheet({
  tapped,
  visible,
  onClose,
}: {
  tapped: Tapped | null;
  visible: boolean;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const club = tapped?.club ?? '';
  const fixtures = tapped?.fixtures ?? [];
  const isDouble = fixtures.length > 1;
  const title = isDouble
    ? `${club}: double gameweek`
    : fixtures.map((fixture) => matchTitle(club, fixture)).join('');
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      {fixtures.map((fixture, index) => (
        <View key={index} style={styles.fixture}>
          {isDouble ? (
            <Text style={styles.matchTitle}>{matchTitle(club, fixture)}</Text>
          ) : null}
          <Text style={styles.muted}>
            {fixture.kickoff_time == null
              ? 'Kickoff to be confirmed'
              : formatDeadline(fixture.kickoff_time)}
          </Text>
          {fixture.outlook == null ? null : (
            <Outlook club={club} outlook={fixture.outlook} />
          )}
        </View>
      ))}
    </BottomSheet>
  );
}

function Outlook({ club, outlook }: { club: string; outlook: FixtureOutlook }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <>
      <View style={styles.goals}>
        <GoalTile
          value={outlook.expected_scored}
          label={`goals we expect ${club} to score`}
        />
        <GoalTile
          value={outlook.expected_conceded}
          label="goals we expect them to concede"
        />
      </View>
      <DifficultyRow
        title="For attackers"
        detail={describeGoalChange(outlook.scored_vs_usual)}
        difficulty={outlook.attack_difficulty}
      />
      <DifficultyRow
        title="For defenders and keepers"
        detail={`${Math.round(outlook.clean_sheet_chance * 100)}% chance of a clean sheet`}
        difficulty={outlook.defence_difficulty}
      />
    </>
  );
}

function GoalTile({ value, label }: { value: number; label: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.goalTile} accessible>
      <Text style={styles.goalValue}>{value.toFixed(1)}</Text>
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

function DifficultyRow({
  title,
  detail,
  difficulty,
}: {
  title: string;
  detail: string;
  difficulty: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const tone = fixtureDifficultyColor(difficulty, colors);
  return (
    <View style={styles.difficultyRow} accessible>
      <View style={styles.difficultyText}>
        <Text style={styles.difficultyTitle}>{title}</Text>
        <Text style={styles.muted}>{detail}</Text>
      </View>
      <View style={[styles.pill, { backgroundColor: tone.background }]}>
        <Text style={[styles.pillText, { color: tone.text }]}>
          {difficultyLabel(difficulty)}
        </Text>
      </View>
    </View>
  );
}

/** Home side first, as fixtures are always written. */
function matchTitle(club: string, fixture: ClubFixture): string {
  const opponent = fixture.opponent ?? '?';
  return fixture.is_home ? `${club} v ${opponent}` : `${opponent} v ${club}`;
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    fixture: { paddingBottom: spacing.xl },
    matchTitle: {
      ...fontRole.display,
      fontSize: fontSize.lg,
      color: c.textPrimary,
      marginBottom: spacing.xs,
    },
    muted: { fontSize: fontSize.sm2, color: c.textMuted },
    goals: { flexDirection: 'row', gap: spacing.base, marginVertical: spacing.lg },
    goalTile: {
      flex: 1,
      padding: spacing.lg,
      borderRadius: radius.md,
      backgroundColor: c.surfaceRaised,
    },
    goalValue: {
      ...fontRole.numeric,
      fontSize: fontSize.xxl,
      fontWeight: '700',
      color: c.textPrimary,
    },
    difficultyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
      paddingVertical: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.border,
    },
    difficultyText: { flex: 1 },
    difficultyTitle: { fontSize: fontSize.md, fontWeight: '600', color: c.textPrimary },
    pill: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.xs,
      borderRadius: radius.md,
    },
    pillText: { fontSize: fontSize.sm2, fontWeight: '700' },
  });
