import { describe, it, expect } from 'vitest';
import { rowSizes, flowSpans, flowLayout } from './flow.ts';

describe('rowSizes: the cards below the top pair, balanced so no row is left with one card', () => {
  it.each([
    [1, [1]], [2, [2]], [3, [3]], [4, [2, 2]], [5, [3, 2]], [6, [3, 3]],
    [7, [3, 2, 2]], [8, [3, 3, 2]], [9, [3, 3, 3]], [10, [3, 3, 2, 2]]
  ])('%i cards in three columns', (n, rows) => {
    expect(rowSizes(n, 3)).toEqual(rows);
  });
  it('two columns can only leave one card over for an odd count', () => {
    expect(rowSizes(3, 2)).toEqual([2, 1]);
    expect(rowSizes(4, 2)).toEqual([2, 2]);
  });
  it('one column is one card per row', () => {
    expect(rowSizes(3, 1)).toEqual([1, 1, 1]);
  });
  it('no cards, no rows', () => {
    expect(rowSizes(0, 3)).toEqual([]);
  });
});

describe('flowSpans: grid columns out of 6 for each card', () => {
  it('three, two and one per row take 2, 3 and 6 columns', () => {
    expect(flowSpans(5, 3)).toEqual([2, 2, 2, 3, 3]);
    expect(flowSpans(1, 3)).toEqual([6]);
    expect(flowSpans(3, 2)).toEqual([3, 3, 6]);
    expect(flowSpans(2, 1)).toEqual([6, 6]);
  });
});

describe('flowLayout: the lead cards form the top row, the rest are balanced below', () => {
  it('three lead cards take a third each when wide, and two plus one full-width card when medium', () => {
    expect(flowLayout(6, 3)).toEqual({ two: [3, 3, 6, 3, 3, 6], three: [2, 2, 2, 2, 2, 2] });
  });
  it('the rest keeps balanced rows', () => {
    expect(flowLayout(8, 3)).toEqual({ two: [3, 3, 6, 3, 3, 3, 3, 6], three: [2, 2, 2, 2, 2, 2, 3, 3] });
  });
  it('two lead cards stay a pair at both widths', () => {
    expect(flowLayout(5, 2)).toEqual({ two: [3, 3, 3, 3, 6], three: [3, 3, 2, 2, 2] });
  });
  it('fewer cards than lead: one row of what there is', () => {
    expect(flowLayout(2, 3)).toEqual({ two: [3, 3], three: [3, 3] });
  });
});
