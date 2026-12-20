/**
 * How a player's gameweek points were made up, for the sheet a pitch tile
 * opens on the Yours lineup.
 *
 * The lines come from FPL's own per-fixture `explain`, passed through by
 * `/gameweek/{gw}/live`, so they always match what FPL counted. When a
 * response predates `explain`, they're rebuilt from the stat counts with
 * this season's scoring rules. Either way, any gap between the lines and
 * FPL's total shows as its own line rather than going unexplained.
 */
import type { Fixture } from '../../api/gameweekCurrent';
import type { ExplainStat, GameweekLiveElement } from '../../api/gameweekLive';
import { fixtureStatus, type MatchStatus } from '../../gameweek/status';
import type { TileEvent } from './tileDecor';
import type { MyTeamRow } from './types';

export type BreakdownLineKind =
  | TileEvent
  | 'minutes'
  | 'goalsConceded'
  | 'saves'
  | 'bonus'
  | 'provisionalBonus'
  | 'other';

export type BreakdownLine = {
  kind: BreakdownLineKind;
  label: string;
  /** Muted detail after the label, e.g. "90′" or "2 × 5". */
  detail: string | null;
  points: number;
  /** How many of the thing: the icon repeats (bonus pips) by this. */
  count: number;
};

export type BreakdownFixture = {
  /** FPL fixture id; null when the fixture isn't known (no fixture list,
   *  or lines rebuilt from counts). */
  fixtureId: number | null;
  /** "MCI 2–1 HUL" once started, "MCI v HUL" before; null if unknown. */
  label: string | null;
  status: MatchStatus | null;
  /** ISO kickoff, for "Kicks off …" on a match still to come. */
  kickoff: string | null;
  lines: BreakdownLine[];
  subtotal: number;
};

export type BreakdownRole = 'captain' | 'viceCaptain' | 'starter' | 'bench';

export type PointsBreakdown = {
  /** The player's own points, provisional bonus included. */
  raw: number;
  /** Provisional bonus inside `raw`. */
  provisional: number;
  role: BreakdownRole;
  /** 2 for a captain, 3 for a triple captain; 1 otherwise. */
  multiplier: number;
  /** Whether the points count for the team (starters, auto-subs on, the
   *  bench under Bench Boost). */
  counts: boolean;
  /** What the player adds to the team score: raw × multiplier, or 0. */
  counted: number;
  fixtures: BreakdownFixture[];
  /** True once the player has a minute or a point to show. */
  played: boolean;
  notes: string[];
};

export type BreakdownInput = {
  row: Pick<
    MyTeamRow,
    'name' | 'team' | 'position' | 'gwStats' | 'gwPoints' | 'isStarter' | 'autoSub'
  >;
  isCaptain: boolean;
  isViceCaptain: boolean;
  /** FPL chip id active this gameweek, e.g. `'3xc'`. */
  activeChip?: string | null;
  /** This gameweek's fixtures; empty when unknown. */
  fixtures: readonly Fixture[];
  now: number;
};

const TRIPLE_CAPTAIN_CHIP = '3xc';
const BENCH_BOOST_CHIP = 'bboost';
const CAPTAIN_MULTIPLIER = 2;
const TRIPLE_CAPTAIN_MULTIPLIER = 3;

type StatMeta = {
  kind: BreakdownLineKind;
  /** Singular, plural. */
  label: [string, string];
  detail?: (value: number, points: number, position: string) => string | null;
};

/** "2 × 5" for a repeated stat; nothing for a single one. */
const each = (value: number, points: number) =>
  value > 1 && points % value === 0 ? `${value} × ${points / value}` : null;

