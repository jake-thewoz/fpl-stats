import type { ClubMatch, LeagueTableClub } from '../api/leagueTable';
import type { Colors } from '../theme/colors';
import { mixHex } from '../theme/heat';

/** The Form view opens on the last this-many games. Over the 2023-24 to
 *  2025-26 seasons, six games said more about a club's next few than four. */
export const DEFAULT_FORM_WINDOW = 6;
/** Clubs given an arrow, and listed, when none is selected. */
export const BIGGEST_GAP_COUNT = 6;

export type GoalRates = { scored: number; conceded: number };

export type ClubForm = {
  /** Three-letter code, e.g. 'ARS'. */
  code: string;
  /** Goals per game over the window. */
  actual: GoalRates;
  /** xG per game over the same games, or null when no xG is known. */
  expected: GoalRates | null;
  /** The window's games, newest first. */
  matches: readonly ClubMatch[];
};

/** How far a club's goals sit from its xG, in goals per game. Both
 *  directions are positive when results beat the chances. */
export type ExpectedGap = {
  /** Scored more than xG. */
  attack: number;
  /** Conceded fewer than xG. */
  defence: number;
  /** Straight-line distance between the two points on the chart. */
  size: number;
};

function hasExpected(match: ClubMatch): boolean {
  return match.xg != null && match.xg_conceded != null;
}

/** The games form is worked out from. A match without xG yet waits for the
 *  overnight ingest, so goals and xG always cover the same games. If no
 *  match has xG at all, every game counts and the chart shows goals only. */
function formMatches(clubs: readonly LeagueTableClub[]): Map<string, ClubMatch[]> {
  const xgKnown = clubs.some((club) => club.matches?.some(hasExpected));
  return new Map(
    clubs.map((club) => {
      const matches = club.matches ?? [];
      return [club.short_name, xgKnown ? matches.filter(hasExpected) : matches];
    }),
  );
}

/** True when a settled match is left out of form until its xG arrives. */
export function isAwaitingXg(clubs: readonly LeagueTableClub[]): boolean {
  const counted = formMatches(clubs);
  return clubs.some(
    (club) => (club.matches?.length ?? 0) > (counted.get(club.short_name)?.length ?? 0),
  );
}

/** The longest window every club can fill. Zero before every club has a
 *  game that counts. */
export function longestFormWindow(clubs: readonly LeagueTableClub[]): number {
  if (clubs.length === 0) return 0;
  return Math.min(...[...formMatches(clubs).values()].map((matches) => matches.length));
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Each club's form over its last `window` games. Clubs without a game in
 *  the window are left out. */
export function clubForms(clubs: readonly LeagueTableClub[], window: number): ClubForm[] {
  if (window < 1) return [];
  return [...formMatches(clubs)].flatMap(([code, counted]) => {
    const matches = counted.slice(-window).reverse();
    if (matches.length === 0) return [];
    return [
      {
        code,
        actual: {
          scored: mean(matches.map((match) => match.scored)),
          conceded: mean(matches.map((match) => match.conceded)),
        },
        expected: matches.every(hasExpected)
          ? {
              scored: mean(matches.map((match) => match.xg ?? 0)),
              conceded: mean(matches.map((match) => match.xg_conceded ?? 0)),
            }
          : null,
        matches,
      },
    ];
  });
}

/** The mean club's goals per game, where the chart's average lines sit. */
export function leagueAverage(forms: readonly ClubForm[]): GoalRates {
  if (forms.length === 0) return { scored: 0, conceded: 0 };
  return {
    scored: mean(forms.map((form) => form.actual.scored)),
    conceded: mean(forms.map((form) => form.actual.conceded)),
  };
}

export function expectedGap(form: ClubForm): ExpectedGap | null {
  if (form.expected == null) return null;
  const attack = form.actual.scored - form.expected.scored;
  const defence = form.expected.conceded - form.actual.conceded;
  return { attack, defence, size: Math.hypot(attack, defence) };
}

/** The clubs whose goals sit furthest from their xG, furthest first. */
export function biggestGaps(
  forms: readonly ClubForm[],
  count = BIGGEST_GAP_COUNT,
): ClubForm[] {
  const size = (form: ClubForm) => expectedGap(form)?.size ?? 0;
  return forms
    .filter((form) => size(form) > 0)
    .sort((a, b) => size(b) - size(a))
    .slice(0, count);
}

/** The chart's axes run from 0 to this many goals per game: at least
 *  `minimum`, and always past the largest rate, actual or expected, to the
 *  next `step`, so no club or arrow sits on the chart's edge. */
export function formAxisMax(
  forms: readonly ClubForm[],
  minimum: number,
  step: number,
): number {
  const largest = Math.max(
    0,
    ...forms.flatMap(({ actual, expected }) => [
      actual.scored,
      actual.conceded,
      expected?.scored ?? 0,
      expected?.conceded ?? 0,
    ]),
  );
  return Math.max(minimum, (Math.floor(largest / step) + 1) * step);
}

/** Which way the arrow from xG to goals points on screen, in radians
 *  clockwise from right, as a rotation wants it. */
export function gapAngle(gap: ExpectedGap): number {
  return Math.atan2(-gap.defence, gap.attack);
}

/** The corners' hues clockwise from the top right, a quarter turn apart. */
const CORNERS_CLOCKWISE = ['inForm', 'endToEnd', 'struggling', 'solid'] as const;
const QUARTER_TURN = Math.PI / 2;
const TOP_RIGHT_ANGLE = -Math.PI / 4;
/** A gap this many goals per game wide, or wider, gets the full hue. */
export const FULL_COLOR_GAP = 0.8;
/** The smallest gaps keep this much hue, so their direction still shows. */
const FAINTEST_HUE = 0.25;

/** The colour of the corner the arrow points towards, blended between
 *  corners, and fading to grey as the gap shrinks. */
export function gapColor(gap: ExpectedGap, colors: Colors): string {
  const cornerCount = CORNERS_CLOCKWISE.length;
  const turns = (gapAngle(gap) - TOP_RIGHT_ANGLE) / QUARTER_TURN;
  const position = (turns + cornerCount) % cornerCount;
  const corner = Math.floor(position);
  const hue = mixHex(
    colors.formArrow[CORNERS_CLOCKWISE[corner]],
    colors.formArrow[CORNERS_CLOCKWISE[(corner + 1) % cornerCount]],
    position - corner,
  );
  const strength =
    FAINTEST_HUE + (1 - FAINTEST_HUE) * Math.min(gap.size / FULL_COLOR_GAP, 1);
  return mixHex(colors.formArrow.neutral, hue, strength);
}

export function formatRate(rate: number): string {
  return rate.toFixed(1);
}

const NO_DIFFERENCE = formatRate(0);

function describeDifference(difference: number, above: string, below: string): string {
  const amount = formatRate(Math.abs(difference));
  if (amount === NO_DIFFERENCE) return 'about the same';
  return `${amount} ${difference > 0 ? above : below}`;
}

/** "Scoring 0.6 more and conceding 0.8 fewer than xG says". */
export function describeGap(gap: ExpectedGap): string {
  const isLevel = [gap.attack, gap.defence].every(
    (difference) => formatRate(Math.abs(difference)) === NO_DIFFERENCE,
  );
  if (isLevel) return 'Right in line with their xG';
  const attack = describeDifference(gap.attack, 'more', 'fewer');
  const defence = describeDifference(gap.defence, 'fewer', 'more');
  return `Scoring ${attack} and conceding ${defence} than xG says`;
}
