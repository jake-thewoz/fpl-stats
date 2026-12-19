import type {
  ChipName,
  ChipWindow,
  GameweekDeadline,
  GameweekPoints,
} from '../api/entryChips';
import type { GameweekChipValues } from './outlook';
import {
  WEEKLY_CHIPS,
  availableChips,
  bestChipOrder,
  type WeeklyChip,
} from './windowPlan';

/** Order chips are listed in when they have no week to sort by. */
const CHIP_ORDER: readonly ChipName[] = ['wildcard', ...WEEKLY_CHIPS];
/** At most this many spare weeks still reads as "hurry up". */
const TIGHT_SPARE_WEEKS = 2;

export type Urgency = 'expiring' | 'lastChance' | 'noSpare' | 'tight' | 'relaxed';

/** One unused chip and the week to play it in. `gameweek` is null when no
 *  week in view suits it: the wildcard, which has no weekly number yet
 *  (#311), or a chip squeezed out by fewer weeks in view than chips. */
export type Bet = { chip: ChipName; gameweek: number | null; gain: number | null };

export type BestBets = {
  bets: Bet[];
  /** Last gameweek these chips can be played in. */
  stopEvent: number;
  /** Deadlines left before the chips expire, the next one included. */
  deadlinesLeft: number;
  urgency: Urgency;
  /** Extra points from every bet that has a week. */
  total: number;
  /** Chips of this set already played, with their weeks. */
  played: { chip: ChipName; gameweek: number }[];
};

function urgencyFor(chips: number, deadlines: number): Urgency {
  const spare = deadlines - chips;
  if (spare < 0) return 'expiring';
  if (spare === 0) return chips === 1 ? 'lastChance' : 'noSpare';
  return spare <= TIGHT_SPARE_WEEKS ? 'tight' : 'relaxed';
}

const byChipOrder = (a: ChipName, b: ChipName) =>
  CHIP_ORDER.indexOf(a) - CHIP_ORDER.indexOf(b);

/**
 * The chips still open at `nextGameweek` and the best week in view for
 * each, at most one chip a week. null when every chip of the set is
 * played.
 */
export function bestBets(
  windows: readonly ChipWindow[],
  outlook: readonly GameweekChipValues[],
  nextGameweek: number,
): BestBets | null {
  const open = availableChips(windows, nextGameweek);
  if (open.length === 0) return null;
  const stopEvent = Math.min(...open.map((window) => window.stop_event));
  const weekly = WEEKLY_CHIPS.filter((chip) =>
    open.some((window) => window.name === chip),
  );
  const inWindow = outlook.filter(
    (values) => values.gameweek >= nextGameweek && values.gameweek <= stopEvent,
  );
  const picks = bestChipOrder(inWindow, weekly)?.picks ?? [];
  const pickedBets: Bet[] = picks.map(({ chip, gameweek, gain }) => ({
    chip,
    gameweek,
    gain,
  }));
  const unpicked: Bet[] = open
    .map((window) => window.name)
    .filter((chip) => !picks.some((pick) => pick.chip === chip))
    .sort(byChipOrder)
    .map((chip) => ({ chip, gameweek: null, gain: null }));
  const bets = [
    ...pickedBets.sort((a, b) => (a.gameweek ?? 0) - (b.gameweek ?? 0)),
    ...unpicked,
  ];
  const deadlinesLeft = stopEvent - nextGameweek + 1;
  // A set's windows share their last week but not always their first:
  // FPL opens the first wildcard at GW2, the other chips at GW1.
  const played = windows
    .filter(
      (window): window is ChipWindow & { used_event: number } =>
        window.used_event != null && window.stop_event === stopEvent,
    )
    .map((window) => ({ chip: window.name, gameweek: window.used_event }))
    .sort((a, b) => a.gameweek - b.gameweek);
  return {
    bets,
    stopEvent,
    deadlinesLeft,
    urgency: urgencyFor(open.length, deadlinesLeft),
    total: picks.reduce((sum, pick) => sum + pick.gain, 0),
    played,
  };
}

export type CalendarCell =
  | { gameweek: number; status: 'played'; points: number; chip: ChipName | null }
  | { gameweek: number; status: 'live'; chip: ChipName | null }
  | { gameweek: number; status: 'planned'; chip: ChipName }
  | { gameweek: number; status: 'future' };

export type CalendarSet = {
  first: number;
  last: number;
  cells: CalendarCell[];
  /** The set holding the next deadline. */
  current: boolean;
};

export type SeasonInput = {
  windows: readonly ChipWindow[];
  gameweeks: readonly GameweekDeadline[];
  points: readonly GameweekPoints[];
  /** The gameweek whose matches are being played, if any. */
  liveGameweek: number | null;
  nextGameweek: number | null;
  /** Bets with a week, drawn on the calendar as plans. */
  planned: readonly Bet[];
};

/**
 * Every gameweek of the season, split into the chip sets (GW1–19 and
 * GW20–38 since 2025-26): played weeks with the score and any chip
 * played, the live one, planned chips, and the weeks still to come.
 */
export function seasonCalendar(input: SeasonInput): CalendarSet[] {
  const { windows, gameweeks, points, liveGameweek, nextGameweek, planned } = input;
  const pointsByWeek = new Map(points.map((row) => [row.event, row.points]));
  const playedChip = new Map(
    windows.flatMap((window) =>
      window.used_event == null ? [] : [[window.used_event, window.name] as const],
    ),
  );
  const plannedChip = new Map(
    planned.flatMap((bet) =>
      bet.gameweek == null ? [] : [[bet.gameweek, bet.chip] as const],
    ),
  );
  const lastGameweek = Math.max(0, ...gameweeks.map((gameweek) => gameweek.event));
  const stops = [...new Set(windows.map((window) => window.stop_event))]
    .filter((stop) => stop <= lastGameweek)
    .sort((a, b) => a - b);
  if (stops[stops.length - 1] !== lastGameweek) stops.push(lastGameweek);

  const cell = (gameweek: number): CalendarCell => {
    const chip = playedChip.get(gameweek) ?? null;
    if (gameweek === liveGameweek) return { gameweek, status: 'live', chip };
    const score = pointsByWeek.get(gameweek);
    if (score != null) return { gameweek, status: 'played', points: score, chip };
    const plan = plannedChip.get(gameweek);
    if (plan) return { gameweek, status: 'planned', chip: plan };
    return { gameweek, status: 'future' };
  };

  return stops.map((last, index) => {
    const first = index === 0 ? 1 : stops[index - 1] + 1;
    const weeks = Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
    return {
      first,
      last,
      cells: weeks.map(cell),
      current: nextGameweek != null && nextGameweek >= first && nextGameweek <= last,
    };
  });
}

/** The first gameweek whose deadline is still ahead. */
export function nextGameweekAt(
  gameweeks: readonly GameweekDeadline[],
  now: number,
): number | null {
  return (
    gameweeks.find((gameweek) => Date.parse(gameweek.deadline_time) > now)?.event ?? null
  );
}

export type { WeeklyChip };
