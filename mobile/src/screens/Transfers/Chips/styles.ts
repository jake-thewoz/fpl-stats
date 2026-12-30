import { StyleSheet } from 'react-native';
import { fontRole, fontSize, radius, spacing, type Colors } from '../../../theme';

/** Bet cards share the row evenly but stop growing past this, so one or
 *  two chips don't stretch across the whole card. */
export const BET_CARD_MAX_WIDTH = 96;
export const BET_GLYPH_SIZE = 40;
export const GRID_GLYPH_SIZE = 26;
export const CALENDAR_GLYPH_SIZE = 20;
export const FOOTNOTE_GLYPH_SIZE = 18;
/** Ten weeks a row: a 19-week chip set reads as two rows. */
export const CALENDAR_COLUMNS = 10;
/** Grape tints for numbers by size, from `surfaceRaised`: capped so
 *  `textPrimary` reads on the strongest in both themes. */
export const TINT_FLOOR = 0.12;
export const TINT_RANGE = 0.45;
/** A crown sits on the best week's corner. */
export const CROWN_WIDTH = 13;
export const CROWN_HEIGHT = 10;

/** How strongly a double (mint) or blank (coral) week is tinted. */
export const FIXTURE_TINT = 0.35;

export function chunk<T>(items: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );
}

// Accent borders that mark a chip week and the next deadline.
const STRONG_BORDER = 1.5;
// The bet card's corners: between a list row and a large card.
const BET_CARD_RADIUS = 13;
const GRID_LABEL_WIDTH = 104;
const GRID_CELL_WIDTH = 52;
const GRID_CELL_HEIGHT = 36;
const GRID_HEAD_HEIGHT = 18;
const CALENDAR_CELL_HEIGHT = 30;
// Two lines, gameweek over count.
const FIXTURE_CELL_HEIGHT = 36;
const FIXTURE_ROW_WEEK_WIDTH = 44;
// Calendar numbers sit under the type scale's smallest step.
const CALENDAR_TEXT_SIZE = 10;
const CALENDAR_FUTURE_TEXT_SIZE = 9;
const BET_TOTAL_SIZE = 22;
const FUTURE_TEXT_OPACITY = 0.6;
const NEXT_TAG_LETTER_SPACING = 0.4;
// Tucks the crown and next tag over their box's edge.
const CROWN_OFFSET = -6;
const NEXT_TAG_OFFSET = -8;

