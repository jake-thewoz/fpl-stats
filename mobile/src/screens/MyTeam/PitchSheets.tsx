import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../components/Text';
import { ClubShirt, CLUB_SHIRT_SIZE } from '../../components/ClubShirt';
import { BottomSheet, SheetBackButton } from '../../components/dialog/BottomSheet';
import type { Fixture } from '../../api/gameweekCurrent';
import { formatKickoff } from '../../format/datetime';
import { useClubMatchStatuses } from '../../gameweek/GameweekStatusProvider';
import type { MatchStatus } from '../../gameweek/status';
import { useTheme, useThemedStyles, type Colors } from '../../theme';
import type { Lineup, LineupSlot } from './lineup';
import { CrownBadge, StarBadge } from './PitchBadges';
import {
  formatHolders,
  pitchKeyHolders,
  splitPitchKey,
  type KeyEntry,
  type KeySymbol,
} from './pitchKey';
import {
  compositionSegments,
  pointsBreakdown,
  type BreakdownFixture,
  type BreakdownLine,
  type CompositionGroup,
  type PointsBreakdown,
} from './pointsBreakdown';
import { makeStyles } from './styles';
import { BonusPips, EventIcon } from './TileEvents';
import type { TileDecor, TileEvent } from './tileDecor';

/** Which sheet is open over the pitch. `from` lets the key go back to
 *  the player it was opened from. */
export type PitchSheet =
  | { kind: 'player'; slot: LineupSlot }
  | { kind: 'key'; from: LineupSlot | null };

type Props = {
  sheet: PitchSheet | null;
  onChange: (next: PitchSheet | null) => void;
  lineup: Lineup;
  decor: ReadonlyMap<number, TileDecor>;
  /** This gameweek's fixtures; empty when unknown. */
  fixtures: readonly Fixture[];
  activeChip: string | null | undefined;
};

const POSITION_NAMES: Record<string, string> = {
  GKP: 'Goalkeeper',
  DEF: 'Defender',
  MID: 'Midfielder',
  FWD: 'Forward',
};

const TILE_EVENTS: readonly string[] = [
  'goal',
  'assist',
  'cleanSheet',
  'defensiveContribution',
  'penaltySave',
  'penaltyMiss',
  'ownGoal',
  'yellowCard',
  'redCard',
];
const isTileEvent = (kind: string): kind is TileEvent => TILE_EVENTS.includes(kind);

/** The points breakdown for a tapped player, and the pitch key, in one
 *  sheet: the breakdown links to the key, which links back. */
export function PitchSheets({
  sheet,
  onChange,
  lineup,
  decor,
  fixtures,
  activeChip,
}: Props) {
  const close = () => onChange(null);
  const keyFrom = sheet?.kind === 'key' ? sheet.from : null;
  return (
    <BottomSheet
      visible={sheet != null}
      onClose={close}
      title={sheet?.kind === 'key' ? 'Pitch key' : undefined}
      header={
        sheet?.kind === 'player' ? (
          <PlayerHeader slot={sheet.slot} activeChip={activeChip} />
        ) : undefined
      }
      leading={
        keyFrom ? (
          <SheetBackButton
            label={`Back to ${keyFrom.row.name}`}
            onPress={() => onChange({ kind: 'player', slot: keyFrom })}
          />
        ) : undefined
      }
    >
      {sheet?.kind === 'player' ? (
        <Breakdown
          slot={sheet.slot}
          fixtures={fixtures}
          activeChip={activeChip}
          onOpenKey={() => onChange({ kind: 'key', from: sheet.slot })}
        />
      ) : sheet?.kind === 'key' ? (
        <PitchKey lineup={lineup} decor={decor} />
      ) : null}
    </BottomSheet>
  );
}

function roleLabel(
  slot: LineupSlot,
  activeChip: string | null | undefined,
): string | null {
  if (slot.isCaptain) return activeChip === '3xc' ? 'Triple captain' : 'Captain';
  if (slot.isViceCaptain) return 'Vice-captain';
  if (!slot.row.isStarter) return `Bench ${slot.row.squadSlot - 11}`;
  return null;
}

