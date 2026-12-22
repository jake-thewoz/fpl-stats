/**
 * Light + dark palettes for the app theme.
 *
 * Both export the same `Colors` shape — a set of *semantic* tokens
 * (`background`, `accent`, `goodText`, etc.) that screens and components
 * consume through `useTheme()` / `useThemedStyles()`. Adding or renaming
 * a token is a contract change: every palette has to define it, and every
 * consumer reads it through the typed shape.
 *
 * The palette is saturated **grape and mint**, with coral for bad numbers.
 * Light and dark get equal weight; dark ("Plum") is lifted and visibly
 * purple rather than near-black, so dark mode feels colourful instead of
 * gloomy. Design reference: https://claude.ai/artifact/FcY2ixeJRnRiHHmaLt6em3
 *
 * Three families of token, and the rule for picking between them:
 *
 * - **Fills** (`accent`, `good`, `bad`, `warning`) are backgrounds, each
 *   paired with an `on*` colour for text sitting on top of them.
 * - **`*Text`** (`accentText`, `goodText`, `badText`) are the same hues
 *   tuned to read as text or icons on `surface` / `background`. Mint and
 *   coral are bright enough to fill a chip in light mode but too light to
 *   read as text on white, so light mode darkens them; dark mode lifts
 *   them slightly for the same reason in reverse.
 * - **Surfaces** (`background` < `surface` < `surfaceRaised`) step up in
 *   lightness in dark mode and down in light mode. `surfaceRaised` is the
 *   resting fill for chips, segmented-control tracks and empty heat cells.
 *
 * Every text pair is at least 4.5:1 (WCAG AA). The tightest are light
 * `goodText` on white (4.53) and white on the dark hero gradient's start
 * (4.71); don't lighten either.
 */

/** Semantic token shape every palette must implement. Adding a token
 *  here is a contract change — palettes need to fill it in. */
export type Colors = {
  background: string;
  surface: string;
  /** Chips, segmented-control tracks, and the empty end of the heat scale. */
  surfaceRaised: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  /** Grape. Interactive accents, selected state, primary buttons. */
  accent: string;
  onAccent: string;
  /** Translucent grape for quiet selection: the selected-tab pill, active
   *  filter chips, the user's own row in a table. Text on it uses
   *  `accentText`. */
  accentSoft: string;
  /** Accent used as text or an icon on a surface. */
  accentText: string;
  /** Mint. A good number: heat fills, the LIVE pill, positive deltas. */
  good: string;
  onGood: string;
  goodText: string;
  /** Coral. A bad number: hard fixtures, negative deltas, destructive
   *  actions, errors. */
  bad: string;
  onBad: string;
  badText: string;
  /** Amber. Cautions that aren't a bad number, e.g. the Free Hit notice. */
  warning: string;
  onWarning: string;
  /** Blue. A fourth chart hue beside mint, coral and amber, for a
   *  category that is neither good nor bad (the Form chart's "solid"
   *  corner). Never a number's colour. */
  calm: string;
  /** The Form chart's xG arrows: one hue per corner of the chart, tuned to
   *  read as a thin line on `surface`, and the grey a small gap fades to. */
  formArrow: Record<'inForm' | 'endToEnd' | 'struggling' | 'solid' | 'neutral', string>;
  /** Hero card gradient, start → end, always carrying white text. A tuple
   *  so it drops straight into `LinearGradient`'s `colors` prop. */
  heroGradient: readonly [string, string];
  onHero: string;
  /** Modal-backdrop scrim. The same value in both palettes — a
   *  dim-the-world overlay reads more confidently than a theme-tinted one. */
  scrim: string;
  /** My Team pitch view: grass, the alternate mowing-stripe band, the
   *  touchline/halfway markings, and the name plate under each shirt. */
  pitch: string;
  pitchStripe: string;
  pitchLine: string;
  /** Glass name plate under a pitch shirt, and the event strip below it:
   *  translucent so the mown stripes show through. */
  pitchTile: string;
  /** Hairline edge that lifts the glass plate off the grass. */
  pitchTileEdge: string;
  /** Edge around club shirts, so white and pale kits stay visible on
   *  light surfaces and dark kits on dark ones. */
  kitOutline: string;
  /** Chip marks (Plan tab): the lit tile behind a mark, top → bottom,
   *  and its edge. */
  chipTile: readonly [string, string];
  chipTileEdge: string;
  /** Line gradients, top → bottom, one app hue per chip: mint bench
   *  boost, sky free hit, grape wildcard. Muted is a chip not open yet. */
  chipInk: Record<'bench' | 'freeHit' | 'wildcard' | 'muted', readonly [string, string]>;
  /** The triple captain's gold armband, top → bottom. Its "3C" uses
   *  `onWarning`. */
  armband: readonly [string, string];
};

