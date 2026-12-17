import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { ControlButton } from './ControlButton';
import { SegmentedControl, type SegmentOption } from './SegmentedControl';
import {
  ALL_POSITIONS,
  priceCap,
  quickPosition,
  stepPriceCap,
  withPriceCap,
  withQuickPosition,
  type QuickFilterSet,
} from '../players/quickFilters';
import type { FilterState } from '../players/types';
import {
  effects,
  fontRole,
  fontSize,
  radius,
  spacing,
  useThemedStyles,
  type Colors,
} from '../theme';

/** The stepper's − and + are small glyphs; widen their touch targets. */
const STEP_HIT_SLOP = spacing.md;

type Props = {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  positions: readonly string[];
  /** Cheapest and dearest player, the price cap's range. */
  priceBounds: { cheapest: number; dearest: number } | null;
  /** Which controls to show; `position` leaves only the position switch. */
  set?: QuickFilterSet;
  /** Shown to the right of the position switch. */
  trailing?: ReactNode;
};

/**
 * Always-visible filters: a position switch, a price cap stepper, and
 * toggles for nailed starters and hiding your own players. Everything
 * else stays in the Filter dialog.
 */
export function QuickFilterBar({
  filters,
  onChange,
  positions,
  priceBounds,
  set = 'all',
  trailing,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const positionOptions: SegmentOption<string>[] = [ALL_POSITIONS, ...positions].map(
    (position) => ({ value: position, label: position }),
  );
  const cap = priceCap(filters);
  const step = (direction: 'down' | 'up') => {
    if (priceBounds == null) return;
    onChange(withPriceCap(filters, stepPriceCap(cap, direction, priceBounds)));
  };

  return (
    <View style={styles.container}>
      <View style={styles.positionRow}>
        <View style={styles.positionSwitch}>
          <SegmentedControl
            options={positionOptions}
            // Several positions picked in the Filter dialog select no segment.
            value={quickPosition(filters) ?? ''}
            onChange={(position) => onChange(withQuickPosition(filters, position))}
          />
        </View>
        {trailing}
      </View>
      {set === 'all' ? (
        <View style={styles.toggles}>
          <View style={[styles.stepper, cap != null && styles.stepperActive]}>
            <Pressable
              onPress={() => step('down')}
              hitSlop={STEP_HIT_SLOP}
              style={({ pressed }) => [
                styles.stepButton,
                pressed && effects.pressedSubtle,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Lower the price cap"
            >
              <Text style={[styles.stepGlyph, cap != null && styles.textActive]}>−</Text>
            </Pressable>
            <Text style={[styles.capLabel, cap != null && styles.textActive]}>
              {cap == null ? 'Any price' : `≤ £${cap.toFixed(1)}`}
            </Text>
            <Pressable
              onPress={() => step('up')}
              hitSlop={STEP_HIT_SLOP}
              style={({ pressed }) => [
                styles.stepButton,
                pressed && effects.pressedSubtle,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Raise the price cap"
            >
              <Text style={[styles.stepGlyph, cap != null && styles.textActive]}>+</Text>
            </Pressable>
          </View>
          <ControlButton
            label="Nailed"
            active={filters.nailedOnly}
            onPress={() => onChange({ ...filters, nailedOnly: !filters.nailedOnly })}
          />
          <ControlButton
            label="Hide mine"
            active={filters.hideOwned}
            onPress={() => onChange({ ...filters, hideOwned: !filters.hideOwned })}
          />
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.md,
    },
    positionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    positionSwitch: { flex: 1 },
    toggles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    stepper: {
      flexDirection: 'row',
      alignItems: 'center',
      borderRadius: radius.lg,
      backgroundColor: c.surfaceRaised,
    },
    stepperActive: { backgroundColor: c.accentSoft },
    stepButton: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
    stepGlyph: { fontSize: fontSize.md, color: c.textPrimary, fontWeight: '700' },
    capLabel: {
      ...fontRole.numeric,
      fontSize: fontSize.sm2,
      color: c.textPrimary,
      fontWeight: '600',
    },
    textActive: { color: c.accentText },
  });
