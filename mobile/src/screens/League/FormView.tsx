import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Text } from '../../components/Text';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../../components/ClubShirt';
import type { LeagueTableClub } from '../../api/leagueTable';
import {
  DEFAULT_FORM_WINDOW,
  biggestGaps,
  clubForms,
  expectedGap,
  formAxisMax,
  isAwaitingXg,
  leagueAverage,
  longestFormWindow,
  type ClubForm,
} from '../../league/form';
import { indexUpcomingFixtures } from '../../fixtures/upcoming';
import { fixturesUpcomingQuery } from '../../query/queries';
import {
  effects,
  fontRole,
  fontSize,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../../theme';
import { FormChart, TICK_STEP, XG_DOT_BORDER, XG_DOT_SIZE } from './FormChart';
import { FormClubCard } from './FormClubCard';
import { GapArrow } from './GapArrow';
import { FORM_QUADRANTS, type FormQuadrantKey } from './formQuadrants';

// The axes always reach this many goals per game, so a quiet window
// doesn't zoom in until every club looks extreme.
const AXIS_MINIMUM = 2.5;
const STEPPER_BUTTON_SIZE = 40;
const SWATCH_SIZE = 10;

type Props = { clubs: readonly LeagueTableClub[] };

/** Attack-vs-defence form over any window of recent games (#274), with an
 *  arrow from each highlighted club's xG to its actual goals. */
export function FormView({ clubs }: Props) {
  const styles = useThemedStyles(makeStyles);
  const longest = longestFormWindow(clubs);
  const [requestedWindow, setRequestedWindow] = useState(DEFAULT_FORM_WINDOW);
  const [selected, setSelected] = useState<string | null>(null);
  const [openQuadrant, setOpenQuadrant] = useState<FormQuadrantKey | null>(null);
  const window = Math.max(1, Math.min(requestedWindow, longest));

  const forms = useMemo(() => clubForms(clubs, window), [clubs, window]);
  const average = useMemo(() => leagueAverage(forms), [forms]);
  const gaps = useMemo(() => biggestGaps(forms), [forms]);
  const awaitingXg = useMemo(() => isAwaitingXg(clubs), [clubs]);
  const fixturesQuery = useQuery(fixturesUpcomingQuery());
  const upcoming = useMemo(
    () => (fixturesQuery.data ? indexUpcomingFixtures(fixturesQuery.data) : undefined),
    [fixturesQuery.data],
  );
  const axisMax = formAxisMax(forms, AXIS_MINIMUM, TICK_STEP);

  if (longest === 0) {
    return <Text style={styles.empty}>Form shows once every club has played.</Text>;
  }

  const selectedForm = forms.find((form) => form.code === selected) ?? null;
  const toggle = (code: string) =>
    setSelected((current) => (current === code ? null : code));
  const setWindow = (next: number) =>
    setRequestedWindow(Math.max(1, Math.min(next, longest)));
  const openHint = FORM_QUADRANTS.find((quadrant) => quadrant.key === openQuadrant);

  return (
    <View style={styles.container}>
      <View style={styles.stepper}>
        <StepperButton
          label="−"
          accessibilityLabel="Fewer games"
          disabled={window <= 1}
          onPress={() => setWindow(window - 1)}
        />
        <Text style={styles.stepperLabel}>
          Last {window} {window === 1 ? 'game' : 'games'}
        </Text>
        <StepperButton
          label="+"
          accessibilityLabel="More games"
          disabled={window >= longest}
          onPress={() => setWindow(window + 1)}
        />
      </View>

      <FormChart
        forms={forms}
        average={average}
        axisMax={axisMax}
        selected={selectedForm?.code ?? null}
        highlighted={gaps.map((form) => form.code)}
        onSelect={toggle}
      />

      {gaps.length > 0 ? <ArrowKey /> : null}
      {awaitingXg ? (
        <Text style={styles.hint}>The latest games join overnight, with their xG.</Text>
      ) : null}

      <View style={styles.legend}>
        {FORM_QUADRANTS.map((quadrant) => (
          <LegendKey
            key={quadrant.key}
            name={quadrant.name}
            hue={quadrant.hue}
            open={quadrant.key === openQuadrant}
            onPress={() =>
              setOpenQuadrant((current) =>
                current === quadrant.key ? null : quadrant.key,
              )
            }
          />
        ))}
      </View>
      {openHint ? <Text style={styles.hint}>{openHint.hint}</Text> : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.pickerScroll}
        contentContainerStyle={styles.picker}
      >
        <Chip
          label="Biggest gaps"
          active={selectedForm == null}
          onPress={() => setSelected(null)}
        />
        {forms.map((form) => (
          <Chip
            key={form.code}
            label={form.code}
            shirt={form.code}
            active={form.code === selectedForm?.code}
            onPress={() => toggle(form.code)}
          />
        ))}
      </ScrollView>

      <View style={styles.card}>
        {selectedForm ? (
          <FormClubCard form={selectedForm} upcoming={upcoming} />
        ) : (
          <GapsSummary forms={gaps} onSelect={setSelected} />
        )}
      </View>
    </View>
  );
}

function StepperButton({
  label,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.stepperButton,
        disabled && styles.disabled,
        pressed && effects.pressedSubtle,
      ]}
    >
      <Text style={styles.stepperButtonText}>{label}</Text>
    </Pressable>
  );
}

