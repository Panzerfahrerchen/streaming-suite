// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import WizardApp from './WizardApp.tsx';
import { setTree } from '../../state/store.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let fetchMock; let tree; let twitch;
const route = { name: 'wizard', params: { step: 'twitch' } };

function stubFetch({ postOk = true, patchOk = true } = {}) {
  fetchMock = vi.fn(async (url, opts) => {
    const method = (opts && opts.method) || 'GET';
    if (url === '/api/setup') return { ok: true, json: async () => ({ completed: false, started: true, version: '1.2.3' }) };
    if (url === '/api/twitch' && method === 'GET') return { ok: true, json: async () => twitch };
    if (url === '/api/twitch/secret' || url === '/api/twitch/client-id') return { ok: postOk, json: async () => ({}) };
    if (url === '/api/state' && method === 'PATCH') return { ok: patchOk, json: async () => ({}) };
    if (url === '/api/state') return { ok: true, json: async () => tree };
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
}
async function mount() {
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<WizardApp route={route} />); });
  await act(async () => {});
}
const tw = (over) => ({ status: { state: 'setup', login: null, scopes: [] }, config: { clientId: 'cid', redirectUri: 'http://localhost:4000/auth/twitch/callback', scopes: [] }, hasSecret: false, secrets: { state: 'ready' }, ...over });
beforeEach(() => {
  vi.stubGlobal('EventSource', class { close() {} });
  window.history.replaceState(null, '', '/control/wizard/twitch/');
  tree = { __global__: { chat: { channel: 'old', maxMessages: 7 } } };
  twitch = tw();
});
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); });
const btn = (t) => [...el.querySelectorAll('button, a.btn')].find((b) => b.textContent.includes(t));
const type = async (input, value) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const patches = () => fetchMock.mock.calls.filter(([u, o]) => u === '/api/state' && o && o.method === 'PATCH').map(([, o]) => JSON.parse(o.body));
const setupPosts = () => fetchMock.mock.calls.filter(([u, o]) => u === '/api/setup' && o && o.method === 'POST').map(([, o]) => JSON.parse(o.body));

