import { describe, it, expect } from 'vitest';
import {
  ALERT_PLACEMENTS, resolveSource, resolvePlacement, resolveEmbedSize, nativeBox, slideFrom, embedBox
} from './alertPlacement.ts';

describe('alert source, placement and size fallbacks', () => {
  it('defaults the source to native', () => {
    expect(resolveSource(undefined)).toBe('native');
    expect(resolveSource('x')).toBe('native');
    expect(resolveSource('thirdparty')).toBe('thirdparty');
  });
  it('defaults the placement to top-left and keeps every known spot', () => {
    expect(resolvePlacement(undefined)).toBe('top-left');
    expect(resolvePlacement('middle')).toBe('top-left');
    for (const p of ALERT_PLACEMENTS) expect(resolvePlacement(p)).toBe(p);
  });
  it('defaults the embed size to 100 and keeps 75 and 50', () => {
    expect(resolveEmbedSize(undefined)).toBe(100);
    expect(resolveEmbedSize(60)).toBe(100);
    expect(resolveEmbedSize('75')).toBe(100);
    expect(resolveEmbedSize(75)).toBe(75);
    expect(resolveEmbedSize(50)).toBe(50);
  });
  it('lists the six spots in panel order', () => {
    expect(ALERT_PLACEMENTS).toEqual(['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']);
  });
});

describe('nativeBox', () => {
  it('anchors 48px from the chosen edges', () => {
    expect(nativeBox('top-left')).toEqual({ left: 48, top: 48 });
    expect(nativeBox('bottom-right')).toEqual({ right: 48, bottom: 48 });
  });
  it('centers horizontally for the center spots', () => {
    expect(nativeBox('top-center')).toEqual({ left: '50%', top: 48, transform: 'translateX(-50%)' });
    expect(nativeBox('bottom-center')).toEqual({ left: '50%', bottom: 48, transform: 'translateX(-50%)' });
  });
});

describe('slideFrom', () => {
  it('slides vertically for the center spots and from the side for the corners', () => {
    expect(slideFrom('top-center')).toBe('top');
    expect(slideFrom('bottom-center')).toBe('bottom');
    expect(slideFrom('top-left')).toBe('left');
    expect(slideFrom('bottom-left')).toBe('left');
    expect(slideFrom('top-right')).toBe('right');
    expect(slideFrom('bottom-right')).toBe('right');
  });
});

describe('embedBox', () => {
  const W = { left: 960, center: 1040, right: 1120 } as const;
  const H = { top: 540, bottom: 600 } as const;
  const RATIO: Record<string, number> = {
    'top-left': 960 / 540, 'top-center': 1040 / 540, 'top-right': 1120 / 540,
    'bottom-left': 960 / 600, 'bottom-center': 1040 / 600, 'bottom-right': 1120 / 600
  };
  const spots = ALERT_PLACEMENTS.map((p) => [p, p.split('-')[0] as keyof typeof H, p.split('-')[1] as keyof typeof W] as const);

  it('is the edge cell of the spot at 100 % (snippets already pasted depend on these frame sizes: a change is breaking)', () => {
    expect(embedBox('top-left', 100)).toEqual({ left: 0, top: 0, width: 960, height: 540, transform: 'scale(1)', transformOrigin: 'top left' });
    expect(embedBox('top-center', 100)).toMatchObject({ left: 440, top: 0, width: 1040, height: 540 });
    expect(embedBox('top-right', 100)).toMatchObject({ left: 800, top: 0, width: 1120, height: 540 });
    expect(embedBox('bottom-left', 100)).toMatchObject({ left: 0, top: 480, width: 960, height: 600 });
    expect(embedBox('bottom-center', 100)).toMatchObject({ left: 440, top: 480, width: 1040, height: 600 });
    expect(embedBox('bottom-right', 100)).toMatchObject({ left: 800, top: 480, width: 1120, height: 600 });
  });
  it.each(spots)('%s keeps its visual size, ratio and edges at 100, 75 and 50 %%', (p, v, h) => {
    for (const size of [100, 75, 50] as const) {
      const b = embedBox(p, size);
      const k = size / 100;
      expect(b.transform).toBe(`scale(${k})`);
      expect(b.width * k).toBeCloseTo(W[h]);
      expect(b.height * k).toBeCloseTo(H[v]);
      expect(b.width / b.height).toBeCloseTo(RATIO[p]!, 9);
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.top).toBeGreaterThanOrEqual(0);
      expect(b.left + W[h]).toBeLessThanOrEqual(1920);
      expect(b.top + H[v]).toBeLessThanOrEqual(1080);
      if (h === 'right') expect(b.left + W[h]).toBe(1920);
      if (h === 'left') expect(b.left).toBe(0);
      if (h === 'center') expect(b.left + W[h] / 2).toBe(960);
      if (v === 'bottom') expect(b.top + H[v]).toBe(1080);
      if (v === 'top') expect(b.top).toBe(0);
    }
  });
  it('the six ratios are at least 0.04 apart (the snippet bands are +-0.02 around them)', () => {
    const r = Object.values(RATIO).sort((a, b) => a - b);
    for (let i = 1; i < r.length; i++) expect(r[i]! - r[i - 1]!).toBeGreaterThan(0.04);
  });
  it('a smaller size lays the provider out on a bigger frame and draws it scaled down', () => {
    expect(embedBox('top-left', 75)).toMatchObject({ width: 1280, height: 720, transform: 'scale(0.75)' });
    expect(embedBox('bottom-right', 50)).toMatchObject({ left: 800, top: 480, width: 2240, height: 1200, transform: 'scale(0.5)' });
  });
});
