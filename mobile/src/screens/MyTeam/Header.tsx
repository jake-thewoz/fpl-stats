import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { HeroCard } from '../../components/HeroCard';
import { Text } from '../../components/Text';
import type { Entry } from '../../api/entry';
import {
  formatInt,
  formatRank,
  rankMovement,
  type RankMovement,
} from '../../format/rank';
import { useTheme, useThemedStyles } from '../../theme';
import { makeStyles } from './styles';

// FPL chip identifiers as returned by /entry/.../event/.../picks/ on
// `active_chip`.
const CHIP_LABELS: Record<string, string> = {
  freehit: 'Free Hit',
  wildcard: 'Wildcard',
  '3xc': 'Triple Captain',
  bboost: 'Bench Boost',
};

// The movement arrow in the rank pill; a one-off size.
const ARROW_SIZE = 8;

/**
 * Scoreboard card at the top of a team: team name, any active chip, the
 * gameweek score as the headline (provisional bonus included, and said
 * so), then total, overall rank with its movement, and GW rank.
 */
export function Header({
  entry,
  gameweek,
  activeChip,
  provisionalBonus = 0,
  previousOverallRank = null,
}: {
  entry: Entry;
  gameweek: number | null;
  /** FPL chip id active this gameweek, e.g. `'wildcard'`. */
  activeChip?: string | null;
  /** Bonus the team stands to gain that FPL hasn't confirmed yet. */
  provisionalBonus?: number;
  /** Overall rank after last gameweek, for the movement pill. */
  previousOverallRank?: number | null;
}) {
  const styles = useThemedStyles(makeStyles);
  const score =
    entry.summary_event_points == null
      ? null
      : entry.summary_event_points + provisionalBonus;
  const movement = rankMovement(entry.summary_overall_rank, previousOverallRank);

  return (
    <HeroCard style={styles.hero}>
      <View style={styles.heroTopLine}>
        <Text style={styles.heroTeamName} numberOfLines={1}>
          {entry.name}
        </Text>
        {activeChip ? (
          <Text style={styles.heroChip}>{CHIP_LABELS[activeChip] ?? activeChip}</Text>
        ) : null}
      </View>
      <View style={styles.heroScoreLine}>
        <View style={styles.heroScore}>
          <Text style={styles.heroScoreValue}>{formatInt(score)}</Text>
          <View style={styles.heroScoreCaption}>
            <Text style={styles.heroScoreUnit}>
              {gameweek != null ? `GW ${gameweek} pts` : 'pts'}
            </Text>
            {provisionalBonus > 0 ? (
              <Text style={styles.heroProvisional}>
                incl. {provisionalBonus} provisional
              </Text>
            ) : null}
          </View>
        </View>
        <View style={styles.heroStats}>
          <HeroStat label="Total" value={formatInt(entry.summary_overall_points)} />
          <HeroStat
            label="Rank"
            value={formatRank(entry.summary_overall_rank)}
            trend={movement ? <RankPill movement={movement} /> : null}
          />
          <HeroStat label="GW rank" value={formatRank(entry.summary_event_rank)} />
        </View>
      </View>
    </HeroCard>
  );
}

function HeroStat({
  label,
  value,
  trend,
}: {
  label: string;
  value: string;
  trend?: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      <Text style={styles.heroStatLabel}>{label}</Text>
      <Text style={styles.heroStatValue}>{value}</Text>
      {trend}
    </View>
  );
}

/** Green pill with an up arrow for a climb, coral with a down arrow for
 *  a drop, with how many places it moved since last gameweek. */
function RankPill({ movement }: { movement: RankMovement }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const up = movement.direction === 'up';
  const ink = up ? colors.onGood : colors.onBad;
  return (
    <View
      style={[styles.heroRankPill, up ? styles.heroRankPillUp : styles.heroRankPillDown]}
      accessible
      accessibilityLabel={`${up ? 'Up' : 'Down'} ${formatInt(movement.places)} places since last gameweek`}
    >
      <Svg width={ARROW_SIZE} height={ARROW_SIZE} viewBox="0 0 10 10">
        <Path d={up ? 'M5 1.5 L8.5 7 H1.5 Z' : 'M5 8.5 L8.5 3 H1.5 Z'} fill={ink} />
      </Svg>
      <Text style={[styles.heroRankPillText, { color: ink }]}>
        {formatRank(movement.places)}
      </Text>
    </View>
  );
}

/** Shown between Header and the table when entry loads but picks for
 *  the current GW aren't available yet. */
export function PicksUnavailableNote({ message }: { message: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>{message}</Text>
    </View>
  );
}

/** Explains the squad shown while Free Hit is active, since it changes
 *  which players appear. Other chips only show as the hero card's pill. */
export function FreeHitBanner({
  showingPersistentSquad,
}: {
  showingPersistentSquad: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  // Body copy depends on whether the FH-fallback successfully fetched
  // the previous GW's persistent squad (the common case) or whether
  // we're still showing the FH temporary eleven (fallback fetch failed).
  const body = showingPersistentSquad
    ? 'Below is your team from last gameweek. Your post-Free-Hit squad reappears at the next deadline.'
    : 'The squad below is your one-week Free Hit team. Your persistent squad reappears at the next GW deadline.';
  return (
    <View style={styles.freeHitBanner}>
      <Text style={styles.freeHitBannerText}>{body}</Text>
    </View>
  );
}
