// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import UpdateApp from './UpdateApp.tsx';
import { setTree, setState, getState } from '../../state/store.ts';
import { savePatch } from '../save.ts';

vi.mock('../save.ts', () => ({ savePatch: vi.fn(async (scene, keyPath, value, merge) => { setState(scene, keyPath, value, merge); }) }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let checks; let posts; let postReply; let held;
const json = (ok, body) => ({ ok, status: ok ? 200 : 500, json: async () => body });
const OK = { twitch: { status: 'ok', code: 'login', login: 'meinkanal' }, obs: { status: 'ok', host: '127.0.0.1', port: 4455 }, camera: { status: 'ok', source: 'Cam' } };

function stubFetch() {
  vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
    const method = (opts && opts.method) || 'GET';
    if (url === '/api/setup' && method === 'POST') { posts.push(JSON.parse(opts.body)); return postReply ? json(true, { completed: false, version: '1.2.3' }) : json(false, null); }
    if (url === '/api/setup') return json(true, { completed: false, started: false, version: '1.2.3' });
    if (url === '/api/obs') return json(true, { config: { host: '127.0.0.1', port: 4455, source: 'Cam' } });
    if (url === '/api/setup/check') { if (held) return held.promise; return json(true, checks.length > 1 ? checks.shift() : checks[0]); }
    if (url === '/api/state') return json(true, getState()); // the route loads the state; serve what the test seeded
    return json(true, {});
  }));
}
async function mount() {
  window.history.replaceState(null, '', '/control/update');
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<UpdateApp minRunningMs={0} />); });
  await act(async () => {}); await act(async () => {});
}
beforeEach(() => { setTree({}); vi.mocked(savePatch).mockClear(); checks = []; posts = []; postReply = true; held = null; stubFetch(); vi.stubGlobal('EventSource', class { close() {} }); });
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); });
const btn = (t) => [...el.querySelectorAll('button, a.btn')].find((b) => b.textContent.includes(t));
const text = () => el.textContent;
const run = async (res) => { checks = [res]; await mount(); };
const problem = (over) => ({ ...OK, ...over });

describe('U1 running', () => {
  it('shows three rows, a polite live card and a disabled "Prüft …"', async () => {
    let resolve; held = { promise: new Promise((r) => { resolve = r; }) };
    await mount();
    expect(text()).toContain('NEUE VERSION · 1.2.3');
    expect(text()).toContain('Kurz prüfen, ob alles läuft');
    const card = el.querySelector('[aria-live="polite"]');
    expect(card.textContent).toContain('Twitch');
    expect(card.textContent).toContain('127.0.0.1:4455');
    expect(card.textContent).toContain('„Cam“');
    expect(card.textContent.match(/Wird geprüft/g).length).toBe(3);
    const b = btn('Prüft …');
    expect(b.disabled).toBe(true);
    expect(b.classList.contains('p')).toBe(true);
    await act(async () => { resolve(json(true, OK)); });
  });
});

describe('U2 all ok', () => {
  it('posts lastVersion once without a click and never started', async () => {
    await run(OK);
    expect(text()).toContain('Alles läuft noch');
    expect(text()).toContain('Angemeldet als meinkanal');
    expect(text()).toContain('Verbunden · 127.0.0.1:4455');
    expect(text()).toContain('„Cam“ in OBS gefunden');
    expect(posts).toEqual([{ lastVersion: '1.2.3' }]);
    await act(async () => { btn("Alles gut, los geht's").click(); });
    await act(async () => {});
    expect(posts).toEqual([{ lastVersion: '1.2.3' }]);
    expect(window.location.pathname).toBe('/control/');
  });
  it('anonymous chat and a missing camera source are not problems', async () => {
    await run({ twitch: { status: 'ok', code: 'anonymous', channel: 'abc' }, obs: OK.obs, camera: { status: 'neutral', code: 'no-source' } });
    expect(text()).toContain('Alles läuft noch');
    expect(text()).toContain('Chat #abc anonym, nur lesen');
    expect(text()).toContain('Keine Kamera-Quelle eingetragen');
  });
  it('anonymous chat is fine but offers a plain Anmelden link to the Twitch fix step', async () => {
    await run({ twitch: { status: 'ok', code: 'anonymous', channel: 'abc' }, obs: OK.obs, camera: OK.camera });
    expect(text()).toContain('Alles läuft noch');
    const a = btn('Anmelden');
    expect(a.getAttribute('href')).toBe('/control/wizard/twitch/?fix=1');
    expect(a.classList.contains('warnbtn')).toBe(false);
  });
  it('Twitch not set up (no login, no channel) is a problem with an Einrichten link, but does not block', async () => {
    await run({ twitch: { status: 'problem', code: 'none' }, obs: OK.obs, camera: OK.camera });
    expect(text()).toContain('1 von 3 brauchen dich');
    expect(text()).toContain('Nicht eingerichtet');
    const a = btn('Einrichten');
    expect(a.getAttribute('href')).toBe('/control/wizard/twitch/?fix=1');
    expect(btn("Alles gut, los geht's").disabled).toBe(false);
  });
  it('a failed save keeps the user here with an alert', async () => {
    postReply = false;
    await run(OK);
    await act(async () => { btn("Alles gut, los geht's").click(); });
    await act(async () => {});
    expect(el.querySelector('[role="alert"]').textContent).toContain('Speichern fehlgeschlagen');
    expect(window.location.pathname).toBe('/control/update');
  });
});
async function run2(res) { act(() => root.unmount()); el.remove(); root = null; posts.length = 0; await run(res); }

