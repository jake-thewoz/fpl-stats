import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Text';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../../components/ClubShirt';
import type { LeagueTableClub } from '../../api/leagueTable';
import {
  DEFAULT_FORM_WINDOW,
  clubForms,
  comparedWithFewer,
  formAxisMax,
  formMovers,
  formatRateChange,
  goalDifferenceRate,
  leagueAverage,
  longestFormWindow,
  swingColor,
  type ClubForm,
} from '../../league/form';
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
import { FormChart, TICK_STEP } from './FormChart';
import { FORM_QUADRANTS, type FormQuadrantKey } from './formQuadrants';

// The axes always reach this many goals per game, so a quiet window
// doesn't zoom in until every club looks extreme.
const AXIS_MINIMUM = 2.5;
const STEPPER_BUTTON_SIZE = 40;
const SWATCH_SIZE = 10;

type Props = { clubs: readonly LeagueTableClub[] };

/** Attack-vs-defence form over any window of recent games (#274). */
export function FormView({ clubs }: Props) {
  const styles = useThemedStyles(makeStyles);
  const longest = longestFormWindow(clubs);
  const [requestedWindow, setRequestedWindow] = useState(DEFAULT_FORM_WINDOW);
  const [selected, setSelected] = useState<string | null>(null);
  const [openQuadrant, setOpenQuadrant] = useState<FormQuadrantKey | null>(null);
  const window = Math.max(1, Math.min(requestedWindow, longest));

  const forms = useMemo(() => clubForms(clubs, window), [clubs, window]);
  const average = useMemo(() => leagueAverage(forms), [forms]);
  const movers = useMemo(() => formMovers(forms), [forms]);
  const axisMax = formAxisMax(forms, AXIS_MINIMUM, TICK_STEP);

  if (longest === 0) {
    return <Text style={styles.empty}>Form shows once every club has played.</Text>;
  }

  const selectedForm = forms.find((form) => form.code === selected) ?? null;
  const moverForms = [...movers.risers, ...movers.fallers];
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
        movers={moverForms.map((form) => form.code)}
        onSelect={toggle}
      />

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
          label="Movers"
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
          <SelectedSummary form={selectedForm} window={window} />
        ) : (
          <MoversSummary
            risers={movers.risers}
            fallers={movers.fallers}
            window={window}
            onSelect={setSelected}
          />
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

function SelectedSummary({ form, window }: { form: ClubForm; window: number }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const fewer = comparedWithFewer(form, window);
  return (
    <View style={styles.selectedRow}>
      <ClubShirt teamShort={form.code} size={CLUB_SHIRT_SIZE.listRow} />
      <View style={styles.selectedText}>
        <Text style={styles.summaryLine}>
          <Text style={styles.code}>{form.code}</Text> · {form.now.scored.toFixed(1)}{' '}
          scored · {form.now.conceded.toFixed(1)} conceded per game
        </Text>
        <Text style={[styles.trend, { color: swingColor(form.swing, colors) }]}>
          {form.before
            ? `Goal difference per game ${formatRateChange(goalDifferenceRate(form.before))} → ${formatRateChange(goalDifferenceRate(form.now))}${fewer ? '*' : ''}`
            : 'No earlier games to compare'}
        </Text>
        {fewer ? (
          <Text style={styles.note}>
            * compared with the {form.beforeCount} games before, not {window}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function MoversSummary({
  risers,
  fallers,
  window,
  onSelect,
}: {
  risers: readonly ClubForm[];
  fallers: readonly ClubForm[];
  window: number;
  onSelect: (code: string) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const shown = [...risers, ...fallers];
  if (shown.length === 0) {
    return <Text style={styles.note}>No earlier games to compare this window with.</Text>;
  }
  const shortest = Math.min(...shown.map((form) => form.beforeCount));
  return (
    <View style={styles.movers}>
      <MoverRow label="Rising" forms={risers} window={window} onSelect={onSelect} />
      <MoverRow label="Falling" forms={fallers} window={window} onSelect={onSelect} />
      {shortest < window ? (
        <Text style={styles.note}>
          * compared with the {shortest} {shortest === 1 ? 'game' : 'games'} before, not{' '}
          {window}
        </Text>
      ) : null}
    </View>
  );
}

function MoverRow({
  label,
  forms,
  window,
  onSelect,
}: {
  label: string;
  forms: readonly ClubForm[];
  window: number;
  onSelect: (code: string) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  if (forms.length === 0) return null;
  return (
    <View style={styles.moverGroup}>
      <Text style={styles.moverLabel}>{label}</Text>
      <View style={styles.moverRow}>
        {forms.map((form) => (
          <Pressable
            key={form.code}
            onPress={() => onSelect(form.code)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.mover, pressed && effects.pressedSubtle]}
          >
            <ClubShirt teamShort={form.code} size={CLUB_SHIRT_SIZE.strip} />
            <Text style={styles.chipText}>{form.code}</Text>
            <Text style={[styles.moverChange, { color: swingColor(form.swing, colors) }]}>
              {formatRateChange(form.swing ?? 0)}
              {comparedWithFewer(form, window) ? '*' : ''}
            </Text>
          </Pressable>
        ))}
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
    selectedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    selectedText: { flex: 1, gap: spacing.hairline },
    summaryLine: { fontSize: fontSize.sm2, color: colors.textPrimary },
    code: { ...fontRole.numeric, fontWeight: '700' },
    trend: { fontSize: fontSize.sm, fontWeight: '600' },
    note: { fontSize: fontSize.xs, color: colors.textMuted },
    movers: { gap: spacing.sm },
    moverRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    moverGroup: { gap: spacing.xs },
    moverLabel: { fontSize: fontSize.sm, color: colors.textMuted },
    mover: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.lg,
      backgroundColor: colors.background,
    },
    moverChange: { ...fontRole.numeric, fontSize: fontSize.sm, fontWeight: '700' },
  });