const STAT_META: Record<string, StatMeta> = {
  // The minutes themselves show in the line's icon.
  minutes: { kind: 'minutes', label: ['Minutes played', 'Minutes played'] },
  goals_scored: { kind: 'goal', label: ['Goal', 'Goals'], detail: each },
  assists: { kind: 'assist', label: ['Assist', 'Assists'], detail: each },
  clean_sheets: { kind: 'cleanSheet', label: ['Clean sheet', 'Clean sheets'] },
  goals_conceded: {
    kind: 'goalsConceded',
    label: ['Goals conceded', 'Goals conceded'],
    detail: (value) => `${value} conceded`,
  },
  own_goals: { kind: 'ownGoal', label: ['Own goal', 'Own goals'], detail: each },
  penalties_saved: {
    kind: 'penaltySave',
    label: ['Penalty save', 'Penalty saves'],
    detail: each,
  },
  penalties_missed: {
    kind: 'penaltyMiss',
    label: ['Penalty miss', 'Penalty misses'],
    detail: each,
  },
  yellow_cards: { kind: 'yellowCard', label: ['Yellow card', 'Yellow cards'] },
  red_cards: { kind: 'redCard', label: ['Red card', 'Red cards'] },
  saves: {
    kind: 'saves',
    label: ['Saves', 'Saves'],
    detail: (value) => `${value} saves`,
  },
  bonus: { kind: 'bonus', label: ['Bonus', 'Bonus'], detail: () => 'Confirmed' },
  defensive_contribution: {
    kind: 'defensiveContribution',
    label: ['Defensive contribution', 'Defensive contribution'],
    // Defenders count clearances, blocks, interceptions and tackles;
    // everyone else adds recoveries.
    detail: (value, _points, position) =>
      `${value} ${position === 'DEF' ? 'CBIT' : 'CBIRT'}`,
  },
};

