import type { LeagueTableClub } from '../api/leagueTable';
import type { Colors } from '../theme/colors';
import { mixHex } from '../theme/heat';

/** The Form view opens on the last this-many games. */
export const DEFAULT_FORM_WINDOW = 4;
/** Risers and fallers listed, and given arrows, in the Movers overview. */
export const MOVERS_PER_SIDE = 3;

export type GoalRates = { scored: number; conceded: number };

export type ClubForm = {
  /** Three-letter code, e.g. 'ARS'. */
  code: string;
  /** Goals per game over the window. */
  now: GoalRates;
  /** Goals per game over the games just before the window, or null when
   *  the window reaches back to the season's first game. */
  before: GoalRates | null;
  /** How many games `before` covers: the window's length, or fewer when
   *  the season isn't long enough for a full earlier window. */
  beforeCount: number;
  /** Change in goal difference per game from `before` to `now`; null
   *  without a `before`. */
  swing: number | null;
};

export function goalDifferenceRate(rates: GoalRates): number {
  return rates.scored - rates.conceded;
}

function ratesOver(scores: readonly (readonly [number, number])[]): GoalRates {
  const scored = scores.reduce((sum, [goals]) => sum + goals, 0);
  const conceded = scores.reduce((sum, [, against]) => sum + against, 0);
  return { scored: scored / scores.length, conceded: conceded / scores.length };
}

/** The longest window every club has played, so no club's window reaches
 *  past its first game. Zero before anyone has played. */
export function longestFormWindow(clubs: readonly LeagueTableClub[]): number {
  if (clubs.length === 0) return 0;
  return Math.min(...clubs.map((club) => club.scores?.length ?? 0));
}

/** Each club's form over its last `window` games, compared with the games
 *  before them. Clubs without a game in the window are left out. */
export function clubForms(clubs: readonly LeagueTableClub[], window: number): ClubForm[] {
  return clubs.flatMap((club) => {
    const scores = club.scores ?? [];
    const recent = scores.slice(-window);
    if (window < 1 || recent.length === 0) return [];
    const earlier = scores.slice(0, scores.length - recent.length).slice(-window);
    const now = ratesOver(recent);
    const before = earlier.length > 0 ? ratesOver(earlier) : null;
    return [
      {
        code: club.short_name,
        now,
        before,
        beforeCount: earlier.length,
        swing: before ? goalDifferenceRate(now) - goalDifferenceRate(before) : null,
      },
    ];
  });
}

/** The mean club's goals per game, where the chart's average lines sit. */
export function leagueAverage(forms: readonly ClubForm[]): GoalRates {
  if (forms.length === 0) return { scored: 0, conceded: 0 };
  return {
    scored: forms.reduce((sum, form) => sum + form.now.scored, 0) / forms.length,
    conceded: forms.reduce((sum, form) => sum + form.now.conceded, 0) / forms.length,
  };
}

export type Movers = { risers: ClubForm[]; fallers: ClubForm[] };

/** The biggest swings each way, biggest first. A club only rises with a
 *  positive swing and only falls with a negative one. */
export function formMovers(
  forms: readonly ClubForm[],
  perSide = MOVERS_PER_SIDE,
): Movers {
  const ranked = forms
    .filter((form) => form.swing != null)
    .sort((a, b) => (b.swing ?? 0) - (a.swing ?? 0));
  return {
    risers: ranked.slice(0, perSide).filter((form) => (form.swing ?? 0) > 0),
    fallers: ranked
      .slice(-perSide)
      .reverse()
      .filter((form) => (form.swing ?? 0) < 0),
  };
}

/** True when a club's comparison covers fewer games than the window, so
 *  the app marks it. */
export function comparedWithFewer(form: ClubForm, window: number): boolean {
  return form.before != null && form.beforeCount < window;
}

/** The chart's axes run from 0 to this many goals per game: at least
 *  `minimum`, and always past the largest rate to the next `step`, so no
 *  club sits on the chart's edge. */
export function formAxisMax(
  forms: readonly ClubForm[],
  minimum: number,
  step: number,
): number {
  const largest = Math.max(
    0,
    ...forms.flatMap((form) => [form.now.scored, form.now.conceded]),
  );
  return Math.max(minimum, (Math.floor(largest / step) + 1) * step);
}

/** A swing this big, either way, gets the full mint or coral. */
export const FULL_COLOR_SWING = 1.5;

/** Muted for no change, shading to mint as goal difference per game
 *  improves and coral as it falls. */
export function swingColor(swing: number | null, colors: Colors): string {
  if (swing == null) return colors.textMuted;
  const fraction = Math.min(Math.abs(swing) / FULL_COLOR_SWING, 1);
  return mixHex(
    colors.textMuted,
    swing >= 0 ? colors.goodText : colors.badText,
    fraction,
  );
}

/** "+1.5", "−0.3" (true minus) or "0.0". */
export function formatRateChange(value: number): string {
  const magnitude = Math.abs(value).toFixed(1);
  if (Number(magnitude) === 0) return '0.0';
  return `${value > 0 ? '+' : '−'}${magnitude}`;
}
