import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { MyTeamView } from '../../storage/user';
import {
  effects,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../../theme';

// Glyph geometry, in a 16-unit box; sized to sit beside the header's
// 24px help button.
const ICON_SIZE = 16;
const BUTTON_SIZE = 26;

const VIEWS: readonly { view: MyTeamView; label: string }[] = [
  { view: 'pitch', label: 'Pitch view' },
  { view: 'list', label: 'List view' },
  { view: 'gameweeks', label: 'Gameweeks view' },
];

/** Pitch / List / Gameweeks as three icons in the screen header, so the
 *  space above the pitch is left for the lineup itself. */
export function ViewSwitch({
  value,
  onChange,
}: {
  value: MyTeamView;
  onChange: (next: MyTeamView) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {VIEWS.map(({ view, label }) => {
        const selected = view === value;
        return (
          <Pressable
            key={view}
            onPress={() => onChange(view)}
            hitSlop={4}
            style={({ pressed }) => [
              styles.button,
              selected && styles.selected,
              pressed && effects.pressedSubtle,
            ]}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
          >
            <ViewIcon view={view} color={selected ? colors.onAccent : colors.textMuted} />
          </Pressable>
        );
      })}
    </View>
  );
}

function ViewIcon({ view, color }: { view: MyTeamView; color: string }) {
  const stroke = { stroke: color, strokeWidth: 1.5, fill: 'none' } as const;
  return (
    <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 16 16">
      {view === 'pitch' ? (
        <>
          <Rect x={2} y={1.5} width={12} height={13} rx={1.5} {...stroke} />
          <Path d="M2 8 H14 M6 1.5 V4 H10 V1.5 M6 14.5 V12 H10 V14.5" {...stroke} />
        </>
      ) : view === 'list' ? (
        <Path d="M2 4 H14 M2 8 H14 M2 12 H14" {...stroke} strokeLinecap="round" />
      ) : (
        <>
          <Rect x={1.5} y={2} width={13} height={12} rx={1.5} {...stroke} />
          <Path d="M1.5 6 H14.5 M6 6 V14 M10 6 V14" {...stroke} />
        </>
      )}
    </Svg>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    track: {
      flexDirection: 'row',
      padding: spacing.hairline,
      gap: spacing.hairline,
      borderRadius: radius.md,
      backgroundColor: c.surfaceRaised,
    },
    button: {
      width: BUTTON_SIZE,
      height: BUTTON_SIZE,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
    },
    selected: { backgroundColor: c.accent },
  });
