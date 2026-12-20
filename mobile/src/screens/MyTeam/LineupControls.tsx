import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../components/Text';
import { BottomSheet } from '../../components/dialog/BottomSheet';
import { SegmentedControl, type SegmentOption } from '../../components/SegmentedControl';
import { ControlButton } from '../../components/ControlButton';
import { FIELD_DEFS } from '../../players/fields';
import { useThemedStyles } from '../../theme';
import { formationLabel } from './lineup';
import {
  formatPrice,
  lineupChanges,
  suggestedSummary,
  wildcardSummary,
} from './lineupSummary';
import { makeStyles } from './styles';
import {
  WILDCARD_METRICS,
  type WildcardMetric,
  type WildcardSuggestion,
} from './wildcard';
import {
  LINEUP_METRICS,
  type LineupMetric,
  type LineupSuggestion,
} from './suggestLineup';

export type LineupSource = 'yours' | 'suggested' | 'wildcard';

const SOURCE_OPTIONS: readonly SegmentOption<LineupSource>[] = [
  { value: 'yours', label: 'Yours' },
  { value: 'suggested', label: 'Suggested' },
  { value: 'wildcard', label: 'Wildcard' },
];

const WILDCARD_METRIC_OPTIONS: readonly SegmentOption<WildcardMetric>[] =
  WILDCARD_METRICS.map((metric) => ({
    value: metric,
    label: FIELD_DEFS[metric].shortLabel,
  }));

const METRIC_OPTIONS: readonly SegmentOption<LineupMetric>[] = LINEUP_METRICS.map(
  (metric) => ({ value: metric, label: FIELD_DEFS[metric].shortLabel }),
);

/** One tap on the budget stepper: £0.1m, FPL's price granularity. */
const BUDGET_STEP = 0.1;

type Props = {
  source: LineupSource;
  onChangeSource: (next: LineupSource) => void;
  metric: LineupMetric;
  onChangeMetric: (next: LineupMetric) => void;
  suggestion: LineupSuggestion | null;
  /** Gameweek the squad was picked for. */
  squadGameweek: number | null;
  /** Gameweek the xP projection covers (the next one). */
  targetGameweek: number | null;
  wildcard: WildcardControlsProps;
};

export type WildcardControlsProps = {
  metric: WildcardMetric;
  onChangeMetric: (next: WildcardMetric) => void;
  /** £m. */
  budget: number;
  onChangeBudget: (next: number) => void;
  suggestion: WildcardSuggestion | null;
};

/**
 * Above the pitch: Yours / Suggested / Wildcard, and for the last two a
 * single summary line ("GW 17 · +6.7 xP vs yours · 2 changes") that
 * opens a sheet with the metric, budget, changes and notes. Keeping the
 * settings in the sheet leaves the pitch where it is when switching.
 */
