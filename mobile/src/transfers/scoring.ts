/**
 * Fixture difficulty wording and colouring: the three-tone scale for the Transfers
 * compare-table cells, and the five-stop chip scale for the fixture strip.
 *
 * The average fixture difficulty on `SuggestionPlayer` (1–5 scale, lower =
 * easier) maps onto a three-stop tone scale so the table cells share
 * the same heat-map vocabulary.
 *
 * Thresholds were tuned by eye against current-season fixtures —
 * they're surface-level UX tuning, not derived constants, so they
 * live here next to the screen rather than at the API layer.
 */

import type { Colors } from '../theme/colors';
import { HARDEST_DIFFICULTY } from '../fixtures/upcoming';
import { mixHex, type HeatColor } from '../theme/heat';

/** Inclusive: difficulty ≤ this maps to "good". */
export const DIFFICULTY_GOOD_MAX = 2.5;
/** Exclusive: difficulty < this maps to "mid". */
export const DIFFICULTY_MID_MAX = 3.5;

export type ColorTone = 'good' | 'mid' | 'bad' | null;

/** Returns `null` for null inputs so the caller can render a neutral
 *  cell — null doesn't mean "bad", it means "no data". */
export function difficultyTone(value: number | null): ColorTone {
  if (value == null) return null;
  if (value <= DIFFICULTY_GOOD_MAX) return 'good';
  if (value < DIFFICULTY_MID_MAX) return 'mid';
  return 'bad';
}

const EASIEST_DIFFICULTY = 1;
const EASY_DIFFICULTY = 2;
const HARD_DIFFICULTY = 4;
/** How far the in-between ratings (2 and 4) lean from the neutral chip
 *  toward mint or coral. Strong enough to tell apart from a 3, soft
 *  enough that `textPrimary` still reads on top. */
const EASY_TINT = 0.4;
const HARD_TINT = 0.45;

/**
 * Chip colours for one fixture on the 1–5 difficulty scale, rounded to the
 * nearest whole step: mint (1) → mint tint (2) → neutral (3) → coral tint (4)
 * → coral (5). An unrated fixture renders neutral.
 */
export function fixtureDifficultyColor(
  exactDifficulty: number | null,
  colors: Colors,
): HeatColor {
  if (exactDifficulty == null)
    return { background: colors.surfaceRaised, text: colors.textMuted };
  const difficulty = Math.round(exactDifficulty);
  if (difficulty <= EASIEST_DIFFICULTY)
    return { background: colors.good, text: colors.onGood };
  if (difficulty <= EASY_DIFFICULTY) {
    return {
      background: mixHex(colors.surfaceRaised, colors.good, EASY_TINT),
      text: colors.textPrimary,
    };
  }
  if (difficulty < HARD_DIFFICULTY)
    return { background: colors.surfaceRaised, text: colors.textMuted };
  if (difficulty < HARDEST_DIFFICULTY) {
    return {
      background: mixHex(colors.surfaceRaised, colors.bad, HARD_TINT),
      text: colors.textPrimary,
    };
  }
  return { background: colors.bad, text: colors.onBad };
}

const DIFFICULTY_LABELS = ['Very easy', 'Easy', 'Average', 'Hard', 'Very hard'] as const;

/** The word for a difficulty, matching its `fixtureDifficultyColor`. */
export function difficultyLabel(difficulty: number): string {
  const step = Math.min(
    HARDEST_DIFFICULTY,
    Math.max(EASIEST_DIFFICULTY, Math.round(difficulty)),
  );
  return DIFFICULTY_LABELS[step - EASIEST_DIFFICULTY];
}

/** Changes under this share of a club's usual goals read as "no change". */
const NOTABLE_GOAL_CHANGE = 0.03;

/** `ratio` is expected goals over the club's usual. */
export function describeGoalChange(ratio: number): string {
  const change = ratio - 1;
  if (Math.abs(change) < NOTABLE_GOAL_CHANGE) return 'About as many goals as usual';
  const percent = Math.round(Math.abs(change) * 100);
  return `${percent}% ${change > 0 ? 'more' : 'fewer'} goals than usual`;
}
