// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import WizardApp from './WizardApp.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let fetchMock; let obs; let testReply; let saveReply;
const route = { name: 'wizard', params: { step: 'obs' } };
const baseObs = () => ({ state: 'offline', error: null, config: { host: '127.0.0.1', port: 4455, source: '' }, hasPassword: false, secrets: { state: 'ready', backend: 'x' } });
const json = (ok, body, status) => ({ ok, status: status || (ok ? 200 : 400), json: async () => body });

function stubFetch() {
  fetchMock = vi.fn(async (url, opts) => {
    const method = (opts && opts.method) || 'GET';
    if (url === '/api/setup' && method === 'GET') return json(true, { completed: false, started: true, version: '1.2.3' });
    if (url === '/api/setup') return json(true, { started: true });
    if (url === '/api/obs' && method === 'GET') return json(true, obs);
    if (url === '/api/obs/test') return testReply(JSON.parse(opts.body));
    if (url === '/api/obs') return saveReply(JSON.parse(opts.body));
    return json(true, {});
  });
  vi.stubGlobal('fetch', fetchMock);
}
async function mount() {
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<WizardApp route={route} />); });
  await act(async () => {});
}
beforeEach(() => {
  vi.stubGlobal('EventSource', class { close() {} });
  window.history.replaceState(null, '', '/control/wizard/obs/');
  obs = baseObs();
  testReply = () => json(true, { ok: true, cameraFound: true });
  saveReply = () => json(true, { ok: true });
});
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); });
const btn = (t) => [...el.querySelectorAll('button, a.btn')].find((b) => b.textContent.includes(t));
const type = async (input, value) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const field = (label) => [...el.querySelectorAll('label')].find((l) => l.textContent.startsWith(label)).querySelector('input');
const calls = (u) => fetchMock.mock.calls.filter(([x, o]) => x === u && o && o.method === 'POST').map(([, o]) => JSON.parse(o.body));
const fillOk = async () => { await type(field('Passwort'), 'pw'); await type(field('Kamera-Quelle'), 'Cam'); };
const box = () => { const b = el.querySelector('.status'); return b ? b.textContent : ''; };
const runTest = async () => { await act(async () => { btn('Verbindung testen').click(); }); await act(async () => {}); };

