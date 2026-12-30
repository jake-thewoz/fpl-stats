import { useCallback, useMemo } from 'react';
import { ScrollView } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { EntryNotFoundError } from '../../../api/entry';
import { chipOutlook } from '../../../chips/outlook';
import { bestBets, nextGameweekAt, seasonCalendar } from '../../../chips/plan';
import { squadFixtureCounts, squadLikelyBlanks } from '../../../chips/fixtureCounts';
import { WILDCARD_HORIZON, wildcardOutlook } from '../../../chips/wildcard';
import { availableChips, isWeeklyChip, type WeeklyChip } from '../../../chips/windowPlan';
import { ErrorView } from '../../../components/ErrorView';
import { LoadingView } from '../../../components/LoadingView';
import { PullToRefresh } from '../../../components/PullToRefresh';
import { formatDeadlineDay } from '../../../format/datetime';
import { useGameweekPhase } from '../../../gameweek/GameweekStatusProvider';
import { useMyTeam } from '../../../hooks/useMyTeam';
import { useQueryState } from '../../../hooks/useQueryState';
import {
  entryChipsQuery,
  fixturesSeasonQuery,
  playersQuery,
  playersXpQuery,
  transferSuggestionsQuery,
} from '../../../query/queries';
import { DEFAULT_MAX_TRANSFERS } from '../../../transfers/settings';
import { useThemedStyles } from '../../../theme';
import { poolRows, squadBudget, squadRows } from '../../MyTeam/rows';
import { MessageState } from '../EmptyStates';
import { BestBetsCard } from './BestBetsCard';
import { ChipGrid } from './ChipGrid';
import { FixturesCard } from './FixturesCard';
import { SeasonCard } from './SeasonCard';
import { makeStyles } from './styles';

// The plan a wildcard is weighed against: your free transfers as FPL
// counts them, the transfer screen's default plan size.
const WILDCARD_TRANSFER_PARAMS = {
  horizon: WILDCARD_HORIZON,
  positions: [],
  maxTransfers: DEFAULT_MAX_TRANSFERS,
  freeTransfers: null,
  keep: [],
};

/**
 * The Plan tab's Chips segment: the best week for each chip still open
 * (#305), what every chip adds week by week, and the season so far.
 * Values are for the current squad with no transfers, except the
 * wildcard's: what it adds over this week's best transfers (#311).
 */
export function ChipsView({
  teamId,
  onOpenWildcard,
}: {
  teamId: string;
  onOpenWildcard: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const myTeamQuery = useMyTeam(teamId);
  const xpQuery = useQuery(playersXpQuery());
  const poolQuery = useQuery(playersQuery());
  const chipsQuery = useQuery(entryChipsQuery(teamId));
  // Only the wildcard's number needs it, so it doesn't hold the screen up.
  const transfersQuery = useQuery(
    transferSuggestionsQuery(teamId, WILDCARD_TRANSFER_PARAMS),
  );
  // Like the transfers above, the fixture counts fill in when they land.
  const fixturesQuery = useQuery(fixturesSeasonQuery());
  const phase = useGameweekPhase();
  const liveGameweek = phase.kind === 'live' ? phase.gameweek.id : null;

  const myTeam = myTeamQuery.data;
  const xp = xpQuery.data;
  const players = poolQuery.data?.players;
  const chips = chipsQuery.data;
  // The free hit solve is the heavy part (a squad search per week), so it
  // runs only when the squad, xP or player pool actually change.
  const data = useMemo(() => {
    if (!myTeam || !xp || !players || !chips) return undefined;
    const xpById = new Map(xp.players.map((row) => [row.player_id, row]));
    const squad = squadRows(myTeam.squad, xpById);
    const pool = poolRows(players, xpById);
    const budget = squadBudget(squad, myTeam.entry.last_deadline_bank);
    const nextGameweek = nextGameweekAt(chips.gameweeks, Date.now());
    const outlook = chipOutlook({
      squad,
      pool,
      xpById,
      gameweeks: xp.horizon_gw_ids,
      budget,
    }).filter((values) => nextGameweek != null && values.gameweek >= nextGameweek);
    return { chips, outlook, nextGameweek, squad, pool, budget };
  }, [myTeam, xp, players, chips]);

  const bundles = transfersQuery.data?.bundles;
  const wildcardOpen =
    data?.nextGameweek != null &&
    availableChips(data.chips.windows, data.nextGameweek).some(
      (window) => window.name === 'wildcard',
    );
  const wildcard = useMemo(() => {
    if (!data || !wildcardOpen || !bundles) return null;
    const { squad, pool, budget } = data;
    return wildcardOutlook({ squad, pool, budget, bundles });
  }, [data, wildcardOpen, bundles]);
  const seasonFixtures = fixturesQuery.data;
  const fixtureCounts = useMemo(
    () => (data && seasonFixtures ? squadFixtureCounts(data.squad, seasonFixtures) : []),
    [data, seasonFixtures],
  );

  const likelyBlanks = useMemo(
    () => (data && seasonFixtures ? squadLikelyBlanks(data.squad, seasonFixtures) : []),
    [data, seasonFixtures],
  );

  const { state, refreshing, onRefresh, onRetry } = useQueryState(
    [...myTeamQuery.queries, xpQuery, poolQuery, chipsQuery],
    data,
  );

  const deadlineByWeek = useMemo(
    () => new Map(chips?.gameweeks.map((row) => [row.event, row.deadline_time]) ?? []),
    [chips],
  );
  const deadlineDay = useCallback(
    (gameweek: number) => {
      const deadline = deadlineByWeek.get(gameweek);
      return deadline ? formatDeadlineDay(deadline) : `GW${gameweek}`;
    },
    [deadlineByWeek],
  );

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') {
    if (chipsQuery.error instanceof EntryNotFoundError) {
      return (
        <ErrorView
          title="FPL team not found"
          message="Double-check your team ID in Settings."
          onRetry={onRetry}
        />
      );
    }
    return (
      <ErrorView
        title="Couldn't load your chips"
        message={state.message}
        onRetry={onRetry}
      />
    );
  }

  const { outlook, nextGameweek, squad } = state.data;
  const windows = state.data.chips.windows;
  if (nextGameweek == null) {
    return <MessageState title="Season's over" body="No more chips to play." />;
  }
  const plan = bestBets(windows, outlook, nextGameweek);
  const sets = seasonCalendar({
    windows,
    gameweeks: state.data.chips.gameweeks,
    points: state.data.chips.points,
    liveGameweek,
    nextGameweek,
    planned: plan?.bets ?? [],
  });
  // Grid rows follow the cards: soonest planned chip first.
  const weeklyOpen = (plan?.bets ?? [])
    .map((bet) => bet.chip)
    .filter((chip): chip is WeeklyChip => isWeeklyChip(chip));

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<PullToRefresh refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {plan ? (
        <BestBetsCard
          plan={plan}
          nextGameweek={nextGameweek}
          deadlineDay={deadlineDay}
          wildcard={wildcard}
          onOpenWildcard={onOpenWildcard}
        />
      ) : null}
      {plan && weeklyOpen.length > 0 && outlook.length > 0 ? (
        <ChipGrid
          outlook={outlook}
          chips={weeklyOpen}
          planned={plan.bets}
          stopEvent={plan.stopEvent}
        />
      ) : null}
      <FixturesCard
        counts={fixtureCounts}
        likely={likelyBlanks}
        squadSize={squad.length}
      />
      <SeasonCard
        sets={sets}
        deadlinesLeft={plan?.deadlinesLeft ?? null}
        deadlineDay={deadlineDay}
      />
    </ScrollView>
  );
}
