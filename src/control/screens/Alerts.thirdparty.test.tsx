// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AlertsPanel, type AlertsMap } from './Alerts.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root; let el: HTMLDivElement; let save: ReturnType<typeof vi.fn>;
async function mount(source: string) {
  globalThis.fetch = (() => Promise.resolve({ ok: true, json: () => Promise.resolve(['ding.mp3']) })) as unknown as typeof fetch;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(<AlertsPanel stored={undefined} defaults={undefined} connected save={save as unknown as (n: AlertsMap) => unknown} source={source} />); });
}
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); save = vi.fn(() => Promise.resolve()); });
afterEach(() => { act(() => root.unmount()); el.remove(); vi.useRealTimers(); });

const rowBtn = (title: string) => [...el.querySelectorAll<HTMLButtonElement>('button.ar-sum')].find((b) => b.textContent!.includes(title))!;
const open = (title: string) => act(async () => { rowBtn(title).click(); });
const field = (label: string) => [...el.querySelectorAll('label.lbl')].find((l) => l.textContent!.startsWith(label))?.querySelector('input,select') ?? null;
const type = (node: Element, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('Alerts screen in third-party mode', () => {
  it('rows open and the text fields are editable and saved', async () => {
    await mount('thirdparty');
    expect(rowBtn('Follow').disabled).toBe(false);
    await open('Follow');
    expect(rowBtn('Follow').getAttribute('aria-expanded')).toBe('true');
    for (const l of ['Überschrift', 'Zeile darunter', 'Marker-Notiz']) expect(field(l), l).not.toBeNull();
    await act(async () => { type(field('Überschrift')!, 'Frisch dabei'); });
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(save.mock.calls.at(-1)![0].follow.label).toBe('Frisch dabei');
    await act(async () => { type(field('Marker-Notiz')!, 'hi'); });
    await act(async () => { vi.advanceTimersByTime(400); });
    expect(save.mock.calls.at(-1)![0].follow.note).toBe('hi');
  });
  it('on/off and Test stay disabled', async () => {
    await mount('thirdparty');
    expect((el.querySelector('[aria-label="Raid: aktiviert"]') as HTMLInputElement).disabled).toBe(true);
    expect((el.querySelector('[aria-label="Raid: Test"]') as HTMLButtonElement).disabled).toBe(true);
  });
  it('the opened row hides sound, volume and the placeholder chips and says why', async () => {
    await mount('thirdparty');
    await open('Follow');
    expect(field('Sound')).toBeNull();
    expect(field('Lautstärke')).toBeNull();
    expect(el.textContent).not.toContain('Einfügen:');
    expect(el.textContent).toContain('Platzhalter wie {n} gehen im Theme-CSS verloren, dort steht der Text fest.');
    expect(el.textContent).toContain('Ton macht der Drittanbieter');
  });
  it('native mode keeps sound, volume, chips and an active checkbox and Test', async () => {
    await mount('native');
    await open('Follow');
    expect(field('Sound')).not.toBeNull();
    expect(field('Lautstärke')).not.toBeNull();
    expect(el.textContent).toContain('Einfügen:');
    expect(el.textContent).not.toContain('Platzhalter wie');
    expect((el.querySelector('[aria-label="Raid: aktiviert"]') as HTMLInputElement).disabled).toBe(false);
    expect((el.querySelector('[aria-label="Raid: Test"]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('Alerts screen in third-party mode: nothing about local testing or sound', () => {
  const html = renderToStaticMarkup(
    <AlertsPanel stored={{}} defaults={{}} connected={false} save={() => Promise.resolve()} source="thirdparty" ready />
  );
  it('does not show the "connect Twitch, testing works now" banner', () => {
    expect(html).not.toContain('Echte Alerts kommen erst');
    expect(html).not.toContain('Testen geht schon jetzt');
  });
  it('does not show the sound column or the sound names', () => {
    expect(html).not.toContain('>SOUND<');
    expect(html).not.toContain('kein Sound');
  });
});
