import { requestJson } from './http';

export type Pick = {
  element: number;
  position: number;
  multiplier: number;
  is_captain: boolean;
  is_vice_captain: boolean;
};

/** A substitution FPL made for a starter who didn't play. Filled in
 *  once the gameweek's matches are done. */
export type AutomaticSub = {
  element_in: number;
  element_out: number;
};

export type EntryGameweek = {
  team_id: number;
  gameweek: number;
  points: number | null;
  total_points: number | null;
  bank: number | null;
  value: number | null;
  event_transfers: number | null;
  event_transfers_cost: number | null;
  points_on_bench: number | null;
  /** This gameweek's rank. */
  rank: number | null;
  /** Overall rank after this gameweek (live for the current one). */
  overall_rank: number | null;
  active_chip: string | null;
  captain: number | null;
  vice_captain: number | null;
  squad: Pick[];
  automatic_subs: AutomaticSub[];
};

export type EntryGameweekResponse = {
  schema_version: number;
  entry: EntryGameweek;
  fetched_at: number;
  cache: 'hit' | 'miss' | 'stale';
};

export class PicksNotFoundError extends Error {
  constructor(teamId: string, gameweek: number) {
    super(`Picks for team ${teamId} GW ${gameweek} not found`);
    this.name = 'PicksNotFoundError';
  }
}

export async function fetchEntryGameweek(
  teamId: string,
  gameweek: number,
  signal?: AbortSignal,
): Promise<EntryGameweekResponse> {
  return requestJson<EntryGameweekResponse>(`/entry/${teamId}/gameweek/${gameweek}`, {
    signal,
    mapStatus: (status) =>
      status === 404 ? new PicksNotFoundError(teamId, gameweek) : undefined,
  });
}
