import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text, TextInput } from './Text';
import type { PlayersView } from '../players/views';
import {
  effects,
  fontSize,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../theme';

/** Fits the chips' text height plus their vertical padding. */
const ICON_SIZE = 18;
/** A long press on a chip edits the view; a tap just switches. */
const EDIT_DELAY_MS = 400;

type Props = {
  views: readonly PlayersView[];
  activeId: string;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onSaveNew: () => void;
  search: string;
  onSearchChange: (text: string) => void;
};

/**
 * The Players tab's top row: saved views as chips, with search folded
 * into an icon so the row costs no extra height. Tapping the icon swaps
 * the chips for a search field; closing it clears the search.
 */
export function ViewBar({
  views,
  activeId,
  onSelect,
  onEdit,
  onSaveNew,
  search,
  onSearchChange,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const [searching, setSearching] = useState(false);
  const chipsScroll = useRef<ScrollView>(null);
  const chipOffsets = useRef(new Map<string, number>());
  // Keeps the active view on screen, e.g. a saved view past the presets.
  const scrollToChip = (id: string) => {
    const offset = chipOffsets.current.get(id);
    if (offset == null) return;
    chipsScroll.current?.scrollTo({
      x: Math.max(0, offset - spacing.xxxl),
      animated: true,
    });
  };
  useEffect(() => scrollToChip(activeId), [activeId]);
  const searchOpen = searching || search !== '';

  if (searchOpen) {
    return (
      <View style={styles.row}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search by name or team"
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={onSearchChange}
          autoCorrect={false}
          autoCapitalize="none"
          autoFocus
        />
        <IconButton
          name="close"
          label="Close search"
          onPress={() => {
            onSearchChange('');
            setSearching(false);
          }}
        />
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <IconButton
        name="search"
        label="Search players"
        onPress={() => setSearching(true)}
      />
      <ScrollView
        ref={chipsScroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {views.map((view) => {
          const selected = view.id === activeId;
          return (
            <Pressable
              key={view.id}
              onPress={() => onSelect(view.id)}
              onLongPress={() => onEdit(view.id)}
              delayLongPress={EDIT_DELAY_MS}
              onLayout={(event) => {
                chipOffsets.current.set(view.id, event.nativeEvent.layout.x);
                if (selected) scrollToChip(view.id);
              }}
              style={({ pressed }) => [
                styles.chip,
                selected && styles.chipSelected,
                pressed && effects.pressedSubtle,
              ]}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityHint="Long-press to rename or reset"
            >
              <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
                {view.name}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={onSaveNew}
          style={({ pressed }) => [
            styles.chip,
            styles.saveChip,
            pressed && effects.pressedSubtle,
          ]}
          accessibilityRole="button"
        >
          <Text style={styles.saveLabel}>+ Save view</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function IconButton({
  name,
  label,
  onPress,
}: {
  name: 'search' | 'close';
  label: string;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={spacing.sm}
      style={({ pressed }) => [styles.iconButton, pressed && effects.pressedSubtle]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={name} size={ICON_SIZE} color={colors.textMuted} />
    </Pressable>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.base,
      paddingBottom: spacing.xs,
    },
    iconButton: {
      padding: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: c.surfaceRaised,
    },
    chips: { gap: spacing.md, paddingRight: spacing.lg },
    chip: {
      paddingHorizontal: spacing.lg2,
      paddingVertical: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: c.surfaceRaised,
    },
    chipSelected: { backgroundColor: c.accent },
    chipLabel: { fontSize: fontSize.sm2, color: c.textPrimary, fontWeight: '600' },
    chipLabelSelected: { color: c.onAccent },
    saveChip: {
      backgroundColor: 'transparent',
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: c.border,
    },
    saveLabel: { fontSize: fontSize.sm2, color: c.accentText, fontWeight: '600' },
    searchInput: {
      flex: 1,
      fontSize: fontSize.base,
      color: c.textPrimary,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      backgroundColor: c.surface,
      borderRadius: radius.base,
      borderWidth: 1,
      borderColor: c.border,
    },
  });
