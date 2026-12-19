import { useCallback, useMemo } from 'react';
import { ScrollView } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { EntryNotFoundError } from '../../../api/entry';
import { chipOutlook } from '../../../chips/outlook';
import { bestBets, nextGameweekAt, seasonCalendar } from '../../../chips/plan';
import { isWeeklyChip, type WeeklyChip } from '../../../chips/windowPlan';
import { ErrorView } from '../../../components/ErrorView';
import { LoadingView } from '../../../components/LoadingView';
import { PullToRefresh } from '../../../components/PullToRefresh';
import { formatDeadlineDay } from '../../../format/datetime';
import { useGameweekPhase } from '../../../gameweek/GameweekStatusProvider';
import { useMyTeam } from '../../../hooks/useMyTeam';
import { useQueryState } from '../../../hooks/useQueryState';
import { entryChipsQuery, playersQuery, playersXpQuery } from '../../../query/queries';
import { useThemedStyles } from '../../../theme';
import { poolRows, squadBudget, squadRows } from '../../MyTeam/rows';
import { MessageState } from '../EmptyStates';
import { BestBetsCard } from './BestBetsCard';
import { ChipGrid } from './ChipGrid';
import { SeasonCard } from './SeasonCard';
import { makeStyles } from './styles';

/**
 * The Plan tab's Chips segment: the best week for each chip still open
 * (#305), what every chip adds week by week, and the season so far.
 * Values are for the current squad with no transfers.
 */
export function ChipsView({ teamId }: { teamId: string }) {
  const styles = useThemedStyles(makeStyles);
  const myTeamQuery = useMyTeam(teamId);
  const xpQuery = useQuery(playersXpQuery());
  const poolQuery = useQuery(playersQuery());
  const chipsQuery = useQuery(entryChipsQuery(teamId));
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
    const nextGameweek = nextGameweekAt(chips.gameweeks, Date.now());
    const outlook = chipOutlook({
      squad,
      pool: poolRows(players, xpById),
      xpById,
      gameweeks: xp.horizon_gw_ids,
      budget: squadBudget(squad, myTeam.entry.last_deadline_bank),
    }).filter((values) => nextGameweek != null && values.gameweek >= nextGameweek);
    return { chips, outlook, nextGameweek };
  }, [myTeam, xp, players, chips]);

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

  const { outlook, nextGameweek } = state.data;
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
        <BestBetsCard plan={plan} nextGameweek={nextGameweek} deadlineDay={deadlineDay} />
      ) : null}
      {plan && weeklyOpen.length > 0 && outlook.length > 0 ? (
        <ChipGrid
          outlook={outlook}
          chips={weeklyOpen}
          planned={plan.bets}
          stopEvent={plan.stopEvent}
        />
      ) : null}
      <SeasonCard
        sets={sets}
        deadlinesLeft={plan?.deadlinesLeft ?? null}
        deadlineDay={deadlineDay}
      />
    </ScrollView>
  );
}