function LegendKey({
  name,
  hue,
  open,
  onPress,
}: {
  name: string;
  hue: (colors: Colors) => string;
  open: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      style={({ pressed }) => [
        styles.legendKey,
        open && styles.legendKeyOpen,
        pressed && effects.pressedSubtle,
      ]}
    >
      <View style={[styles.swatch, { backgroundColor: hue(colors) }]} />
      <Text style={[styles.legendName, open && styles.activeText]}>{name}</Text>
    </Pressable>
  );
}

function Chip({
  label,
  shirt,
  active,
  onPress,
}: {
  label: string;
  shirt?: string;
  active: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.chip,
        active && styles.chipActive,
        pressed && effects.pressedSubtle,
      ]}
    >
      {shirt ? <ClubShirt teamShort={shirt} size={CLUB_SHIRT_SIZE.strip} /> : null}
      <Text style={[styles.chipText, active && styles.activeText]}>{label}</Text>
    </Pressable>
  );
}

/** Reads left to right like an arrow on the chart: xG, then goals. */
function ArrowKey() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.arrowKey}>
      <View style={styles.arrowKeyRow}>
        <View style={styles.xgDot} />
        <Text style={styles.arrowKeyText}>What xG says</Text>
        <Text style={styles.arrowKeyChevrons}>›››</Text>
        <Text style={styles.arrowKeyText}>Shirt: actual goals</Text>
      </View>
      <Text style={styles.arrowKeyText}>Arrow colour: the corner it points towards</Text>
    </View>
  );
}

function GapsSummary({
  forms,
  onSelect,
}: {
  forms: readonly ClubForm[];
  onSelect: (code: string) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  if (forms.length === 0) {
    return <Text style={styles.note}>xG arrives overnight. Showing goals only.</Text>;
  }
  return (
    <View style={styles.gaps}>
      <Text style={styles.gapsLabel}>Biggest gaps between goals and xG</Text>
      <View style={styles.gapRow}>
        {forms.map((form) => {
          const gap = expectedGap(form);
          return (
            <Pressable
              key={form.code}
              onPress={() => onSelect(form.code)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.gapChip, pressed && effects.pressedSubtle]}
            >
              <ClubShirt teamShort={form.code} size={CLUB_SHIRT_SIZE.strip} />
              <Text style={styles.chipText}>{form.code}</Text>
              {gap ? <GapArrow gap={gap} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    container: { gap: spacing.md, paddingTop: spacing.md },
    empty: { color: colors.textMuted, paddingVertical: spacing.xl },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    stepperButton: {
      width: STEPPER_BUTTON_SIZE,
      height: STEPPER_BUTTON_SIZE,
      borderRadius: radius.base,
      backgroundColor: colors.surfaceRaised,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepperButtonText: {
      ...fontRole.numeric,
      fontSize: fontSize.xxl,
      fontWeight: '600',
      color: colors.accentText,
    },
    stepperLabel: {
      flex: 1,
      textAlign: 'center',
      fontSize: fontSize.base,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    disabled: effects.dimDisabled,
    legend: { flexDirection: 'row', flexWrap: 'wrap' },
    legendKey: {
      width: '50%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
    },
    legendKeyOpen: { backgroundColor: colors.accentSoft },
    swatch: { width: SWATCH_SIZE, height: SWATCH_SIZE, borderRadius: radius.sm / 2 },
    legendName: { fontSize: fontSize.sm, fontWeight: '600', color: colors.textPrimary },
    hint: {
      fontSize: fontSize.sm,
      color: colors.textMuted,
      paddingHorizontal: spacing.md,
    },
    pickerScroll: { marginHorizontal: -spacing.xl },
    picker: { gap: spacing.sm, paddingHorizontal: spacing.xl },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.base,
      paddingVertical: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceRaised,
    },
    chipActive: { backgroundColor: colors.accentSoft },
    chipText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.textPrimary },
    activeText: { color: colors.accentText },
    card: {
      padding: spacing.lg,
      borderRadius: radius.base,
      backgroundColor: colors.surface,
    },
    note: { fontSize: fontSize.xs, color: colors.textMuted },
    arrowKey: { gap: spacing.hairline, paddingHorizontal: spacing.md },
    arrowKeyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    arrowKeyText: { fontSize: fontSize.sm, color: colors.textMuted },
    arrowKeyChevrons: {
      ...fontRole.numeric,
      fontSize: fontSize.md,
      fontWeight: '800',
      color: colors.textMuted,
    },
    xgDot: {
      width: XG_DOT_SIZE,
      height: XG_DOT_SIZE,
      borderRadius: XG_DOT_SIZE / 2,
      borderWidth: XG_DOT_BORDER,
      borderColor: colors.textMuted,
    },
    gaps: { gap: spacing.sm },
    gapsLabel: { fontSize: fontSize.sm, color: colors.textMuted },
    gapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    gapChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: colors.background,
    },
  });
