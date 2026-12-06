// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, type ReactNode } from 'react';
import type { AlertEmbedInfo } from '../../../../shared/types';

vi.mock('../../save.ts', () => ({ savePatch: vi.fn(() => Promise.resolve()) }));
import { savePatch } from '../../save.ts';
import AlertSceneCard from '../scene/AlertSceneCard.tsx';
import { setTree } from '../../../state/store.ts';
import { AlertsPanel } from '../Alerts.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SECRET = 'https://streamlabs.com/alert-box/v3/SECRET-TOKEN-123';
const info = (over: Partial<AlertEmbedInfo> = {}): AlertEmbedInfo => ({
  donation: { set: false, host: null }, full: { set: false, host: null }, secrets: { state: 'ready', backend: 'fake' }, ...over,
});

let root: Root; let el: HTMLDivElement; let posts: [string, unknown][]; let current: AlertEmbedInfo; let postStatus: number;
async function mount(node: ReactNode) {
  posts = [];
  globalThis.fetch = vi.fn((url: string, opts?: RequestInit) => {
    if (opts?.method === 'POST') {
      posts.push([url, JSON.parse(String(opts.body))]);
      return Promise.resolve({ ok: postStatus < 400, status: postStatus, json: () => Promise.resolve({ ok: postStatus < 400 }) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve(url === '/api/alerts/embed' ? current : []) });
  }) as unknown as typeof fetch;
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(node); });
}
beforeEach(() => { current = info(); postStatus = 200; vi.mocked(savePatch).mockClear(); });
afterEach(() => { act(() => root.unmount()); el.remove(); });