describe('Twitch step: anmelden', () => {
  beforeEach(() => { tree = { __global__: { chat: { maxMessages: 7 } } }; }); // a saved channel would start in anonymous mode
  const secretInput = () => el.querySelector('input[aria-label="Client Secret"], #w-secret');
  const idInput = () => el.querySelector('#w-cid');
  it('shows all three sub-steps without opening anything and no Erweitert section', async () => {
    stubFetch(); await mount();
    expect(el.textContent).toContain('Mit Twitch verbinden');
    expect(idInput()).not.toBeNull();
    expect(secretInput()).not.toBeNull();
    expect(btn('Client ID speichern')).toBeTruthy();
    expect(btn('Secret speichern')).toBeTruthy();
    expect(btn('Bei Twitch verbinden')).toBeTruthy();
    expect(el.textContent).not.toContain('Erweitert');
    expect(el.querySelector('details.adv')).toBeNull();
    expect([...el.querySelectorAll('.subs .sn')].map((n) => n.textContent)).toEqual(['1', '2', '3']);
    expect(btn('Weiter').disabled).toBe(true);
    expect(btn('Weiter').title).toBe('Erst mit Twitch anmelden');
  });
  it('shows the renamed help card with the new steps', async () => {
    stubFetch(); await mount();
    const help = el.querySelector('details.help');
    expect(help.open).toBe(false);
    expect(help.querySelector('summary').textContent).toBe('So bekommst du Client ID und Secret');
    expect(help.textContent).toContain('dev.twitch.tv/console');
    expect(help.textContent).toContain('Neues Geheimnis');
    expect(help.textContent).toContain('Ein neues Secret macht das alte ungültig.');
  });
  it('shows the Redirect-URL with Kopieren under the Client ID', async () => {
    stubFetch(); await mount();
    const redirect = el.querySelector('input[aria-label="Redirect-URL"]');
    expect(redirect.value).toBe('http://localhost:4000/auth/twitch/callback');
    expect(redirect.readOnly).toBe(true);
    expect(btn('Kopieren')).toBeTruthy();
    expect(el.textContent).toContain('Muss in der Twitch-Konsole exakt so eingetragen sein');
    const li = idInput().closest('li');
    expect(li.contains(redirect)).toBe(true);
  });
  it('Client ID is prefilled; save posts the trimmed value and is disabled when empty or unchanged', async () => {
    stubFetch(); await mount();
    expect(idInput().value).toBe('cid');
    expect(btn('Client ID speichern').disabled).toBe(true);
    await type(idInput(), '   ');
    expect(btn('Client ID speichern').disabled).toBe(true);
    await type(idInput(), '  neu123  ');
    expect(btn('Client ID speichern').disabled).toBe(false);
    await act(async () => { btn('Client ID speichern').click(); });
    const call = fetchMock.mock.calls.find(([u]) => u === '/api/twitch/client-id');
    expect(JSON.parse(call[1].body)).toEqual({ clientId: 'neu123' });
  });
  it('Secret save is disabled with a hint until a Client ID is saved', async () => {
    twitch = tw({ config: { clientId: '', redirectUri: 'http://localhost:4000/auth/twitch/callback', scopes: [] } });
    stubFetch(); await mount();
    await type(secretInput(), 'geheim');
    expect(btn('Secret speichern').disabled).toBe(true);
    expect(btn('Secret speichern').title).toBe('Erst die Client ID speichern');
    twitch = tw({ hasSecret: false });
    await type(idInput(), 'abc');
    await act(async () => { btn('Client ID speichern').click(); });
    await act(async () => {});
    expect(btn('Secret speichern').disabled).toBe(false);
  });
  it('secret input is hidden by default and the toggle shows and hides it', async () => {
    stubFetch(); await mount();
    expect(secretInput().type).toBe('password');
    const t = btn('Anzeigen');
    expect(t.type).toBe('button');
    expect(t.getAttribute('aria-pressed')).toBe('false');
    expect(t.getAttribute('aria-controls')).toBe(secretInput().id);
    await act(async () => { t.click(); });
    expect(secretInput().type).toBe('text');
    expect(btn('Verbergen').getAttribute('aria-pressed')).toBe('true');
    await act(async () => { btn('Verbergen').click(); });
    expect(secretInput().type).toBe('password');
  });
  it('saves the secret, clears and re-hides the field and never shows it again', async () => {
    stubFetch(); await mount();
    await act(async () => { btn('Anzeigen').click(); });
    await type(secretInput(), 'geheim');
    twitch = tw({ hasSecret: true });
    await act(async () => { btn('Secret speichern').click(); });
    const call = fetchMock.mock.calls.find(([u]) => u === '/api/twitch/secret');
    expect(JSON.parse(call[1].body)).toEqual({ secret: 'geheim' });
    expect(secretInput().value).toBe('');
    expect(secretInput().type).toBe('password');
    expect(btn('Anzeigen').getAttribute('aria-pressed')).toBe('false');
    expect(secretInput().placeholder).toBe('Gespeichert');
    expect(el.innerHTML).not.toContain('geheim');
  });
  it('connect is disabled until both are saved, then links to the OAuth start', async () => {
    twitch = tw({ config: { clientId: '', redirectUri: 'x', scopes: [] }, hasSecret: true });
    stubFetch(); await mount();
    expect(btn('Bei Twitch verbinden').disabled).toBe(true);
    act(() => root.unmount()); el.remove();
    twitch = tw({ hasSecret: false });
    stubFetch(); await mount();
    expect(btn('Bei Twitch verbinden').disabled).toBe(true);
    act(() => root.unmount()); el.remove();
    twitch = tw({ hasSecret: true });
    stubFetch(); await mount();
    expect(btn('Bei Twitch verbinden').getAttribute('href')).toBe('/auth/twitch/start?from=wizard');
  });
  it('marks saved sub-steps done and the next unsaved one active', async () => {
    stubFetch(); await mount();
    const cls = () => [...el.querySelectorAll('.subs .sn')].map((n) => n.className.replace('sn ', '').trim());
    expect(cls()).toEqual(['done', 'on', '']);
    act(() => root.unmount()); el.remove();
    twitch = tw({ hasSecret: true });
    stubFetch(); await mount();
    expect(cls()).toEqual(['done', 'done', 'on']);
    act(() => root.unmount()); el.remove();
    twitch = tw({ config: { clientId: '', redirectUri: 'x', scopes: [] } });
    stubFetch(); await mount();
    expect(cls()).toEqual(['on', '', '']);
  });
  it('shows the tooltip text linked by aria-describedby', async () => {
    stubFetch(); await mount();
    const b = btn('Ohne Anmeldung: Chat anonym lesen');
    const tip = el.querySelector('#' + b.getAttribute('aria-describedby'));
    expect(tip.getAttribute('role')).toBe('tooltip');
    expect(tip.textContent).toContain('Ohne Anmeldung fehlt:');
    expect(tip.textContent).toContain('Alerts (Follow, Sub, Resub, Sub-Bomb, Sub-Geschenk, Bits, Raid) und Bot-Antworten auf Befehle. Der Chat wird nur anonym gelesen.');
    expect(tip.textContent).toContain('Anmelden kannst du dich jederzeit später unter Einrichtung › Verbindungen.');
  });
  it('keeps the tooltip hoverable (no pointer-events:none, no hover gap)', async () => {
    const css = (await import('node:fs')).readFileSync(process.cwd() + '/src/control/wizard/wizard.css', 'utf8');
    const rule = css.split('\n').find((l) => l.startsWith('.wiz .tip {'));
    expect(rule).not.toMatch(/pointer-events:\s*none/);
    expect(css).toMatch(/\.wiz \.tip::after \{[^}]*top: 100%/);
  });
  it('Escape hides the tooltip while focused or hovered, until the pointer and focus left and re-enter', async () => {
    stubFetch(); await mount();
    const wrap = el.querySelector('.tipw');
    const b = btn('Ohne Anmeldung: Chat anonym lesen');
    const key = () => act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await act(async () => { b.focus(); b.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); });
    expect(wrap.classList.contains('dismissed')).toBe(false);
    await key();
    expect(wrap.classList.contains('dismissed')).toBe(true);
    await act(async () => { b.blur(); b.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
    expect(wrap.classList.contains('dismissed')).toBe(false);
    // hover only
    await act(async () => { wrap.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    await key();
    expect(wrap.classList.contains('dismissed')).toBe(true);
    await act(async () => { wrap.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); });
    expect(wrap.classList.contains('dismissed')).toBe(false);
  });
  it('keystore state shows the message and disables all three actions and Weiter', async () => {
    twitch = tw({ status: { state: 'keystore', login: null, scopes: [] }, hasSecret: true });
    stubFetch(); await mount();
    expect(el.querySelector('[role=alert]').textContent).toContain('Schlüsselbund');
    await type(secretInput(), 'x').catch(() => {});
    expect(btn('Client ID speichern').disabled).toBe(true);
    expect(btn('Secret speichern').disabled).toBe(true);
    expect(btn('Bei Twitch verbinden').disabled).toBe(true);
    expect(btn('Weiter').disabled).toBe(true);
  });
  it('shows the denied result once and removes it from the URL', async () => {
    window.history.replaceState(null, '', '/control/wizard/twitch/?result=denied');
    stubFetch(); await mount();
    expect(el.textContent).toContain('Abgebrochen');
    expect(window.location.search).toBe('');
  });
});

describe('Twitch step: Zurück and store loading', () => {
  it('Zurück goes to the Willkommen URL', async () => {
    stubFetch(); await mount();
    await act(async () => { btn('Zurück').click(); });
    expect(window.location.pathname + window.location.search).toBe('/control/wizard/?welcome=1');
  });
  it('Weiter is disabled until the state tree has loaded, then keeps the other chat fields', async () => {
    twitch = tw({ status: { state: 'connected', login: 'Abc', scopes: [] }, hasSecret: true });
    setTree({});
    stubFetch();
    let release;
    const gate = new Promise((r) => { release = r; });
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (url, opts) => {
      if (url === '/api/state' && !(opts && opts.method)) { await gate; }
      return base(url, opts);
    });
    await mount();
    expect(btn('Weiter').disabled).toBe(true);
    expect(btn('Weiter').title).toBe('Einstellungen werden geladen …');
    await act(async () => { release(); });
    await act(async () => {});
    expect(btn('Weiter').disabled).toBe(false);
    await act(async () => { btn('Weiter').click(); });
    expect(patches()[0].value).toEqual({ channel: 'abc', maxMessages: 7 });
  });
  it('treats a fresh install (global without chat) as loaded', async () => {
    tree = { __global__: {} };
    twitch = tw({ status: { state: 'connected', login: 'Abc', scopes: [] }, hasSecret: true });
    stubFetch(); await mount();
    expect(btn('Weiter').disabled).toBe(false);
  });
});

describe('Twitch step: verbunden', () => {
  beforeEach(() => { twitch = tw({ status: { state: 'connected', login: 'MiXedName', scopes: [] }, hasSecret: true }); });
  it('greets the account and Weiter saves the lower-cased login into the existing chat settings', async () => {
    stubFetch(); await mount();
    expect(el.textContent).toContain('Angemeldet als MiXedName');
    expect(btn('Weiter').disabled).toBe(false);
    await act(async () => { btn('Weiter').click(); });
    expect(setupPosts()).toContainEqual({ started: true });
    expect(patches()).toEqual([{ scene: '__global__', keyPath: 'chat', value: { channel: 'mixedname', maxMessages: 7 }, merge: false }]);
    expect(window.location.pathname).toBe('/control/wizard/obs/');
  });
  it('does not navigate and shows an alert when saving fails', async () => {
    stubFetch({ patchOk: false }); await mount();
    await act(async () => { btn('Weiter').click(); });
    expect(el.querySelector('[role=alert]').textContent).toContain('Speichern fehlgeschlagen');
    expect(window.location.pathname).toBe('/control/wizard/twitch/');
  });
  it('opens in verbunden after ?result=ok', async () => {
    window.history.replaceState(null, '', '/control/wizard/twitch/?result=ok');
    stubFetch(); await mount();
    expect(el.textContent).toContain('Angemeldet als');
    expect(window.location.search).toBe('');
  });
});

describe('Twitch step: anonym', () => {
  const open = async () => { await act(async () => { btn('Ohne Anmeldung: Chat anonym lesen').click(); }); };
  it('switches to the channel form; Weiter is disabled for a blank channel', async () => {
    tree = { __global__: {} };
    stubFetch(); await mount(); await open();
    expect(el.textContent).toContain('Welchen Chat lesen?');
    expect(el.textContent).toContain('SCHRITT 1 VON 4 · OHNE ANMELDUNG');
    const input = el.querySelector('#w-chan');
    await type(input, '  ');
    expect(btn('Weiter').disabled).toBe(true);
    expect(btn('Weiter').title).toBe('Erst einen Kanal eintragen');
  });
  it('saves the normalised channel and continues', async () => {
    tree = { __global__: { chat: { channel: '', maxMessages: 7 } } };
    stubFetch(); await mount(); await open();
    await type(el.querySelector('#w-chan'), 'https://www.twitch.tv/SomeName');
    await act(async () => { btn('Weiter').click(); });
    expect(patches()).toEqual([{ scene: '__global__', keyPath: 'chat', value: { channel: 'somename', maxMessages: 7 }, merge: false }]);
    expect(window.location.pathname).toBe('/control/wizard/obs/');
  });
  it('starts in anonymous mode with the stored channel when not connected (reload / Zurück from OBS)', async () => {
    stubFetch(); await mount();
    expect(el.textContent).toContain('Welchen Chat lesen?');
    expect(el.querySelector('#w-chan').value).toBe('old');
    expect(btn('Weiter').disabled).toBe(false);
  });
  it('does not start anonymous when connected, without a stored channel, or after an OAuth result', async () => {
    twitch = tw({ status: { state: 'connected', login: 'Abc', scopes: [] }, hasSecret: true });
    stubFetch(); await mount();
    expect(el.textContent).toContain('Angemeldet als Abc');
    act(() => root.unmount()); el.remove();
    twitch = tw(); tree = { __global__: {} };
    stubFetch(); await mount();
    expect(el.textContent).toContain('Mit Twitch verbinden');
    act(() => root.unmount()); el.remove();
    tree = { __global__: { chat: { channel: 'old' } } };
    window.history.replaceState(null, '', '/control/wizard/twitch/?result=denied');
    stubFetch(); await mount();
    expect(el.textContent).toContain('Mit Twitch verbinden');
  });
  it('stays in login mode after an explicit Mit Twitch anmelden, also across a status refresh', async () => {
    stubFetch(); await mount();
    await act(async () => { btn('Mit Twitch anmelden').click(); });
    expect(el.textContent).toContain('Mit Twitch verbinden');
    twitch = tw({ hasSecret: true });
    await act(async () => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
    await act(async () => {});
    expect(el.textContent).toContain('Mit Twitch verbinden');
  });
  it('can switch back to the login', async () => {
    tree = { __global__: {} };
    stubFetch(); await mount(); await open();
    await act(async () => { btn('Mit Twitch anmelden').click(); });
    expect(el.textContent).toContain('Mit Twitch verbinden');
  });
});

describe('Twitch step: fix mode (?fix=1)', () => {
  const go = (q) => window.history.replaceState(null, '', '/control/wizard/twitch/' + q);
  it('hides stepper and close button, shows the Update-Check subtitle', async () => {
    go('?fix=1'); twitch = tw({ status: { state: 'connected', login: 'Abc', scopes: [] }, hasSecret: true });
    stubFetch(); await mount();
    expect(el.querySelector('.stepper')).toBeNull();
    expect(btn('Assistent schließen')).toBeUndefined();
    expect(el.querySelector('.wiz-sub').textContent).toBe('Update-Check');
  });
  it('Weiter saves the channel, posts no started and returns to /control/update/', async () => {
    go('?fix=1'); twitch = tw({ status: { state: 'connected', login: 'Abc', scopes: [] }, hasSecret: true });
    stubFetch(); await mount();
    await act(async () => { btn('Weiter').click(); });
    await act(async () => {});
    expect(patches()).toEqual([{ scene: '__global__', keyPath: 'chat', value: { channel: 'abc', maxMessages: 7 }, merge: false }]);
    expect(fetchMock.mock.calls.some(([u, o]) => u === '/api/setup' && o && o.method === 'POST')).toBe(false);
    expect(window.location.pathname).toBe('/control/update/');
  });
  it('Zurück also returns to /control/update/', async () => {
    go('?fix=1'); stubFetch(); await mount();
    await act(async () => { btn('Zurück').click(); });
    expect(window.location.pathname).toBe('/control/update/');
  });
  it('the connect link carries fix=1', async () => {
    go('?fix=1'); tree = { __global__: { chat: { maxMessages: 7 } } }; twitch = tw({ hasSecret: true });
    stubFetch(); await mount();
    expect(btn('Bei Twitch verbinden').getAttribute('href')).toBe('/auth/twitch/start?from=wizard&fix=1');
  });
  it('without fix=1 nothing changes', async () => {
    tree = { __global__: { chat: { maxMessages: 7 } } }; twitch = tw({ hasSecret: true });
    stubFetch(); await mount();
    expect(el.querySelector('.stepper')).not.toBeNull();
    expect(btn('Assistent schließen')).toBeTruthy();
    expect(btn('Bei Twitch verbinden').getAttribute('href')).toBe('/auth/twitch/start?from=wizard');
  });
  it('keeps fix=1 in the URL after the OAuth result is consumed', async () => {
    go('?fix=1&result=denied'); stubFetch(); await mount();
    expect(el.textContent).toContain('Abgebrochen');
    expect(window.location.search).toBe('?fix=1');
  });
});

describe('Twitch step: fix mode with an expired login and a saved channel', () => {
  it('shows the login UI, not anonymous mode', async () => {
    window.history.replaceState(null, '', '/control/wizard/twitch/?fix=1');
    tree = { __global__: { chat: { channel: 'old', maxMessages: 7 } } };
    twitch = tw({ status: { state: 'expired', login: null, scopes: [] }, hasSecret: true });
    stubFetch(); await mount();
    expect(btn('Bei Twitch verbinden').getAttribute('href')).toBe('/auth/twitch/start?from=wizard&fix=1');
    expect(el.textContent).toContain('UPDATE-CHECK · TWITCH');
    expect(el.textContent).not.toContain('OHNE ANMELDUNG');
    expect(el.textContent).not.toContain('SCHRITT 1 VON 4');
  });
});
