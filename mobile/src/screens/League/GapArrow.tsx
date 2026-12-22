import Svg, { Path } from 'react-native-svg';
import { gapAngle, gapColor, type ExpectedGap } from '../../league/form';
import { useTheme } from '../../theme';

const ARROW_SIZE = 14;
// Geometry is in a 24-unit view box, pointing right before it's turned.
const VIEW_BOX = '0 0 24 24';
const ARROW_PATH = 'M3 12h17M13 5l7 7-7 7';
const ARROW_STROKE_WIDTH = 3.5;

/** The chart's arrow in miniature: same direction, same colour. */
export function GapArrow({ gap }: { gap: ExpectedGap }) {
  const { colors } = useTheme();
  return (
    <Svg
      width={ARROW_SIZE}
      height={ARROW_SIZE}
      viewBox={VIEW_BOX}
      style={{ transform: [{ rotate: `${gapAngle(gap)}rad` }] }}
    >
      <Path
        d={ARROW_PATH}
        fill="none"
        stroke={gapColor(gap, colors)}
        strokeWidth={ARROW_STROKE_WIDTH}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
