import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../components/Text';
import { checkTeamId } from '../api/checkTeamId';
import { setFplTeamId, setOnboardingSeen } from '../storage/user';
import { APP_NAME } from '../config';
import type { OnboardingScreenProps } from '../navigation/types';
import {
  effects,
  fontRole,
  fontSize,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../theme';

type Props = OnboardingScreenProps;

const FPL_POINTS_URL = 'https://fantasy.premierleague.com/my-team';

const FEATURES = [
  'pick your best starting XI and captain',
  'find the transfers worth making',
  'search and compare every player',
  'keep score against your friends',
] as const;

export default function OnboardingScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSave() {
    setError(null);
    setSaving(true);
    const check = await checkTeamId(input);
    if (check.status === 'invalid') {
      setSaving(false);
      setError(check.message);
      return;
    }
    try {
      await setFplTeamId(String(check.entry.id));
      await setOnboardingSeen();
      navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
    } catch {
      setSaving(false);
      setError("Couldn't save. Try again.");
    }
  }

  async function onSkip() {
    try {
      await setOnboardingSeen();
    } finally {
      navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Welcome to {APP_NAME}</Text>
      <Text style={styles.body}>
        A Fantasy Premier League companion. Every player gets an expected-points (xP)
        prediction for the coming gameweeks, and the app uses it to help you:
      </Text>
      <View style={styles.featureList}>
        {FEATURES.map((feature) => (
          <Text key={feature} style={styles.feature}>
            {`•  ${feature}`}
          </Text>
        ))}
      </View>
      <Text style={styles.body}>
        Enter your FPL team ID to start. No password or account needed.
      </Text>

      <TextInput
        style={styles.input}
        placeholder="Team ID (e.g. 1234567)"
        placeholderTextColor={colors.textMuted}
        value={input}
        onChangeText={(v) => {
          setInput(v);
          if (error) setError(null);
        }}
        keyboardType="number-pad"
        autoFocus
        autoCorrect={false}
        editable={!saving}
        accessibilityLabel="FPL team ID"
      />
      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable
        onPress={onSave}
        disabled={saving}
        style={({ pressed }) => [
          styles.primaryBtn,
          (pressed || saving) && styles.pressed,
        ]}
        accessibilityRole="button"
      >
        <Text style={styles.primaryBtnText}>{saving ? 'Checking…' : 'Continue'}</Text>
      </Pressable>

      <Pressable
        onPress={onSkip}
        disabled={saving}
        style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={styles.secondaryBtnText}>Skip for now</Text>
      </Pressable>

      <View style={styles.helperGroup}>
        <Pressable
          onPress={() => Linking.openURL(FPL_POINTS_URL)}
          hitSlop={6}
          accessibilityRole="link"
        >
          {({ pressed }) => (
            <Text style={[styles.helperLink, pressed && styles.pressed]}>
              Find my team ID
            </Text>
          )}
        </Pressable>
        <Text style={styles.helperHint}>
          Opens the FPL site. Sign in if prompted, then tap{' '}
          <Text style={styles.helperEmphasis}>Points</Text> in the top nav. Your team ID
          is the number in the URL:{' '}
          <Text style={styles.mono}>.../entry/YOUR_ID/event/...</Text>
        </Text>
      </View>
    </View>
  );
}

const makeStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      padding: spacing.xxl,
      paddingTop: spacing.safeTop,
      backgroundColor: c.background,
      gap: spacing.xl,
    },
    // 28px is the welcome-screen hero title; one call site, above the
    // shared type scale.
    title: { ...fontRole.display, fontSize: 28, color: c.textPrimary },
    body: { fontSize: fontSize.base, color: c.textMuted, lineHeight: 22 },
    featureList: { gap: spacing.xs, paddingLeft: spacing.xs },
    feature: { fontSize: fontSize.base, color: c.textPrimary, lineHeight: 22 },
    input: {
      marginTop: spacing.md,
      paddingHorizontal: spacing.lg2,
      paddingVertical: spacing.lg,
      borderRadius: radius.md,
      backgroundColor: c.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      color: c.textPrimary,
      fontSize: fontSize.lg2,
    },
    error: { color: c.badText, fontSize: fontSize.sm2 },
    primaryBtn: {
      marginTop: spacing.md,
      backgroundColor: c.accent,
      paddingVertical: spacing.lg2,
      borderRadius: radius.base,
      alignItems: 'center',
    },
    primaryBtnText: { color: c.onAccent, fontSize: fontSize.lg, fontWeight: '600' },
    secondaryBtn: {
      paddingVertical: spacing.lg,
      borderRadius: radius.base,
      alignItems: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      backgroundColor: c.surface,
    },
    secondaryBtnText: {
      color: c.textPrimary,
      fontSize: fontSize.base,
      fontWeight: '600',
    },
    helperGroup: { marginTop: spacing.xl, gap: spacing.xs },
    helperLink: {
      color: c.accentText,
      fontSize: fontSize.base,
      fontWeight: '600',
      textAlign: 'center',
    },
    helperHint: {
      color: c.textMuted,
      fontSize: fontSize.sm,
      lineHeight: 18,
      textAlign: 'center',
    },
    helperEmphasis: { color: c.textPrimary, fontWeight: '700' },
    mono: { ...fontRole.numeric, fontWeight: '600' },
    pressed: effects.pressed,
  });
