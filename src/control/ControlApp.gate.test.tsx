// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import ControlApp from './ControlApp.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.EventSource = class { close() {} };
window.scrollTo = () => {};

let root; let el;
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

async function mountAt(path, setup) {
  window.history.replaceState(null, '', path);
  vi.stubGlobal('fetch', vi.fn(async (url) => ({ ok: true, json: async () => (url === '/api/setup' ? setup : {}) })));
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<ControlApp route={{ name: 'control', params: { view: 'scene', id: 'game' } }} />); });
}

describe('ControlApp gate', () => {
  it('redirects a fresh install to the wizard', async () => {
    await mountAt('/control/scenes/game/', { completed: false, started: false, configured: false });
    expect(window.location.pathname).toBe('/control/wizard/');
  });
  it('does not redirect a configured install', async () => {
    await mountAt('/control/scenes/game/', { completed: false, started: false, configured: true });
    expect(window.location.pathname).toBe('/control/scenes/game/');
  });
  it('renders nothing while the setup record has not loaded', async () => {
    window.history.replaceState(null, '', '/control/scenes/game/');
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root.render(<ControlApp route={{ name: 'control', params: { view: 'live' } }} />); });
    expect(el.innerHTML).toBe('');
    expect(window.location.pathname).toBe('/control/scenes/game/');
  });
  it.each([
    ['a rejected fetch', () => vi.fn(() => Promise.reject(new Error('down')))],
    ['a 500 response', () => vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))]
  ])('opens the gate on %s', async (_n, mk) => {
    window.history.replaceState(null, '', '/control/scenes/game/');
    vi.stubGlobal('fetch', mk());
    el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root.render(<ControlApp route={{ name: 'control', params: { view: 'live' } }} />); });
    expect(el.querySelector('main#main')).not.toBeNull();
    expect(window.location.pathname).toBe('/control/scenes/game/');
  });
  it('opens the gate when /api/setup has not answered after 4 seconds', async () => {
    vi.useFakeTimers();
    window.history.replaceState(null, '', '/control/scenes/game/');
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root.render(<ControlApp route={{ name: 'control', params: { view: 'live' } }} />); });
    await act(async () => { vi.advanceTimersByTime(3900); });
    expect(el.innerHTML).toBe('');
    await act(async () => { vi.advanceTimersByTime(200); });
    expect(el.querySelector('main#main')).not.toBeNull();
    vi.useRealTimers();
  });
});
