/**
 * The card at the top of Friends: everyone's score this gameweek on one
 * line, with your friends' average marked. Hidden until at least two teams
 * have loaded.
 */
import { StyleSheet, View } from 'react-native';
import { HeroCard, HERO_SECONDARY_OPACITY } from '../../components/HeroCard';
import { stripPercent } from '../../components/stripScale';
import { Text } from '../../components/Text';
import {
  fontRole,
  fontSize,
  radius,
  spacing,
  useThemedStyles,
  type Colors,
} from '../../theme';
import {
  gameweekSummary,
  shortManagerName,
  type GameweekSummary,
  type LoadedTeam,
} from './summary';

const HERO_HEIGHT = 150;
const PIN_SIZE = 22;
/** Beyond this many teams the strip only labels you and the extremes,
 *  since neighbouring score labels would overlap. */
const MAX_LABELLED_PINS = 12;
const AVERAGE_TICK_WIDTH = 2;
const AVERAGE_TICK_HEIGHT = 24;
const RAIL_HEIGHT = 2;
const TRACK_HEIGHT = 76;
/** One-off size below the type scale: two-letter initials inside a
 *  22px pin. */
const PIN_INITIALS_SIZE = 9;
// Small uppercase labels need a little tracking to stay legible.
const CAPS_LETTER_SPACING = 0.6;
// The rail and average tick are white at reduced strength, so they read
// as guides behind the pins rather than marks of their own.
const RAIL_OPACITY = 0.3;
const TICK_OPACITY = 0.6;
const PIN_FILL = 'rgba(255, 255, 255, 0.92)';

type Props = {
  teams: readonly LoadedTeam[];
  gameweek: number | null;
};

export function FriendsHero({ teams, gameweek }: Props) {
  const styles = useThemedStyles(makeStyles);
  const summary = gameweekSummary(teams);
  if (!summary) return null;
  return (
    <View style={styles.container}>
      <ScoreStrip summary={summary} gameweek={gameweek} teamCount={teams.length} />
    </View>
  );
}

function ScoreStrip({
  summary,
  gameweek,
  teamCount,
}: {
  summary: GameweekSummary;
  gameweek: number | null;
  teamCount: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const { scores, top, myPoints, friendsAverage } = summary;
  const low = scores[0].points;
  const high = scores[scores.length - 1].points;
  const at = (points: number) => stripPercent(points, low, high);
  const labelEveryPin = scores.length <= MAX_LABELLED_PINS;

  return (
    <HeroCard style={styles.card}>
      <View style={styles.cardTopLine}>
        <Text style={styles.heroLabel}>
          {gameweek == null ? 'This gameweek' : `GW ${gameweek}`} across your friends
        </Text>
        <Text style={styles.heroLabel}>{teamCount} teams</Text>
      </View>
      <View style={styles.track}>
        <View style={styles.rail} />
        {friendsAverage != null ? (
          <View style={[styles.averageTick, { left: `${at(friendsAverage)}%` }]} />
        ) : null}
        {scores.map((score, index) => {
          // Neighbours alternate above and below the rail so close
          // scores don't sit on top of each other.
          const above = index % 2 === 1;
          const labelled =
            labelEveryPin || score.isMe || index === 0 || index === scores.length - 1;
          const label = labelled ? (
            <Text style={styles.pinPoints}>{score.points}</Text>
          ) : null;
          return (
            <View
              key={score.id}
              style={[
                styles.pin,
                above ? styles.pinAbove : styles.pinBelow,
                { left: `${at(score.points)}%` },
              ]}
            >
              {above ? label : null}
              <View style={[styles.pinDot, score.isMe && styles.myPinDot]}>
                <Text style={[styles.pinInitials, score.isMe && styles.myPinInitials]}>
                  {score.initials}
                </Text>
              </View>
              {above ? null : label}
            </View>
          );
        })}
      </View>
      <View style={styles.cardTopLine}>
        <Text style={styles.heroFoot}>
          {myPoints != null && friendsAverage != null
            ? `You ${myPoints} · ${signed(myPoints - friendsAverage)} vs avg ${friendsAverage.toFixed(1)}`
            : friendsAverage != null
              ? `Average ${friendsAverage.toFixed(1)}`
              : ''}
        </Text>
        <Text style={styles.heroFoot} numberOfLines={1}>
          Top {top.points} · {shortManagerName(top.team.entry)}
        </Text>
      </View>
    </HeroCard>
  );
}

function signed(value: number): string {
  // A real minus sign, which lines up with the plus in Sora.
  return `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(1)}`;
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    container: {
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    card: {
      height: HERO_HEIGHT,
      borderRadius: radius.lg,
      paddingHorizontal: spacing.lg2,
      paddingVertical: spacing.lg,
      justifyContent: 'space-between',
    },
    cardTopLine: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.md,
    },
    heroLabel: {
      fontSize: fontSize.xs,
      fontWeight: '700',
      letterSpacing: CAPS_LETTER_SPACING,
      textTransform: 'uppercase',
      color: colors.onHero,
      opacity: HERO_SECONDARY_OPACITY,
    },
    heroFoot: { flexShrink: 1, fontSize: fontSize.sm, color: colors.onHero },

    track: { height: TRACK_HEIGHT },
    rail: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: (TRACK_HEIGHT - RAIL_HEIGHT) / 2,
      height: RAIL_HEIGHT,
      borderRadius: RAIL_HEIGHT,
      backgroundColor: colors.onHero,
      opacity: RAIL_OPACITY,
    },
    averageTick: {
      position: 'absolute',
      top: (TRACK_HEIGHT - AVERAGE_TICK_HEIGHT) / 2,
      width: AVERAGE_TICK_WIDTH,
      height: AVERAGE_TICK_HEIGHT,
      marginLeft: -AVERAGE_TICK_WIDTH / 2,
      backgroundColor: colors.onHero,
      opacity: TICK_OPACITY,
    },
    pin: {
      position: 'absolute',
      width: PIN_SIZE * 2,
      marginLeft: -PIN_SIZE,
      alignItems: 'center',
      gap: spacing.hairline,
    },
    pinAbove: { bottom: TRACK_HEIGHT / 2 + RAIL_HEIGHT },
    pinBelow: { top: TRACK_HEIGHT / 2 + RAIL_HEIGHT },
    pinDot: {
      width: PIN_SIZE,
      height: PIN_SIZE,
      borderRadius: PIN_SIZE / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: PIN_FILL,
    },
    myPinDot: {
      backgroundColor: colors.good,
      borderWidth: RAIL_HEIGHT,
      borderColor: colors.onHero,
    },
    pinInitials: {
      fontSize: PIN_INITIALS_SIZE,
      fontWeight: '800',
      color: colors.heroGradient[1],
    },
    myPinInitials: { color: colors.onGood },
    pinPoints: {
      ...fontRole.numeric,
      fontSize: fontSize.xs,
      fontWeight: '700',
      color: colors.onHero,
    },
  });
