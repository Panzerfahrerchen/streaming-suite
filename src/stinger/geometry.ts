// Stinger timeline: the double sweep. Line 1 accelerates across and pulls a dark panel behind it until the screen is
// covered (the cut happens under the panel); line 2 follows, starts at full speed, eases out and takes the panel away.
// Everything is a pure function of t (ms), so any frame can be drawn on its own.
export const TOTAL_MS = 650;
export const FPS = 60;
export const FRAME_COUNT = Math.round((TOTAL_MS / 1000) * FPS); // 39
// OBS cuts the scene here: the screen is fully covered from LINE1_END_MS to LINE2_START_MS.
export const CUT_MS = 380;

export const W = 1920;
export const H = 1080;
export const LEAN = 0.2 * W;        // a line's top edge sits 20 % of the width right of its bottom edge
export const LINE_WIDTH = 0.014 * W; // 1.4 % of the frame width, ~27 px
export const LINE_COLOR = '#FFFFFF';
export const PANEL_COLOR = '#0F1013'; // both grounds

export const LINE1_START_MS = 0;
export const LINE1_END_MS = 360;
export const LINE2_START_MS = 400;
export const LINE2_END_MS = 620;

// Where a line's bottom edge sits before it enters (its whole slanted body is left of the frame) and when it has left.
const OFF_LEFT = -(LEAN + LINE_WIDTH);
const OFF_RIGHT = W;

// CSS cubic-bezier(x1, y1, x2, y2) as a function of progress 0..1.
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const sample = (a: number, b: number, s: number) => 3 * a * (1 - s) ** 2 * s + 3 * b * (1 - s) * s ** 2 + s ** 3;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let s = x;
    for (let i = 0; i < 40; i++) {
      s = (lo + hi) / 2;
      if (sample(x1, x2, s) < x) lo = s; else hi = s;
    }
    return sample(y1, y2, s);
  };
}
const ease1 = cubicBezier(0.5, 0, 0.85, 0.55);
const ease2 = cubicBezier(0.15, 0.55, 0.35, 1);

const progress = (t: number, from: number, to: number): number => Math.max(0, Math.min(1, (t - from) / (to - from)));

// x = the bottom edge of each line; the top edge is LEAN to the right. The panel lies between the two lines.
export function stingerState(tMs: number): { line1: number; line2: number; panel: [number, number, number, number] | null } {
  const t = Math.max(0, Math.min(TOTAL_MS, tMs));
  const line1 = OFF_LEFT + (OFF_RIGHT - OFF_LEFT) * ease1(progress(t, LINE1_START_MS, LINE1_END_MS));
  const line2 = OFF_LEFT + (OFF_RIGHT - OFF_LEFT) * ease2(progress(t, LINE2_START_MS, LINE2_END_MS));
  // panel corners as [topLeft, topRight, bottomRight, bottomLeft] x values; null when nothing is covered
  const covered = line1 > OFF_LEFT && line2 < OFF_RIGHT;
  return { line1, line2, panel: covered ? [line2 + LEAN, line1 + LEAN, line1, line2] : null };
}