describe('U3 problems', () => {
  const bad = problem({
    obs: { status: 'problem', host: '127.0.0.1', port: 4455, error: 'authentication failed' },
    camera: { status: 'problem', source: 'Cam', code: 'not-found' }
  });
  it('lists OBS and camera problems with fix links and a disabled primary', async () => {
    await run(bad);
    expect(text()).toContain('Da funktioniert was nicht');
    expect(text()).toContain('2 von 3 brauchen dich');
    expect(text()).toContain('Keine Verbindung · 127.0.0.1:4455');
    expect(text()).toContain('„Cam“ nicht gefunden');
    expect(text()).toContain('Quelle umbenannt oder entfernt');
    const fixes = [...el.querySelectorAll('a')].filter((a) => a.textContent.includes('Jetzt beheben'));
    expect(fixes.map((a) => a.getAttribute('href'))).toEqual(['/control/wizard/obs/?fix=1', '/control/wizard/obs/?fix=1']);
    const p = btn("Alles gut, los geht's");
    expect(p.disabled).toBe(true);
    expect(p.title).toBe('Erst die Probleme beheben');
    expect(p.classList.contains('p')).toBe(true);
    expect(btn('Erneut prüfen').classList.contains('p')).toBe(false);
    expect(btn('Trotzdem weiter').classList.contains('p')).toBe(false);
    expect(posts).toEqual([]);
  });
  it('Twitch-only problem keeps the primary enabled', async () => {
    await run(problem({ twitch: { status: 'problem', code: 'expired' } }));
    expect(text()).toContain('1 von 3 brauchen dich');
    expect(text()).toContain('Anmeldung ungültig');
    expect(text()).toContain('Anmeldung abgelaufen');
    expect(el.querySelector('a[href="/control/wizard/twitch/?fix=1"]').textContent).toContain('Neu anmelden');
    expect(btn("Alles gut, los geht's").disabled).toBe(false);
    expect(btn('Trotzdem weiter')).toBeTruthy();
    expect(posts).toEqual([]);
  });
  it('maps network and keystore detail', async () => {
    await run(problem({ twitch: { status: 'problem', code: 'network' } }));
    expect(text()).toContain('Twitch nicht erreichbar');
    await run2(problem({ twitch: { status: 'problem', code: 'keystore' } }));
    expect(text()).toContain('Schlüsselbund nicht verfügbar');
  });
  it('maps timeout and invalid detail', async () => {
    await run(problem({ twitch: { status: 'problem', code: 'timeout' } }));
    expect(text()).toContain('Twitch antwortet nicht');
    await run2(problem({ twitch: { status: 'problem', code: 'invalid' } }));
    expect(text()).toContain('Twitch hat die Anmeldung abgelehnt');
  });
  it('OBS closed shows OBS nicht erreichbar for the camera', async () => {
    await run(problem({ obs: { status: 'problem', host: '127.0.0.1', port: 4455, error: 'ECONNREFUSED' }, camera: { status: 'problem', source: 'Cam', code: 'obs-unreachable' } }));
    expect(text()).toContain('OBS nicht erreichbar');
  });
  it('Erneut prüfen re-fetches and goes through U1 again', async () => {
    await run(bad);
    let resolve; const n = (fetch.mock.calls.filter((c) => c[0] === '/api/setup/check')).length;
    held = { promise: new Promise((r) => { resolve = r; }) };
    await act(async () => { btn('Erneut prüfen').click(); });
    expect(text()).toContain('Kurz prüfen, ob alles läuft');
    expect(fetch.mock.calls.filter((c) => c[0] === '/api/setup/check').length).toBe(n + 1);
    await act(async () => { resolve(json(true, OK)); });
    await act(async () => {});
    expect(text()).toContain('Alles läuft noch');
  });
  it('Trotzdem weiter navigates even when the post fails', async () => {
    postReply = false;
    await run(bad);
    await act(async () => { btn('Trotzdem weiter').click(); });
    await act(async () => {});
    expect(posts).toEqual([{ lastVersion: '1.2.3' }]);
    expect(window.location.pathname).toBe('/control/');
  });
});