const card = (source = 'native') => { setTree({ __global__: { alertSource: source, alertPlacement: 'top-left', alertEmbedSize: 100 } }); return <AlertSceneCard />; };
const input = (label: string) => el.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const type = (node: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const btn = (name: string) => [...el.querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
const text = () => el.textContent ?? '';

describe('SourceCard url fields', () => {
  it('native mode: saving "Nur Spenden" posts the donation slot, "Alle Alerts" is not shown', async () => {
    await mount(card());
    expect(input('Alle Alerts')).toBeNull();
    expect(input('Nur Spenden (optional)').disabled).toBe(false);
    await act(async () => { type(input('Nur Spenden (optional)'), SECRET); });
    await act(async () => { btn('Nur Spenden (optional): Speichern').click(); });
    expect(posts).toEqual([['/api/alerts/embed', { slot: 'donation', url: SECRET }]]);
  });

  it('third-party mode: saving "Alle Alerts" posts the full slot, "Nur Spenden" is disabled with the hint', async () => {
    await mount(card('thirdparty'));
    expect(input('Nur Spenden (optional)')).toBeNull();
    expect(text()).not.toContain('nicht verwendet');
    await act(async () => { type(input('Alle Alerts'), SECRET); });
    await act(async () => { btn('Alle Alerts: Speichern').click(); });
    expect(posts).toEqual([['/api/alerts/embed', { slot: 'full', url: SECRET }]]);
  });

  it('is write-only: the field is empty after saving and the URL is never rendered', async () => {
    await mount(card('thirdparty'));
    await act(async () => { type(input('Alle Alerts'), SECRET); });
    current = info({ full: { set: true, host: 'streamlabs.com' } });
    await act(async () => { btn('Alle Alerts: Speichern').click(); });
    expect(input('Alle Alerts').value).toBe('');
    expect(input('Alle Alerts').type).toBe('password');
    expect(text()).toContain('URL gespeichert · streamlabs.com');
    expect(el.innerHTML).not.toContain('SECRET-TOKEN');
  });

  it('shows "nicht verbunden" and no Entfernen when nothing is stored', async () => {
    await mount(card());
    expect(text()).toContain('nicht verbunden');
    expect(btn('Entfernen')).toBeUndefined();
  });

  it('Entfernen posts the slot to the remove route', async () => {
    current = info({ donation: { set: true, host: 'streamlabs.com' } });
    await mount(card());
    await act(async () => { btn('Entfernen').click(); });
    expect(posts).toEqual([['/api/alerts/embed/remove', { slot: 'donation' }]]);
  });

  it('a stored URL of the hidden slot stays stored and shows again when the mode switches', async () => {
    current = info({ full: { set: true, host: 'streamelements.com' } });
    await mount(card());
    expect(input('Alle Alerts')).toBeNull();
    expect(text()).not.toContain('streamelements.com');
    act(() => root.unmount()); el.remove();
    await mount(card('thirdparty'));
    expect(text()).toContain('URL gespeichert · streamelements.com');
  });

  it('a 503 on save shows the error note and does not throw', async () => {
    postStatus = 503;
    await mount(card());
    await act(async () => { type(input('Nur Spenden (optional)'), SECRET); });
    await act(async () => { btn('Nur Spenden (optional): Speichern').click(); });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Das hat nicht geklappt');
    expect(input('Nur Spenden (optional)').value).toBe(SECRET);
  });

  it('shows an error note when the secret store is unavailable', async () => {
    current = info({ secrets: { state: 'unavailable', backend: 'unavailable' } });
    await mount(card());
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Schlüsselbund');
  });

  it('third-party mode without a URL warns that no alerts appear', async () => {
    await mount(card('thirdparty'));
    expect(text()).toContain('Noch keine URL: es erscheinen keine Alerts');
  });
});

describe('Alert scene cards: source, placement, size', () => {
  it('the placement is its own card after the source card and holds the six spots', async () => {
    await mount(card());
    const cards = [...el.querySelectorAll('section.card')];
    expect(cards.map((c) => c.querySelector('h2')?.textContent)).toEqual(['Alert-Quelle', 'Position der Alerts']);
    expect(cards[1]!.textContent).toContain('Wo Alerts im Bild erscheinen.');
    expect(cards[0]!.querySelector('[role="radiogroup"][aria-label="Position der Alerts"]')).toBeNull();
    expect(cards[1]!.querySelectorAll('[role="radiogroup"][aria-label="Position der Alerts"] [role="radio"]')).toHaveLength(6);
    expect(cards[1]!.querySelector('input')).toBeNull();
  });

  it('picking Drittanbieter saves alertSource', async () => {
    await mount(card());
    await act(async () => { btn('Drittanbieter').click(); });
    expect(savePatch).toHaveBeenCalledWith('__global__', 'alertSource', 'thirdparty', false);
  });

  it('picking "Unten Mitte" saves alertPlacement', async () => {
    await mount(card());
    const group = el.querySelector('[role="radiogroup"][aria-label="Position der Alerts"]')!;
    expect(group.querySelectorAll('[role="radio"]')).toHaveLength(6);
    await act(async () => { btn('Unten Mitte').click(); });
    expect(savePatch).toHaveBeenCalledWith('__global__', 'alertPlacement', 'bottom-center', false);
  });

  it('size and fade hint show only when a URL for the current mode is set', async () => {
    await mount(card('thirdparty'));
    expect(text()).not.toContain('Fade-In');
    expect(btn('75 %')).toBeUndefined();
    act(() => root.unmount()); el.remove();
    current = info({ full: { set: true, host: 'streamlabs.com' } });
    await mount(card('thirdparty'));
    expect(text()).toContain('Fade-In und Fade-Out im Alert-Editor aktivieren, damit Alerts weich ein- und ausblenden.');
    await act(async () => { btn('75 %').click(); });
    expect(savePatch).toHaveBeenCalledWith('__global__', 'alertEmbedSize', 75, false);
  });

  it('a URL only in the unused slot does not count', async () => {
    current = info({ full: { set: true, host: 'streamlabs.com' } });
    await mount(card('native'));
    expect(btn('75 %')).toBeUndefined();
  });
});

describe('Alerts list in third-party mode', () => {
  it('toggles and test buttons are inert, rows stay openable, and a note says why, without the source card', async () => {
    await mount(<AlertsPanel stored={undefined} defaults={undefined} connected save={() => Promise.resolve()} source="thirdparty" />);
    expect(text()).toContain('Alerts kommen jetzt vom Drittanbieter');
    expect(el.querySelector('[aria-label="Alert-Quelle und Position"]')).toBeNull();
    const tests = [...el.querySelectorAll<HTMLButtonElement>('button[aria-label$=": Test"]')];
    const toggles = [...el.querySelectorAll<HTMLInputElement>('input[aria-label$=": aktiviert"]')];
    const sums = [...el.querySelectorAll<HTMLButtonElement>('button.ar-sum')];
    expect(tests.length).toBeGreaterThan(1);
    expect(toggles).toHaveLength(tests.length);
    expect(sums).toHaveLength(tests.length);
    for (const n of [...tests, ...toggles]) expect(n.disabled).toBe(true);
    for (const n of sums) expect(n.disabled).toBe(false);
  });
});
