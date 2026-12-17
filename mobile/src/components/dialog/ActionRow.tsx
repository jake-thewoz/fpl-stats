import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { effects, fontSize, spacing, useThemedStyles, type Colors } from '../../theme';

type Props = {
  label: string;
  /** Muted text on the right, e.g. the current setting. */
  detail?: string;
  /** Coral label for an action that removes something. */
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/** A tappable row that runs an action, the button sibling of `CheckRow`. */
export function ActionRow({ label, detail, destructive, disabled, onPress }: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.row,
        pressed && styles.rowPressed,
        disabled && effects.dimDisabled,
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled ?? false }}
    >
      <Text style={[styles.label, destructive && styles.destructive]}>{label}</Text>
      {detail ? (
        <View>
          <Text style={styles.detail}>{detail}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.lg,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.lg2,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.border,
    },
    rowPressed: { backgroundColor: c.background },
    label: { fontSize: fontSize.lg, color: c.textPrimary },
    destructive: { color: c.badText },
    detail: { fontSize: fontSize.sm2, color: c.textMuted },
  });
