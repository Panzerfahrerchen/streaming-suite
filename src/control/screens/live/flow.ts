// How many cards go in each row: as many columns as fit, but rows differ by at most one card and never end on a
// lone card when it can be avoided (4 is 2 + 2, not 3 + 1; 7 is 3 + 2 + 2). The longer rows come first.
export function rowSizes(n: number, cols: number): number[] {
  if (n <= 0) return [];
  const rows = Math.ceil(n / cols);
  const base = Math.floor(n / rows);
  const extra = n % rows;
  return Array.from({ length: rows }, (_, i) => (i < extra ? base + 1 : base));
}

// The same as grid columns out of 6, so rows of 1, 2 and 3 cards all fill the width (6, 3 and 2 columns each).
export function flowSpans(n: number, cols: number): number[] {
  return rowSizes(n, cols).flatMap((size) => Array<number>(size).fill(6 / size));
}

// The spans of every card at the two- and three-column widths. The first `lead` cards are a fixed row (a third each
// when wide; at the medium width they pair up, an odd one spans the row); the rest are balanced rows below.
export function flowLayout(total: number, lead: number): { two: number[]; three: number[] } {
  const head = Math.min(lead, total);
  const rest = total - head;
  return {
    two: [...flowSpans(head, 2), ...flowSpans(rest, 2)],
    three: [...flowSpans(head, 3), ...flowSpans(rest, 3)],
  };
}
