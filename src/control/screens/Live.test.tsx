import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CountdownCard from './live/CountdownCard.tsx';
import CameraCard from './live/CameraCard.tsx';
import AlertTestCard from './live/AlertTestCard.tsx';
import InfoCardsCard from './live/InfoCardsCard.tsx';
import { pickAction, POSITIONS } from './live/helpers.ts';
import { setTree } from '../../state/store.ts';
import { setClockOffset } from '../../state/clock.ts';

describe('pickAction', () => {
  it('turns minutes into the stored seconds', () => {
    expect(pickAction(5)).toEqual({ seconds: 300 });
    expect(pickAction(10)).toEqual({ seconds: 600 });
  });
});

describe('CountdownCard', () => {
  const NOW = new Date('2026-01-15T12:00:00Z').getTime();
  const html = (slice, custom) => renderToStaticMarkup(<CountdownCard slice={slice} initialCustom={custom} />);
  const shown = (out) => /font-variant-numeric:tabular-nums[^"]*">(\d\d:\d\d)</.exec(out)[1];
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); setClockOffset(0); setTree({}); });
  afterEach(() => vi.useRealTimers());
  it('has the three presets in a 3-column grid with the stored one pressed', () => {
    const out = html({ seconds: 300 });
    expect(out).toContain('repeat(3, minmax(0, 1fr))');
    expect(out).toMatch(/aria-pressed="true"[^>]*>5 min/);
    expect(out).toMatch(/aria-pressed="false"[^>]*>3 min/);
    expect(out).toMatch(/aria-pressed="false"[^>]*>10 min/);
  });
  it('has the custom time as three fields: hours, minutes, seconds', () => {
    const out = html({ seconds: 300 });
    expect((out.match(/<input/g) || [])).toHaveLength(3);
    for (const label of ['Stunden', 'Minuten', 'Sekunden']) expect(out).toContain('aria-label="' + label + '"');
    expect(out).not.toMatch(/>Starten<\/button>[\s\S]*>Starten<\/button>/); // one start button, not two
  });
  it('shows a hint for an invalid custom time, quietly (no alert role while typing)', () => {
    const out = html({ seconds: 300 }, { h: '25', m: '', s: '' });
    expect(out).toContain('Zeit zwischen 1 Sekunde und 24 Stunden');
    expect(out).not.toContain('role="alert"');
  });
  it('typing a custom time turns the presets off: the custom time is what counts', () => {
    expect(html({ seconds: 300 })).toMatch(/aria-pressed="true"[^>]*>5 min/);
    expect(html({ seconds: 300 }, { h: '', m: '7', s: '30' })).not.toMatch(/aria-pressed="true"/);
  });
  it('previews the typed time as the next start, before it has been saved', () => {
    expect(shown(html({ seconds: 300 }, { h: '', m: '7', s: '30' }))).toBe('07:30');
    expect(html({ seconds: 300 }, { h: '1', m: '', s: '' })).toContain('1:00:00');
  });
  it('a stored duration that is no preset stays in the fields, and no preset is pressed', () => {
    const out = html({ seconds: 450 });
    expect(out).not.toMatch(/aria-pressed="true"/);
    expect(out).toMatch(/aria-label="Minuten"[^>]*value="07"/);
    expect(out).toMatch(/aria-label="Sekunden"[^>]*value="30"/);
    expect(html({ seconds: 3900 })).toMatch(/aria-label="Stunden"[^>]*value="1"/);
  });
  it('a stored preset leaves the fields empty', () => {
    expect(html({ seconds: 300 })).toMatch(/aria-label="Minuten"[^>]*value=""/);
  });
  it('the presets show the stored duration while a countdown runs, whatever length that run has', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 400_000, seconds: 450 } } } }); // a custom 7:30 run
    expect(html({ seconds: 300 })).toMatch(/aria-pressed="true"[^>]*>5 min/);
    expect(html({ seconds: 600 })).toMatch(/aria-pressed="true"[^>]*>10 min/);
  });
  it('a running countdown on the default duration leaves its preset pressed', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 200_000, seconds: 300 } } } });
    expect(html({ seconds: 300 })).toMatch(/aria-pressed="true"[^>]*>5 min/);
  });
  it('before the first start it shows the default duration and the button reads Starten', () => {
    const out = html({ seconds: 300 });
    expect(shown(out)).toBe('05:00');
    expect(out).toMatch(/btn p[^>]*>Starten</);
    expect(out).not.toContain('>Neu starten<');
  });
  it('while a countdown runs it shows the time left and the button reads Neu starten', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 200_000, seconds: 300 } } } });
    const out = html({ seconds: 300 });
    expect(shown(out)).toBe('03:20');
    expect(out).toMatch(/btn p[^>]*>Neu starten</);
  });
  it('shows the same time after navigating away and back, and when the default changes meanwhile', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 200_000, seconds: 300 } } } });
    const first = shown(html({ seconds: 300 }));
    expect(shown(html({ seconds: 300 }))).toBe(first); // a fresh mount of the card
    expect(shown(html({ seconds: 600 }))).toBe(first); // the default edited while it runs
  });
  it('once it has run out the button reads Starten again and the card previews the selected time', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW - 1_000, seconds: 300 } } } });
    const out = html({ seconds: 300 });
    expect(shown(out)).toBe('05:00');
    expect(html({ seconds: 600 })).toMatch(/tabular-nums[^"]*">10:00</);
    expect(out).toMatch(/btn p[^>]*>Starten</);
    expect(out).toContain('Vorschau: nächster Start');
  });
  it('keeps the row stable when the time gets longer: the number shrinks instead of pushing the button', () => {
    const size = (out) => Number(/font-size:(\d+)px;font-weight:800/.exec(out)[1]);
    expect(size(html({ seconds: 300 }))).toBe(64); // 05:00
    expect(size(html({ seconds: 300 }, { h: '1', m: '', s: '' }))).toBe(48); // 1:00:00
    expect(size(html({ seconds: 300 }, { h: '12', m: '', s: '' }))).toBe(42); // 12:00:00
    setTree({ starting: { timer: { run: { endsAt: NOW + 3_900_000, seconds: 3900 } } } });
    expect(size(html({ seconds: 3900 }))).toBe(48); // 1:05:00 while it runs
  });
  it('the preview is dimmed, the running countdown is not', () => {
    expect(html({ seconds: 300 })).toMatch(/color:var\(--muted\);font-variant-numeric:tabular-nums[^"]*">05:00</);
    setTree({ starting: { timer: { run: { endsAt: NOW + 100_000, seconds: 300 } } } });
    expect(html({ seconds: 300 })).not.toMatch(/color:var\(--muted\);font-variant-numeric:tabular-nums[^"]*">/);
  });
  it('before the first start it says the time shown is a preview', () => {
    expect(html({ seconds: 300 })).toContain('Vorschau: nächster Start');
  });
  it('while it runs it names the duration of the next start, highlighted only when that differs from the run', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 100_000, seconds: 300 } } } });
    const same = html({ seconds: 300 });
    expect(same).toContain('Nächster Start: 05:00');
    expect(same).not.toContain('Ab dem nächsten Start');
    const differs = html({ seconds: 180 });
    expect(differs).toContain('Ab dem nächsten Start: 03:00');
    expect(differs).toMatch(/color:var\(--p-accent\)[^>]*>Ab dem nächsten Start/);
  });
  it('shows no hint for a valid custom time', () => {
    expect(html({ seconds: 300 }, { h: '', m: '7', s: '30' })).not.toContain('Zeit zwischen');
  });
  it('links to the scene editor', () => {
    expect(html({ seconds: 300 })).toContain('href="/control/scenes/starting/"');
  });
});

