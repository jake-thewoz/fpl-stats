import { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Text } from '../../components/Text';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../../components/ClubShirt';
import { ErrorView } from '../../components/ErrorView';
import { LoadingView } from '../../components/LoadingView';
import { PullToRefresh } from '../../components/PullToRefresh';
import { SegmentedControl, type SegmentOption } from '../../components/SegmentedControl';
import { stripPercent } from '../../components/stripScale';
import type { LeagueTableClub, LiveMatch } from '../../api/leagueTable';
import { useGameweekPhase } from '../../gameweek/GameweekStatusProvider';
import { useQueryState } from '../../hooks/useQueryState';
import {
  DEFAULT_TABLE_SORT,
  RECENT_RESULT_COUNT,
  formStrip,
  formatGoalDifference,
  formatLiveScore,
  ladderBand,
  ladderRows,
  liveMatches,
  liveScoreLabel,
  nextTableSort,
  pointsSpread,
  sortTable,
  tableRefetchInterval,
  tableZone,
  tallestStack,
  type FormStripItem,
  type LadderRow,
  type Spread,
  type TableSort,
  type TableSortKey,
  type TableZone,
} from '../../league/table';
import type { LeagueScreenProps } from '../../navigation/types';
import { LIVE_STALE_MS } from '../../query/client';
import { leagueTableQuery } from '../../query/queries';
import {
  effects,
  fontRole,
  fontSize,
  mixHex,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../../theme';
import { FormView } from './FormView';
import { TABLE_COLUMNS, tableLayout, type TableColumn } from './tableLayout';

type Props = LeagueScreenProps;

const ZONE_EDGE_WIDTH = 3;
const RESULT_PILL_SIZE = 17;
// Every row shares one set of column widths, so the numbers line up under
// the header. Below these minimums the table scrolls sideways; above them
// the spare width is shared by COLUMN_GROW, so the table fills the screen.
const RESULTS_GAP = spacing.hairline;
const COLUMN_MIN: Record<TableColumn, number> = {
  position: 24,
  club: 72,
  played: 26,
  goalDifference: 36,
  points: 34,
  // Five pills and their gaps, plus a little air after Pts.
  form:
    RECENT_RESULT_COUNT * RESULT_PILL_SIZE +
    (RECENT_RESULT_COUNT - 1) * RESULTS_GAP +
    spacing.md,
};
// Club takes the biggest share so names and numbers breathe; # stays put.
const COLUMN_GROW: Record<TableColumn, number> = {
  position: 0,
  club: 2,
  played: 1,
  goalDifference: 1,
  points: 1,
  form: 1,
};
const ROW_GAP = spacing.sm;
// The zone edge plus the gap after it and between each pair of columns.
const ROW_FIXED = ZONE_EDGE_WIDTH + TABLE_COLUMNS.length * ROW_GAP;
// Shirts level on points stack this far apart, so their outlines don't touch.
const STRIP_STACK_STEP = CLUB_SHIRT_SIZE.strip + spacing.hairline;
const STRIP_RAIL_HEIGHT = 1;
const LADDER_POINTS_WIDTH = 30;
const LADDER_ROW_HEIGHT = 30;
// Rows with nobody on them keep their points label, faded, so the gap
// still reads as a count of points.
const EMPTY_LADDER_ROW_OPACITY = 0.35;
// How strongly a band's mint or coral shows through the background, for
// rows within one win and within two.
const BAND_TINT_BY_WINS: Record<number, number> = { 1: 0.24, 2: 0.1 };
// The mint dot on the shirt of a club playing now, ringed in the page
// colour so it stands off the shirt.
const LIVE_DOT_SIZE = 8;
const LIVE_DOT_RING = 1.5;
const LIVE_PILL_BORDER = 1.5;

type LeagueView = 'table' | 'ladder' | 'form';
const VIEW_OPTIONS: readonly SegmentOption<LeagueView>[] = [
  { value: 'table', label: 'Table' },
  { value: 'ladder', label: 'Ladder' },
  { value: 'form', label: 'Form' },
];

export default function LeagueScreen(_props: Props) {
  const styles = useThemedStyles(makeStyles);
  const gameweekLive = useGameweekPhase().kind === 'live';
  const tableQuery = useQuery({
    ...leagueTableQuery(),
    refetchInterval: (query) =>
      tableRefetchInterval(query.state.data?.live === true, gameweekLive, LIVE_STALE_MS),
  });
  const { state, refreshing, onRefresh, onRetry } = useQueryState(
    [tableQuery],
    tableQuery.data,
  );
  const [view, setView] = useState<LeagueView>('table');
  const [selectedPoints, setSelectedPoints] = useState<number | null>(null);
  const [sort, setSort] = useState<TableSort>(DEFAULT_TABLE_SORT);
  const [tableWidth, setTableWidth] = useState(0);
  const onTableLayout = useCallback(
    (event: LayoutChangeEvent) => setTableWidth(event.nativeEvent.layout.width),
    [],
  );
  const layout = useMemo(
    () => tableLayout(tableWidth, ROW_FIXED, COLUMN_MIN, COLUMN_GROW),
    [tableWidth],
  );
  const sortedTeams = useMemo(
    () => (tableQuery.data ? sortTable(tableQuery.data.teams, sort) : []),
    [tableQuery.data, sort],
  );
  const spread = useMemo(
    () => (tableQuery.data ? pointsSpread(tableQuery.data.teams) : null),
    [tableQuery.data],
  );
  const ladder = useMemo(
    () => (tableQuery.data ? ladderRows(tableQuery.data.teams) : []),
    [tableQuery.data],
  );
  const live = useMemo(
    () => liveMatches(tableQuery.data?.teams ?? []),
    [tableQuery.data],
  );

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') {
    return (
      <ErrorView
        title="Couldn't load the table"
        message={state.message}
        onRetry={onRetry}
      />
    );
  }

  const { teams, gameweek } = state.data;
  const header = (
    <>
      <SegmentedControl options={VIEW_OPTIONS} value={view} onChange={setView} />
      {live.size > 0 ? (
        <Text style={styles.caption}>
          <Text style={styles.liveText}>● </Text>
          {liveCaption(live.size)}
        </Text>
      ) : (
        <Text style={styles.caption}>
          {gameweek == null ? 'No matches played yet' : `Results up to GW${gameweek}`}
        </Text>
      )}
    </>
  );
  const refreshControl = <PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />;

  if (view === 'form') {
    return (
      <ScrollView
        contentContainerStyle={styles.listContent}
        refreshControl={refreshControl}
      >
        <View style={styles.header}>{header}</View>
        <FormView clubs={teams} />
      </ScrollView>
    );
  }

  if (view === 'ladder') {
    return (
      <FlatList
        data={ladder}
        keyExtractor={(row) => String(row.points)}
        renderItem={({ item }) => (
          <LadderRowView
            row={item}
            live={live}
            selectedPoints={selectedPoints}
            onPress={() =>
              setSelectedPoints((current) =>
                current === item.points ? null : item.points,
              )
            }
          />
        )}
        extraData={[selectedPoints, live]}
        ListHeaderComponent={
          <View style={[styles.header, styles.ladderHeader]}>
            {header}
            <Text style={styles.caption}>
              One row per point. Tap a row to shade the clubs within one win (strong) and
              two wins (faint), above and below.
            </Text>
          </View>
        }
        contentContainerStyle={styles.listContent}
        refreshControl={refreshControl}
      />
    );
  }

  // Twenty rows: a plain ScrollView, so the table can sit in a sideways
  // scroller of its own on screens too narrow for its minimum widths.
  return (
    <ScrollView
      contentContainerStyle={styles.listContent}
      refreshControl={refreshControl}
    >
      <View style={styles.header}>
        {header}
        {spread ? <SpreadStrip spread={spread} /> : null}
      </View>
      <View style={styles.tableArea} onLayout={onTableLayout}>
        <ScrollView
          horizontal
          scrollEnabled={layout.scrolls}
          showsHorizontalScrollIndicator={layout.scrolls}
        >
          <View style={{ width: layout.width }}>
            <ColumnHeader
              widths={layout.widths}
              sort={sort}
              onSort={(key) => setSort((current) => nextTableSort(current, key))}
            />
            {sortedTeams.map((club) => (
              <ClubRow
                key={club.id}
                club={club}
                widths={layout.widths}
                zone={tableZone(club.position, teams.length)}
              />
            ))}
          </View>
        </ScrollView>
      </View>
    </ScrollView>
  );
}

