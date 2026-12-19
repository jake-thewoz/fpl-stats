import { StyleSheet } from 'react-native';
import { HERO_SECONDARY_OPACITY } from '../../components/HeroCard';
import { effects, fontRole, fontSize, radius, spacing, type Colors } from '../../theme';

// Tiles share a row's width up to a cap, so a five-man midfield still
// fits a 360px phone while a two-man front line doesn't sprawl.
const TILE_MAX_WIDTH = 88;
const SHIRT_SLOT_SIZE = 40;
// Small uppercase labels need a little tracking to stay legible.
const CAPS_LETTER_SPACING = 0.6;
// Captain / vice disc on the pitch shirt; a one-off size below the type scale.
const ARMBAND_SIZE = 16;
const ARMBAND_RING_WIDTH = 1.5;
const ARMBAND_FONT_SIZE = 9;
// Bonus pips under a tile: three fit beside the event icons.
const PIP_SIZE = 6;
const PIP_STROKE = 1.5;
// Halo behind a shirt that returned; wider than the 30px shirt so it
// shows round the edges.
const GLOW_SIZE = 36;
const GLOW_OPACITY = 0.4;
const GLOW_SHADOW_RADIUS = 8;
// Tile sitting out after an auto-sub: present but clearly not counting.
const SUBBED_OFF_OPACITY = 0.55;
// Keeps the pitch from stretching into a letterbox on wide web layouts.
const PITCH_MAX_WIDTH = 520;

/**
 * Shared makeStyles for every component in the MyTeam folder.
 * Co-located rather than split per-component because cross-references
 * between header, control bar, and the pinned-name column are dense.
 */
