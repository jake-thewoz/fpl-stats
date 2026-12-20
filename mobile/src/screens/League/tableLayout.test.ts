import { TABLE_COLUMNS, tableLayout, type TableColumn } from './tableLayout';

const MIN: Record<TableColumn, number> = {
  position: 24,
  club: 72,
  played: 26,
  goalDifference: 36,
  points: 34,
  form: 100,
};
const GROW: Record<TableColumn, number> = {
  position: 0,
  club: 2,
  played: 1,
  goalDifference: 1,
  points: 1,
  form: 1,
};
const FIXED = 40;
const MIN_TOTAL = 332; // 292 of columns + 40 fixed

const sum = (widths: Record<TableColumn, number>) =>
  TABLE_COLUMNS.reduce((total, key) => total + widths[key], 0);

describe('tableLayout', () => {
  it('fills the space exactly, sharing the spare by weight', () => {
    const layout = tableLayout(MIN_TOTAL + 60, FIXED, MIN, GROW);
    expect(layout.scrolls).toBe(false);
    expect(layout.width).toBe(MIN_TOTAL + 60);
    expect(sum(layout.widths) + FIXED).toBeCloseTo(MIN_TOTAL + 60);
    expect(layout.widths.position).toBe(24);
    expect(layout.widths.club).toBe(72 + 20);
    expect(layout.widths.points).toBe(34 + 10);
  });

  it('uses the minimums when they just fit', () => {
    const layout = tableLayout(MIN_TOTAL, FIXED, MIN, GROW);
    expect(layout.widths).toEqual(MIN);
    expect(layout.scrolls).toBe(false);
  });

  it('keeps the minimums and scrolls on a narrow screen', () => {
    const layout = tableLayout(288, FIXED, MIN, GROW);
    expect(layout.widths).toEqual(MIN);
    expect(layout.width).toBe(MIN_TOTAL);
    expect(layout.scrolls).toBe(true);
  });

  it('starts at the minimums before the space is measured', () => {
    const layout = tableLayout(0, FIXED, MIN, GROW);
    expect(layout.widths).toEqual(MIN);
  });
});
