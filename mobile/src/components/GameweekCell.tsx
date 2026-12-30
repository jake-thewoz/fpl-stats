import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import {
  averageDifficulty,
  hasOutlook,
  opponentLabel,
  type GameweekFixtures,
} from '../fixtures/upcoming';
import type { GameweekCell as GameweekCellData } from '../players/types';
import { fixtureDifficultyColor } from '../transfers/scoring';
import {
  HEAT_CEILING,
  effects,
  fontRole,
  fontSize,
  heatColor,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../theme';

/** Room for a double gameweek's two opponent lines above the xP. */
const CELL_HEIGHT = 44;
/** The difficulty bar under the cell; thin, so the xP tint leads. It sits
 *  apart from the cell so a mint bar still shows under a mint cell. */
const DIFFICULTY_BAR_HEIGHT = 4;
/** Most players expect 3–7 points a gameweek. Starting the tint around a
 *  bench player's xP rather than zero spreads those cells across the
 *  scale instead of turning every starter mint. */
const GRID_HEAT_FLOOR = 2.5;
/** Fits a three-letter opponent code inside the narrow grid column. */
const OPPONENT_TEXT_SIZE = 10;

type Props = {
  cell: GameweekCellData | undefined;
  position: string;
  /** Tapping a cell whose fixtures have an outlook. */
  onPressFixtures: (fixtures: GameweekFixtures) => void;
};

/**
 * One gameweek of a player in the gameweek grid: the opponent (capitals
 * for home, two lines for a double, a dash for a blank) over our xP,
 * tinted by xP. A bar along the bottom shows how hard the fixture
 * is for the player's position.
 */
export function GameweekCell({ cell, position, onPressFixtures }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const fixtures = cell?.fixtures ?? null;
  const xp = cell?.xp ?? null;
  const isBlank = fixtures != null && fixtures.length === 0;

  if (cell == null || isBlank || (fixtures == null && xp == null)) {
    return (
      <View
        style={styles.slot}
        accessible
        accessibilityLabel={cell == null ? 'No data' : `GW${cell.gameweek}: no fixture`}
      >
        <View style={[styles.cell, styles.emptyCell]}>
          <Text style={styles.emptyText}>—</Text>
        </View>
        <View style={styles.difficultyBar} />
      </View>
    );
  }

  const heat =
    xp == null
      ? null
      : heatColor(
          xp - GRID_HEAT_FLOOR,
          HEAT_CEILING.expectedPoints - GRID_HEAT_FLOOR,
          colors,
        );
  const difficulty = fixtures == null ? null : averageDifficulty([fixtures], position);
  const difficultyBar = fixtureDifficultyColor(difficulty, colors).background;

  return (
    <Pressable
      onPress={() => fixtures != null && onPressFixtures(fixtures)}
      disabled={!hasOutlook(fixtures)}
      style={({ pressed }) => [styles.slot, pressed && effects.pressedSubtle]}
      accessibilityRole="button"
      accessibilityLabel={describeCell(cell)}
      accessibilityHint="Shows the fixture's expected goals"
    >
      <View
        style={[
          styles.cell,
          { backgroundColor: heat?.background ?? colors.surfaceRaised },
        ]}
      >
        {fixtures?.map((fixture, index) => (
          <Text
            key={index}
            style={[styles.opponent, { color: heat?.text ?? colors.textPrimary }]}
            numberOfLines={1}
          >
            {opponentLabel(fixture)}
          </Text>
        ))}
        <Text style={[styles.xp, { color: heat?.text ?? colors.textMuted }]}>
          {xp == null ? '—' : xp.toFixed(1)}
        </Text>
      </View>
      <View style={[styles.difficultyBar, { backgroundColor: difficultyBar }]} />
    </Pressable>
  );
}

function describeCell(cell: GameweekCellData): string {
  const opponents = (cell.fixtures ?? [])
    .map(
      (fixture) =>
        `${fixture.opponent ?? 'unknown'} ${fixture.is_home ? 'home' : 'away'}`,
    )
    .join(' and ');
  const xp =
    cell.xp == null ? 'no expected points' : `${cell.xp.toFixed(1)} expected points`;
  return `GW${cell.gameweek}: ${opponents || 'fixtures loading'}, ${xp}`;
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    slot: { gap: spacing.hairline },
    cell: {
      height: CELL_HEIGHT,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      paddingHorizontal: spacing.hairline,
    },
    emptyCell: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    difficultyBar: { height: DIFFICULTY_BAR_HEIGHT, borderRadius: radius.sm },
    emptyText: { fontSize: fontSize.sm, color: colors.textMuted },
    opponent: { fontSize: OPPONENT_TEXT_SIZE, fontWeight: '600' },
    xp: { ...fontRole.numeric, fontSize: fontSize.sm2, fontWeight: '700' },
  });
