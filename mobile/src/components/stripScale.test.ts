import { STRIP_EDGE_PERCENT, stripPercent } from './stripScale';

describe('stripPercent', () => {
  it('maps the range onto the strip inside its edges', () => {
    expect(stripPercent(10, 10, 20)).toBe(STRIP_EDGE_PERCENT);
    expect(stripPercent(20, 10, 20)).toBe(100 - STRIP_EDGE_PERCENT);
    expect(stripPercent(15, 10, 20)).toBe(50);
  });

  it('centres everything when all values tie', () => {
    expect(stripPercent(7, 7, 7)).toBe(50);
  });
});
