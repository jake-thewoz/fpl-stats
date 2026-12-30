import { darkColors, lightColors } from '../theme/colors';
import { describeGoalChange, difficultyLabel, fixtureDifficultyColor } from './scoring';

describe('fixtureDifficultyColor', () => {
  it.each([lightColors, darkColors])(
    'runs mint to coral through a neutral 3',
    (colors) => {
      expect(fixtureDifficultyColor(1, colors)).toEqual({
        background: colors.good,
        text: colors.onGood,
      });
      expect(fixtureDifficultyColor(3, colors).background).toBe(colors.surfaceRaised);
      expect(fixtureDifficultyColor(5, colors)).toEqual({
        background: colors.bad,
        text: colors.onBad,
      });
    },
  );

  it('tints 2 and 4 without reaching the full fills', () => {
    const easy = fixtureDifficultyColor(2, lightColors).background;
    const hard = fixtureDifficultyColor(4, lightColors).background;
    expect([lightColors.good, lightColors.surfaceRaised]).not.toContain(easy);
    expect([lightColors.bad, lightColors.surfaceRaised]).not.toContain(hard);
  });

  it('renders an unrated fixture neutral', () => {
    expect(fixtureDifficultyColor(null, darkColors).background).toBe(
      darkColors.surfaceRaised,
    );
  });
});

describe('difficultyLabel', () => {
  it('rounds to the step whose colour the chip gets', () => {
    expect([1, 1.6, 3.4, 3.5, 5].map(difficultyLabel)).toEqual([
      'Very easy',
      'Easy',
      'Average',
      'Hard',
      'Very hard',
    ]);
    expect(fixtureDifficultyColor(3.4, lightColors)).toEqual(
      fixtureDifficultyColor(3, lightColors),
    );
  });
});

describe('describeGoalChange', () => {
  it.each([
    [1.18, '18% more goals than usual'],
    [0.8, '20% fewer goals than usual'],
    [1.02, 'About as many goals as usual'],
  ])('describes %s times the usual goals', (ratio, expected) => {
    expect(describeGoalChange(ratio)).toBe(expected);
  });
});