export const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },

    hero: {
      marginHorizontal: spacing.lg,
      marginTop: spacing.md,
      paddingHorizontal: spacing.lg2,
      paddingVertical: spacing.lg,
      borderRadius: radius.lg,
      gap: spacing.sm,
    },
    heroTopLine: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    heroTeamName: {
      flexShrink: 1,
      fontSize: fontSize.base,
      fontWeight: '700',
      color: colors.onHero,
    },
    heroChip: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.hairline,
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: colors.good,
      color: colors.onGood,
      fontSize: fontSize.xs,
      fontWeight: '700',
      letterSpacing: CAPS_LETTER_SPACING,
      textTransform: 'uppercase',
    },
    heroScoreLine: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      gap: spacing.lg,
    },
    heroScore: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
    heroScoreValue: {
      ...fontRole.numeric,
      fontWeight: '800',
      fontSize: fontSize.heroScore,
      lineHeight: fontSize.heroScore,
      color: colors.onHero,
    },
    heroScoreCaption: { paddingBottom: spacing.xs },
    // Amber reads on the grape hero and ties to the gold bonus pips.
    heroProvisional: {
      fontSize: fontSize.xs,
      fontWeight: '600',
      color: colors.warning,
    },
    heroRankPill: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: spacing.hairline,
      marginTop: spacing.hairline,
      paddingHorizontal: spacing.xs,
      borderRadius: radius.md,
    },
    heroRankPillUp: { backgroundColor: colors.good },
    heroRankPillDown: { backgroundColor: colors.bad },
    heroRankPillText: { ...fontRole.numeric, fontSize: fontSize.xs, fontWeight: '700' },
    heroScoreUnit: {
      fontSize: fontSize.sm,
      fontWeight: '600',
      color: colors.onHero,
      opacity: HERO_SECONDARY_OPACITY,
    },
    heroStats: { flexDirection: 'row', gap: spacing.lg },
    heroStatLabel: {
      fontSize: fontSize.xs,
      fontWeight: '600',
      letterSpacing: CAPS_LETTER_SPACING,
      textTransform: 'uppercase',
      color: colors.onHero,
      opacity: HERO_SECONDARY_OPACITY,
    },
    heroStatValue: {
      ...fontRole.numeric,
      fontWeight: '800',
      fontSize: fontSize.lg,
      color: colors.onHero,
    },

    notice: {
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.lg,
      backgroundColor: colors.background,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    noticeText: { color: colors.textMuted, fontSize: fontSize.sm2 },

    freeHitBanner: {
      marginHorizontal: spacing.lg,
      marginTop: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderRadius: radius.base,
      backgroundColor: colors.warning,
    },
    freeHitBannerText: {
      fontSize: fontSize.sm,
      color: colors.onWarning,
      lineHeight: 16,
    },

    controlBar: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    pressed: effects.pressedSubtle,

    // Used by MyTeamNameCell — the pinned-name column rendered by
    // PlayerListTable.
    // Same accent-coloured pill for both captain (C) and vice (V) — only
    // the letter differentiates. Matches FPL's own visual treatment.
    playerBadge: {
      fontSize: fontSize.xs,
      color: colors.onAccent,
      backgroundColor: colors.accent,
      // 5px / 1px are tight pill insets to keep the C/V badge compact;
      // below the named scale.
      paddingHorizontal: 5,
      paddingVertical: 1,
      // 4px is a tight badge corner; below the named radius scale.
      borderRadius: 4,
      overflow: 'hidden',
      fontWeight: '700',
    },

    pitchScrollBody: {
      padding: spacing.lg,
      gap: spacing.lg,
      width: '100%',
      maxWidth: PITCH_MAX_WIDTH,
      alignSelf: 'center',
    },
    // PitchMarkings paints the grass once measured; the base colour
    // covers the first frame.
    pitch: {
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: colors.pitch,
    },
    formationLabel: {
      position: 'absolute',
      top: spacing.sm,
      left: spacing.md,
      zIndex: 1,
      fontSize: fontSize.xs,
      fontWeight: '700',
      color: colors.pitchLine,
    },
    pitchBand: {
      flexDirection: 'row',
      justifyContent: 'space-evenly',
      gap: spacing.xs,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.lg,
    },
    bench: {
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      paddingVertical: spacing.md,
    },
    benchLabel: {
      fontSize: fontSize.xs,
      fontWeight: '700',
      color: colors.textMuted,
      textTransform: 'uppercase',
      marginLeft: spacing.md,
      marginBottom: spacing.xs,
    },
    benchRow: {
      flexDirection: 'row',
      justifyContent: 'space-evenly',
      gap: spacing.xs,
      paddingHorizontal: spacing.xs,
    },
    tile: { flex: 1, maxWidth: TILE_MAX_WIDTH, alignItems: 'center' },
    // Wider than the shirt so the armband and change marker sit on its
    // shoulders rather than covering the crest area.
    shirt: {
      width: SHIRT_SLOT_SIZE,
      height: SHIRT_SLOT_SIZE,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Captain / vice: a gold armband disc on the shirt's shoulder, ringed
    // in whatever it sits on so it reads as a separate badge.
    armband: {
      position: 'absolute',
      top: 0,
      right: 0,
      width: ARMBAND_SIZE,
      height: ARMBAND_SIZE,
      borderRadius: ARMBAND_SIZE / 2,
      borderWidth: ARMBAND_RING_WIDTH,
      overflow: 'hidden',
      backgroundColor: colors.warning,
      color: colors.onWarning,
      fontSize: ARMBAND_FONT_SIZE,
      lineHeight: ARMBAND_SIZE - ARMBAND_RING_WIDTH * 2,
      fontWeight: '800',
      textAlign: 'center',
    },
    armbandOnPitch: { borderColor: colors.pitchStripe },
    armbandOnBench: { borderColor: colors.surface },
    // Mirrors playerBadge's compact pill, pinned to the opposite corner
    // from the armband.
    changeMarker: {
      position: 'absolute',
      top: spacing.hairline,
      left: spacing.hairline,
      fontSize: fontSize.xs,
      fontWeight: '700',
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 4,
      overflow: 'hidden',
    },
    changeMarkerIn: { backgroundColor: colors.good, color: colors.onGood },
    changeMarkerOut: { backgroundColor: colors.bad, color: colors.onBad },
    // An FPL auto-sub: the same marker, low on the shirt so it doesn't
    // clash with the Dream Team star.
    autoSubMarker: { top: undefined, bottom: 0 },
    tileSubbedOff: { opacity: SUBBED_OFF_OPACITY },
    // Returned (5+ pts): a mint halo behind the shirt. The shadow adds a
    // soft edge where the platform draws coloured shadows (iOS, web).
    tileGlow: {
      position: 'absolute',
      width: GLOW_SIZE,
      height: GLOW_SIZE,
      borderRadius: GLOW_SIZE / 2,
      backgroundColor: colors.good,
      opacity: GLOW_OPACITY,
      shadowColor: colors.good,
      shadowOpacity: 1,
      shadowRadius: GLOW_SHADOW_RADIUS,
      shadowOffset: { width: 0, height: 0 },
    },
    // Top scorer's crown, centred above the shirt.
    tileCrown: { position: 'absolute', top: -spacing.md, alignSelf: 'center' },
    // Dream Team star, on the shoulder opposite the armband.
    tileStar: { position: 'absolute', top: 0, left: 0 },
    tileEvents: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.hairline,
      marginTop: spacing.hairline,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.hairline,
      borderRadius: radius.md,
      backgroundColor: colors.pitchTile,
    },
    tilePips: {
      flexDirection: 'row',
      gap: spacing.hairline,
      marginLeft: spacing.hairline,
    },
    tilePip: { width: PIP_SIZE, height: PIP_SIZE, borderRadius: PIP_SIZE / 2 },
    tilePipConfirmed: { backgroundColor: colors.warning },
    tilePipProvisional: { borderWidth: PIP_STROKE, borderColor: colors.warning },

    lineupControls: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      gap: spacing.sm,
    },
    budgetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    lineupControlsRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: spacing.md,
    },
    lineupSummary: {
      fontSize: fontSize.sm2,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    lineupSummaryNote: { fontSize: fontSize.sm, color: colors.textMuted },

    tileName: {
      alignSelf: 'stretch',
      marginTop: spacing.hairline,
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.hairline,
      borderTopLeftRadius: radius.sm,
      borderTopRightRadius: radius.sm,
      overflow: 'hidden',
      textAlign: 'center',
      fontSize: fontSize.sm,
      fontWeight: '700',
    },
    // Glass plate: translucent over the stripes, with a hairline edge.
    tileNameOnPitch: {
      backgroundColor: colors.pitchTile,
      color: colors.onHero,
      borderWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: 0,
      borderColor: colors.pitchTileEdge,
    },
    tileNameOnBench: { backgroundColor: colors.surfaceRaised, color: colors.textPrimary },
    // Background and text come from the heat scale when the stat has one.
    tileStat: {
      ...fontRole.numeric,
      alignSelf: 'stretch',
      paddingHorizontal: spacing.xs,
      paddingVertical: spacing.hairline,
      backgroundColor: colors.surfaceRaised,
      borderBottomLeftRadius: radius.sm,
      borderBottomRightRadius: radius.sm,
      overflow: 'hidden',
      textAlign: 'center',
      fontSize: fontSize.sm,
      fontWeight: '800',
      color: colors.textPrimary,
    },

    emptyContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xxxl,
      backgroundColor: colors.background,
    },
    emptyTitle: {
      fontSize: fontSize.xl,
      fontWeight: '600',
      color: colors.textPrimary,
      marginBottom: spacing.md,
    },
    emptyBody: {
      padding: spacing.xl,
      color: colors.textMuted,
      textAlign: 'center',
      lineHeight: 20,
    },
    primaryBtn: {
      marginTop: spacing.xl,
      paddingHorizontal: spacing.xl2,
      paddingVertical: spacing.base,
      backgroundColor: colors.accent,
      borderRadius: radius.sm,
    },
    primaryBtnText: { color: colors.onAccent, fontWeight: '600' },
  });