describe('OBS step', () => {
  it('disables the test button until a password is typed (none stored)', async () => {
    stubFetch(); await mount();
    expect(btn('Verbindung testen').disabled).toBe(true);
    expect(btn('Verbindung testen').title).toBe('Erst das Passwort eintragen');
    expect(el.textContent).toContain('Passwort fehlt');
    expect(btn('Weiter').disabled).toBe(true);
    await type(field('Passwort'), 'x');
    expect(btn('Verbindung testen').disabled).toBe(false);
    expect(el.textContent).toContain('Noch nicht getestet');
  });
  it('allows testing with a stored password and a blank field', async () => {
    obs = { ...baseObs(), hasPassword: true };
    stubFetch(); await mount();
    expect(field('Passwort').placeholder).toBe('gespeichert – leer lassen zum Behalten');
    expect(field('Passwort').value).toBe('');
    expect(btn('Verbindung testen').disabled).toBe(false);
  });
  it('prefills from the stored config once and keeps typed values', async () => {
    obs = { ...baseObs(), config: { host: '127.0.0.1', port: 4466, source: 'Kamera' } };
    stubFetch(); await mount();
    expect(field('Host').value).toBe('127.0.0.1'); // OBS runs on this computer: shown to copy, not editable
    expect(field('Host').readOnly).toBe(true);
    expect(field('Port').value).toBe('4466');
    expect(field('Kamera-Quelle').value).toBe('Kamera');
  });
  it('defaults the camera source to Videoaufnahmegerät when none is saved and lets it be overwritten', async () => {
    stubFetch(); await mount();
    expect(field('Kamera-Quelle').value).toBe('Videoaufnahmegerät');
    await type(field('Kamera-Quelle'), 'Webcam');
    expect(field('Kamera-Quelle').value).toBe('Webcam');
  });
  it('explains in German when OBS authentication is off and keeps Weiter disabled', async () => {
    testReply = () => json(true, { ok: false, error: 'OBS authentication is off', cameraFound: null });
    stubFetch(); await mount(); await fillOk(); await runTest();
    expect(box()).toContain('Keine Verbindung');
    expect(box()).toContain('In OBS ist die Authentifizierung aus. Schalte sie in den WebSocket-Servereinstellungen ein');
    expect(btn('Weiter').disabled).toBe(true);
  });
  it('shows Keine Verbindung with the mapped error', async () => {
    testReply = () => json(true, { ok: false, error: 'wrong OBS WebSocket password', cameraFound: null });
    stubFetch(); await mount(); await fillOk(); await runTest();
    expect(el.textContent).toContain('Keine Verbindung');
    expect(el.textContent).toContain('Falsches OBS-WebSocket-Passwort');
    expect(btn('Weiter').disabled).toBe(true);
    expect(calls('/api/obs/test')[0]).toEqual({ port: 4455, source: 'Cam', password: 'pw' });
  });
  it('shows Verbunden, host:port and the camera line, and enables Weiter', async () => {
    stubFetch(); await mount(); await fillOk(); await runTest();
    expect(box()).toContain('Verbunden');
    expect(box()).toContain('127.0.0.1:4455');
    expect(box()).toContain('Kamera-Quelle gefunden.');
    expect(btn('Weiter').disabled).toBe(false);
  });
  it('warns non-blockingly when the camera is missing and says nothing for null', async () => {
    testReply = () => json(true, { ok: true, cameraFound: false });
    stubFetch(); await mount(); await fillOk(); await runTest();
    expect(el.textContent).toContain('Kamera-Quelle „Cam“ nicht gefunden');
    expect(btn('Weiter').disabled).toBe(false);
    testReply = () => json(true, { ok: true, cameraFound: null });
    await runTest();
    expect(box()).toContain('Verbunden');
    expect(el.textContent).not.toContain('Kamera-Quelle „');
    expect(box()).not.toContain('gefunden');
  });
  it.each([['Port', '1'], ['Passwort', 'other'], ['Kamera-Quelle', 'Other']])('editing %s after a pass resets to Noch nicht getestet', async (label, v) => {
    stubFetch(); await mount(); await fillOk(); await runTest();
    expect(btn('Weiter').disabled).toBe(false);
    await type(field(label), v);
    expect(btn('Weiter').disabled).toBe(true);
    expect(el.textContent).toContain('Noch nicht getestet');
    expect(box()).not.toContain('Verbunden');
  });
  it('ignores a slow response that finishes after a newer edit', async () => {
    let release;
    testReply = () => new Promise((r) => { release = () => r(json(true, { ok: true, cameraFound: true })); });
    stubFetch(); await mount(); await fillOk();
    await act(async () => { btn('Verbindung testen').click(); });
    await type(field('Kamera-Quelle'), 'Cam2');
    await act(async () => { release(); });
    await act(async () => {});
    expect(box()).not.toContain('Verbunden');
    expect(btn('Weiter').disabled).toBe(true);
  });
  it('ignores an older test finishing after a newer one', async () => {
    const releases = [];
    testReply = () => new Promise((r) => { releases.push(r); });
    stubFetch(); await mount(); await fillOk();
    await act(async () => { btn('Verbindung testen').click(); });
    await act(async () => { btn('Verbindung testen').click(); });
    await act(async () => { releases[1](json(true, { ok: false, error: 'OBS did not answer', cameraFound: null })); });
    await act(async () => { releases[0](json(true, { ok: true, cameraFound: true })); });
    expect(el.textContent).toContain('Keine Verbindung');
    expect(box()).not.toContain('Verbunden');
  });
  it('Weiter saves once with the form values and navigates', async () => {
    let release;
    saveReply = () => new Promise((r) => { release = () => r(json(true, { ok: true })); });
    stubFetch(); await mount(); await fillOk(); await runTest();
    await act(async () => { btn('Weiter').click(); btn('Weiter').click(); });
    await act(async () => { release(); });
    await act(async () => {});
    expect(calls('/api/obs')).toEqual([{ port: 4455, source: 'Cam', password: 'pw' }]);
    expect(calls('/api/setup')).toEqual([{ started: true }]);
    expect(window.location.pathname).toBe('/control/wizard/look/');
  });
  it('omits the password when the stored one is kept', async () => {
    obs = { ...baseObs(), hasPassword: true };
    stubFetch(); await mount(); await type(field('Kamera-Quelle'), 'Cam'); await runTest();
    await act(async () => { btn('Weiter').click(); });
    await act(async () => {});
    expect(calls('/api/obs')[0]).not.toHaveProperty('password');
  });
  it('shows an alert and stays when saving fails', async () => {
    saveReply = () => json(false, { error: 'keystore unavailable' }, 503);
    stubFetch(); await mount(); await fillOk(); await runTest();
    await act(async () => { btn('Weiter').click(); });
    await act(async () => {});
    expect(el.querySelector('[role=alert]').textContent).toContain('Schlüsselspeicher');
    expect(window.location.pathname).toBe('/control/wizard/obs/');
  });
  it('stays with "Speichern fehlgeschlagen" when the setup post fails', async () => {
    stubFetch();
    const orig = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (u, o) => (u === '/api/setup' && o && o.method === 'POST' ? json(false, {}, 500) : orig(u, o)));
    await mount(); await fillOk(); await runTest();
    await act(async () => { btn('Weiter').click(); });
    await act(async () => {});
    expect(el.querySelector('[role=alert]').textContent).toContain('Speichern fehlgeschlagen');
    expect(calls('/api/obs')).toEqual([]);
    expect(window.location.pathname).toBe('/control/wizard/obs/');
  });
  it('disables test and Weiter when the keystore is unavailable', async () => {
    obs = { ...baseObs(), secrets: { state: 'unavailable', backend: null } };
    stubFetch(); await mount(); await fillOk();
    expect(el.querySelector('[role=alert]').textContent).toContain('Schlüsselspeicher');
    expect(btn('Verbindung testen').disabled).toBe(true);
    expect(btn('Weiter').disabled).toBe(true);
  });
  it('shows the how-to collapsed and Zurück goes to Twitch', async () => {
    stubFetch(); await mount();
    const d = [...el.querySelectorAll('details')].find((x) => x.textContent.includes('So findest du die Werte in OBS'));
    expect(d.open).toBe(false);
    expect(d.textContent).toContain('Kamera in OBS hinzufügen');
    await act(async () => { btn('Zurück').click(); });
    expect(window.location.pathname).toBe('/control/wizard/twitch/');
  });
});