/** FPL's id made readable, for a stat this app doesn't know yet. */
const humanize = (identifier: string) => {
  const words = identifier.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** One explain stat as a line; null for one that scored nothing and
 *  happened nothing (FPL lists minutes even at 0). */
export function explainLine(stat: ExplainStat, position: string): BreakdownLine | null {
  if (stat.points === 0 && stat.value === 0) return null;
  const meta = STAT_META[stat.identifier];
  if (meta == null) {
    return {
      kind: 'other',
      label: humanize(stat.identifier),
      detail: null,
      points: stat.points,
      count: stat.value,
    };
  }
  return {
    kind: meta.kind,
    label: meta.label[stat.value === 1 ? 0 : 1],
    detail: meta.detail?.(stat.value, stat.points, position) ?? null,
    points: stat.points,
    count: stat.value,
  };
}

// ---- Rebuilding lines from counts, for responses without explain ----------

const GOAL_POINTS: Record<string, number> = { GKP: 10, DEF: 6, MID: 5, FWD: 4 };
const CLEAN_SHEET_POINTS: Record<string, number> = { GKP: 4, DEF: 4, MID: 1, FWD: 0 };
const CONCEDE_PENALISED: readonly string[] = ['GKP', 'DEF'];
const FULL_APPEARANCE_MINUTES = 60;
const GOALS_CONCEDED_PER_POINT = 2;
const SAVES_PER_POINT = 3;
const ASSIST_POINTS = 3;
const PENALTY_SAVE_POINTS = 5;
const PENALTY_MISS_POINTS = -2;
const OWN_GOAL_POINTS = -2;
const YELLOW_CARD_POINTS = -1;
const RED_CARD_POINTS = -3;

/** FPL's explain stats reconstructed from a player's counts and this
 *  season's scoring rules. */
export function statsFromCounts(
  stats: GameweekLiveElement,
  position: string,
): ExplainStat[] {
  const { minutes } = stats;
  const appearance = minutes >= FULL_APPEARANCE_MINUTES ? 2 : minutes > 0 ? 1 : 0;
  const s = (identifier: string, value: number, points: number): ExplainStat => ({
    identifier,
    value,
    points,
  });
  return [
    s('minutes', minutes, appearance),
    s(
      'goals_scored',
      stats.goals_scored,
      stats.goals_scored * (GOAL_POINTS[position] ?? 0),
    ),
    s('assists', stats.assists, stats.assists * ASSIST_POINTS),
    s(
      'clean_sheets',
      stats.clean_sheets,
      stats.clean_sheets * (CLEAN_SHEET_POINTS[position] ?? 0),
    ),
    s(
      'goals_conceded',
      CONCEDE_PENALISED.includes(position) ? stats.goals_conceded : 0,
      CONCEDE_PENALISED.includes(position)
        ? -Math.floor(stats.goals_conceded / GOALS_CONCEDED_PER_POINT)
        : 0,
    ),
    s('saves', stats.saves, Math.floor(stats.saves / SAVES_PER_POINT)),
    s(
      'penalties_saved',
      stats.penalties_saved,
      stats.penalties_saved * PENALTY_SAVE_POINTS,
    ),
    s(
      'penalties_missed',
      stats.penalties_missed,
      stats.penalties_missed * PENALTY_MISS_POINTS,
    ),
    s('own_goals', stats.own_goals, stats.own_goals * OWN_GOAL_POINTS),
    s('yellow_cards', stats.yellow_cards, stats.yellow_cards * YELLOW_CARD_POINTS),
    s('red_cards', stats.red_cards, stats.red_cards * RED_CARD_POINTS),
    s(
      'defensive_contribution',
      stats.defensive_contribution_points > 0 ? 1 : 0,
      stats.defensive_contribution_points,
    ),
    s('bonus', stats.bonus, stats.bonus),
  ].filter((stat) => stat.points !== 0 || (stat.identifier === 'minutes' && minutes > 0));
}

// ---- The breakdown --------------------------------------------------------

/** "MCI 2–1 HUL" once a score exists, "MCI v HUL" before. */
export function fixtureLabel(fixture: Fixture): string {
  const home = fixture.home.short_name ?? '?';
  const away = fixture.away.short_name ?? '?';
  const { score: h } = fixture.home;
  const { score: a } = fixture.away;
  return h != null && a != null ? `${home} ${h}–${a} ${away}` : `${home} v ${away}`;
}

const sum = (lines: readonly BreakdownLine[]) =>
  lines.reduce((total, line) => total + line.points, 0);

export function pointsBreakdown(input: BreakdownInput): PointsBreakdown {
  const { row, isCaptain, isViceCaptain, activeChip, now } = input;
  const stats = row.gwStats;
  const provisional = stats?.provisional_bonus ?? 0;
  const raw = stats == null ? 0 : stats.total_points + provisional;

  // The club's fixtures this gameweek, in kickoff order.
  const clubFixtures = input.fixtures
    .filter((f) => f.home.short_name === row.team || f.away.short_name === row.team)
    .sort((a, b) => (a.kickoff_time ?? '').localeCompare(b.kickoff_time ?? ''));

  const explain = stats?.explain ?? [];
  const sections: BreakdownFixture[] = clubFixtures.map((fixture) => {
    const entry = explain.find((e) => e.fixture === fixture.id);
    const lines = (entry?.stats ?? [])
      .map((stat) => explainLine(stat, row.position))
      .filter((line): line is BreakdownLine => line != null);
    return {
      fixtureId: fixture.id,
      label: fixtureLabel(fixture),
      status: fixtureStatus(fixture, now),
      kickoff: fixture.kickoff_time,
      lines,
      subtotal: sum(lines),
    };
  });
  // Explain for a fixture not in the list (the list is for another
  // gameweek, or missing): still shown, unlabelled.
  for (const entry of explain) {
    if (sections.some((section) => section.fixtureId === entry.fixture)) continue;
    const lines = entry.stats
      .map((stat) => explainLine(stat, row.position))
      .filter((line): line is BreakdownLine => line != null);
    sections.push({
      fixtureId: entry.fixture,
      label: null,
      status: null,
      kickoff: null,
      lines,
      subtotal: sum(lines),
    });
  }
  // No explain at all: rebuild from the counts into the first played
  // section, or one of its own.
  if (stats != null && explain.length === 0 && stats.minutes > 0) {
    const lines = statsFromCounts(stats, row.position)
      .map((stat) => explainLine(stat, row.position))
      .filter((line): line is BreakdownLine => line != null);
    const target = sections.find((section) => section.status !== 'upcoming');
    if (target) {
      target.lines = lines;
      target.subtotal = sum(lines);
    } else {
      sections.unshift({
        fixtureId: null,
        label: null,
        status: null,
        kickoff: null,
        lines,
        subtotal: sum(lines),
      });
    }
  }

  // Lines go to the last section that has any, else the first.
  const lastPlayed = () =>
    [...sections].reverse().find((section) => section.lines.length > 0) ??
    sections[0] ??
    null;
  const addLine = (line: BreakdownLine) => {
    let target = lastPlayed();
    if (target == null) {
      target = {
        fixtureId: null,
        label: null,
        status: null,
        kickoff: null,
        lines: [],
        subtotal: 0,
      };
      sections.push(target);
    }
    target.lines.push(line);
    target.subtotal += line.points;
  };

  if (stats != null) {
    const itemised = sections.reduce((total, section) => total + section.subtotal, 0);
    const gap = stats.total_points - itemised;
    if (gap !== 0) {
      addLine({
        kind: 'other',
        label: 'Not itemised yet',
        detail: "FPL's breakdown is catching up",
        points: gap,
        count: 1,
      });
    }
  }
  if (provisional > 0) {
    addLine({
      kind: 'provisionalBonus',
      label: 'Bonus',
      detail: 'Provisional',
      points: provisional,
      count: provisional,
    });
  }

  const role: BreakdownRole = isCaptain
    ? 'captain'
    : isViceCaptain
      ? 'viceCaptain'
      : row.isStarter
        ? 'starter'
        : 'bench';
  const benchBoost = activeChip === BENCH_BOOST_CHIP;
  const counts =
    row.autoSub === 'in' || (row.autoSub !== 'out' && (row.isStarter || benchBoost));
  // FPL's own multiplier shows in the points a starter is credited with:
  // it moves the armband to the vice when the captain doesn't play.
  const shownMultiplier =
    counts && raw > 0 && row.gwPoints != null ? Math.round(row.gwPoints / raw) : null;
  const multiplier =
    shownMultiplier ??
    (isCaptain
      ? activeChip === TRIPLE_CAPTAIN_CHIP
        ? TRIPLE_CAPTAIN_MULTIPLIER
        : CAPTAIN_MULTIPLIER
      : 1);
  const played = stats != null && (stats.minutes > 0 || raw !== 0);

  const notes: string[] = [];
  if (provisional > 0) {
    notes.push(
      `Includes ${provisional} provisional bonus from the live Bonus Points System. It can change until FPL confirms it, about an hour after full time.`,
    );
  }
  if (row.autoSub === 'out') {
    notes.push(
      `${row.name} didn't play, so FPL auto-subbed them off. These points don't count.`,
    );
  } else if (row.autoSub === 'in') {
    notes.push(`FPL auto-subbed ${row.name} on from your bench, so these points count.`);
  } else if (!row.isStarter) {
    notes.push(
      benchBoost
        ? 'Bench Boost is on, so bench points count this gameweek.'
        : `On your bench, so these points only count if FPL auto-subs ${row.name} on for a starter who doesn't play.`,
    );
  }
  if (role === 'viceCaptain' && multiplier === 1) {
    notes.push("Vice-captain: scores double if your captain doesn't play.");
  }
  if (clubFixtures.length > 1) {
    notes.push('Double gameweek: points from both matches add up.');
  }

  return {
    raw,
    provisional,
    role,
    multiplier,
    counts,
    counted: counts ? raw * multiplier : 0,
    fixtures: sections,
    played,
    notes,
  };
}

export type CompositionGroup =
  | 'minutes'
  | 'attack'
  | 'defence'
  | 'bonus'
  | 'provisionalBonus'
  | 'captain'
  | 'other';

const GROUP_BY_KIND: Record<BreakdownLineKind, CompositionGroup> = {
  minutes: 'minutes',
  goal: 'attack',
  assist: 'attack',
  cleanSheet: 'defence',
  defensiveContribution: 'defence',
  saves: 'defence',
  penaltySave: 'defence',
  goalsConceded: 'other',
  penaltyMiss: 'other',
  ownGoal: 'other',
  yellowCard: 'other',
  redCard: 'other',
  bonus: 'bonus',
  provisionalBonus: 'provisionalBonus',
  other: 'other',
};

/** The thin bar under the sheet's total: the positive points by group,
 *  in a fixed order, with the captain's extra last. Deductions aren't
 *  drawn; they show as coral lines below. */
export function compositionSegments(
  breakdown: PointsBreakdown,
): { group: CompositionGroup; points: number }[] {
  const totals = new Map<CompositionGroup, number>();
  for (const section of breakdown.fixtures) {
    for (const line of section.lines) {
      if (line.points <= 0) continue;
      const group = GROUP_BY_KIND[line.kind];
      totals.set(group, (totals.get(group) ?? 0) + line.points);
    }
  }
  if (breakdown.counts && breakdown.multiplier > 1 && breakdown.raw > 0) {
    totals.set('captain', breakdown.raw * (breakdown.multiplier - 1));
  }
  const order: CompositionGroup[] = [
    'minutes',
    'attack',
    'defence',
    'bonus',
    'provisionalBonus',
    'other',
    'captain',
  ];
  return order
    .filter((group) => (totals.get(group) ?? 0) > 0)
    .map((group) => ({ group, points: totals.get(group) ?? 0 }));
}
