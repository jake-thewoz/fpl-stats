import { rankMovement } from './rank';

describe('rankMovement', () => {
  it('calls a smaller rank number a climb', () => {
    expect(rankMovement(1_240_000, 1_610_000)).toEqual({
      direction: 'up',
      places: 370_000,
    });
  });

  it('calls a bigger rank number a drop', () => {
    expect(rankMovement(900_000, 450_000)).toEqual({
      direction: 'down',
      places: 450_000,
    });
  });

  it('shows nothing when unknown or unchanged', () => {
    expect(rankMovement(null, 1)).toBeNull();
    expect(rankMovement(1, null)).toBeNull();
    expect(rankMovement(5, 5)).toBeNull();
  });
});