describe('CameraCard', () => {
  it('lays the six positions out like the screen, plus fullscreen, with the active one pressed', () => {
    const out = renderToStaticMarkup(<CameraCard position="middle-right" />);
    expect(POSITIONS.map((p) => p.value)).toEqual(['top-left', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-right']);
    expect(out).toMatch(/aria-pressed="true"[^>]*>Mitte rechts/);
    expect(out).toContain('Vollbild');
  });
  it('marks Vollbild pressed for fullscreen', () => {
    expect(renderToStaticMarkup(<CameraCard position="fullscreen" />)).toMatch(/aria-pressed="true"[^>]*>Vollbild/);
  });
});

describe('AlertTestCard', () => {
  it('has all seven test buttons and the custom alert row', () => {
    const out = renderToStaticMarkup(<AlertTestCard />);
    for (const n of ['Follow', 'Sub', 'Resub', 'Sub-Bomb', 'Sub-Geschenk', 'Bits', 'Raid']) expect(out).toContain('>' + n + '<');
    expect(out).toContain('Eigener Alert');
    expect(out).toContain('Anzeigen');
  });
});

describe('InfoCardsCard', () => {
  const cfg = { cards: [{ command: '!discord', title: 'Discord', sub: 'Komm rein', note: '' }, { command: '!socials', title: '', sub: '', note: '' }], showSeconds: 12, gapSeconds: 90 };
  it('lists cards with Jetzt zeigen and flags empty ones with a link to edit', () => {
    const out = renderToStaticMarkup(<InfoCardsCard config={cfg} />);
    expect(out).toContain('Jetzt zeigen');
    expect(out).toContain('Titel fehlt – Karte ist leer');
    expect(out).toContain('href="/control/commands/"');
  });
  it('copes with an empty deck', () => {
    expect(renderToStaticMarkup(<InfoCardsCard config={{ ...cfg, cards: [] }} />)).toContain('Noch keine Karten');
  });
});

describe('Live-Steuerung layout', () => {
  it('the six small cards sit in the flow grid (countdown, camera and alert position as the top row, balanced rows below); the wide cards follow in their own grid', async () => {
    const { Screen } = await import('./Live.tsx');
    setTree({});
    const out = renderToStaticMarkup(<Screen />);
    const pairs = /<div class="grid flow">(.*?)<\/div><\/div><div class="grid">/s.exec(out);
    expect(pairs).not.toBeNull();
    const titles = ['>Countdown<', '>Kamera<', '>Alert-Position<', '>Kategorie: ', '>Stream-Titel<', '>Chat<'];
    for (const title of titles) expect(pairs![1]).toContain(title);
    const at = titles.map((t) => pairs![1].indexOf(t));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(pairs![1]).not.toContain('Alert testen');
    const below = out.slice(out.indexOf('<div class="grid">'));
    expect(below).toContain('Alert testen');
    expect(below).not.toContain('Alert-Position');
  });
});
