import { ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '../../../components/Text';
import { ChipGlyph, chipName } from '../../../chips/ChipGlyph';
import type { GameweekChipValues } from '../../../chips/outlook';
import type { Bet } from '../../../chips/plan';
import { chipGain, type WeeklyChip } from '../../../chips/windowPlan';
import { mixHex, useTheme, useThemedStyles } from '../../../theme';
import {
  CROWN_HEIGHT,
  CROWN_WIDTH,
  GRID_GLYPH_SIZE,
  TINT_FLOOR,
  TINT_RANGE,
  makeStyles,
} from './styles';

const CROWN_OUTLINE_WIDTH = 0.8;
const CROWN_PATH = 'M1 9 2 3l2.5 2.5L6 1l1.5 4.5L10 3l1 6z';
const CROWN_VIEWBOX = '0 0 12 10';

const WEEKLY_LABELS: Record<WeeklyChip, string> = {
  bboost: 'Bench',
  '3xc': 'Captain',
  freehit: 'Free hit',
};

function Crown() {
  const { colors } = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Svg
      width={CROWN_WIDTH}
      height={CROWN_HEIGHT}
      viewBox={CROWN_VIEWBOX}
      style={styles.crown}
    >
      <Path
        d={CROWN_PATH}
        fill={colors.warning}
        stroke={colors.surface}
        strokeWidth={CROWN_OUTLINE_WIDTH}
      />
    </Svg>
  );
}

/**
 * What each open chip would add in each gameweek in view. The planned
 * week is filled mint, each chip's best week wears a gold crown, and a
 * dashed line marks where the next chip set begins.
 */
export function ChipGrid({
  outlook,
  chips,
  planned,
  stopEvent,
}: {
  outlook: readonly GameweekChipValues[];
  chips: readonly WeeklyChip[];
  planned: readonly Bet[];
  /** Last gameweek of the open set; later weeks belong to the next. */
  stopEvent: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  // Each row tints its numbers by where they sit between its lowest and
  // highest week.
  const plannedWeek = new Map(planned.map((bet) => [bet.chip, bet.gameweek]));

  return (
    <View style={styles.section}>
      <View style={styles.cardHeader}>
        <Text style={styles.sectionTitle}>Extra points by week</Text>
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: colors.good }]} />
            <Text style={styles.muted}>plan</Text>
          </View>
          <View style={styles.legendItem}>
            <Svg width={CROWN_WIDTH} height={CROWN_HEIGHT} viewBox={CROWN_VIEWBOX}>
              <Path d={CROWN_PATH} fill={colors.warning} />
            </Svg>
            <Text style={styles.muted}>best week</Text>
          </View>
        </View>
      </View>
      <View style={styles.grid}>
        <View style={styles.gridLabels}>
          <View style={styles.gridHeadSpacer} />
          {chips.map((chip) => (
            <View key={chip} style={styles.gridLabel}>
              <ChipGlyph chip={chip} size={GRID_GLYPH_SIZE} />
              <Text style={styles.gridLabelText}>{WEEKLY_LABELS[chip]}</Text>
            </View>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.gridColumns}>
            <View style={styles.gridHeadRow}>
              {outlook.map((values) => (
                <Text
                  key={values.gameweek}
                  style={[
                    styles.gridHead,
                    values.gameweek === stopEvent + 1 && styles.gridDivider,
                  ]}
                >
                  GW{values.gameweek}
                </Text>
              ))}
            </View>
            {chips.map((chip) => {
              const gains = outlook.map((values) => chipGain(values, chip));
              const known = gains.filter((gain): gain is number => gain != null);
              const best = Math.max(...known);
              const worst = Math.min(...known);
              return (
                <View key={chip} style={styles.gridRow}>
                  {outlook.map((values, index) => {
                    const gain = gains[index];
                    const divider = values.gameweek === stopEvent + 1;
                    if (gain == null) {
                      return (
                        <View
                          key={values.gameweek}
                          style={[styles.gridCell, divider && styles.gridDivider]}
                        >
                          <Text
                            style={[styles.gridCellText, { color: colors.textMuted }]}
                          >
                            ·
                          </Text>
                        </View>
                      );
                    }
                    const isPlanned = plannedWeek.get(chip) === values.gameweek;
                    const isBest = gain === best;
                    const share = best === worst ? 1 : (gain - worst) / (best - worst);
                    return (
                      <View
                        key={values.gameweek}
                        style={[
                          styles.gridCell,
                          {
                            backgroundColor: isPlanned
                              ? colors.good
                              : mixHex(
                                  colors.surfaceRaised,
                                  colors.accent,
                                  TINT_FLOOR + TINT_RANGE * share,
                                ),
                          },
                          isBest && styles.gridCellBest,
                        ]}
                        accessibilityLabel={`${chipName(chip)}, gameweek ${values.gameweek}: ${gain.toFixed(1)}${isPlanned ? ', planned' : ''}${isBest ? ', best week' : ''}`}
                      >
                        <Text
                          style={[
                            styles.gridCellText,
                            { color: isPlanned ? colors.onGood : colors.textPrimary },
                            (isPlanned || isBest) && styles.gridCellStrong,
                          ]}
                        >
                          {gain.toFixed(1)}
                        </Text>
                        {isBest ? <Crown /> : null}
                      </View>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}
