// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import App from '../../App.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let checkCalls; let posts;
const json = (ok, body) => ({ ok, status: ok ? 200 : 400, json: async () => body });
const BAD = { twitch: { status: 'ok', code: 'login', login: 'meinkanal' }, obs: { status: 'problem', host: '127.0.0.1', port: 4455, error: 'ECONNREFUSED' }, camera: { status: 'problem', source: 'Cam', code: 'obs-unreachable' } };

beforeEach(() => {
  checkCalls = 0; posts = [];
  vi.stubGlobal('EventSource', class { close() {} });
  vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
    const method = (opts && opts.method) || 'GET';
    if (url === '/api/setup' && method === 'POST') { posts.push(JSON.parse(opts.body)); return json(true, {}); }
    if (url === '/api/setup') return json(true, { completed: true, started: false, version: '1.2.3' });
    if (url === '/api/setup/check') { checkCalls += 1; return json(true, BAD); }
    if (url === '/api/obs/test') return json(true, { ok: true, cameraFound: true });
    if (url === '/api/obs' && method === 'POST') return json(true, { ok: true });
    if (url === '/api/obs') return json(true, { state: 'offline', config: { host: '127.0.0.1', port: 4455, source: 'Cam' }, hasPassword: true, secrets: { state: 'ready' } });
    return json(true, {});
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); });
// lazy routes load their chunk asynchronously: wait until the condition holds
const until = async (cond) => { for (let i = 0; i < 200 && !cond(); i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); };
const settle = async () => { for (let i = 0; i < 4; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const click = async (sel, text) => {
  const b = [...el.querySelectorAll(sel)].find((x) => x.textContent.includes(text));
  await act(async () => { b.click(); });
  await settle();
};

describe('fix flow from the update check', () => {
  it('Jetzt beheben -> OBS fix step -> Weiter -> update check runs again by itself', async () => {
    window.history.replaceState(null, '', '/control/update');
    el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
    await act(async () => { root.render(<App />); });
    await until(() => checkCalls === 1);
    await until(() => el.textContent.includes('brauchen dich')); // the running screen is held for a moment
    expect(checkCalls).toBe(1);
    await click('a', 'Jetzt beheben');
    await until(() => !!el.querySelector('.wiz-sub') && el.textContent.includes('Mit OBS verbinden'));
    expect(window.location.pathname + window.location.search).toBe('/control/wizard/obs/?fix=1');
    expect(el.querySelector('.stepper')).toBeNull();
    await click('button', 'Verbindung testen');
    await click('button', 'Weiter');
    await until(() => checkCalls === 2);
    await settle();
    expect(window.location.pathname).toBe('/control/update/');
    expect(checkCalls).toBe(2);
    expect(el.textContent).toContain('NEUE VERSION');
    expect(posts).toEqual([]);
  });
});