export const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    content: {
      padding: spacing.xl,
      paddingTop: spacing.xs,
      paddingBottom: spacing.xxxl,
      gap: spacing.xl,
    },
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.lg,
      padding: spacing.lg2,
      gap: spacing.lg,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    title: {
      ...fontRole.display,
      fontSize: fontSize.lg,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    sectionTitle: {
      ...fontRole.display,
      fontSize: fontSize.lg,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    muted: { fontSize: fontSize.sm, color: colors.textMuted },
    strong: { ...fontRole.numeric, fontWeight: '700', color: colors.textPrimary },
    headerRight: { alignItems: 'flex-end', gap: spacing.xs },
    total: {
      ...fontRole.numeric,
      fontSize: BET_TOTAL_SIZE,
      fontWeight: '800',
      color: colors.goodText,
    },
    pill: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.hairline,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceRaised,
    },
    pillUrgent: { backgroundColor: colors.warning },
    pillText: { fontSize: fontSize.xs, fontWeight: '700', color: colors.textMuted },
    pillTextUrgent: { color: colors.onWarning },

    betRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.md },
    betCard: {
      flex: 1,
      maxWidth: BET_CARD_MAX_WIDTH,
      borderRadius: BET_CARD_RADIUS,
      borderWidth: STRONG_BORDER,
      borderColor: 'transparent',
    },
    betCardNext: { borderColor: colors.warning },
    betTab: {
      backgroundColor: colors.background,
      borderTopLeftRadius: BET_CARD_RADIUS,
      borderTopRightRadius: BET_CARD_RADIUS,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      alignItems: 'center',
    },
    betGameweek: {
      ...fontRole.numeric,
      fontSize: fontSize.base,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    betDate: { fontSize: fontSize.xs, color: colors.textMuted },
    betBody: {
      borderBottomLeftRadius: BET_CARD_RADIUS,
      borderBottomRightRadius: BET_CARD_RADIUS,
      paddingVertical: spacing.base,
      paddingHorizontal: spacing.xs,
      alignItems: 'center',
      gap: spacing.xs,
    },
    betName: { fontSize: fontSize.xs, color: colors.textMuted, textAlign: 'center' },
    betGain: {
      ...fontRole.numeric,
      fontSize: fontSize.base,
      fontWeight: '700',
      color: colors.goodText,
    },
    betGainNone: { color: colors.textMuted },
    betVerdict: { fontSize: fontSize.xs, color: colors.textMuted },
    betVerdictYes: { fontWeight: '700', color: colors.goodText },
    nextTag: {
      position: 'absolute',
      top: NEXT_TAG_OFFSET,
      alignSelf: 'center',
      paddingHorizontal: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: colors.warning,
    },
    nextTagText: {
      fontSize: CALENDAR_FUTURE_TEXT_SIZE,
      fontWeight: '800',
      letterSpacing: NEXT_TAG_LETTER_SPACING,
      color: colors.onWarning,
    },
    footnote: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    // The played list wraps; the closing date keeps its one line.
    footnotePlayed: { flexShrink: 1 },
    footnoteRight: { marginLeft: 'auto', flexShrink: 0 },

    section: { gap: spacing.md },
    legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    legendSwatch: {
      width: spacing.base,
      height: spacing.base,
      borderRadius: spacing.hairline,
    },
    grid: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.lg,
      paddingVertical: spacing.lg,
      overflow: 'hidden',
    },
    gridLabels: { width: GRID_LABEL_WIDTH, paddingLeft: spacing.lg, gap: spacing.md },
    gridColumns: { paddingRight: spacing.lg, gap: spacing.md },
    gridRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      height: GRID_CELL_HEIGHT,
    },
    gridHeadRow: { flexDirection: 'row', gap: spacing.xs },
    gridHead: {
      ...fontRole.numeric,
      width: GRID_CELL_WIDTH,
      textAlign: 'center',
      fontSize: fontSize.sm,
      fontWeight: '600',
      color: colors.textMuted,
      height: GRID_HEAD_HEIGHT,
    },
    gridHeadSpacer: { height: GRID_HEAD_HEIGHT },
    gridLabel: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      height: GRID_CELL_HEIGHT,
    },
    gridLabelText: {
      fontSize: fontSize.sm2,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    gridCell: {
      width: GRID_CELL_WIDTH,
      height: GRID_CELL_HEIGHT,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    gridCellBest: { borderWidth: STRONG_BORDER, borderColor: colors.warning },
    gridCellText: { ...fontRole.numeric, fontSize: fontSize.md, fontWeight: '600' },
    gridCellStrong: { fontWeight: '800' },
    gridDivider: {
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderStyle: 'dashed',
      borderColor: colors.textMuted,
      paddingLeft: spacing.xs,
    },
    crown: { position: 'absolute', top: CROWN_OFFSET, right: CROWN_OFFSET / 2 },

    setBlock: { gap: spacing.sm },
    setHeader: { flexDirection: 'row', justifyContent: 'space-between' },
    setRange: {
      ...fontRole.numeric,
      fontSize: fontSize.xs,
      fontWeight: '600',
      color: colors.textMuted,
    },
    setNote: { fontSize: fontSize.xs, fontWeight: '600', color: colors.textMuted },
    setNoteCurrent: { color: colors.textPrimary },
    calendarRow: { flexDirection: 'row', gap: spacing.xs },
    calendarCell: {
      flex: 1,
      height: CALENDAR_CELL_HEIGHT,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    calendarChip: { borderWidth: STRONG_BORDER, borderColor: colors.accent },
    calendarLive: { borderWidth: STRONG_BORDER, borderColor: colors.textPrimary },
    calendarPlanned: {
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.warning,
    },
    calendarFuture: { backgroundColor: colors.background },
    calendarText: {
      ...fontRole.numeric,
      fontSize: CALENDAR_TEXT_SIZE,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    calendarFutureText: {
      fontSize: CALENDAR_FUTURE_TEXT_SIZE,
      color: colors.textMuted,
      opacity: FUTURE_TEXT_OPACITY,
    },
    calendarSpacer: { flex: 1 },
    fixtureCell: {
      flex: 1,
      height: FIXTURE_CELL_HEIGHT,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fixtureWeek: {
      fontSize: CALENDAR_FUTURE_TEXT_SIZE,
      color: colors.textMuted,
    },
    fixtureList: { gap: spacing.md },
    fixtureRow: { flexDirection: 'row', gap: spacing.md },
    fixtureRowWeek: {
      ...fontRole.numeric,
      width: FIXTURE_ROW_WEEK_WIDTH,
      fontSize: fontSize.sm2,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    fixtureListTitle: {
      fontSize: fontSize.sm2,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    fixtureRowBody: { flex: 1, gap: spacing.hairline },
    fixtureDouble: { fontSize: fontSize.sm2, fontWeight: '700', color: colors.goodText },
    fixtureBlank: { fontSize: fontSize.sm2, fontWeight: '700', color: colors.badText },
    fixtureNames: { fontWeight: '400', color: colors.textPrimary },
    legendDashed: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.warning },
    legendChip: { borderWidth: STRONG_BORDER, borderColor: colors.accent },
  });