describe('check could not run', () => {
  it('shows one line, Erneut prüfen and Trotzdem weiter, no rows', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
      if (url === '/api/setup/check') return json(false, null);
      if (url === '/api/setup') return json(true, { version: '1.2.3' });
      return json(true, {});
    }));
    await mount();
    expect(text()).toContain('Die Prüfung konnte nicht abgeschlossen werden.');
    expect(el.querySelectorAll('.row').length).toBe(0);
    expect(btn('Erneut prüfen')).toBeTruthy();
    expect(btn('Trotzdem weiter')).toBeTruthy();
    expect(btn("Alles gut, los geht's").disabled).toBe(true);
  });
});

describe('Assistenten lieber neu durchgehen', () => {
  it('marks completed with the version and opens the wizard', async () => {
    await run(OK);
    posts.length = 0;
    await act(async () => { btn('Assistenten lieber neu durchgehen').click(); });
    await act(async () => {});
    expect(posts).toEqual([{ completed: true, lastVersion: '1.2.3' }]);
    expect(window.location.pathname).toBe('/control/wizard/twitch/');
  });
  it('stays and shows an alert when the save fails', async () => {
    await run(OK);
    postReply = false;
    await act(async () => { btn('Assistenten lieber neu durchgehen').click(); });
    await act(async () => {});
    expect(el.querySelector('[role="alert"]').textContent).toContain('Speichern fehlgeschlagen');
    expect(window.location.pathname).toBe('/control/update');
    expect(btn('Assistenten lieber neu durchgehen').disabled).toBe(false);
  });
});

describe('mixed result', () => {
  it('uses the padded problem card and 44px fix links', async () => {
    await run(problem({ obs: { status: 'problem', host: '127.0.0.1', port: 4455, error: 'x' } }));
    expect(el.querySelector('section.card.bads').querySelectorAll('.row').length).toBe(3);
    expect(el.querySelector('a.fixbtn')).toBeTruthy();
  });
});

describe('alert source card', () => {
  it('shows while alertSource is absent', async () => {
    await run(OK);
    expect(text()).toContain('Neu: Alert-Quelle');
    expect(text()).toContain('Alerts können jetzt auch aus Streamlabs kommen.');
  });
  it.each(['native', 'thirdparty'])('is hidden when alertSource is %s', async (v) => {
    setTree({ __global__: { alertSource: v } });
    await run(OK);
    expect(text()).not.toContain('Neu: Alert-Quelle');
  });
  it('"Eigene Alerts behalten" saves native and the card disappears', async () => {
    await run(OK);
    await act(async () => { btn('Eigene Alerts behalten').click(); });
    await act(async () => {});
    expect(savePatch).toHaveBeenCalledWith('__global__', 'alertSource', 'native', false);
    expect(text()).not.toContain('Neu: Alert-Quelle');
  });
  it('a failed "Eigene Alerts behalten" save shows the notice and keeps the card', async () => {
    vi.mocked(savePatch).mockRejectedValueOnce(new Error('x'));
    await run(OK);
    await act(async () => { btn('Eigene Alerts behalten').click(); });
    await act(async () => {});
    expect(el.querySelector('[role="alert"]').textContent).toContain('Speichern fehlgeschlagen');
    expect(text()).toContain('Neu: Alert-Quelle');
  });
  it('"Drittanbieter einrichten" navigates to the alert scene page and saves nothing', async () => {
    await run(OK);
    await act(async () => { btn('Drittanbieter einrichten').click(); });
    expect(window.location.pathname).toBe('/control/scenes/alert/');
    expect(savePatch).not.toHaveBeenCalled();
  });
  it('the update flow works without touching the card', async () => {
    await run(OK);
    await act(async () => { btn("Alles gut, los geht's").click(); });
    await act(async () => {});
    expect(window.location.pathname).toBe('/control/');
    expect(savePatch).not.toHaveBeenCalled();
  });
});
