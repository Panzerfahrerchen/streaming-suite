// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import WizardApp from './WizardApp.tsx';
import { setTree } from '../../state/store.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null; let el: HTMLElement | null;
let fetchMock: ReturnType<typeof vi.fn>;
let tree: Record<string, unknown>; let stateOk: boolean;
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const embed = { donation: { set: false }, full: { set: false }, secrets: { state: 'ready' } };

async function mount(step: 'alerts' | 'look') {
  window.history.replaceState(null, '', '/control/wizard/' + step + '/');
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root!.render(<WizardApp route={{ name: 'wizard', params: { step } }} />); });
  await act(async () => {});
  await act(async () => {});
}
beforeEach(() => {
  vi.stubGlobal('EventSource', class { close() {} });
  fetchMock = vi.fn(async (url: string, opts?: { method?: string }) => {
    if (url === '/api/alerts/embed') return json(embed);
    if (url === '/api/setup') return json({ completed: false, started: true, version: '1.2.3' });
    if (url === '/api/state' && opts?.method !== 'PATCH') return stateOk ? json(tree) : { ok: false, status: 500, json: async () => null };
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  setTree({}); tree = {}; stateOk = true;
});
afterEach(() => { if (root) act(() => root!.unmount()); el?.remove(); root = null; el = null; vi.unstubAllGlobals(); });
const btn = (t: string) => [...el!.querySelectorAll('button')].find((b) => b.textContent!.includes(t));

describe('Alerts step', () => {
  it('is step 4 with the heading, lead and the source choice', async () => {
    await mount('alerts');
    expect(el!.textContent).toContain('SCHRITT 4 VON 4');
    expect(el!.querySelector('h1')!.textContent).toBe('Alerts');
    expect(el!.textContent).toContain('Woher kommen die Alerts im Bild?');
    expect(el!.querySelector('[aria-current="step"]')!.textContent).toContain('Alerts');
    expect(btn('Eigene Alerts')).toBeDefined();
    expect(btn('Drittanbieter')).toBeDefined();
  });
  it('shows only the URL field of the current mode', async () => {
    await mount('alerts');
    const labels = () => [...el!.querySelectorAll('input[type="password"]')].map((i) => i.getAttribute('aria-label'));
    expect(labels()).toEqual(['Nur Spenden (optional)']);
    expect(el!.textContent).not.toContain('nicht verwendet');
    act(() => root!.unmount()); el!.remove();
    tree = { __global__: { alertSource: 'thirdparty' } };
    await mount('alerts');
    expect(labels()).toEqual(['Alle Alerts']);
  });
  it('saves alertSource when Drittanbieter is chosen', async () => {
    await mount('alerts');
    await act(async () => { btn('Drittanbieter')!.click(); });
    const bodies = fetchMock.mock.calls.filter(([u, o]) => u === '/api/state' && o?.method === 'PATCH').map(([, o]) => JSON.parse(o.body));
    expect(bodies[0]).toMatchObject({ scene: '__global__', keyPath: 'alertSource', value: 'thirdparty' });
  });
  const patches = () => fetchMock.mock.calls.filter(([u, o]) => u === '/api/state' && o?.method === 'PATCH').map(([, o]) => JSON.parse(o.body));
  it('Weiter without a choice saves Eigene Alerts (native), so the update check does not ask again', async () => {
    await mount('alerts');
    await act(async () => { btn('Weiter')!.click(); });
    expect(window.location.pathname).toBe('/control/wizard/done/');
    expect(patches()).toEqual([{ scene: '__global__', keyPath: 'alertSource', value: 'native', merge: false }]);
  });
  it.each(['thirdparty', 'native'])('Weiter keeps an existing alertSource %s and saves nothing', async (v) => {
    tree = { __global__: { alertSource: v } };
    await mount('alerts');
    await act(async () => { btn('Weiter')!.click(); });
    expect(window.location.pathname).toBe('/control/wizard/done/');
    expect(patches()).toEqual([]);
  });
  it('never blocks: when the state could not be loaded, Weiter goes to done without saving anything', async () => {
    stateOk = false;
    await mount('alerts');
    await act(async () => { btn('Weiter')!.click(); });
    expect(window.location.pathname).toBe('/control/wizard/done/');
    expect(patches()).toEqual([]);
  });
  it('Zurück goes to the look step', async () => {
    await mount('alerts');
    await act(async () => { btn('Zurück')!.click(); });
    expect(window.location.pathname).toBe('/control/wizard/look/');
  });
});
