// Colour rules of the look: everything a scene or the panel needs is derived from main, accent and ground.
// Plain TypeScript, no dependencies. The readability self-check lives in colors.test.ts.

export type Ground = 'dark' | 'light';

export const GROUNDS = {
  dark:  { ground: '#0F1013', surface: '#17191D', line: '#24262C', muted: '#8D929C', body: '#C9CCD3', text: '#F2F3F5', cardMuted: '#4A4E57', chatBox: 'rgba(15,16,19,.88)' },
  light: { ground: '#EEF0F3', surface: '#FFFFFF', line: '#D5D8DE', muted: '#5E636E', body: '#3A3D45', text: '#121317', cardMuted: '#B4B8C0', chatBox: 'rgba(238,240,243,.92)' }
} as const;

export const MAIN_PRESETS = [
  { key: 'messing', name: 'Messing', hex: '#D3A54A' }, // default
  { key: 'flieder', name: 'Flieder', hex: '#A994E0' },
  { key: 'stahl', name: 'Stahl', hex: '#8FA3BF' },
  { key: 'altrosa', name: 'Altrosa', hex: '#E08AA3' }
] as const;

export const ACCENT_PRESETS = [
  { key: 'eis', name: 'Eis', hex: '#A8E6FF' }, // default
  { key: 'sonne', name: 'Sonne', hex: '#F5CF6B' },
  { key: 'zitrus', name: 'Zitrus', hex: '#CFE38A' },
  { key: 'kreide', name: 'Kreide', hex: '#F2F3F5' }
] as const;

export const DEFAULT_MAIN = '#D3A54A';
export const DEFAULT_ACCENT = '#A8E6FF';
const DARK_INK = '#0F1013';
const LIGHT_INK = '#FFFFFF';

const HEX = /^#[0-9a-fA-F]{6}$/;
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function toHex(c: number[]): string {
  return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Linear mix from a to b, t in 0..1.
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a), y = rgb(b);
  return toHex(x.map((v, i) => v + ((y[i] as number) - v) * t));
}

// WCAG relative luminance and contrast ratio.
export function luminance(hex: string): number {
  const w = [0.2126, 0.7152, 0.0722];
  return rgb(hex).reduce((sum, v, i) => {
    const c = v / 255;
    return sum + (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * (w[i] as number);
  }, 0);
}
export function contrast(a: string, b: string): number {
  const A = luminance(a), B = luminance(b);
  return (Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05);
}

// Text ON a colour fill (plates, timer chip, tags with a fill): dark or white, whichever reads better.
export function inkOn(fill: string): string {
  return contrast(fill, DARK_INK) >= contrast(fill, LIGHT_INK) ? DARK_INK : LIGHT_INK;
}

// A colour USED AS TEXT on a ground (marker notes, chat names, alert labels): kept as picked if it reaches
// `min` against the ground, otherwise mixed toward the ground's text colour in 5 % steps until it does.
export function readableOn(colour: string, ground: string, min = 3): string {
  if (contrast(colour, ground) >= min) return colour;
  const to = luminance(ground) > 0.5 ? GROUNDS.light.text : GROUNDS.dark.text;
  for (let k = 1; k <= 20; k++) {
    const m = mix(colour, to, k / 20);
    if (contrast(m, ground) >= min) return m;
  }
  return to;
}

// Everything a scene needs from the three user choices.
export function deriveTheme(main: string, accent: string, ground: Ground) {
  const g = GROUNDS[ground];
  const m = isHex(main) ? main.toUpperCase() : DEFAULT_MAIN;
  const a = isHex(accent) ? accent.toUpperCase() : DEFAULT_ACCENT;
  return {
    ...g,
    main: m,
    accent: a,
    inkOnMain: inkOn(m),
    inkOnAccent: inkOn(a),
    accentText: readableOn(a, g.ground),                                  // marker notes, VIP / host names
    mainText: readableOn(m, ground === 'light' ? g.surface : g.ground),  // mod names, alert labels, "CHAT"
    ringsOnGround: mix(g.ground, m, ground === 'light' ? 0.4 : 0.28),   // rings, Diagonal lines, Raster dots
    ringsOnMain: mix(m, DARK_INK, 0.22)                                   // Intermission ground, alert ring block
  };
}

// The control panel's extra tokens (it follows the same ground). Colours used as text there must reach 4.5:1 on every
// panel surface (page, card, field), a step above the scenes' 3:1.
export function derivePanel(main: string, accent: string, ground: Ground) {
  const g = GROUNDS[ground];
  const light = ground === 'light';
  const field = light ? '#FFFFFF' : mix(g.ground, '#000000', 0.3);
  const surfaces = [g.ground, g.surface, field];
  const readable = (c: string) => surfaces.reduce((acc, bg) => readableOn(acc, bg, 4.5), c);
  return {
    field,
    bar: light ? '#FFFFFF' : mix(g.ground, '#000000', 0.2),
    uiBorder: mix(g.ground, g.text, light ? 0.55 : 0.45),
    btnBorder: mix(g.ground, g.text, 0.18),
    sel: mix(g.surface, main, light ? 0.16 : 0.14),
    standA: mix(g.surface, main, 0.3),
    standB: mix(g.surface, accent, 0.3),
    mainText: readable(main),
    accentText: readable(accent),
    // warnings and problems: a fixed orange, independent of the user's colours (an accent can be pale, a main colour can be amber)
    warn: light ? '#A64D00' : '#F0883E'
  };
}
