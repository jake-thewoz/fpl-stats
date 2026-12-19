import { requestJson } from './http';
import { EntryNotFoundError } from './entry';

/** FPL's chip names, as the bootstrap and entry history spell them. */
export type ChipName = 'wildcard' | 'freehit' | 'bboost' | '3xc';

/** One use of a chip and the gameweeks it can be played in. This season
 *  has two of each: one up to GW19, one from GW20. */
export type ChipWindow = {
  id: number;
  name: ChipName;
  number: number;
  start_event: number;
  stop_event: number;
  /** Gameweek this entry played it in; null while unused. */
  used_event: number | null;
};

export type GameweekDeadline = { event: number; deadline_time: string };
export type GameweekPoints = { event: number; points: number };

export type EntryChipsResponse = {
  schema_version: number;
  team_id: number;
  windows: ChipWindow[];
  /** Every gameweek this season, in order. */
  gameweeks: GameweekDeadline[];
  /** The team's score in each gameweek it has played, the live one
   *  included, in order. */
  points: GameweekPoints[];
  fetched_at: number | null;
  cache: 'hit' | 'miss' | 'stale';
};

export async function fetchEntryChips(
  teamId: string,
  signal?: AbortSignal,
): Promise<EntryChipsResponse> {
  return requestJson<EntryChipsResponse>(`/entry/${teamId}/chips`, {
    signal,
    mapStatus: (status) => (status === 404 ? new EntryNotFoundError(teamId) : undefined),
  });
}
