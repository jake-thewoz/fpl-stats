import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/Text';
import { checkTeamId } from '../api/checkTeamId';
import type { Entry } from '../api/entry';
import { addFriend } from '../storage/friends';
import type { AddFriendScreenProps } from '../navigation/types';
import {
  effects,
  fontSize,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../theme';

type Props = AddFriendScreenProps;

type Step =
  | { status: 'idle' }
  | { status: 'validating' }
  | { status: 'validated'; entry: Entry }
  | { status: 'error'; message: string };

export default function AddFriendScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [teamIdInput, setTeamIdInput] = useState('');
  const [step, setStep] = useState<Step>({ status: 'idle' });
  const [alias, setAlias] = useState('');
  const [saving, setSaving] = useState(false);

  async function onValidate() {
    setStep({ status: 'validating' });
    const check = await checkTeamId(teamIdInput);
    if (check.status === 'invalid') {
      setStep({ status: 'error', message: check.message });
      return;
    }
    setStep({ status: 'validated', entry: check.entry });
    // Pre-fill the alias with the team name; user can rename before saving.
    setAlias(check.entry.name);
  }

  async function onSave() {
    if (step.status !== 'validated') return;
    const trimmedAlias = alias.trim();
    if (trimmedAlias.length === 0) {
      setStep({
        status: 'error',
        message: 'Alias cannot be empty — you can keep the team name as-is.',
      });
      return;
    }
    setSaving(true);
    try {
      await addFriend({ id: String(step.entry.id), alias: trimmedAlias });
      navigation.goBack();
    } catch (err) {
      setSaving(false);
      const message = err instanceof Error ? err.message : String(err);
      setStep({
        status: 'error',
        message: `Couldn't save — ${message}.`,
      });
    }
  }

  const isValidated = step.status === 'validated';
  const isValidating = step.status === 'validating';
  const errorMessage = step.status === 'error' ? step.message : null;

  return (
    <View style={styles.container}>
      <Text style={styles.label}>Team ID</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. 1234567"
        placeholderTextColor={colors.textMuted}
        value={teamIdInput}
        onChangeText={(v) => {
          setTeamIdInput(v);
          // Reset validation state when the ID changes.
          if (isValidated || step.status === 'error') {
            setStep({ status: 'idle' });
            setAlias('');
          }
        }}
        keyboardType="number-pad"
        autoFocus
        autoCorrect={false}
        editable={!isValidated && !saving}
        accessibilityLabel="FPL team ID"
      />

      {!isValidated ? (
        <Pressable
          onPress={onValidate}
          disabled={isValidating}
          style={({ pressed }) => [
            styles.primaryBtn,
            (pressed || isValidating) && styles.pressed,
          ]}
          accessibilityRole="button"
        >
          <Text style={styles.primaryBtnText}>
            {isValidating ? 'Checking…' : 'Find team'}
          </Text>
        </Pressable>
      ) : (
        <View style={styles.validatedBlock}>
          <View style={styles.previewCard}>
            <Text style={styles.previewLabel}>Team</Text>
            <Text style={styles.previewName}>{step.entry.name}</Text>
            <Text style={styles.previewManager}>
              {step.entry.player_first_name} {step.entry.player_last_name}
            </Text>
          </View>

          <Text style={styles.label}>Alias</Text>
          <TextInput
            style={styles.input}
            value={alias}
            onChangeText={setAlias}
            placeholder="How you want to see them in your list"
            placeholderTextColor={colors.textMuted}
            autoCorrect={false}
            editable={!saving}
            accessibilityLabel="Friend alias"
          />

          <Pressable
            onPress={onSave}
            disabled={saving}
            style={({ pressed }) => [
              styles.primaryBtn,
              (pressed || saving) && styles.pressed,
            ]}
            accessibilityRole="button"
          >
            <Text style={styles.primaryBtnText}>{saving ? 'Saving…' : 'Add friend'}</Text>
          </Pressable>
        </View>
      )}

      {errorMessage && <Text style={styles.error}>{errorMessage}</Text>}
    </View>
  );
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      padding: spacing.xl,
      backgroundColor: colors.background,
      gap: spacing.lg,
    },
    label: {
      paddingHorizontal: spacing.xs,
      color: colors.textMuted,
      fontSize: fontSize.sm2,
      fontWeight: '600',
      letterSpacing: 0.5,
      textTransform: 'uppercase',
    },
    input: {
      paddingHorizontal: spacing.lg2,
      paddingVertical: spacing.lg,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      color: colors.textPrimary,
      fontSize: fontSize.lg2,
    },
    primaryBtn: {
      backgroundColor: colors.accent,
      // 13px lifts the Find/Save button just enough that its label
      // doesn't sit flush with the top/bottom edge — between
      // spacing.lg (12) and spacing.lg2 (14).
      paddingVertical: 13,
      borderRadius: radius.base,
      alignItems: 'center',
    },
    primaryBtnText: { color: colors.onAccent, fontSize: fontSize.lg, fontWeight: '600' },
    pressed: effects.pressed,
    validatedBlock: { gap: spacing.lg },
    previewCard: {
      padding: spacing.lg2,
      borderRadius: radius.base,
      backgroundColor: colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    previewLabel: {
      color: colors.textMuted,
      fontSize: fontSize.sm,
      fontWeight: '600',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    previewName: {
      marginTop: spacing.xs,
      fontSize: fontSize.xl,
      fontWeight: '700',
      color: colors.textPrimary,
    },
    previewManager: {
      marginTop: spacing.hairline,
      color: colors.textMuted,
      fontSize: fontSize.md,
    },
    error: {
      paddingHorizontal: spacing.xs,
      color: colors.badText,
      fontSize: fontSize.sm2,
      lineHeight: 18,
    },
  });
