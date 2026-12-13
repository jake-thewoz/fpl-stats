import { useMemo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Text } from '../components/Text';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../components/ClubShirt';
import { ErrorView } from '../components/ErrorView';
import { LoadingView } from '../components/LoadingView';
import { PullToRefresh } from '../components/PullToRefresh';
import { stripPercent } from '../components/stripScale';
import type { LeagueTableClub, MatchResult } from '../api/leagueTable';
import { useQueryState } from '../hooks/useQueryState';
import {
  formatGoalDifference,
  pointsSpread,
  recentResults,
  tableZone,
  tallestStack,
  type Spread,
  type TableZone,
} from '../league/table';
import type { LeagueScreenProps } from '../navigation/types';
import { leagueTableQuery } from '../query/queries';
import {
  fontRole,
  fontSize,
  radius,
  spacing,
  useThemedStyles,
  type Colors,
} from '../theme';

type Props = LeagueScreenProps;

// Fixed column widths so every row's numbers line up under the header.
const POSITION_WIDTH = 24;
const CLUB_WIDTH = 72;
const PLAYED_WIDTH = 26;
const GOAL_DIFFERENCE_WIDTH = 36;
const POINTS_WIDTH = 34;
const ZONE_EDGE_WIDTH = 3;
const RESULT_PILL_SIZE = 17;
// Shirts level on points stack this far apart, so their outlines don't touch.
const STRIP_STACK_STEP = CLUB_SHIRT_SIZE.strip + spacing.hairline;
const STRIP_RAIL_HEIGHT = 1;

export default function LeagueScreen(_props: Props) {
  const styles = useThemedStyles(makeStyles);
  const tableQuery = useQuery(leagueTableQuery());
  const { state, refreshing, onRefresh, onRetry } = useQueryState(
    [tableQuery],
    tableQuery.data,
  );
  const spread = useMemo(
    () => (tableQuery.data ? pointsSpread(tableQuery.data.teams) : null),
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
  return (
    <FlatList
      data={teams}
      keyExtractor={(club) => String(club.id)}
      renderItem={({ item }) => (
        <ClubRow club={item} zone={tableZone(item.position, teams.length)} />
      )}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.caption}>
            {gameweek == null ? 'No matches played yet' : `Results up to GW${gameweek}`}
          </Text>
          {spread ? <SpreadStrip spread={spread} /> : null}
          <ColumnHeader />
        </View>
      }
      contentContainerStyle={styles.listContent}
      refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />}
    />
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

function ColumnHeader() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <View style={styles.zoneEdge} />
      <Text style={[styles.headerCell, styles.position]}>#</Text>
      <Text style={[styles.headerCell, styles.clubHeader]}>Club</Text>
      <Text style={[styles.headerCell, styles.played]}>P</Text>
      <Text style={[styles.headerCell, styles.goalDifference]}>GD</Text>
      <Text style={[styles.headerCell, styles.points]}>Pts</Text>
      <Text style={[styles.headerCell, styles.resultsHeader]}>Last 5</Text>
    </View>
  );
}

function ClubRow({ club, zone }: { club: LeagueTableClub; zone: TableZone }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.zoneEdge,
          zone === 'top' && styles.zoneTop,
          zone === 'relegation' && styles.zoneRelegation,
        ]}
      />
      <Text style={[styles.numberCell, styles.position, styles.muted]}>
        {club.position}
      </Text>
      <View style={styles.club}>
        <ClubShirt teamShort={club.short_name} size={CLUB_SHIRT_SIZE.listRow} />
        <Text style={styles.clubName} accessibilityLabel={club.name}>
          {club.short_name}
        </Text>
      </View>
      <Text style={[styles.numberCell, styles.played, styles.muted]}>{club.played}</Text>
      <Text style={[styles.numberCell, styles.goalDifference, styles.muted]}>
        {formatGoalDifference(club.goal_difference)}
      </Text>
      <Text style={[styles.numberCell, styles.points, styles.pointsValue]}>
        {club.points}
      </Text>
      <View style={styles.results}>
        {recentResults(club.results).map((result, index) => (
          <ResultPill key={index} result={result} />
        ))}
      </View>
    </View>
  );
}

function ResultPill({ result }: { result: MatchResult }) {
  const styles = useThemedStyles(makeStyles);
  const tone = {
    W: { fill: styles.pillWin, text: styles.pillWinText },
    D: { fill: styles.pillDraw, text: styles.pillDrawText },
    L: { fill: styles.pillLoss, text: styles.pillLossText },
  }[result];
  return (
    <View style={[styles.pill, tone.fill]}>
      <Text style={[styles.pillText, tone.text]}>{result}</Text>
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
      gap: spacing.sm,
      minHeight: CLUB_SHIRT_SIZE.listRow + spacing.base,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    zoneEdge: { width: ZONE_EDGE_WIDTH, alignSelf: 'stretch' },
    zoneTop: { backgroundColor: colors.good },
    zoneRelegation: { backgroundColor: colors.bad },
    headerCell: { fontSize: fontSize.xs, color: colors.textMuted },
    numberCell: { ...fontRole.numeric, fontSize: fontSize.sm2, textAlign: 'right' },
    muted: { color: colors.textMuted },
    position: { width: POSITION_WIDTH, textAlign: 'right' },
    clubHeader: { width: CLUB_WIDTH },
    club: {
      width: CLUB_WIDTH,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    clubName: { fontSize: fontSize.sm2, fontWeight: '500', color: colors.textPrimary },
    played: { width: PLAYED_WIDTH, textAlign: 'right' },
    goalDifference: { width: GOAL_DIFFERENCE_WIDTH, textAlign: 'right' },
    points: { width: POINTS_WIDTH, textAlign: 'right' },
    pointsValue: { fontWeight: '700', color: colors.textPrimary },
    resultsHeader: { flex: 1, paddingStart: spacing.md },
    results: {
      flex: 1,
      flexDirection: 'row',
      gap: spacing.hairline,
      paddingStart: spacing.md,
    },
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
  });
