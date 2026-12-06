// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import WizardApp from './WizardApp.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let fetchMock; let tree = { __global__: {} };
const route = { name: 'wizard', params: { step: 'start' } };

function setup(over) { return { completed: false, started: false, lastVersion: null, version: '1.2.3', configured: false, ...over }; }
function stubFetch({ rec, twitch = 'setup', obs = 'offline', postOk = true }) {
  fetchMock = vi.fn(async (url, opts) => {
    const method = (opts && opts.method) || 'GET';
    if (url === '/api/setup') return method === 'POST' ? { ok: postOk, json: async () => rec } : { ok: true, json: async () => rec };
    if (url === '/api/twitch') return { ok: true, json: async () => ({ status: { state: twitch, login: null, scopes: [] } }) };
    if (url === '/api/obs') return { ok: true, json: async () => ({ state: obs }) };
    if (url === '/api/state') return { ok: true, json: async () => tree };
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
}
async function mount() {
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<WizardApp route={route} />); });
}
beforeEach(() => {
  vi.stubGlobal('EventSource', class { close() {} });
  window.history.replaceState(null, '', '/control/wizard/');
  tree = { __global__: {} };
});
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); });
const btn = (t) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(t));
const posts = () => fetchMock.mock.calls.filter(([u, o]) => u === '/api/setup' && o && o.method === 'POST');

describe('Willkommen', () => {
  it('lists the three steps and both buttons, no close button', async () => {
    stubFetch({ rec: setup() });
    await mount();
    expect(el.textContent).toContain('Willkommen bei Streaming Suite');
    for (const t of ['Twitch', 'OBS', 'Ausgabe & Look']) expect(el.textContent).toContain(t);
    expect(el.querySelectorAll('ol li')).toHaveLength(3);
    expect(btn('Überspringen, ich kenne mich schon aus')).toBeDefined();
    expect(btn('Einrichtung starten')).toBeDefined();
    expect(btn('Assistent schließen')).toBeUndefined();
  });
  it('Überspringen posts completed once and navigates to the panel', async () => {
    stubFetch({ rec: setup() });
    await mount();
    await act(async () => { btn('Überspringen').click(); btn('Überspringen').click(); });
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0][1].body)).toEqual({ completed: true, lastVersion: '1.2.3' });
    expect(window.location.pathname).toBe('/control/');
  });
  it('still navigates when the post fails', async () => {
    stubFetch({ rec: setup(), postOk: false });
    await mount();
    await act(async () => { btn('Überspringen').click(); });
    expect(window.location.pathname).toBe('/control/');
  });
  it('Einrichtung starten goes to the Twitch step', async () => {
    stubFetch({ rec: setup() });
    await mount();
    await act(async () => { btn('Einrichtung starten').click(); });
    expect(window.location.pathname).toBe('/control/wizard/twitch/');
  });
  it('shows Willkommen when /api/setup fails', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('down'))));
    await mount();
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(el.textContent).toContain('Willkommen bei Streaming Suite');
  });
});

describe('resume', () => {
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  it('goes to Twitch when nothing is connected', async () => {
    stubFetch({ rec: setup({ started: true }) });
    await mount(); await settle();
    expect(window.location.pathname).toBe('/control/wizard/twitch/');
    expect(el.textContent).not.toContain('Willkommen bei Streaming Suite');
  });
  it('goes to OBS when Twitch is connected', async () => {
    stubFetch({ rec: setup({ started: true }), twitch: 'connected' });
    await mount(); await settle();
    expect(window.location.pathname).toBe('/control/wizard/obs/');
  });
  it('goes to OBS when a chat channel was saved', async () => {
    tree = { __global__: { chat: { channel: 'abc' } } };
    stubFetch({ rec: setup({ started: true }) });
    await mount(); await settle();
    expect(window.location.pathname).toBe('/control/wizard/obs/');
  });
  it('goes to Look when Twitch and OBS are done', async () => {
    stubFetch({ rec: setup({ started: true }), twitch: 'connected', obs: 'connected' });
    await mount(); await settle();
    expect(window.location.pathname).toBe('/control/wizard/look/');
  });
  it('shows Willkommen at ?welcome=1 even when started, without redirecting', async () => {
    window.history.replaceState(null, '', '/control/wizard/?welcome=1');
    stubFetch({ rec: setup({ started: true }) });
    await mount(); await settle();
    expect(el.textContent).toContain('Willkommen bei Streaming Suite');
    expect(window.location.pathname).toBe('/control/wizard/');
  });
  it('still resumes at plain /control/wizard/ when started', async () => {
    window.history.replaceState(null, '', '/control/wizard/');
    stubFetch({ rec: setup({ started: true }) });
    await mount(); await settle();
    expect(window.location.pathname).toBe('/control/wizard/twitch/');
  });
});
