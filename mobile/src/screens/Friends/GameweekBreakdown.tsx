import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../../components/ClubShirt';
import { Text } from '../../components/Text';
import {
  effects,
  fontRole,
  fontSize,
  radius,
  spacing,
  useTheme,
  useThemedStyles,
  type Colors,
} from '../../theme';
import {
  CAPTAIN_MULTIPLIER,
  captainSplit,
  onlyYouOwn,
  ownershipGrid,
  playerSwings,
  squadPoints,
  waterfall,
  type ManagerPicks,
  type OwnershipMark,
  type Swing,
} from './breakdown';

export type BreakdownManager = ManagerPicks & {
  /** Two letters for the ownership grid's column heads. */
  initials: string;
};

export type BreakdownPlayer = { name: string; team: string };

type Props = {
  gameweek: number;
  /** You first, then friends; only managers whose picks have loaded. */
  managers: readonly BreakdownManager[];
  playerOf: (element: number) => BreakdownPlayer | null;
  pointsOf: (element: number) => number;
};

const EVERYONE = 'everyone';
// Bars share the card's width; the zero line sits wherever the running
// total's range puts it.
const BAR_HEIGHT = 8;
const ZERO_LINE_WIDTH = 1;
const ZERO_LINE_OPACITY = 0.5;
const MIN_BAR_PERCENT = 1;
const FULL_PERCENT = 100;
const GRID_CELL = 20;
const GRID_DOT = 14;
const GRID_NAME_WIDTH = 96;
// Fits "10/10".
const GRID_COUNT_WIDTH = 34;
const CAPTAIN_BAR_HEIGHT = 22;
const CAPTAIN_LABEL_MIN_MANAGERS = 2;

/** "What decided the gameweek", between the hero and the friends table (#268): a
 *  waterfall of the players behind the gap between you and your friends
 *  (or one friend), who owns whom, captains, and your differentials. */
export function GameweekBreakdown({ gameweek, managers, playerOf, pointsOf }: Props) {
  const styles = useThemedStyles(makeStyles);
  const [versus, setVersus] = useState<string>(EVERYONE);
  const [openElement, setOpenElement] = useState<number | null>(null);

  const me = useMemo(() => managers.find((m) => m.isMe) ?? null, [managers]);
  const friends = useMemo(() => managers.filter((m) => !m.isMe), [managers]);
  const versusFriend = friends.find((f) => f.id === versus) ?? null;
  const compared = useMemo(
    () => (versusFriend ? [versusFriend] : friends),
    [versusFriend, friends],
  );

  const result = useMemo(() => {
    if (!me || compared.length === 0) return null;
    const theirPoints =
      compared.reduce((sum, m) => sum + squadPoints(m, pointsOf), 0) / compared.length;
    return waterfall(
      playerSwings(me, compared, pointsOf),
      squadPoints(me, pointsOf) - theirPoints,
    );
  }, [me, compared, pointsOf]);
  const grid = useMemo(() => ownershipGrid(managers, pointsOf), [managers, pointsOf]);
  const captains = useMemo(() => captainSplit(managers, me), [managers, me]);
  const differentials = useMemo(() => (me ? onlyYouOwn(me, friends) : []), [me, friends]);

  if (friends.length === 0) return null;
  const comparedName = versusFriend ? versusFriend.name : "your friends' average";

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>What decided GW {gameweek}</Text>
      {me && result ? (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            style={styles.chipScroll}
          >
            <Chip
              label="Everyone"
              active={versusFriend == null}
              onPress={() => setVersus(EVERYONE)}
            />
            {friends.map((friend) => (
              <Chip
                key={friend.id}
                label={friend.name}
                active={friend.id === versus}
                onPress={() => setVersus(friend.id)}
              />
            ))}
          </ScrollView>
          <Card
            title={`You ${result.gap >= 0 ? 'beat' : 'trailed'} ${comparedName} by ${Math.abs(Math.round(result.gap))}`}
            subtitle="Where the gap came from. Tap a player for why."
          >
            <Waterfall
              rows={result.rows}
              rest={result.rest}
              gap={result.gap}
              openElement={openElement}
              onToggle={(element) =>
                setOpenElement((current) => (current === element ? null : element))
              }
              explain={(swing) => explainSwing(swing, versusFriend, compared.length)}
              playerOf={playerOf}
            />
          </Card>
        </>
      ) : null}

      <Card title="Who owns whom" subtitle="The group's most-owned players.">
        <OwnershipGrid managers={managers} rows={grid} playerOf={playerOf} />
      </Card>

      {captains.length > 0 ? (
        <Card title={captainLine(captains, managers.length, playerOf)}>
          <CaptainBar captains={captains} playerOf={playerOf} />
        </Card>
      ) : null}

      {differentials.length > 0 ? (
        <Card title="Only you own">
          <View style={styles.chipWrap}>
            {differentials.map((element) => {
              const player = playerOf(element);
              if (!player) return null;
              return (
                <View key={element} style={styles.playerChip}>
                  <ClubShirt teamShort={player.team} size={CLUB_SHIRT_SIZE.strip} />
                  <Text style={styles.chipText}>{player.name}</Text>
                  <Text style={styles.muted}>{pointsOf(element)} pts</Text>
                </View>
              );
            })}
          </View>
        </Card>
      ) : null}
    </View>
  );
}

