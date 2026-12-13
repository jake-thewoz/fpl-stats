import type { Colors } from '../../theme';

export type FormQuadrantKey = 'solid' | 'inForm' | 'struggling' | 'endToEnd';

export type FormQuadrant = {
  key: FormQuadrantKey;
  name: string;
  hint: string;
  /** Which side of the league average the corner sits on. */
  scoring: 'low' | 'high';
  conceding: 'low' | 'high';
  hue: (colors: Colors) => string;
};

/** The chart's four corners, in reading order (top left, top right,
 *  bottom left, bottom right), which is also the legend's 2×2 order, so
 *  the legend mirrors the chart. */
export const FORM_QUADRANTS: readonly FormQuadrant[] = [
  {
    key: 'solid',
    name: 'Solid',
    hint: 'Tight at the back, but not scoring many.',
    scoring: 'low',
    conceding: 'low',
    hue: (colors) => colors.calm,
  },
  {
    key: 'inForm',
    name: 'In form',
    hint: 'Scoring more and conceding less than average.',
    scoring: 'high',
    conceding: 'low',
    hue: (colors) => colors.good,
  },
  {
    key: 'struggling',
    name: 'Struggling',
    hint: 'Scoring less and conceding more than average.',
    scoring: 'low',
    conceding: 'high',
    hue: (colors) => colors.bad,
  },
  {
    key: 'endToEnd',
    name: 'End-to-end',
    hint: 'Scoring, but leaking goals too.',
    scoring: 'high',
    conceding: 'high',
    hue: (colors) => colors.warning,
  },
];
