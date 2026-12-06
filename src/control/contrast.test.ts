import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ACCENT_PRESETS, DEFAULT_ACCENT, DEFAULT_MAIN, MAIN_PRESETS, contrast, derivePanel, deriveTheme, inkOn, type Ground } from '../theme/colors.ts';
import { themeVars } from '../theme/useThemeVars.ts';
import { resolveLook } from '../theme/look.ts';

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const themeCss = read('../theme/theme.css');
const panelCss = read('./ui/panel.css');
const wizardCss = read('./wizard/wizard.css');

const GROUNDS: Ground[] = ['dark', 'light'];

// WCAG 2.1: 4.5:1 normal text, 3:1 for UI component boundaries and focus indicators. The panel follows the user's
// ground and main colour, so every preset pair is checked on both grounds.
describe.each(GROUNDS)('control panel colour contrast on the %s ground', (ground) => {
  for (const mp of MAIN_PRESETS) {
    it(`${mp.name}: text, links, fills and boundaries pass`, () => {
      const t = deriveTheme(mp.hex, DEFAULT_ACCENT, ground);
      const p = derivePanel(mp.hex, DEFAULT_ACCENT, ground);
      for (const [fg, bg, min] of [
        [t.text, t.ground, 7], [t.text, t.surface, 7], [t.body, t.surface, 7], [t.muted, t.surface, 4.5], [t.muted, t.ground, 4.5],
        [t.text, p.field, 7], [t.muted, p.field, 4.5], [p.mainText, t.surface, 4.5], [p.accentText, t.surface, 4.5], [p.warn, t.surface, 4.5], [p.warn, t.ground, 4.5], [p.warn, p.field, 4.5],
        [t.inkOnMain, t.main, 4.5], [t.text, p.standA, 4.5], [t.text, p.standB, 4.5]
      ] as [string, string, number][]) {
        expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
      }
      for (const [fg, bg] of [[p.uiBorder, t.surface], [p.uiBorder, p.field], [p.mainText, t.ground]] as [string, string][]) {
        expect(contrast(fg, bg), `${fg} against ${bg}`).toBeGreaterThanOrEqual(3);
      }
      expect(t.inkOnMain).toBe(inkOn(mp.hex));
    });
  }
});

describe('theme.css first-paint defaults', () => {
  it('match the derived default look, so the panel does not flash on load', () => {
    const vars = themeVars(resolveLook({}));
    for (const [name, value] of Object.entries(vars)) {
      if (name === '--chat-box') continue; // rgba, not a hex token
      const m = themeCss.match(new RegExp(name + ':\\s*(#[0-9A-Fa-f]{6})'));
      expect(m, name + ' is declared in theme.css').not.toBeNull();
      expect((m as RegExpMatchArray)[1]!.toLowerCase(), name).toBe(value.toLowerCase());
    }
  });
  it('uses the default main and accent', () => {
    expect(themeCss).toContain('--main: ' + DEFAULT_MAIN);
    expect(themeCss).toContain('--accent-fill: ' + DEFAULT_ACCENT);
  });
});

describe('no fixed brand colours in the panel CSS', () => {
  it.each([['panel.css', panelCss], ['wizard.css', wizardCss]])('%s only uses tokens (and the error red)', (_name, css) => {
    const hex = (css.match(/#[0-9A-Fa-f]{3,8}\b/g) ?? []).filter((h) => h.toUpperCase() !== '#E5484D');
    expect(hex).toEqual([]);
  });
  it('has no old BLENDE token left', () => {
    for (const css of [panelCss, wizardCss, themeCss]) expect(css).not.toMatch(/--(night|hull|frost|chalk|aperture|signal|iris-)/);
  });
  it('the banner error red keeps 3:1 on both grounds', () => {
    for (const ground of GROUNDS) expect(contrast('#E5484D', deriveTheme(DEFAULT_MAIN, DEFAULT_ACCENT, ground).ground)).toBeGreaterThanOrEqual(3);
  });
  it('follows the ground: the panel and wizard use the same ground tokens', () => {
    expect(panelCss).toContain('background: var(--ground)');
    expect(wizardCss).toContain('background: var(--ground)');
  });
});