function formatSwing(value: number): string {
  const rounded = Math.round(value);
  if (rounded === 0) return '0';
  // A real minus sign, which lines up with the plus in Sora.
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}`;
}

function explainSwing(
  swing: Swing,
  versusFriend: BreakdownManager | null,
  comparedCount: number,
): string {
  const yours =
    swing.myMultiplier >= CAPTAIN_MULTIPLIER
      ? 'you captained him'
      : swing.myMultiplier === 1
        ? 'you started him'
        : 'you didn’t start him';
  let theirs: string;
  if (versusFriend) {
    theirs =
      swing.comparedCaptains > 0
        ? `${versusFriend.name} captained him`
        : swing.comparedOwners > 0
          ? `${versusFriend.name} owns him`
          : `${versusFriend.name} doesn’t own him`;
  } else {
    theirs = `${swing.comparedOwners} of ${comparedCount} own him`;
    if (swing.comparedCaptains > 0) theirs += `, ${swing.comparedCaptains} captained`;
  }
  return `${swing.points} pts · ${yours} · ${theirs}`;
}

function captainLine(
  captains: readonly { element: number; managers: number; mine: boolean }[],
  managerCount: number,
  playerOf: (element: number) => BreakdownPlayer | null,
): string {
  const [lead] = captains;
  const name = playerOf(lead.element)?.name ?? 'one player';
  return `${lead.managers} of ${managerCount} captained ${name}${lead.mine ? ', you included' : ''}`;
}

function Card({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {subtitle ? <Text style={styles.muted}>{subtitle}</Text> : null}
      <View style={styles.cardBody}>{children}</View>
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.chip,
        active && styles.chipActive,
        pressed && effects.pressedSubtle,
      ]}
    >
      <Text style={[styles.chipText, active && styles.activeText]}>{label}</Text>
    </Pressable>
  );
}

function Waterfall({
  rows,
  rest,
  gap,
  openElement,
  onToggle,
  explain,
  playerOf,
}: {
  rows: readonly Swing[];
  rest: number;
  gap: number;
  openElement: number | null;
  onToggle: (element: number) => void;
  explain: (swing: Swing) => string;
  playerOf: (element: number) => BreakdownPlayer | null;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  // Running totals after each row, to size the axis and place each bar.
  const steps = [...rows.map((row) => row.value), rest];
  const totals = steps.reduce<number[]>(
    (acc, value) => [...acc, acc[acc.length - 1] + value],
    [0],
  );
  const low = Math.min(0, gap, ...totals);
  const high = Math.max(0, gap, ...totals);
  const percent = (value: number) =>
    ((value - low) / Math.max(high - low, 1)) * FULL_PERCENT;
  const bar = (from: number, to: number, color: string) => ({
    left: `${Math.min(percent(from), percent(to))}%` as const,
    width:
      `${Math.max(Math.abs(percent(to) - percent(from)), MIN_BAR_PERCENT)}%` as const,
    backgroundColor: color,
  });
  const swingColor = (value: number) => (value >= 0 ? colors.good : colors.bad);
  const swingText = (value: number) => (value >= 0 ? colors.goodText : colors.badText);
  const zero = { left: `${percent(0)}%` as const };

  return (
    <View>
      {rows.map((row, index) => {
        const player = playerOf(row.element);
        const open = row.element === openElement;
        return (
          <Pressable
            key={row.element}
            onPress={() => onToggle(row.element)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            style={({ pressed }) => [styles.fallRow, pressed && effects.pressedSubtle]}
          >
            <View style={styles.fallLine}>
              {player ? (
                <ClubShirt teamShort={player.team} size={CLUB_SHIRT_SIZE.strip} />
              ) : null}
              <Text style={styles.fallName} numberOfLines={1}>
                {player?.name ?? 'Unknown player'}
                {row.myMultiplier >= CAPTAIN_MULTIPLIER ? ' (C)' : ''}
              </Text>
              <Text style={[styles.fallValue, { color: swingText(row.value) }]}>
                {formatSwing(row.value)}
              </Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.zero, zero]} />
              <View
                style={[
                  styles.bar,
                  bar(totals[index], totals[index + 1], swingColor(row.value)),
                ]}
              />
            </View>
            {open ? <Text style={styles.muted}>{explain(row)}</Text> : null}
          </Pressable>
        );
      })}
      <View style={styles.fallRow}>
        <View style={styles.fallLine}>
          <Text style={[styles.fallName, styles.mutedName]}>Other players</Text>
          <Text style={[styles.fallValue, styles.mutedName]}>{formatSwing(rest)}</Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.zero, zero]} />
          <View
            style={[
              styles.bar,
              bar(totals[rows.length], totals[rows.length + 1], colors.textMuted),
            ]}
          />
        </View>
      </View>
      <View style={[styles.fallRow, styles.totalRow]}>
        <View style={styles.fallLine}>
          <Text style={styles.fallName}>Total</Text>
          <Text style={[styles.fallValue, { color: swingText(gap) }]}>
            {formatSwing(gap)}
          </Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.zero, zero]} />
          <View style={[styles.bar, bar(0, gap, swingColor(gap))]} />
        </View>
      </View>
    </View>
  );
}

function OwnershipGrid({
  managers,
  rows,
  playerOf,
}: {
  managers: readonly BreakdownManager[];
  rows: readonly { element: number; owners: number; marks: OwnershipMark[] }[];
  playerOf: (element: number) => BreakdownPlayer | null;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      <View style={styles.grid}>
        <View style={styles.gridNames}>
          <View style={styles.gridCell} />
          {rows.map((row) => {
            const player = playerOf(row.element);
            return (
              <View key={row.element} style={[styles.gridCell, styles.gridName]}>
                {player ? (
                  <ClubShirt teamShort={player.team} size={CLUB_SHIRT_SIZE.strip} />
                ) : null}
                <Text style={styles.gridNameText} numberOfLines={1}>
                  {player?.name ?? '?'}
                </Text>
              </View>
            );
          })}
        </View>
        {/* One column per manager; scrolls sideways in a big group. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.gridScroll}
        >
          {managers.map((manager, column) => (
            <View key={manager.id} style={styles.gridColumn}>
              <View style={styles.gridCell}>
                <Text style={[styles.gridHead, manager.isMe && styles.gridHeadMe]}>
                  {manager.isMe ? 'You' : manager.initials}
                </Text>
              </View>
              {rows.map((row) => (
                <View key={row.element} style={styles.gridCell}>
                  <OwnershipDot mark={row.marks[column]} isMe={manager.isMe} />
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
        <View style={styles.gridCountColumn}>
          <View style={styles.gridCell} />
          {rows.map((row) => (
            <View key={row.element} style={styles.gridCell}>
              <Text style={styles.gridCount}>
                {row.owners}/{managers.length}
              </Text>
            </View>
          ))}
        </View>
      </View>
      <View style={styles.gridKey}>
        <KeyItem label="you" mark="owns" isMe />
        <KeyItem label="owns" mark="owns" isMe={false} />
        <KeyItem label="captain" mark="captain" isMe={false} />
      </View>
    </View>
  );
}

function OwnershipDot({ mark, isMe }: { mark: OwnershipMark; isMe: boolean }) {
  const styles = useThemedStyles(makeStyles);
  if (mark === 'none') return <View style={[styles.dot, styles.dotEmpty]} />;
  if (mark === 'captain') {
    return (
      <View style={[styles.dot, styles.dotCaptain]}>
        <Text style={styles.dotCaptainText}>C</Text>
      </View>
    );
  }
  return <View style={[styles.dot, isMe ? styles.dotMine : styles.dotOwned]} />;
}

function KeyItem({
  label,
  mark,
  isMe,
}: {
  label: string;
  mark: OwnershipMark;
  isMe: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.keyItem}>
      <OwnershipDot mark={mark} isMe={isMe} />
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

function CaptainBar({
  captains,
  playerOf,
}: {
  captains: readonly { element: number; managers: number; mine: boolean }[];
  playerOf: (element: number) => BreakdownPlayer | null;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.captainBar}>
      {captains.map((captain) => (
        <View
          key={captain.element}
          style={[
            styles.captainSegment,
            { flex: captain.managers },
            captain.mine && styles.captainSegmentMine,
          ]}
        >
          <Text style={styles.captainText} numberOfLines={1}>
            {captain.managers >= CAPTAIN_LABEL_MIN_MANAGERS
              ? `${playerOf(captain.element)?.name ?? '?'} ${captain.managers}`
              : captain.managers}
          </Text>
        </View>
      ))}
    </View>
  );
}

const makeStyles = (colors: Colors) =>
  StyleSheet.create({
    container: { gap: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xl },
    heading: {
      ...fontRole.display,
      fontSize: fontSize.lg,
      color: colors.textPrimary,
      paddingHorizontal: spacing.lg,
    },
    chipScroll: { flexGrow: 0 },
    chips: { gap: spacing.sm, paddingHorizontal: spacing.lg },
    chip: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      borderRadius: radius.lg,
      backgroundColor: colors.surfaceRaised,
    },
    chipActive: { backgroundColor: colors.accentSoft },
    chipText: { fontSize: fontSize.sm, fontWeight: '600', color: colors.textPrimary },
    activeText: { color: colors.accentText },
    card: {
      marginHorizontal: spacing.lg,
      padding: spacing.lg,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      gap: spacing.hairline,
    },
    cardTitle: {
      ...fontRole.display,
      fontSize: fontSize.md,
      color: colors.textPrimary,
    },
    cardBody: { marginTop: spacing.md },
    muted: { fontSize: fontSize.xs, color: colors.textMuted },
    mutedName: { color: colors.textMuted },

    fallRow: { paddingVertical: spacing.xs, gap: spacing.xs },
    totalRow: {
      marginTop: spacing.xs,
      paddingTop: spacing.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    fallLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    fallName: {
      flex: 1,
      fontSize: fontSize.sm,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    fallValue: { ...fontRole.numeric, fontSize: fontSize.sm2, fontWeight: '700' },
    track: { height: BAR_HEIGHT },
    zero: {
      position: 'absolute',
      top: -spacing.xs,
      bottom: -spacing.xs,
      width: ZERO_LINE_WIDTH,
      backgroundColor: colors.textMuted,
      opacity: ZERO_LINE_OPACITY,
    },
    bar: { position: 'absolute', top: 0, bottom: 0, borderRadius: radius.sm / 2 },

    grid: { flexDirection: 'row' },
    gridNames: { width: GRID_NAME_WIDTH },
    gridScroll: { flex: 1 },
    gridColumn: { width: GRID_CELL },
    gridCountColumn: { width: GRID_COUNT_WIDTH, alignItems: 'flex-end' },
    gridCell: { height: GRID_CELL, alignItems: 'center', justifyContent: 'center' },
    gridName: { flexDirection: 'row', justifyContent: 'flex-start', gap: spacing.xs },
    gridNameText: {
      flexShrink: 1,
      fontSize: fontSize.sm,
      fontWeight: '600',
      color: colors.textPrimary,
    },
    gridHead: {
      ...fontRole.numeric,
      fontSize: fontSize.xs,
      fontWeight: '700',
      color: colors.textMuted,
    },
    gridHeadMe: { color: colors.goodText },
    gridCount: { ...fontRole.numeric, fontSize: fontSize.xs, color: colors.textMuted },
    dot: {
      width: GRID_DOT,
      height: GRID_DOT,
      borderRadius: GRID_DOT / 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dotEmpty: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    dotOwned: { backgroundColor: colors.textMuted },
    dotMine: { backgroundColor: colors.good },
    dotCaptain: { backgroundColor: colors.accent },
    dotCaptainText: { fontSize: fontSize.xs, fontWeight: '800', color: colors.onAccent },
    gridKey: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.md },
    keyItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },

    captainBar: {
      flexDirection: 'row',
      gap: spacing.hairline,
      height: CAPTAIN_BAR_HEIGHT,
      borderRadius: radius.sm,
      overflow: 'hidden',
    },
    captainSegment: {
      minWidth: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surfaceRaised,
    },
    captainSegmentMine: { backgroundColor: colors.accentSoft },
    captainText: {
      ...fontRole.numeric,
      fontSize: fontSize.xs,
      fontWeight: '700',
      color: colors.textPrimary,
    },

    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    playerChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radius.lg,
      backgroundColor: colors.background,
    },
  });
