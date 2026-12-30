/**
 * Two-axis scrollable table used by both Players and My Team.
 *
 * Layout shape:
 *
 *     ┌───────────────┬───────────────────────────────────────┐
 *     │ Player        │ xP ↓  Defcon  Form  Price  ...        │  ← column header
 *     ├───────────────┼───────────────────────────────────────┤
 *     │ Saka          │  6.4    62     5.2   £9.5  ...        │
 *     │ Haaland       │  7.1    18     7.5  £15.2  ...        │
 *     │  ...          │  ...                                  │
 *     └───────────────┴───────────────────────────────────────┘
 *      (frozen)         (horizontally scrollable)
 *
 * - The leftmost "Player" column is **frozen** to the left edge — it never
 *   moves horizontally so the user always knows whose row they're reading.
 * - The data column header and the data cells share a single horizontal
 *   ScrollView, so they always agree on horizontal offset.
 * - Two vertical FlatLists (left: name cells, right: data cells) are kept
 *   in vertical sync via onScroll → scrollToOffset on the other. A
 *   sync-direction ref guards against the feedback loop that would
 *   otherwise occur when `scrollToOffset` itself fires `onScroll` on the
 *   target list.
 *
 * Pull-to-refresh lives on the **left** FlatList. The right list intentionally
 *   doesn't carry one — the spinner would render twice otherwise. Users
 *   will most often pull from the name column anyway.
 */
