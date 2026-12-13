import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from './types';
import { effects, useTheme } from '../theme';

// Matches the help "?" circle beside it in the header.
const ICON_SIZE = 24;
const HIT_SLOP = 8;

/** Header gear that opens Settings over whichever tab is showing. */
export function SettingsButton() {
  const { colors } = useTheme();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  return (
    <Pressable
      onPress={() => navigation.navigate('Settings')}
      hitSlop={HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel="Settings"
      style={({ pressed }) => pressed && styles.pressed}
    >
      <Ionicons name="settings-outline" size={ICON_SIZE} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({ pressed: effects.pressed });