function LadderRowView({
  row,
  live,
  selectedPoints,
  onPress,
}: {
  row: LadderRow;
  live: ReadonlyMap<string, LiveMatch>;
  selectedPoints: number | null;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const selected = row.points === selectedPoints;
  const band = selectedPoints == null ? null : ladderBand(row.points, selectedPoints);
  const background = selected
    ? colors.accentSoft
    : band
      ? mixHex(
          colors.background,
          band.direction === 'up' ? colors.good : colors.bad,
          BAND_TINT_BY_WINS[band.wins],
        )
      : undefined;
  const spoken = row.clubs.map((shortName) => {
    const match = live.get(shortName);
    return match ? `${shortName}, ${liveScoreLabel(match)}` : shortName;
  });
  const label =
    row.clubs.length > 0
      ? `${row.points} points: ${spoken.join('; ')}`
      : `${row.points} points: no club`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.ladderRow,
        background != null && { backgroundColor: background },
        pressed && effects.pressedSubtle,
      ]}
    >
      <Text
        style={[styles.ladderPoints, row.clubs.length === 0 && styles.ladderPointsEmpty]}
      >
        {row.points}
      </Text>
      <View style={styles.ladderClubs}>
        {row.clubs.map((shortName) => {
          const match = live.get(shortName);
          return (
            <View
              key={shortName}
              style={[styles.ladderChip, match && styles.ladderChipLive]}
            >
              <LiveShirt
                teamShort={shortName}
                size={CLUB_SHIRT_SIZE.strip}
                live={match != null}
              />
              <Text style={styles.ladderChipName}>{shortName}</Text>
              {match ? (
                <Text style={styles.ladderChipScore}>{formatLiveScore(match)}</Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </Pressable>
  );
}

function SpreadStrip({ spread }: { spread: Spread }) {
  const styles = useThemedStyles(makeStyles);
  const trackHeight = tallestStack(spread) * STRIP_STACK_STEP;
  return (
    <View style={styles.stripCard} accessibilityLabel="Points spread">
      <Text style={styles.stripTitle}>Points spread</Text>
      <View style={[styles.stripTrack, { height: trackHeight }]}>
        {spread.pins.map((pin) => (
          <View
            key={pin.shortName}
            style={[
              styles.stripPin,
              {
                left: `${stripPercent(pin.points, spread.low, spread.high)}%`,
                bottom: pin.stackIndex * STRIP_STACK_STEP,
              },
            ]}
          >
            <ClubShirt teamShort={pin.shortName} size={CLUB_SHIRT_SIZE.strip} />
          </View>
        ))}
      </View>
      <View style={styles.stripRail} />
      <View style={styles.stripAxis}>
        <Text style={styles.stripAxisLabel}>{spread.low} pts</Text>
        <Text style={styles.stripAxisLabel}>{spread.high} pts</Text>
      </View>
    </View>
  );
}

/** "1 match in play · table as it stands". Two clubs to a match. */
function liveCaption(clubsPlaying: number): string {
  const matches = Math.ceil(clubsPlaying / 2);
  return `${matches} ${matches === 1 ? 'match' : 'matches'} in play · table as it stands`;
}

/** A club's shirt, with a mint dot on its shoulder while it's playing. */
function LiveShirt({
  teamShort,
  size,
  live,
}: {
  teamShort: string;
  size: number;
  live: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      <ClubShirt teamShort={teamShort} size={size} />
      {live ? <View style={styles.liveDot} /> : null}
    </View>
  );
}

type SortableColumn = {
  key: TableSortKey;
  label: string;
  /** Read out in "Sort by …". */
  spoken: string;
};

const COLUMNS: readonly SortableColumn[] = [
  { key: 'position', label: '#', spoken: 'position' },
  { key: 'club', label: 'Club', spoken: 'club' },
  { key: 'played', label: 'P', spoken: 'played' },
  { key: 'goalDifference', label: 'GD', spoken: 'goal difference' },
  { key: 'points', label: 'Pts', spoken: 'points' },
  { key: 'form', label: 'Last 5', spoken: 'points from the last five' },
];

/** Tap a column to sort by it, again to flip it, like the Players table. */
function ColumnHeader({
  widths,
  sort,
  onSort,
}: {
  widths: Record<TableColumn, number>;
  sort: TableSort;
  onSort: (key: TableSortKey) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <View style={styles.zoneEdge} />
      {COLUMNS.map((column) => {
        const active = sort.key === column.key;
        const arrow = active ? (sort.dir === 'asc' ? '↑' : '↓') : '';
        // Every column but Club is right-aligned, so the arrow goes before
        // the label to keep the label over its numbers.
        const leading = column.key !== 'club';
        const text = !arrow
          ? column.label
          : leading
            ? `${arrow}${column.label}`
            : `${column.label} ${arrow}`;
        return (
          <Pressable
            key={column.key}
            onPress={() => onSort(column.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={
              active
                ? `Sorted by ${column.spoken}, ${sort.dir === 'asc' ? 'ascending' : 'descending'}`
                : `Sort by ${column.spoken}`
            }
            hitSlop={{ top: spacing.md, bottom: spacing.md }}
            style={({ pressed }) => [
              { width: widths[column.key] },
              pressed && effects.pressedSubtle,
            ]}
          >
            <Text
              style={[
                styles.headerCell,
                leading && styles.headerCellNumber,
                active && styles.headerCellActive,
              ]}
              numberOfLines={1}
            >
              {text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ClubRow({
  club,
  widths,
  zone,
}: {
  club: LeagueTableClub;
  widths: Record<TableColumn, number>;
  zone: TableZone;
}) {
  const styles = useThemedStyles(makeStyles);
  const live = club.live ?? null;
  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={[
        `${club.position}. ${club.name}`,
        `${club.points} points from ${club.played}`,
        `goal difference ${formatGoalDifference(club.goal_difference)}`,
        live ? liveScoreLabel(live) : null,
      ]
        .filter(Boolean)
        .join(', ')}
    >
      <View
        style={[
          styles.zoneEdge,
          zone === 'top' && styles.zoneTop,
          zone === 'relegation' && styles.zoneRelegation,
        ]}
      />
      <Text style={[styles.numberCell, { width: widths.position }, styles.muted]}>
        {club.position}
      </Text>
      <View style={[styles.club, { width: widths.club }]}>
        <LiveShirt
          teamShort={club.short_name}
          size={CLUB_SHIRT_SIZE.listRow}
          live={live != null}
        />
        <Text style={styles.clubName} accessibilityLabel={club.name}>
          {club.short_name}
        </Text>
      </View>
      <Text style={[styles.numberCell, { width: widths.played }, styles.muted]}>
        {club.played}
      </Text>
      <Text style={[styles.numberCell, { width: widths.goalDifference }, styles.muted]}>
        {formatGoalDifference(club.goal_difference)}
      </Text>
      <Text style={[styles.numberCell, { width: widths.points }, styles.pointsValue]}>
        {club.points}
      </Text>
      <View style={[styles.results, { width: widths.form }]}>
        {formStrip(club).map((item, index) => (
          <ResultPill key={index} item={item} />
        ))}
      </View>
    </View>
  );
}

/** A settled result is a filled pill; the match in play is a mint outline
 *  with its result as it stands, since it can still change. */
function ResultPill({ item }: { item: FormStripItem }) {
  const styles = useThemedStyles(makeStyles);
  if (item.live) {
    return (
      <View style={[styles.pill, styles.pillLive]}>
        <Text style={[styles.pillText, styles.liveText]}>{item.result}</Text>
      </View>
    );
  }
  const tone = {
    W: { fill: styles.pillWin, text: styles.pillWinText },
    D: { fill: styles.pillDraw, text: styles.pillDrawText },
    L: { fill: styles.pillLoss, text: styles.pillLossText },
  }[item.result];
  return (
    <View style={[styles.pill, tone.fill]}>
      <Text style={[styles.pillText, tone.text]}>{item.result}</Text>
    </View>
  );
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    listContent: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl },
    header: { gap: spacing.lg, paddingTop: spacing.md },
    caption: { fontSize: fontSize.sm, color: colors.textMuted },
    stripCard: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      gap: spacing.xs,
    },
    stripTitle: { fontSize: fontSize.sm, color: colors.textMuted },
    stripTrack: { marginTop: spacing.md },
    stripPin: { position: 'absolute', marginLeft: -CLUB_SHIRT_SIZE.strip / 2 },
    stripRail: { height: STRIP_RAIL_HEIGHT, backgroundColor: colors.border },
    stripAxis: { flexDirection: 'row', justifyContent: 'space-between' },
    stripAxisLabel: {
      ...fontRole.numeric,
      fontSize: fontSize.xs,
      color: colors.textMuted,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: ROW_GAP,
      minHeight: CLUB_SHIRT_SIZE.listRow + spacing.base,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    zoneEdge: { width: ZONE_EDGE_WIDTH, alignSelf: 'stretch' },
    zoneTop: { backgroundColor: colors.good },
    zoneRelegation: { backgroundColor: colors.bad },
    headerCell: { fontSize: fontSize.xs, color: colors.textMuted },
    headerCellNumber: { textAlign: 'right' },
    headerCellActive: { color: colors.accentText, fontWeight: '700' },
    numberCell: { ...fontRole.numeric, fontSize: fontSize.sm2, textAlign: 'right' },
    muted: { color: colors.textMuted },
    club: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    clubName: { fontSize: fontSize.sm2, fontWeight: '500', color: colors.textPrimary },
    pointsValue: { fontWeight: '700', color: colors.textPrimary },
    // Pills sit against the right edge, under the right-aligned heading.
    results: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: RESULTS_GAP,
    },
    tableArea: { marginTop: spacing.lg },
    pill: {
      width: RESULT_PILL_SIZE,
      height: RESULT_PILL_SIZE,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pillText: { fontSize: fontSize.xs, fontWeight: '600' },
    pillWin: { backgroundColor: colors.good },
    pillWinText: { color: colors.onGood },
    pillDraw: { backgroundColor: colors.surfaceRaised },
    pillDrawText: { color: colors.textMuted },
    pillLoss: { backgroundColor: colors.bad },
    pillLossText: { color: colors.onBad },
    pillLive: { borderWidth: LIVE_PILL_BORDER, borderColor: colors.goodText },
    liveText: { color: colors.goodText },
    liveDot: {
      position: 'absolute',
      top: -LIVE_DOT_RING,
      right: -LIVE_DOT_SIZE / 2,
      width: LIVE_DOT_SIZE,
      height: LIVE_DOT_SIZE,
      borderRadius: LIVE_DOT_SIZE / 2,
      borderWidth: LIVE_DOT_RING,
      borderColor: colors.background,
      backgroundColor: colors.good,
    },
    ladderHeader: { paddingBottom: spacing.md },
    ladderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.base,
      minHeight: LADDER_ROW_HEIGHT,
      paddingHorizontal: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    ladderPoints: {
      ...fontRole.numeric,
      width: LADDER_POINTS_WIDTH,
      textAlign: 'right',
      fontSize: fontSize.base,
      fontWeight: '800',
      color: colors.textPrimary,
    },
    ladderPointsEmpty: { opacity: EMPTY_LADDER_ROW_OPACITY },
    ladderClubs: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
    ladderChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingStart: spacing.sm,
      paddingEnd: spacing.md,
      paddingVertical: spacing.hairline,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    ladderChipName: {
      fontSize: fontSize.sm,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    ladderChipLive: { borderColor: colors.goodText },
    ladderChipScore: {
      ...fontRole.numeric,
      fontSize: fontSize.sm,
      fontWeight: '600',
      color: colors.goodText,
    },
  });
