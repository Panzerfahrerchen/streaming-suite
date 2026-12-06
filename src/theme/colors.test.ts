import { describe, it, expect } from 'vitest';
import { ACCENT_PRESETS, MAIN_PRESETS, DEFAULT_ACCENT, DEFAULT_MAIN, contrast, derivePanel, deriveTheme, inkOn, isHex, mix, readableOn, type Ground } from './colors.ts';

describe('colors', () => {
  it('mixes linearly and validates hex', () => {
    expect(mix('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(isHex('#D3A54A')).toBe(true);
    expect(isHex('D3A54A')).toBe(false);
    expect(isHex('#D3A5')).toBe(false);
    expect(isHex(12)).toBe(false);
  });

  it('picks dark or white ink by contrast', () => {
    expect(inkOn('#FFFFFF')).toBe('#0F1013');
    expect(inkOn('#000000')).toBe('#FFFFFF');
  });

  it('mixes a low-contrast colour toward the ground text until it reads', () => {
    expect(readableOn('#F2F3F5', '#EEF0F3')).not.toBe('#F2F3F5');
    expect(contrast(readableOn('#F2F3F5', '#EEF0F3'), '#EEF0F3')).toBeGreaterThanOrEqual(3);
    expect(readableOn('#A8E6FF', '#0F1013')).toBe('#A8E6FF');
  });

  it('falls back to the defaults for invalid hex', () => {
    const t = deriveTheme('nope', '#12', 'dark');
    expect(t.main).toBe(DEFAULT_MAIN);
    expect(t.accent).toBe(DEFAULT_ACCENT);
  });

  for (const ground of ['dark', 'light'] as Ground[]) {
    it(`every preset pair is readable on the ${ground} ground`, () => {
      for (const mp of MAIN_PRESETS) for (const ap of ACCENT_PRESETS) {
        const t = deriveTheme(mp.hex, ap.hex, ground);
        const label = `${mp.name}/${ap.name}`;
        expect(contrast(t.inkOnMain, t.main), label + ' ink on main').toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.accentText, t.ground), label + ' accent text').toBeGreaterThanOrEqual(3);
        expect(contrast(t.mainText, ground === 'light' ? t.surface : t.ground), label + ' main text').toBeGreaterThanOrEqual(3);
      }
    });
  }
});

describe('panel tokens', () => {
  for (const ground of ['dark', 'light'] as Ground[]) {
    it(`keep main and accent readable as text at 4.5:1 on every panel surface (${ground})`, () => {
      for (const mp of MAIN_PRESETS) for (const ap of ACCENT_PRESETS) {
        const t = deriveTheme(mp.hex, ap.hex, ground);
        const p = derivePanel(mp.hex, ap.hex, ground);
        for (const bg of [t.ground, t.surface, p.field]) {
          expect(contrast(p.mainText, bg), `${mp.name} on ${bg}`).toBeGreaterThanOrEqual(4.5);
          expect(contrast(p.accentText, bg), `${ap.name} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(t.text, p.field)).toBeGreaterThanOrEqual(7);
        expect(contrast(t.muted, p.field)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.uiBorder, t.surface)).toBeGreaterThanOrEqual(3); // control boundary
        expect(contrast(t.text, p.standA)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.text, p.standB)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