function PlayerHeader({
  slot,
  activeChip,
}: {
  slot: LineupSlot;
  activeChip: string | null | undefined;
}) {
  const styles = useThemedStyles(makeStyles);
  const { row } = slot;
  const meta = [
    row.team,
    POSITION_NAMES[row.position] ?? row.position,
    roleLabel(slot, activeChip),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={styles.sheetPlayer}>
      <ClubShirt teamShort={row.team} size={CLUB_SHIRT_SIZE.listRow} />
      <View style={styles.sheetPlayerText}>
        <Text style={styles.sheetPlayerName} numberOfLines={1} accessibilityRole="header">
          {row.name}
        </Text>
        <Text style={styles.sheetPlayerMeta} numberOfLines={1}>
          {meta}
        </Text>
      </View>
    </View>
  );
}

function Breakdown({
  slot,
  fixtures,
  activeChip,
  onOpenKey,
}: {
  slot: LineupSlot;
  fixtures: readonly Fixture[];
  activeChip: string | null | undefined;
  onOpenKey: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const breakdown = useMemo(
    () =>
      pointsBreakdown({
        row: slot.row,
        isCaptain: slot.isCaptain,
        isViceCaptain: slot.isViceCaptain,
        activeChip,
        fixtures,
        now: Date.now(),
      }),
    [slot, activeChip, fixtures],
  );
  const live = breakdown.fixtures.some((f) => f.status === 'live');
  const waiting = !breakdown.played && slot.row.gwStats != null;

  return (
    <>
      <Hero breakdown={breakdown} live={live} waiting={waiting} />
      {breakdown.played ? <CompositionBar breakdown={breakdown} /> : null}
      {slot.row.gwStats == null ? (
        <Text style={styles.sheetNote}>
          Live points for this gameweek haven&apos;t loaded yet. Pull down on the pitch to
          refresh.
        </Text>
      ) : null}
      {breakdown.fixtures.map((section, i) => (
        <FixtureSection key={section.fixtureId ?? `s${i}`} section={section} />
      ))}
      {breakdown.counts && breakdown.multiplier > 1 && breakdown.raw !== 0 ? (
        <View style={styles.sheetCard}>
          <TotalRow label={`${slot.row.name} scored`} value={breakdown.raw} />
          <TotalRow
            label={
              breakdown.multiplier === 3
                ? 'Triple captain, points tripled'
                : 'Captain, points doubled'
            }
            value={breakdown.raw * (breakdown.multiplier - 1)}
            signed
          />
          <TotalRow label="Counts for your team" value={breakdown.counted} strong />
        </View>
      ) : null}
      {breakdown.notes.map((note) => (
        <Text key={note} style={styles.sheetNote}>
          {note}
        </Text>
      ))}
      <Pressable
        onPress={onOpenKey}
        hitSlop={6}
        accessibilityRole="button"
        style={({ pressed }) => pressed && styles.pressed}
      >
        <Text style={styles.sheetLink}>What do the pitch symbols mean? ›</Text>
      </Pressable>
    </>
  );
}

function Hero({
  breakdown,
  live,
  waiting,
}: {
  breakdown: PointsBreakdown;
  live: boolean;
  waiting: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const shown = breakdown.counts ? breakdown.counted : breakdown.raw;
  if (waiting) {
    return (
      <View style={styles.sheetHero}>
        <Text style={styles.sheetHeroWaiting}>Not played yet</Text>
      </View>
    );
  }
  const sub =
    breakdown.counts && breakdown.multiplier > 1
      ? `${breakdown.raw} × ${breakdown.multiplier} as captain`
      : !breakdown.counts
        ? "Doesn't count for your team"
        : null;
  return (
    <View style={styles.sheetHero}>
      <Text style={styles.sheetHeroValue}>{shown}</Text>
      <View style={styles.sheetHeroCaption}>
        <Text style={styles.sheetHeroUnit}>{live ? 'points so far' : 'points'}</Text>
        {sub ? <Text style={styles.sheetHeroSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

function groupColor(group: CompositionGroup, colors: Colors): string {
  switch (group) {
    case 'minutes':
    case 'other':
      return colors.textMuted;
    case 'attack':
      return colors.good;
    case 'defence':
      return colors.calm;
    case 'bonus':
    case 'provisionalBonus':
      return colors.warning;
    case 'captain':
      return colors.accent;
  }
}

/** A thin bar showing where the points came from, captain's extra last. */
function CompositionBar({ breakdown }: { breakdown: PointsBreakdown }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const segments = compositionSegments(breakdown);
  if (segments.length === 0) return null;
  return (
    <View style={styles.sheetBar} accessible={false}>
      {segments.map(({ group, points }) => (
        <View
          key={group}
          style={[
            { flex: points, backgroundColor: groupColor(group, colors) },
            group === 'provisionalBonus' && styles.sheetBarProvisional,
          ]}
        />
      ))}
    </View>
  );
}

const STATUS_PILL: Record<MatchStatus, string> = {
  live: 'Live',
  done: 'FT',
  upcoming: 'Kickoff',
};

function FixtureSection({ section }: { section: BreakdownFixture }) {
  const styles = useThemedStyles(makeStyles);
  const upcoming = section.status === 'upcoming';
  return (
    <View style={styles.sheetCard}>
      {section.label ? (
        <View style={styles.sheetFixtureHead}>
          <Text style={styles.sheetFixtureLabel}>{section.label}</Text>
          {section.status ? (
            <Text
              style={[
                styles.sheetStatusPill,
                section.status === 'live' && styles.sheetStatusPillLive,
              ]}
            >
              {upcoming ? formatKickoff(section.kickoff) : STATUS_PILL[section.status]}
            </Text>
          ) : null}
          <View style={styles.sheetFlex} />
          {section.lines.length > 0 ? (
            <Text style={styles.sheetSubtotal}>{section.subtotal}</Text>
          ) : null}
        </View>
      ) : null}
      {section.lines.length === 0 ? (
        <Text style={styles.sheetLineDetail}>
          {upcoming
            ? 'Points show here once the match kicks off.'
            : 'Nothing scored in this match.'}
        </Text>
      ) : (
        section.lines.map((line, i) => <LineRow key={`${line.kind}${i}`} line={line} />)
      )}
    </View>
  );
}

function LineRow({ line }: { line: BreakdownLine }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.sheetLine}>
      <View style={styles.sheetIconBox}>
        <LineIcon line={line} />
      </View>
      <Text style={styles.sheetLineLabel} numberOfLines={1}>
        {line.label}
        {line.detail ? (
          <Text style={styles.sheetLineDetail}>{`  ${line.detail}`}</Text>
        ) : null}
      </Text>
      <Text style={[styles.sheetLinePoints, line.points < 0 && styles.sheetLineNegative]}>
        {line.points > 0 ? `+${line.points}` : line.points < 0 ? `−${-line.points}` : '0'}
      </Text>
    </View>
  );
}

// Small text glyphs for lines with no tile icon.
const LINE_GLYPHS: Partial<Record<BreakdownLine['kind'], string>> = {
  saves: '✋',
  goalsConceded: '−',
  other: '±',
};

function LineIcon({ line }: { line: BreakdownLine }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  if (isTileEvent(line.kind)) return <EventIcon event={line.kind} colors={colors} />;
  // Pips cap at three: bonus is 1–3 per match.
  if (line.kind === 'bonus')
    return <BonusPips confirmed={Math.min(line.count, 3)} provisional={0} />;
  if (line.kind === 'provisionalBonus')
    return <BonusPips confirmed={0} provisional={Math.min(line.count, 3)} />;
  if (line.kind === 'minutes') {
    return <Text style={styles.sheetMinutesGlyph}>{`${line.count}′`}</Text>;
  }
  return <Text style={styles.sheetGlyph}>{LINE_GLYPHS[line.kind] ?? '·'}</Text>;
}

function TotalRow({
  label,
  value,
  signed,
  strong,
}: {
  label: string;
  value: number;
  signed?: boolean;
  strong?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.sheetLine}>
      <Text style={[styles.sheetLineLabel, strong && styles.sheetStrong]}>{label}</Text>
      <Text style={[styles.sheetLinePoints, strong && styles.sheetStrong]}>
        {signed && value > 0 ? `+${value}` : value}
      </Text>
    </View>
  );
}

// ---- Key ------------------------------------------------------------------

function PitchKey({
  lineup,
  decor,
}: {
  lineup: Lineup;
  decor: ReadonlyMap<number, TileDecor>;
}) {
  const styles = useThemedStyles(makeStyles);
  const clubStatuses = useClubMatchStatuses();
  const { onPitch, others } = useMemo(
    () => splitPitchKey(pitchKeyHolders(lineup, decor, clubStatuses)),
    [lineup, decor, clubStatuses],
  );
  return (
    <>
      <Text style={styles.sheetNote}>
        Tap any player on the pitch to see exactly how their points add up.
      </Text>
      {onPitch.length > 0 ? (
        <KeyGroup title="On your pitch this gameweek" entries={onPitch} />
      ) : null}
      {others.length > 0 ? <KeyGroup title="Can also appear" entries={others} /> : null}
    </>
  );
}

function KeyGroup({
  title,
  entries,
}: {
  title: string;
  entries: readonly (KeyEntry & { holders?: readonly string[] })[];
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      <Text style={styles.sheetSectionTitle}>{title}</Text>
      <View style={styles.sheetCard}>
        {entries.map((entry) => (
          <View key={entry.symbol} style={styles.sheetKeyRow}>
            <View style={styles.sheetIconBox}>
              <KeyIcon symbol={entry.symbol} />
            </View>
            <View style={styles.sheetFlex}>
              <Text style={styles.sheetLineLabel}>
                {entry.term}
                {entry.rule ? (
                  <Text style={styles.sheetLineDetail}>{`  ${entry.rule}`}</Text>
                ) : null}
              </Text>
              <Text style={styles.sheetKeyMeaning}>{entry.meaning}</Text>
              {entry.holders && entry.holders.length > 0 ? (
                <Text style={styles.sheetKeyHolders}>{formatHolders(entry.holders)}</Text>
              ) : null}
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function KeyIcon({ symbol }: { symbol: KeySymbol }) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  if (isTileEvent(symbol)) return <EventIcon event={symbol} colors={colors} />;
  switch (symbol) {
    case 'bonusConfirmed':
      return <BonusPips confirmed={3} provisional={0} />;
    case 'bonusProvisional':
      return <BonusPips confirmed={0} provisional={2} />;
    case 'captain':
    case 'viceCaptain':
      return (
        <Text style={[styles.armband, styles.armbandStatic]}>
          {symbol === 'captain' ? 'C' : 'V'}
        </Text>
      );
    case 'topScorer':
      return <CrownBadge />;
    case 'dreamTeam':
      return <StarBadge />;
    case 'returned':
      return <View style={styles.sheetGlowSwatch} />;
    case 'autoSubIn':
      return (
        <Text
          style={[styles.changeMarker, styles.changeMarkerStatic, styles.changeMarkerIn]}
        >
          ↑
        </Text>
      );
    case 'autoSubOut':
      return (
        <Text
          style={[styles.changeMarker, styles.changeMarkerStatic, styles.changeMarkerOut]}
        >
          ↓
        </Text>
      );
    case 'live':
      return <Text style={[styles.sheetGlyph, { color: colors.goodText }]}>●</Text>;
    case 'done':
      return <Text style={styles.sheetGlyph}>✓</Text>;
  }
}
