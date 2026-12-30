import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import type { ClubFixture } from '../api/fixturesUpcoming';
import {
  fixtureDifficulty,
  hasOutlook,
  opponentLabel,
  type GameweekFixtures,
} from '../fixtures/upcoming';
import { difficultyLabel, fixtureDifficultyColor } from '../transfers/scoring';
import {
  effects,
  fontSize,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../theme';

/** Height of a gameweek slot. A double gameweek splits it between two
 *  stacked chips, so a single chip and a double take the same row space. */
const SLOT_HEIGHT = 34;
const SINGLE_CHIP_HEIGHT = 24;
/** Opponent codes are always three letters; this keeps them on one line
 *  inside the narrowest chip. */
const CHIP_TEXT_SIZE = 10;

type Props = {
  /** One slot per upcoming gameweek; null while fixtures load. */
  fixtures: readonly GameweekFixtures[] | null;
  /** Whose difficulty colours the chips; null for the club as a whole. */
  position: string | null;
  /** Tapping a gameweek whose fixtures have an outlook. */
  onPressFixtures: (fixtures: GameweekFixtures) => void;
};

/**
 * A player's next few fixtures as small chips coloured by how hard they
 * are for the position, mint (easy) to coral (hard). The strip fills its
 * parent's height, so the tap target is the whole table row. Capitals mark a home game. A double
 * gameweek stacks two chips; a blank gameweek is an outlined empty chip.
 */
export function FixtureStrip({ fixtures, position, onPressFixtures }: Props) {
  const styles = useThemedStyles(makeStyles);

  if (fixtures == null) {
    return <Text style={styles.missing}>—</Text>;
  }
  return (
    <View style={styles.strip}>
      {fixtures.map((gameweek, index) => (
        <Pressable
          key={index}
          onPress={() => onPressFixtures(gameweek)}
          disabled={!hasOutlook(gameweek)}
          style={({ pressed }) => [styles.tapTarget, pressed && effects.pressedSubtle]}
          accessibilityRole="button"
          accessibilityLabel={describeGameweek(gameweek, position)}
          accessibilityHint="Shows the fixture's expected goals"
        >
          <View style={styles.slot}>
            {gameweek.length === 0 ? (
              <View style={[styles.chip, styles.singleChip, styles.blankChip]}>
                <Text style={styles.blankText}>—</Text>
              </View>
            ) : (
              gameweek.map((fixture, fixtureIndex) => (
                <FixtureChip
                  key={fixtureIndex}
                  fixture={fixture}
                  position={position}
                  isDouble={gameweek.length > 1}
                />
              ))
            )}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function FixtureChip({
  fixture,
  position,
  isDouble,
}: {
  fixture: ClubFixture;
  position: string | null;
  isDouble: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const tone = fixtureDifficultyColor(fixtureDifficulty(fixture, position), colors);

  return (
    <View
      style={[
        styles.chip,
        isDouble ? styles.doubleChip : styles.singleChip,
        { backgroundColor: tone.background },
      ]}
    >
      <Text style={[styles.chipText, { color: tone.text }]} numberOfLines={1}>
        {opponentLabel(fixture)}
      </Text>
    </View>
  );
}

function describeGameweek(fixtures: GameweekFixtures, position: string | null): string {
  if (fixtures.length === 0) return 'No fixture';
  return fixtures
    .map((fixture) => {
      const venue = fixture.is_home ? 'home' : 'away';
      const difficulty = fixtureDifficulty(fixture, position);
      const rating = difficulty == null ? 'unrated' : difficultyLabel(difficulty);
      return `${fixture.opponent ?? 'unknown'} ${venue}, ${rating}`;
    })
    .join(' and ');
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    strip: { flex: 1, flexDirection: 'row', gap: spacing.hairline },
    tapTarget: { flex: 1, minHeight: SLOT_HEIGHT, justifyContent: 'center' },
    slot: {
      height: SLOT_HEIGHT,
      justifyContent: 'center',
      gap: spacing.hairline,
    },
    chip: {
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    singleChip: { height: SINGLE_CHIP_HEIGHT },
    doubleChip: { flex: 1 },
    blankChip: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    chipText: {
      fontSize: CHIP_TEXT_SIZE,
      fontWeight: '700',
    },
    blankText: { fontSize: CHIP_TEXT_SIZE, color: colors.textMuted },
    missing: {
      fontSize: fontSize.md,
      color: colors.textPrimary,
      textAlign: 'right',
    },
  });