describe('OBS step: fix mode (?fix=1)', () => {
  beforeEach(() => { window.history.replaceState(null, '', '/control/wizard/obs/?fix=1'); obs = { ...baseObs(), hasPassword: true, config: { host: '127.0.0.1', port: 4455, source: 'Cam' } }; });
  it('hides stepper and close button, shows the Update-Check subtitle', async () => {
    stubFetch(); await mount();
    expect(el.querySelector('.stepper')).toBeNull();
    expect(btn('Assistent schließen')).toBeUndefined();
    expect(el.querySelector('.wiz-sub').textContent).toBe('Update-Check');
  });
  it('keeps the stored password: blank field, test and Weiter work, no password sent, no started', async () => {
    stubFetch(); await mount();
    expect(field('Passwort').value).toBe('');
    await runTest();
    expect(calls('/api/obs/test')).toEqual([{ port: 4455, source: 'Cam', password: '' }]);
    await act(async () => { btn('Weiter').click(); });
    await act(async () => {});
    expect(calls('/api/obs')).toEqual([{ port: 4455, source: 'Cam' }]);
    expect(calls('/api/setup')).toEqual([]);
    expect(window.location.pathname).toBe('/control/update/');
  });
  it('Zurück returns to /control/update/', async () => {
    stubFetch(); await mount();
    await act(async () => { btn('Zurück').click(); });
    expect(window.location.pathname).toBe('/control/update/');
  });
  it('without fix=1 Weiter still posts started and goes to the look step', async () => {
    window.history.replaceState(null, '', '/control/wizard/obs/');
    stubFetch(); await mount();
    await runTest();
    await act(async () => { btn('Weiter').click(); });
    await act(async () => {});
    expect(calls('/api/setup')).toEqual([{ started: true }]);
    expect(window.location.pathname).toBe('/control/wizard/look/');
  });
});

describe('OBS step eyebrow', () => {
  it('says UPDATE-CHECK · OBS in fix mode and keeps the step text otherwise', async () => {
    window.history.replaceState(null, '', '/control/wizard/obs/?fix=1');
    stubFetch(); await mount();
    expect(el.textContent).toContain('UPDATE-CHECK · OBS');
    expect(el.textContent).not.toContain('SCHRITT 2 VON 4');
    act(() => root.unmount()); el.remove();
    window.history.replaceState(null, '', '/control/wizard/obs/');
    await mount();
    expect(el.textContent).toContain('SCHRITT 2 VON 4 · PFLICHT');
  });
});