import { useCallback, useRef, useState } from 'react';
import {
  FlatList,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from './Text';
import { FIELD_DEFS, heatCeiling } from '../players/fields';
import { useFixtureSheet } from './FixtureSheet';
import { FixtureStrip } from './FixtureStrip';
import { GameweekCell } from './GameweekCell';
import {
  GAMEWEEK_FIELD_KEYS,
  gameweekFieldIndex,
  isGameweekField,
} from '../players/gameweeks';
import { PullToRefresh } from './PullToRefresh';
import type { FieldKey, JoinedPlayer, SortState } from '../players/types';
import {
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

/** Per-data-cell width. Wide enough for the longest short label
 *  (`Defcon/90 ↓`) plus comfortable padding on both sides. */
const CELL_WIDTH = 72;
/** The fixture strip's three chips need room for a three-letter
 *  opponent code each. */
const FIXTURE_STRIP_WIDTH = 116;
/** Five gameweek columns, the name and a total fit a phone's width. */
const GAMEWEEK_CELL_WIDTH = 38;
/** Columns whose width isn't `CELL_WIDTH`. */
const COLUMN_WIDTHS: Partial<Record<FieldKey, number>> = {
  fixtures: FIXTURE_STRIP_WIDTH,
  ...Object.fromEntries(GAMEWEEK_FIELD_KEYS.map((key) => [key, GAMEWEEK_CELL_WIDTH])),
};
/** Pinned name column width. Fits the longest realistic web_name
 *  (e.g. `Bruno Fernandes`) plus the team · pos sub-line on a second
 *  line, plus C/V badge inline. */
const NAME_WIDTH = 168;
/** Fixed row height — enables `getItemLayout` for predictable
 *  scroll-to-offset and lets the two FlatLists stay in lockstep
 *  even on first render before measurement. */
const ROW_HEIGHT = 56;
const HEADER_HEIGHT = 40;
/** Empty space reserved at the right edge of each data/header row on web,
 *  so the FlatList's vertical scrollbar (rendered by the browser at the
 *  inner ScrollView's right edge) doesn't overlay the rightmost data cell.
 *  Native scroll indicators auto-hide and don't need a reserve. */
const WEB_SCROLLBAR_RESERVE = 16;

type Props<T extends JoinedPlayer> = {
  data: readonly T[];
  columns: FieldKey[];
  sort: SortState;
  onTapHeader: (key: FieldKey) => void;
  /** Long-pressing a header opens the column's menu; omitted, it does
   *  nothing beyond a tap. */
  onLongPressHeader?: (key: FieldKey) => void;
  /** Header text in place of a column's short label, e.g. the actual
   *  gameweek over a gameweek grid column. */
  headerLabels?: Partial<Record<FieldKey, string>>;
  /** Column widths in place of the defaults. */
  columnWidths?: Partial<Record<FieldKey, number>>;
  /** Pinned name column width in place of `NAME_WIDTH`. */
  nameWidth?: number;
  /** Small second header line for columns whose meaning depends on the
   *  data, e.g. the gameweek xP projects. A second line rather than a
   *  longer label, which wouldn't fit the cell width. */
  headerSublabels?: Partial<Record<FieldKey, string>>;
  /** Gameweeks played so far, which scales the heat colouring of season
   *  totals in the sorted column. Null leaves those columns plain. */
  gameweeksPlayed: number | null;
  /** Stable id for FlatList keying. */
  getId: (item: T) => string | number;
  /** Renders the contents of the pinned name column for a single row.
   *  Each screen owns its own decorations: Players just shows name +
   *  team · pos; My Team adds captain/vice badges, bench dim, GW pts. */
  renderNameCell: (item: T) => React.ReactNode;
  /** Optional per-row style override applied to BOTH the left and right
   *  row containers (My Team dims the bench; Players tints owned rows). */
  getRowStyle?: (item: T) => { opacity?: number; backgroundColor?: string } | undefined;
  refreshing?: boolean;
  onRefresh?: () => void;
  emptyMessage: string;
};

export function PlayerListTable<T extends JoinedPlayer>({
  data,
  columns,
  sort,
  onTapHeader,
  onLongPressHeader,
  headerLabels,
  columnWidths,
  nameWidth = NAME_WIDTH,
  headerSublabels,
  gameweeksPlayed,
  getId,
  renderNameCell,
  getRowStyle,
  refreshing,
  onRefresh,
  emptyMessage,
}: Props<T>) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { openFixtures, fixtureSheet } = useFixtureSheet();
  const leftRef = useRef<FlatList<T>>(null);
  const rightRef = useRef<FlatList<T>>(null);
  // Tracks which list is currently being driven by the other, so the
  // driven list's onScroll doesn't bounce back and create a feedback
  // loop. Cleared on the next driven onScroll event.
  const syncing = useRef<'left' | 'right' | null>(null);

  const onLeftScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (syncing.current === 'left') {
      syncing.current = null;
      return;
    }
    syncing.current = 'right';
    rightRef.current?.scrollToOffset({
      offset: e.nativeEvent.contentOffset.y,
      animated: false,
    });
  }, []);
  const onRightScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (syncing.current === 'right') {
      syncing.current = null;
      return;
    }
    syncing.current = 'left';
    leftRef.current?.scrollToOffset({
      offset: e.nativeEvent.contentOffset.y,
      animated: false,
    });
  }, []);

  // Measure the right column's available width so we can stretch the
  // data cells to fill the viewport when there aren't enough active
  // columns to overflow. Without this, a 2-column table on a 400px
  // screen ends ~150px in and leaves the rest blank.
  const [rightAreaWidth, setRightAreaWidth] = useState(0);
  const onRightAreaLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    // Setting state from onLayout fires a re-render — only do it when
    // the measurement actually changed to avoid a render loop.
    setRightAreaWidth((prev) => (prev === w ? prev : w));
  }, []);
  const columnWidth = useCallback(
    (key: FieldKey) => columnWidths?.[key] ?? COLUMN_WIDTHS[key] ?? CELL_WIDTH,
    [columnWidths],
  );
  const cellsTotalWidth = columns.reduce((total, c) => total + columnWidth(c), 0);
  const cellsFitInViewport = rightAreaWidth > 0 && cellsTotalWidth < rightAreaWidth;
  /** On native, when cells fit with room to spare, stretch them to fill
   *  (flex: 1, minWidth keeps short labels readable) — without this a
   *  2-column table on a 400px phone ends ~150px in and leaves the rest
   *  blank. On web the WebShell already constrains the column width, so
   *  stretching cells just produces awkward internal whitespace where
   *  right-aligned values hug each cell's right edge with a big gap on
   *  the left. Fixed-width cells with `justifyContent: space-evenly`
   *  on the row distribute slack between and around the cells so each
   *  reads as visually balanced instead. */
  const stretchCellsToFill = cellsFitInViewport && Platform.OS !== 'web';
  // Stretched cells grow in proportion to their width, so a wide column
  // stays wide.
  const cellLayout = useCallback(
    (key: FieldKey) => {
      const width = columnWidth(key);
      return stretchCellsToFill
        ? { flex: width / CELL_WIDTH, minWidth: width }
        : { width };
    },
    [stretchCellsToFill, columnWidth],
  );
  const dataWidth = cellsFitInViewport ? rightAreaWidth : cellsTotalWidth;

  const getItemLayout = useCallback(
    (_: unknown, index: number) => ({
      length: ROW_HEIGHT,
      offset: ROW_HEIGHT * index,
      index,
    }),
    [],
  );

  // Only the sorted column is heat-coloured, so the strongest values in
  // the order the user asked for stand out without every column shouting.
  const sortedColumnCeiling = heatCeiling(sort.field, gameweeksPlayed);

  const renderRightRow = useCallback(
    ({ item }: { item: T }) => {
      const rowStyle = getRowStyle?.(item);
      return (
        <View style={[styles.rightRow, { width: dataWidth }, rowStyle]}>
          {columns.map((c) => {
            if (isGameweekField(c)) {
              return (
                <View key={c} style={[styles.gameweekCellSlot, cellLayout(c)]}>
                  <GameweekCell
                    cell={item.gameweeks[gameweekFieldIndex(c)]}
                    position={item.position}
                    onPressFixtures={(fixtures) => openFixtures(item.team, fixtures)}
                  />
                </View>
              );
            }
            if (c === 'fixtures') {
              return (
                <View key={c} style={[styles.fixtureCellSlot, cellLayout(c)]}>
                  <FixtureStrip
                    fixtures={item.fixtures}
                    position={item.position}
                    onPressFixtures={(fixtures) => openFixtures(item.team, fixtures)}
                  />
                </View>
              );
            }
            const def = FIELD_DEFS[c];
            const value = def.accessor(item);
            const sample = value == null ? null : (def.sample?.(item) ?? null);
            const sampleLine =
              sample == null ? null : (
                <Text style={styles.sampleText} numberOfLines={1}>
                  {sample}
                </Text>
              );
            if (c === sort.field && sortedColumnCeiling != null && value != null) {
              const heat = heatColor(value, sortedColumnCeiling, colors);
              return (
                <View key={c} style={[styles.heatCellSlot, cellLayout(c)]}>
                  <Text
                    style={[
                      styles.heatCell,
                      { backgroundColor: heat.background, color: heat.text },
                    ]}
                    numberOfLines={1}
                  >
                    {def.format(value)}
                  </Text>
                  {sample == null ? null : (
                    <Text
                      style={[styles.sampleText, styles.sampleTextCentered]}
                      numberOfLines={1}
                    >
                      {sample}
                    </Text>
                  )}
                </View>
              );
            }
            if (sampleLine != null) {
              return (
                <View key={c} style={[styles.sampledCellSlot, cellLayout(c)]}>
                  <Text style={styles.sampledValue} numberOfLines={1}>
                    {def.format(value)}
                  </Text>
                  {sampleLine}
                </View>
              );
            }
            return (
              <Text key={c} style={[styles.dataCell, cellLayout(c)]} numberOfLines={1}>
                {def.format(value)}
              </Text>
            );
          })}
        </View>
      );
    },
    [
      columns,
      dataWidth,
      getRowStyle,
      cellLayout,
      sort.field,
      sortedColumnCeiling,
      colors,
      styles,
      openFixtures,
    ],
  );

  const renderLeftRow = useCallback(
    ({ item }: { item: T }) => {
      const rowStyle = getRowStyle?.(item);
      return <View style={[styles.leftRow, rowStyle]}>{renderNameCell(item)}</View>;
    },
    [renderNameCell, getRowStyle, styles.leftRow],
  );

  return (
    <View style={styles.container}>
      {/* LEFT: pinned name column (header + vertical FlatList). */}
      <View style={[styles.leftColumn, { width: nameWidth }]}>
        <View style={styles.leftHeaderCell}>
          <Text style={styles.headerCellText}>Player</Text>
        </View>
        <FlatList
          ref={leftRef}
          data={data as T[]}
          keyExtractor={(item) => String(getId(item))}
          renderItem={renderLeftRow}
          getItemLayout={getItemLayout}
          onScroll={onLeftScroll}
          scrollEventThrottle={16}
          refreshControl={
            onRefresh != null ? (
              <PullToRefresh refreshing={refreshing ?? false} onRefresh={onRefresh} />
            ) : undefined
          }
          ListEmptyComponent={<Text style={styles.emptyText}>{emptyMessage}</Text>}
          showsVerticalScrollIndicator={false}
        />
      </View>

      {/* RIGHT: horizontal ScrollView wraps the data column header AND
          the right vertical FlatList — both live inside the same scroll
          viewport, so horizontal offset is shared automatically.
          `flexGrow: 1` on contentContainerStyle is what gives the inner
          View a bounded height so the nested FlatList can virtualize.
          The outer wrapper View carries onLayout so we can measure the
          available right-side width and stretch cells to fit when the
          column count doesn't overflow. */}
      <View style={styles.rightScroll} onLayout={onRightAreaLayout}>
        <ScrollView
          horizontal
          contentContainerStyle={styles.rightScrollContent}
          showsHorizontalScrollIndicator={true}
        >
          <View style={{ width: dataWidth, flex: 1 }}>
            <View style={[styles.rightHeaderRow, { width: dataWidth }]}>
              {columns.map((c) => {
                const def = FIELD_DEFS[c];
                const active = sort.field === c;
                const arrow = active ? (sort.dir === 'asc' ? '↑' : '↓') : '';
                // A gameweek column is too narrow for its label and the
                // sort arrow on one line, so the arrow takes the second.
                const narrow = isGameweekField(c);
                const sublabel = narrow ? arrow : headerSublabels?.[c];
                return (
                  <Pressable
                    key={c}
                    onPress={() => onTapHeader(c)}
                    onLongPress={
                      onLongPressHeader == null ? undefined : () => onLongPressHeader(c)
                    }
                    accessibilityHint={
                      onLongPressHeader == null
                        ? undefined
                        : 'Long-press to sort, filter, move or hide'
                    }
                    style={({ pressed }) => [
                      styles.headerCell,
                      narrow && styles.gameweekHeaderCell,
                      cellLayout(c),
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.headerCellText,
                        active && styles.headerCellTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {headerLabels?.[c] ?? def.shortLabel}
                      {!narrow && arrow ? ` ${arrow}` : ''}
                    </Text>
                    {sublabel ? (
                      <Text
                        style={[
                          styles.headerCellSubtext,
                          narrow && active && styles.headerCellTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {sublabel}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
            <FlatList
              ref={rightRef}
              data={data as T[]}
              keyExtractor={(item) => String(getId(item))}
              renderItem={renderRightRow}
              getItemLayout={getItemLayout}
              onScroll={onRightScroll}
              scrollEventThrottle={16}
              // No PullToRefresh here — see file header comment.
              showsVerticalScrollIndicator={true}
              style={{ width: dataWidth, flex: 1 }}
            />
          </View>
        </ScrollView>
      </View>
      {fixtureSheet}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      flexDirection: 'row',
      backgroundColor: c.background,
    },

    // LEFT side
    leftColumn: {
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: c.border,
      backgroundColor: c.background,
    },
    leftHeaderCell: {
      height: HEADER_HEIGHT,
      paddingHorizontal: spacing.lg,
      justifyContent: 'center',
      backgroundColor: c.surface,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    leftRow: {
      height: ROW_HEIGHT,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      justifyContent: 'center',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },

    // RIGHT side
    rightScroll: { flex: 1 },
    rightScrollContent: { flexGrow: 1 },
    rightHeaderRow: {
      flexDirection: 'row',
      height: HEADER_HEIGHT,
      alignItems: 'center',
      // Distributes slack evenly between and around the fixed-width
      // cells when there's room to spare (web case — see
      // `stretchCellsToFill` in the component) so each cell gets its
      // own breathing room instead of clustering in the middle. No-op
      // when cells fill or overflow the row.
      justifyContent: 'space-evenly',
      backgroundColor: c.surface,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      paddingRight: Platform.OS === 'web' ? WEB_SCROLLBAR_RESERVE : 0,
    },
    rightRow: {
      flexDirection: 'row',
      height: ROW_HEIGHT,
      alignItems: 'center',
      justifyContent: 'space-evenly',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
      paddingRight: Platform.OS === 'web' ? WEB_SCROLLBAR_RESERVE : 0,
    },
    headerCell: {
      width: CELL_WIDTH,
      paddingHorizontal: spacing.md,
      height: '100%',
      justifyContent: 'center',
      alignItems: 'flex-end',
    },
    headerCellText: {
      fontSize: fontSize.xs,
      color: c.textMuted,
      fontWeight: '600',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },
    headerCellTextActive: { color: c.accentText },
    gameweekHeaderCell: {
      paddingHorizontal: spacing.hairline,
      alignItems: 'center',
    },
    headerCellSubtext: { fontSize: fontSize.xs, color: c.textMuted },
    dataCell: {
      ...fontRole.numeric,
      width: CELL_WIDTH,
      paddingHorizontal: spacing.md,
      fontSize: fontSize.md,
      color: c.textPrimary,
      textAlign: 'right',
    },
    heatCellSlot: {
      width: CELL_WIDTH,
      paddingHorizontal: spacing.xs,
    },
    sampledCellSlot: {
      width: CELL_WIDTH,
      paddingHorizontal: spacing.md,
      alignItems: 'flex-end',
    },
    sampledValue: {
      ...fontRole.numeric,
      fontSize: fontSize.md,
      color: c.textPrimary,
    },
    sampleText: {
      ...fontRole.numeric,
      fontSize: fontSize.xs,
      color: c.textMuted,
      textAlign: 'right',
      marginTop: spacing.hairline,
    },
    sampleTextCentered: { textAlign: 'center' },
    gameweekCellSlot: {
      width: GAMEWEEK_CELL_WIDTH,
      paddingHorizontal: spacing.hairline,
    },
    fixtureCellSlot: {
      width: FIXTURE_STRIP_WIDTH,
      height: '100%',
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
    },
    heatCell: {
      ...fontRole.numeric,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.xs,
      borderRadius: radius.sm,
      overflow: 'hidden',
      fontSize: fontSize.md,
      fontWeight: '700',
      textAlign: 'center',
    },
    pressed: effects.pressedSubtle,

    emptyText: {
      padding: spacing.xxl,
      color: c.textMuted,
      textAlign: 'center',
    },
  });
