import { Pressable, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '../../../components/Text';
import { ChipGlyph, chipName } from '../../../chips/ChipGlyph';
import type { Bet, BestBets, Urgency } from '../../../chips/plan';
import { WILDCARD_HORIZON, type WildcardOutlook } from '../../../chips/wildcard';
import { effects, useTheme, useThemedStyles } from '../../../theme';
import { BET_GLYPH_SIZE, FOOTNOTE_GLYPH_SIZE, makeStyles } from './styles';

const URGENT: ReadonlySet<Urgency> = new Set([
  'expiring',
  'lastChance',
  'noSpare',
  'tight',
]);
// Played-chip marks in the footnote step back behind the open chips.
const PLAYED_GLYPH_OPACITY = 0.5;

function urgencyLabel(urgency: Urgency, spareWeeks: number): string {
  switch (urgency) {
    case 'expiring':
      return 'a chip will expire';
    case 'lastChance':
      return 'last chance';
    case 'noSpare':
      return 'no week to spare';
    case 'tight':
      return `${spareWeeks} week${spareWeeks === 1 ? '' : 's'} to spare`;
    case 'relaxed':
      return 'plenty of time';
  }
}

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;
const formatGain = (gain: number) => `+${gain.toFixed(1)}`;

/** Each unused chip on a card with its best week and deadline; the
 *  next deadline's card is outlined. */
export function BestBetsCard({
  plan,
  nextGameweek,
  deadlineDay,
  wildcard,
  onOpenWildcard,
}: {
  plan: BestBets;
  nextGameweek: number;
  /** What a wildcard now adds over this week's transfers (#311). */
  wildcard?: WildcardOutlook | null;
  onOpenWildcard?: () => void;
  /** A gameweek's deadline day, e.g. "Sat, Dec 26". */
  deadlineDay: (gameweek: number) => string;
}) {
  const styles = useThemedStyles(makeStyles);
  const chipsLeft = plan.bets.length;
  const urgent = URGENT.has(plan.urgency);
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View>
          <Text style={styles.title}>Best bets</Text>
          <Text style={styles.muted}>
            <Text style={styles.strong}>{plural(chipsLeft, 'chip')}</Text>
            {' · '}
            <Text style={styles.strong}>{plural(plan.deadlinesLeft, 'deadline')}</Text>
          </Text>
        </View>
        <View style={styles.headerRight}>
          {plan.total > 0 ? (
            <Text style={styles.total}>{formatGain(plan.total)}</Text>
          ) : null}
          <View style={[styles.pill, urgent && styles.pillUrgent]}>
            <Text style={[styles.pillText, urgent && styles.pillTextUrgent]}>
              {urgencyLabel(plan.urgency, plan.deadlinesLeft - chipsLeft)}
            </Text>
          </View>
        </View>
      </View>
      <View style={styles.betRow}>
        {plan.bets.map((bet) => (
          <BetCard
            key={bet.chip}
            bet={bet}
            next={bet.gameweek === nextGameweek}
            deadline={deadlineDay(bet.gameweek ?? plan.stopEvent)}
            wildcard={wildcard}
            onOpenWildcard={onOpenWildcard}
          />
        ))}
      </View>
      <View style={styles.footnote}>
        {plan.played.map(({ chip }) => (
          <View key={chip} style={{ opacity: PLAYED_GLYPH_OPACITY }}>
            <ChipGlyph chip={chip} size={FOOTNOTE_GLYPH_SIZE} />
          </View>
        ))}
        {plan.played.length > 0 ? (
          <Text style={[styles.muted, styles.footnotePlayed]}>
            {plan.played.length === 1
              ? `${chipName(plan.played[0].chip)} played GW${plan.played[0].gameweek}`
              : `Played ${plan.played
                  .map(({ chip, gameweek }) => `${chipName(chip)} GW${gameweek}`)
                  .join(' · ')}`}
          </Text>
        ) : null}
        <Text style={[styles.muted, styles.footnoteRight]}>
          ends {deadlineDay(plan.stopEvent)}
        </Text>
      </View>
    </View>
  );
}

function BetCard({
  bet,
  next,
  deadline,
  wildcard,
  onOpenWildcard,
}: {
  bet: Bet;
  next: boolean;
  deadline: string;
  wildcard?: WildcardOutlook | null;
  onOpenWildcard?: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const hasWeek = bet.gameweek != null;
  const outlook = bet.chip === 'wildcard' ? wildcard : null;
  const onPress = bet.chip === 'wildcard' ? onOpenWildcard : undefined;
  const gainText = outlook
    ? formatGain(Math.max(0, outlook.gain))
    : bet.gain == null
      ? '—'
      : formatGain(bet.gain);
  const label = outlook
    ? `${chipName(bet.chip)}: ${gainText} points over ${WILDCARD_HORIZON} gameweeks beyond your transfers, ${outlook.worthIt ? 'worth playing now' : 'not worth it yet'}. Any week until ${deadline}`
    : hasWeek
      ? `${chipName(bet.chip)} in gameweek ${bet.gameweek}, ${gainText} points`
      : `${chipName(bet.chip)}, any week until ${deadline}`;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.betCard,
        next && styles.betCardNext,
        pressed && effects.pressedSubtle,
      ]}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      accessibilityHint={onPress ? 'Opens the wildcard squad on My Team' : undefined}
    >
      <View style={styles.betTab}>
        <Text style={styles.betGameweek}>{hasWeek ? `GW${bet.gameweek}` : 'Any GW'}</Text>
        <Text style={styles.betDate} numberOfLines={1}>
          {hasWeek ? deadline : `by ${deadline}`}
        </Text>
        {next ? (
          <View style={styles.nextTag}>
            <Text style={styles.nextTagText}>NEXT</Text>
          </View>
        ) : null}
      </View>
      <LinearGradient colors={colors.chipTile} style={styles.betBody}>
        <ChipGlyph chip={bet.chip} size={BET_GLYPH_SIZE} />
        <Text style={styles.betName} numberOfLines={2}>
          {chipName(bet.chip)}
        </Text>
        <Text
          style={[
            styles.betGain,
            (bet.gain == null && !outlook) || (outlook && !outlook.worthIt)
              ? styles.betGainNone
              : null,
          ]}
        >
          {gainText}
        </Text>
        {outlook ? (
          <Text style={[styles.betVerdict, outlook.worthIt && styles.betVerdictYes]}>
            {outlook.worthIt ? 'worth it now' : 'not yet'}
          </Text>
        ) : null}
      </LinearGradient>
    </Pressable>
  );
}