export function LineupControls(props: Props) {
  const { source, onChangeSource, suggestion, targetGameweek, wildcard } = props;
  const styles = useThemedStyles(makeStyles);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const summary =
    source === 'suggested'
      ? suggestion
        ? suggestedSummary(suggestion, props.metric, targetGameweek)
        : "Can't build a legal XI from this squad"
      : source === 'wildcard'
        ? wildcard.suggestion
          ? wildcardSummary(wildcard.suggestion, wildcard.metric)
          : 'No legal squad fits this budget'
        : null;

  return (
    <View style={styles.lineupControls}>
      <SegmentedControl
        options={SOURCE_OPTIONS}
        value={source}
        onChange={onChangeSource}
      />
      {summary != null ? (
        <Pressable
          onPress={() => setDetailsOpen(true)}
          style={({ pressed }) => [styles.summaryRow, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityHint="Opens the lineup's settings and changes"
        >
          <Text style={styles.summaryText} numberOfLines={1}>
            {summary}
          </Text>
          <Text style={styles.summaryAction}>Details ›</Text>
        </Pressable>
      ) : null}
      <BottomSheet
        visible={detailsOpen && source !== 'yours'}
        onClose={() => setDetailsOpen(false)}
        title={source === 'wildcard' ? 'Wildcard squad' : 'Suggested XI'}
      >
        {source === 'wildcard' ? (
          <WildcardDetails {...wildcard} targetGameweek={targetGameweek} />
        ) : (
          <SuggestedDetails {...props} />
        )}
      </BottomSheet>
    </View>
  );
}

function SuggestedDetails({
  metric,
  onChangeMetric,
  suggestion,
  squadGameweek,
  targetGameweek,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const { format, shortLabel } = FIELD_DEFS[metric];
  return (
    <>
      <DetailsGroup title="Pick by">
        <SegmentedControl
          options={METRIC_OPTIONS}
          value={metric}
          onChange={onChangeMetric}
        />
      </DetailsGroup>
      {suggestion ? (
        <>
          <Text style={styles.lineupSummary}>
            Best XI by {shortLabel}
            {targetGameweek != null ? ` for GW ${targetGameweek}` : ''} ·{' '}
            {formationLabel(suggestion.lineup)} · {format(suggestion.suggestedScore)}{' '}
            {shortLabel} (yours {format(suggestion.currentScore)})
          </Text>
          <SuggestedChanges suggestion={suggestion} shortLabel={shortLabel} />
        </>
      ) : (
        <Text style={styles.sheetNote}>{"Can't build a legal XI from this squad."}</Text>
      )}
      <Text style={styles.sheetNote}>
        ↑ on the pitch starts a bench player, ↓ benches a starter. Nothing changes on FPL;
        copy it over yourself if you like it.
        {squadGameweek != null
          ? ` Picked from your GW ${squadGameweek} squad, so transfers made since then aren't included.`
          : ''}
      </Text>
    </>
  );
}

function SuggestedChanges({
  suggestion,
  shortLabel,
}: {
  suggestion: LineupSuggestion;
  shortLabel: string;
}) {
  const styles = useThemedStyles(makeStyles);
  const { starts, benches } = lineupChanges(suggestion.lineup);
  if (starts.length === 0) {
    return (
      <View style={styles.sheetCard}>
        <Text style={styles.sheetLineLabel}>
          Your XI is already the best by {shortLabel}.
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.sheetCard}>
      <NameList glyph="↑" label="Start" names={starts} positive />
      <NameList glyph="↓" label="Bench" names={benches} />
    </View>
  );
}

function WildcardDetails({
  metric,
  onChangeMetric,
  budget,
  onChangeBudget,
  suggestion,
  targetGameweek,
}: WildcardControlsProps & { targetGameweek: number | null }) {
  const styles = useThemedStyles(makeStyles);
  const { format, shortLabel } = FIELD_DEFS[metric];
  const step = (delta: number) => onChangeBudget(Math.round((budget + delta) * 10) / 10);

  return (
    <>
      <DetailsGroup title="Pick by">
        <SegmentedControl
          options={WILDCARD_METRIC_OPTIONS}
          value={metric}
          onChange={onChangeMetric}
        />
      </DetailsGroup>
      <DetailsGroup title="Budget">
        <View style={styles.budgetRow}>
          <Text style={styles.budgetValue}>{formatPrice(budget)}</Text>
          <View style={styles.sheetFlex} />
          <ControlButton label="−" onPress={() => step(-BUDGET_STEP)} />
          <ControlButton label="+" onPress={() => step(BUDGET_STEP)} />
        </View>
      </DetailsGroup>
      {suggestion ? (
        <>
          <Text style={styles.lineupSummary}>
            Best squad by {shortLabel}
            {metric.startsWith('xp') && targetGameweek != null
              ? ` from GW ${targetGameweek}`
              : ''}{' '}
            · {formatPrice(suggestion.cost)} · XI {format(suggestion.score)} {shortLabel}
          </Text>
          <View style={styles.sheetCard}>
            {suggestion.outgoing.length > 0 ? (
              <>
                <NameList
                  glyph="−"
                  label="Out"
                  names={suggestion.outgoing.map((row) => row.name)}
                />
                <NameList
                  glyph="+"
                  label="In"
                  names={suggestion.incoming.map((row) => row.name)}
                  positive
                />
              </>
            ) : (
              <Text style={styles.sheetLineLabel}>Your squad is already the best.</Text>
            )}
          </View>
        </>
      ) : (
        <Text style={styles.sheetNote}>No legal squad fits this budget.</Text>
      )}
      <Text style={styles.sheetNote}>
        + on the pitch marks a player not in your squad. Bench scores count 10%, so the
        money goes on the XI. Budget starts at your squad&apos;s current value plus bank;
        FPL sells at your selling price, so lower it to match.
        {suggestion && !suggestion.optimal ? ' Search stopped early; close to best.' : ''}
      </Text>
    </>
  );
}

function DetailsGroup({ title, children }: { title: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      <Text style={styles.sheetSectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function NameList({
  glyph,
  label,
  names,
  positive,
}: {
  glyph: string;
  label: string;
  names: readonly string[];
  positive?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.sheetKeyRow}>
      <Text
        style={[
          styles.changeMarker,
          styles.changeMarkerStatic,
          positive ? styles.changeMarkerIn : styles.changeMarkerOut,
        ]}
      >
        {glyph}
      </Text>
      <Text style={styles.sheetLineLabel}>
        <Text style={styles.sheetStrong}>{label} </Text>
        {names.join(', ')}
      </Text>
    </View>
  );
}