const WHITE = '#ffffff';
const MINT = '#3ef0b4';
// The deep end of the light hero gradient, and the brand background.
const GRAPE_DEEP = '#5a1a9e';
const ON_MINT = '#04261a';
const CORAL = '#ff6b81';
const ON_CORAL = '#2b0610';
// Amber is shared between modes like mint and coral: a saturated fill
// with dark text reads in both, so only the text-on-surface variants
// need per-mode tuning.
const AMBER = '#ffc24b';
const ON_AMBER = '#2a1a00';
// Shared between modes like amber: only ever tinted into a surface.
const SKY = '#6fa3ff';
const SCRIM = 'rgba(7, 7, 7, 0.45)';
const ARMBAND: readonly [string, string] = ['#ffe08f', '#f0a12e'];

/** Colours of the app icon, splash, web manifest and share cards: the
 *  mint "C" badge on deep grape. */
export const brandPalette = {
  black: '#070707',
  grape: GRAPE_DEEP,
  mint: MINT,
} as const;

export const lightColors: Colors = {
  background: '#fbf8fd',
  surface: WHITE,
  surfaceRaised: '#f0e8f5',
  border: 'rgba(26, 16, 32, 0.09)',
  textPrimary: '#1a1020',
  textMuted: '#6f5a7c',
  accent: '#7b2cbf',
  onAccent: WHITE,
  accentSoft: 'rgba(123, 44, 191, 0.12)',
  accentText: '#6a1fae',
  good: MINT,
  onGood: ON_MINT,
  goodText: '#08875e',
  bad: CORAL,
  onBad: ON_CORAL,
  badText: '#c92a43',
  warning: AMBER,
  onWarning: ON_AMBER,
  calm: SKY,
  formArrow: {
    inForm: '#08875e',
    endToEnd: '#9a5f00',
    struggling: '#c92a43',
    solid: '#2f62c9',
    neutral: '#8f7d9c',
  },
  heroGradient: ['#8a35dc', GRAPE_DEEP],
  onHero: WHITE,
  scrim: SCRIM,
  pitch: '#2f9a62',
  pitchStripe: '#35a56a',
  pitchLine: 'rgba(255, 255, 255, 0.5)',
  pitchTile: 'rgba(20, 12, 28, 0.72)',
  pitchTileEdge: 'rgba(255, 255, 255, 0.14)',
  kitOutline: 'rgba(26, 16, 32, 0.45)',
  chipTile: [WHITE, '#f1e8f8'],
  chipTileEdge: 'rgba(123, 44, 191, 0.22)',
  // Light mode runs each hue into a deeper shade so lines read on white.
  chipInk: {
    bench: ['#2fd39b', '#08875e'],
    freeHit: [SKY, '#2f62c9'],
    wildcard: ['#a259e6', '#6a1fae'],
    muted: ['#bcaec6', '#8f7d9c'],
  },
  armband: ARMBAND,
};

export const darkColors: Colors = {
  background: '#1a1124',
  surface: '#251832',
  surfaceRaised: '#332342',
  border: 'rgba(255, 255, 255, 0.09)',
  textPrimary: '#f8f3fb',
  textMuted: '#c6b5d1',
  accent: '#c77dff',
  // White on the light grape is under 3:1; near-black grape is crisp.
  onAccent: '#160b20',
  accentSoft: 'rgba(199, 125, 255, 0.20)',
  accentText: '#d9a6ff',
  good: MINT,
  onGood: ON_MINT,
  goodText: MINT,
  bad: CORAL,
  onBad: ON_CORAL,
  badText: '#ff8fa0',
  warning: AMBER,
  onWarning: ON_AMBER,
  calm: SKY,
  formArrow: {
    inForm: MINT,
    endToEnd: '#ffcd3c',
    struggling: '#ff5470',
    solid: '#5a9bff',
    neutral: '#8a7898',
  },
  heroGradient: ['#9a46ec', '#6420b0'],
  onHero: WHITE,
  scrim: SCRIM,
  // Darker grass than light mode so the pitch doesn't glow against the
  // plum page; lines dimmed to match.
  pitch: '#1f6b45',
  pitchStripe: '#237550',
  pitchLine: 'rgba(255, 255, 255, 0.35)',
  pitchTile: 'rgba(16, 9, 24, 0.78)',
  pitchTileEdge: 'rgba(255, 255, 255, 0.14)',
  kitOutline: 'rgba(255, 255, 255, 0.55)',
  chipTile: ['#46305e', '#2b1d3a'],
  chipTileEdge: 'rgba(199, 125, 255, 0.28)',
  // Dark mode starts each line near white and fades into the hue.
  chipInk: {
    bench: ['#effff9', MINT],
    freeHit: ['#f1f6ff', SKY],
    wildcard: ['#fbf6ff', '#c77dff'],
    muted: ['#b9a6c6', '#7d6b88'],
  },
  armband: ARMBAND,
};
