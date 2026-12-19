import type { ChipName, ChipWindow } from '../api/entryChips';
import type { GameweekChipValues } from './outlook';

/** Chips whose value comes from a single gameweek. The wildcard's comes
 *  from the weeks after it, so it has no per-week number (#311). */
export type WeeklyChip = Exclude<ChipName, 'wildcard'>;
export const WEEKLY_CHIPS: readonly WeeklyChip[] = ['freehit', 'bboost', '3xc'];
const WILDCARD: ChipName = 'wildcard';

export function isWeeklyChip(chip: ChipName): chip is WeeklyChip {
  return chip !== WILDCARD;
}

export function chipGain(values: GameweekChipValues, chip: WeeklyChip): number | null {
  switch (chip) {
    case 'freehit':
      return values.freeHit;
    case 'bboost':
      return values.benchBoost;
    case '3xc':
      return values.tripleCaptain;
  }
}

/** Unused chip windows open in `gameweek`. */
export function availableChips(
  windows: readonly ChipWindow[],
  gameweek: number,
): ChipWindow[] {
  return windows.filter(
    (window) =>
      window.used_event == null &&
      window.start_event <= gameweek &&
      gameweek <= window.stop_event,
  );
}

export type ClosingWindow = {
  /** Last gameweek the chips can be played in. */
  stopEvent: number;
  /** Gameweeks still to come in the window, all inside the xP horizon. */
  gameweeks: number[];
  chips: WeeklyChip[];
  /** The wildcard closes too: it needs one of these weeks. */
  wildcardAlsoCloses: boolean;
};

/**
 * The soonest window with unused chips that ends inside the xP horizon.
 * Every week left in it has numbers, so the best order can be worked out
 * exactly (`bestChipOrder`). null when no window closes in view.
 */
export function closingWindow(
  windows: readonly ChipWindow[],
  horizon: readonly number[],
): ClosingWindow | null {
  const firstInView = horizon[0];
  const lastInView = horizon[horizon.length - 1];
  if (firstInView == null || lastInView == null) return null;
  const closing = windows.filter(
    (window) =>
      window.used_event == null &&
      window.stop_event >= firstInView &&
      window.stop_event <= lastInView,
  );
  if (closing.length === 0) return null;
  const stopEvent = Math.min(...closing.map((window) => window.stop_event));
  const inWindow = closing.filter((window) => window.stop_event === stopEvent);
  const chips = WEEKLY_CHIPS.filter((chip) =>
    inWindow.some((window) => window.name === chip),
  );
  const firstOpen = Math.min(...inWindow.map((window) => window.start_event));
  return {
    stopEvent,
    gameweeks: horizon.filter(
      (gameweek) => gameweek >= firstOpen && gameweek <= stopEvent,
    ),
    chips,
    wildcardAlsoCloses: inWindow.some((window) => window.name === WILDCARD),
  };
}

export type ChipPick = { gameweek: number; chip: WeeklyChip; gain: number };
export type ChipOrder = {
  picks: ChipPick[];
  total: number;
  /** Total of the worst order that still plays every chip that fits, to
   *  show how much the order matters. */
  worstTotal: number;
};

/**
 * Which chip to play in which week to get the most extra points, at most
 * one chip a gameweek, as FPL allows. Exact: it tries every order, and
 * there are at most a few dozen (three chips over a handful of weeks).
 * When there are fewer weeks than chips, the least valuable go unplayed.
 */
export function bestChipOrder(
  outlook: readonly GameweekChipValues[],
  chips: readonly WeeklyChip[],
): ChipOrder | null {
  const playable = Math.min(chips.length, outlook.length);
  let best: { picks: ChipPick[]; total: number } | null = null;
  let worstTotal = Infinity;

  const search = (
    week: number,
    remaining: readonly WeeklyChip[],
    picks: ChipPick[],
    total: number,
  ) => {
    if (picks.length === playable) {
      if (!best || total > best.total) best = { picks: [...picks], total };
      worstTotal = Math.min(worstTotal, total);
      return;
    }
    if (outlook.length - week < playable - picks.length) return;
    const values = outlook[week];
    for (const chip of remaining) {
      const gain = chipGain(values, chip);
      if (gain == null) continue;
      picks.push({ gameweek: values.gameweek, chip, gain });
      search(
        week + 1,
        remaining.filter((other) => other !== chip),
        picks,
        total + gain,
      );
      picks.pop();
    }
    search(week + 1, remaining, picks, total);
  };

  if (playable > 0) search(0, chips, [], 0);
  if (!best) return null;
  const found: { picks: ChipPick[]; total: number } = best;
  return { picks: found.picks, total: found.total, worstTotal };
}
