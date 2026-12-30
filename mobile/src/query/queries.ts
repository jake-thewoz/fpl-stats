import { queryOptions } from '@tanstack/react-query';
import { fetchEntry } from '../api/entry';
import { fetchEntryChips } from '../api/entryChips';
import { fetchEntryGameweek } from '../api/entryGameweek';
import { SEASON_GAMEWEEK_COUNT, fetchFixturesUpcoming } from '../api/fixturesUpcoming';
import { fetchLeagueTable } from '../api/leagueTable';
import { fetchGameweekCurrent } from '../api/gameweekCurrent';
import { fetchGameweekLive } from '../api/gameweekLive';
import { fetchPlayers } from '../api/players';
import { fetchPlayerStats } from '../api/playerStats';
import { fetchPlayersXp } from '../api/playersXp';
import {
  fetchTransferSuggestions,
  type TransferSuggestionsParams,
} from '../api/transferSuggestions';
import { INGESTED_STALE_MS, LIVE_STALE_MS } from './client';

/**
 * One query per API endpoint. Screens combine these rather than caching
 * their own joined results, so a response fetched by one tab (e.g.
 * `/players`) is reused by every other tab.
 */

export const gameweekCurrentQuery = () =>
  queryOptions({
    queryKey: ['gameweekCurrent'],
    queryFn: ({ signal }) => fetchGameweekCurrent(signal),
    staleTime: INGESTED_STALE_MS,
  });

export const playersQuery = () =>
  queryOptions({
    queryKey: ['players'],
    queryFn: ({ signal }) => fetchPlayers(signal),
    staleTime: INGESTED_STALE_MS,
  });

export const playerStatsQuery = () =>
  queryOptions({
    queryKey: ['playerStats'],
    queryFn: ({ signal }) => fetchPlayerStats(signal),
    staleTime: INGESTED_STALE_MS,
  });

export const fixturesUpcomingQuery = () =>
  queryOptions({
    queryKey: ['fixturesUpcoming'],
    queryFn: ({ signal }) => fetchFixturesUpcoming(signal),
    staleTime: INGESTED_STALE_MS,
  });

/** The same fixtures to the end of the season, for doubles and blanks. */
export const fixturesSeasonQuery = () =>
  queryOptions({
    queryKey: ['fixturesUpcoming', 'season'],
    queryFn: ({ signal }) => fetchFixturesUpcoming(signal, SEASON_GAMEWEEK_COUNT),
    staleTime: INGESTED_STALE_MS,
  });

export const leagueTableQuery = () =>
  queryOptions({
    queryKey: ['leagueTable'],
    queryFn: ({ signal }) => fetchLeagueTable(signal),
    // Counts matches in play, so it moves by the minute on matchdays.
    staleTime: LIVE_STALE_MS,
  });

export const playersXpQuery = () =>
  queryOptions({
    queryKey: ['playersXp'],
    queryFn: ({ signal }) => fetchPlayersXp(signal),
    staleTime: INGESTED_STALE_MS,
  });

export const entryQuery = (teamId: string) =>
  queryOptions({
    queryKey: ['entry', teamId],
    queryFn: ({ signal }) => fetchEntry(teamId, signal),
    staleTime: LIVE_STALE_MS,
  });

export const entryChipsQuery = (teamId: string) =>
  queryOptions({
    queryKey: ['entryChips', teamId],
    queryFn: ({ signal }) => fetchEntryChips(teamId, signal),
    // Chips change only at a deadline, like the analyzer outputs.
    staleTime: INGESTED_STALE_MS,
  });

export const entryGameweekQuery = (teamId: string, gameweek: number) =>
  queryOptions({
    queryKey: ['entryGameweek', teamId, gameweek],
    queryFn: ({ signal }) => fetchEntryGameweek(teamId, gameweek, signal),
    staleTime: LIVE_STALE_MS,
  });

export const gameweekLiveQuery = (gameweek: number) =>
  queryOptions({
    queryKey: ['gameweekLive', gameweek],
    queryFn: ({ signal }) => fetchGameweekLive(gameweek, signal),
    staleTime: LIVE_STALE_MS,
  });

export const transferSuggestionsQuery = (
  teamId: string,
  params: TransferSuggestionsParams,
) =>
  queryOptions({
    // Sorted so [2, 3] and [3, 2] share one cache entry.
    queryKey: [
      'transferSuggestions',
      teamId,
      params.horizon,
      [...params.positions].sort((a, b) => a - b),
      params.maxTransfers,
      params.freeTransfers,
      [...params.keep].sort((a, b) => a - b),
    ],
    queryFn: ({ signal }) => fetchTransferSuggestions(teamId, params, signal),
    staleTime: INGESTED_STALE_MS,
  });
