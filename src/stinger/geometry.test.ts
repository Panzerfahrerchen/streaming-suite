import { describe, it, expect } from 'vitest';
import { stingerState, cubicBezier, TOTAL_MS, CUT_MS, FPS, FRAME_COUNT, W, H, LEAN, LINE_WIDTH, LINE1_END_MS, LINE2_START_MS, LINE2_END_MS } from './geometry.ts';

describe('stinger timeline', () => {
  it('is ~650 ms at 60 fps = 39 frames, with the OBS transition point at 380 ms', () => {
    expect([TOTAL_MS, FPS, FRAME_COUNT, CUT_MS]).toEqual([650, 60, 39, 380]);
  });
  it('lines are white-ish 1.4 % of the width and lean by 20 % of the width', () => {
    expect(LINE_WIDTH).toBeCloseTo(26.88, 2);
    expect(LEAN).toBe(384);
  });
});

describe('cubicBezier', () => {
  it('runs from 0 to 1 and is monotonic for both stinger easings', () => {
    for (const e of [cubicBezier(0.5, 0, 0.85, 0.55), cubicBezier(0.15, 0.55, 0.35, 1)]) {
      expect(e(0)).toBe(0);
      expect(e(1)).toBe(1);
      let prev = 0;
      for (let x = 0; x <= 1; x += 0.05) { const y = e(x); expect(y).toBeGreaterThanOrEqual(prev - 1e-9); prev = y; }
    }
  });
  it('accelerates (line 1) and decelerates (line 2)', () => {
    expect(cubicBezier(0.5, 0, 0.85, 0.55)(0.5)).toBeLessThan(0.5);
    expect(cubicBezier(0.15, 0.55, 0.35, 1)(0.5)).toBeGreaterThan(0.5);
  });
});

describe('stingerState', () => {
  it('draws nothing on the first and the last frame, so neither scene flashes', () => {
    expect(stingerState(0).panel).toBeNull();
    expect(stingerState(((FRAME_COUNT - 1) / FPS) * 1000).panel).toBeNull();
    expect(stingerState(TOTAL_MS).panel).toBeNull();
  });
  it('covers the whole frame from the end of line 1 to the start of line 2, including the cut', () => {
    for (const t of [LINE1_END_MS, CUT_MS, LINE2_START_MS]) {
      const [tl, tr, br, bl] = stingerState(t).panel as [number, number, number, number];
      expect(tl).toBeLessThanOrEqual(0);
      expect(bl).toBeLessThanOrEqual(0);
      expect(tr).toBeGreaterThanOrEqual(W);
      expect(br).toBeGreaterThanOrEqual(W);
    }
    expect(CUT_MS).toBeGreaterThan(LINE1_END_MS);
    expect(CUT_MS).toBeLessThan(LINE2_START_MS);
  });
  it('line 1 only moves right, with the panel following it', () => {
    let prev = -Infinity;
    for (let t = 0; t <= LINE1_END_MS; t += 10) { const s = stingerState(t); expect(s.line1).toBeGreaterThanOrEqual(prev); prev = s.line1; }
    const mid = stingerState(200);
    expect(mid.panel![2]).toBe(mid.line1);
    expect(mid.panel![1]).toBe(mid.line1 + LEAN);
  });
  it('line 2 starts at full speed and ends at the right edge, its panel edge following it', () => {
    const start = stingerState(LINE2_START_MS + 10).line2 - stingerState(LINE2_START_MS).line2;
    const end = stingerState(LINE2_END_MS).line2 - stingerState(LINE2_END_MS - 10).line2;
    expect(start).toBeGreaterThan(end * 3);
    expect(stingerState(LINE2_END_MS).line2).toBe(W);
    const mid = stingerState(500);
    expect(mid.panel![3]).toBe(mid.line2);
    expect(mid.panel![0]).toBe(mid.line2 + LEAN);
  });
  it('clamps times outside the timeline', () => {
    expect(stingerState(-50)).toEqual(stingerState(0));
    expect(stingerState(5000)).toEqual(stingerState(TOTAL_MS));
  });
  it('uses the full height', () => { expect(H).toBe(1080); });
});
