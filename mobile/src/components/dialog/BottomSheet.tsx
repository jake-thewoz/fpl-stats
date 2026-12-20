import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import {
  effects,
  fontRole,
  fontSize,
  radius,
  spacing,
  useThemedStyles,
  type Colors,
} from '../../theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Title in the sheet's top row. Omit when `header` draws its own. */
  title?: string;
  /** Replaces the title, e.g. a player's shirt, name and club. */
  header?: ReactNode;
  /** Left of the header, e.g. a back button to a previous sheet. */
  leading?: ReactNode;
  children: ReactNode;
};

// Leaves the screen above the sheet visible so it reads as a peek over
// the page rather than a new one.
const SHEET_MAX_HEIGHT = '88%';
// The grab handle: a short pill, below the spacing scale.
const HANDLE_WIDTH = 36;
const HANDLE_HEIGHT = 4;
const CLOSE_SIZE = 28;
// Keeps the sheet a phone-width column on wide web layouts, like WebShell.
const SHEET_MAX_WIDTH = 640;

/**
 * A sheet that slides up over the screen for detail about something on
 * it (a player's points, the pitch key, lineup settings). Tap the scrim
 * or the close button to dismiss. The body scrolls; the header doesn't.
 * For a full-screen dialog with Done/Cancel actions, use DialogShell.
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  header,
  leading,
  children,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
        />
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            {leading}
            <View style={styles.headerBody}>
              {header ?? (
                <Text style={styles.title} accessibilityRole="header">
                  {title}
                </Text>
              )}
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => [styles.close, pressed && effects.pressedSubtle]}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <Text style={styles.closeGlyph}>✕</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** A circular back chevron for `leading`. */
export function SheetBackButton({
  onPress,
  label,
}: {
  onPress: () => void;
  label: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.close, pressed && effects.pressedSubtle]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={styles.closeGlyph}>‹</Text>
    </Pressable>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end', backgroundColor: c.scrim },
    sheet: {
      maxHeight: SHEET_MAX_HEIGHT,
      width: '100%',
      maxWidth: SHEET_MAX_WIDTH,
      alignSelf: 'center',
      backgroundColor: c.background,
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
      paddingBottom: spacing.xxl,
    },
    handle: {
      alignSelf: 'center',
      width: HANDLE_WIDTH,
      height: HANDLE_HEIGHT,
      borderRadius: HANDLE_HEIGHT / 2,
      marginTop: spacing.md,
      backgroundColor: c.border,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
      paddingBottom: spacing.lg,
    },
    headerBody: { flex: 1 },
    title: { ...fontRole.display, fontSize: fontSize.xl, color: c.textPrimary },
    close: {
      width: CLOSE_SIZE,
      height: CLOSE_SIZE,
      borderRadius: CLOSE_SIZE / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.surfaceRaised,
    },
    closeGlyph: { fontSize: fontSize.sm2, fontWeight: '700', color: c.textMuted },
    body: { paddingHorizontal: spacing.xl, gap: spacing.lg },
  });
