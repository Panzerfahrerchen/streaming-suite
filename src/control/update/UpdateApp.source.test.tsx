// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import type { StateTree } from '../../../shared/types';
import UpdateApp from './UpdateApp.tsx';
import { setState } from '../../state/store.ts';
import { savePatch } from '../save.ts';

vi.mock('../save.ts', () => ({
  savePatch: vi.fn(async (scene: string, keyPath: string, value: unknown, merge?: boolean) => { setState(scene, keyPath, value, merge); }),
}));

// The store is never seeded here: the card must wait for this route's own /api/state load.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null; let el: HTMLElement | null;
let tree: StateTree; let heldState: Promise<unknown> | null; let posts: unknown[]; let postOk: boolean;
let check: unknown;
const reply = (ok: boolean, body: unknown) => ({ ok, status: ok ? 200 : 500, json: async () => body });
const OK = { twitch: { status: 'ok', code: 'login', login: 'meinkanal' }, obs: { status: 'ok', host: '127.0.0.1', port: 4455 }, camera: { status: 'ok', source: 'Cam' } };
const OBS_DOWN = { ...OK, obs: { status: 'problem', host: '127.0.0.1', port: 4455, error: 'x' } };

beforeEach(() => {
  tree = {}; heldState = null; posts = []; postOk = true; check = OK;
  vi.mocked(savePatch).mockClear();
  vi.stubGlobal('EventSource', class { close() {} });
  vi.stubGlobal('fetch', vi.fn(async (url: string, opts?: { method?: string; body?: string }) => {
    const method = opts?.method || 'GET';
    if (url === '/api/setup' && method === 'POST') { posts.push(JSON.parse(opts!.body!)); return reply(postOk, { version: '1.2.3' }); }
    if (url === '/api/setup') return reply(true, { completed: true, configured: true, started: false, version: '1.2.3', lastVersion: '1.2.2' });
    if (url === '/api/setup/check') return reply(true, check);
    if (url === '/api/state') { if (heldState) await heldState; return reply(true, tree); }
    return reply(true, {});
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); el?.remove(); root = null; el = null; vi.unstubAllGlobals(); });

async function mount() {
  window.history.replaceState(null, '', '/control/update/');
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root!.render(<UpdateApp minRunningMs={0} />); });
  await act(async () => {}); await act(async () => {});
}
const text = () => el!.textContent ?? '';
const btn = (t: string) => [...el!.querySelectorAll('button')].find((b) => (b.textContent ?? '').includes(t));

describe('update check: alert source card', () => {
  it('stays hidden until the state has loaded, then shows when alertSource is absent', async () => {
    let release!: () => void;
    heldState = new Promise<void>((r) => { release = r; });
    await mount();
    expect(text()).toContain('Alles läuft noch'); // the check has finished
    expect(text()).not.toContain('Neu: Alert-Quelle');
    await act(async () => { release(); });
    await act(async () => {});
    expect(text()).toContain('Neu: Alert-Quelle');
  });

  it('stays hidden when the loaded state already has alertSource thirdparty, and nothing is saved', async () => {
    tree = { __global__: { alertSource: 'thirdparty' } };
    await mount();
    await act(async () => {});
    expect(text()).not.toContain('Neu: Alert-Quelle');
    expect(btn('Eigene Alerts behalten')).toBeUndefined();
    expect(savePatch).not.toHaveBeenCalled();
  });

  it('"Drittanbieter einrichten" saves lastVersion first, so the gate does not send the user back', async () => {
    check = OBS_DOWN; // a problem result: lastVersion is not saved automatically
    await mount();
    expect(posts).toEqual([]);
    await act(async () => { btn('Drittanbieter einrichten')!.click(); });
    await act(async () => {});
    expect(posts).toEqual([{ lastVersion: '1.2.3' }]);
    expect(window.location.pathname).toBe('/control/scenes/alert/');
    expect(savePatch).not.toHaveBeenCalled();
  });

  it('"Drittanbieter einrichten" still navigates when saving lastVersion fails', async () => {
    check = OBS_DOWN;
    postOk = false;
    await mount();
    await act(async () => { btn('Drittanbieter einrichten')!.click(); });
    await act(async () => {});
    expect(posts).toEqual([{ lastVersion: '1.2.3' }]);
    expect(window.location.pathname).toBe('/control/scenes/alert/');
  });
});
