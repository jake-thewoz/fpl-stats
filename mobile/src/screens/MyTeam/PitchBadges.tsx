import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme';

// Badge artwork, sized to sit on a 30px shirt.
const CROWN_WIDTH = 18;
const CROWN_HEIGHT = 14;
const CROWN = 'M1 12 L2 3 L6 7 L9 1 L12 7 L16 3 L17 12 Z';
const STAR_SIZE = 14;
const STAR =
  'M12 2 L14.9 8.6 L22 9.3 L16.6 14 L18.2 21 L12 17.3 L5.8 21 L7.4 14 L2 9.3 L9.1 8.6 Z';

/** The top scorer's gold crown. */
export function CrownBadge({
  style,
  accessibilityLabel,
}: {
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <Svg
      width={CROWN_WIDTH}
      height={CROWN_HEIGHT}
      viewBox="0 0 18 14"
      style={style}
      accessibilityLabel={accessibilityLabel}
    >
      <Path
        d={CROWN}
        fill={colors.warning}
        stroke={colors.onWarning}
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** The Dream Team's blue star. */
export function StarBadge({
  style,
  accessibilityLabel,
}: {
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <Svg
      width={STAR_SIZE}
      height={STAR_SIZE}
      viewBox="0 0 24 24"
      style={style}
      accessibilityLabel={accessibilityLabel}
    >
      <Path
        d={STAR}
        fill={colors.calm}
        stroke={colors.onHero}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
