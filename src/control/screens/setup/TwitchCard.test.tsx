// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import TwitchCard from './TwitchCard.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SCOPES = ['moderator:read:followers', 'bits:read', 'user:read:chat', 'user:write:chat'];
const base = {
  status: { state: 'setup', login: null, scopes: [] },
  eventsub: { state: 'off', since: null, lastEventAt: null },
  config: { clientId: 'abc123', redirectUri: 'http://localhost:4000/auth/twitch/callback', scopes: SCOPES },
  hasSecret: false
};
const connected = { status: { state: 'connected', login: 'examplechannel', scopes: SCOPES }, hasSecret: true, eventsub: { state: 'connected', since: 1, lastEventAt: null } };

let root; let el; let calls;
async function mount(data = {}) {
  calls = [];
  globalThis.fetch = vi.fn((url, opts) => {
    calls.push([url, opts && opts.method, opts && opts.body]);
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
  });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(<TwitchCard twitch={{ ...base, ...data, refresh: vi.fn(() => Promise.resolve()) }} />); });
}
afterEach(() => { act(() => root.unmount()); el.remove(); window.history.replaceState(null, '', '/'); });

const change = (node, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const btn = (t) => [...el.querySelectorAll('button')].find((b) => b.textContent.includes(t));

describe('TwitchCard', () => {
  it('setup shows Client ID and Client Secret inputs, the redirect url with copy button, the Confidential hint and no connect link', async () => {
    await mount();
    expect(el.querySelector('input[type=password]')).not.toBeNull();
    expect(el.querySelector('input[aria-label="Client ID"]').value).toBe('abc123');
    expect(el.textContent).toContain('Ein neues Secret macht das alte ungültig');
    expect(el.textContent).toContain('Confidential');
    expect(el.querySelector('input[aria-label="Redirect-URL"]').value).toBe('http://localhost:4000/auth/twitch/callback');
    expect(btn('Kopieren')).toBeDefined();
    expect(el.querySelector('a[href="/auth/twitch/start"]')).toBeNull();
  });
  it('has no Client ID override section', async () => {
    await mount();
    expect(el.textContent).not.toContain('Client ID ändern');
    expect(el.textContent).not.toContain('Erweitert');
  });
  it('saving the Client ID posts it back', async () => {
    await mount({ config: { ...base.config, clientId: '' } });
    await act(async () => { change(el.querySelector('input[aria-label="Client ID"]'), ' my-id '); });
    await act(async () => { btn('Client ID speichern').click(); });
    const sent = calls.find(([u, m]) => u === '/api/twitch/client-id' && m === 'POST');
    expect(JSON.parse(sent[2])).toEqual({ clientId: 'my-id' });
  });
  it('keystore state shows a clear German message and disables the Twitch controls', async () => {
    await mount({ status: { state: 'keystore', login: null, scopes: [] }, hasSecret: true, secrets: { state: 'unavailable', backend: 'darwin' } });
    expect(el.textContent).toContain('Schlüsselbund');
    expect(btn('Secret speichern').disabled).toBe(true);
    expect(btn('Client ID speichern').disabled).toBe(true);
    expect(el.querySelector('a[href="/auth/twitch/start"]')).toBeNull();
    expect(el.querySelector('input[type=password]').disabled).toBe(true);
  });
  it('an insecure secrets store shows the development-only notice', async () => {
    await mount({ secrets: { state: 'insecure', backend: 'insecure' } });
    expect(el.textContent).toContain('unverschlüsselt (nur Entwicklung)');
  });
  it('a ready store shows no notice', async () => {
    await mount({ secrets: { state: 'ready', backend: 'darwin' } });
    expect(el.textContent).not.toContain('unverschlüsselt');
    expect(el.textContent).not.toContain('Schlüsselbund');
  });
  it('shows the connect link once a secret exists', async () => {
    await mount({ hasSecret: true, status: { state: 'disconnected', login: null, scopes: [] } });
    expect(el.querySelector('a[href="/auth/twitch/start"]').textContent).toContain('Bei Twitch verbinden');
  });
  it('secret saved but no Client ID saved: connect is a disabled button with a hint', async () => {
    await mount({ hasSecret: true, config: { ...base.config, clientId: '' }, status: { state: 'setup', login: null, scopes: [] } });
    expect(el.querySelector('a[href="/auth/twitch/start"]')).toBeNull();
    const b = btn('Bei Twitch verbinden');
    expect(b.disabled).toBe(true);
    expect(b.title).toBe('Erst Client ID und Secret speichern');
  });
  it('a Client ID typed but not saved does not enable connect', async () => {
    await mount({ hasSecret: true, config: { ...base.config, clientId: '' }, status: { state: 'setup', login: null, scopes: [] } });
    await act(async () => { change(el.querySelector('input[aria-label="Client ID"]'), 'typed-only'); });
    expect(el.querySelector('a[href="/auth/twitch/start"]')).toBeNull();
    expect(btn('Bei Twitch verbinden').disabled).toBe(true);
  });
  it('both saved: connect is the enabled link', async () => {
    await mount({ hasSecret: true, status: { state: 'disconnected', login: null, scopes: [] } });
    expect(el.querySelector('a[href="/auth/twitch/start"]')).not.toBeNull();
  });
  it('a saved secret can be replaced; the input is cleared and the secret never rendered', async () => {
    await mount(connected);
    const input = el.querySelector('input[type=password]');
    expect(input.closest('label').textContent).toContain('Neues Client Secret');
    expect(btn('Secret ersetzen').disabled).toBe(true);
    await act(async () => { change(input, 'n3w-s3cret'); });
    await act(async () => { btn('Secret ersetzen').click(); });
    const sent = calls.find(([u, m]) => u === '/api/twitch/secret' && m === 'POST');
    expect(JSON.parse(sent[2])).toEqual({ secret: 'n3w-s3cret' });
    expect(globalThis.fetch.mock.calls.find(([u]) => u === '/api/twitch/secret')[1].headers['Content-Type']).toBe('application/json');
    expect(el.textContent).toContain('Secret ersetzt');
    expect(input.value).toBe('');
    expect(el.innerHTML).not.toContain('n3w-s3cret');
  });
  it('connected shows the login and all scopes, no warning border', async () => {
    await mount(connected);
    expect(el.textContent).toContain('Verbunden als examplechannel');
    for (const s of SCOPES) expect(el.textContent).toContain(s);
    expect(btn('Trennen')).toBeDefined();
    expect(el.textContent).toContain('Neu verbinden');
    expect(el.querySelector('.card.warn')).toBeNull();
  });
  it('connected also shows the redirect url with its copy button', async () => {
    await mount(connected);
    expect(el.querySelector('input[aria-label="Redirect-URL"]').value).toBe('http://localhost:4000/auth/twitch/callback');
    expect(btn('Kopieren')).toBeDefined();
  });
  it('expired shows the reconnect message and a connect link', async () => {
    await mount({ hasSecret: true, status: { state: 'expired', login: 'x', scopes: [] } });
    expect(el.textContent).toContain('Verbindung abgelaufen');
    expect(el.querySelector('a[href="/auth/twitch/start"]')).not.toBeNull();
  });
  it('shows callback result notices and cleans the URL', async () => {
    window.history.replaceState(null, '', '/control/setup/?result=denied#twitch');
    await mount();
    expect(el.textContent).toContain('Abgebrochen');
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#twitch');
  });
  it('saving the secret clears the input and never renders it', async () => {
    await mount();
    await act(async () => { change(el.querySelector('input[type=password]'), 'sup3r-s3cret'); });
    await act(async () => { btn('Secret speichern').click(); });
    expect(calls.some(([u, m, b]) => u === '/api/twitch/secret' && m === 'POST' && b.includes('sup3r-s3cret'))).toBe(true);
    expect(el.querySelector('input[type=password]').value).toBe('');
    expect(el.innerHTML).not.toContain('sup3r-s3cret');
  });
  it('Trennen POSTs disconnect', async () => {
    await mount(connected);
    await act(async () => { btn('Trennen').click(); });
    expect(calls.some(([u, m]) => u === '/api/twitch/disconnect' && m === 'POST')).toBe(true);
  });
  it('shows the EventSub state', async () => {
    await mount({ ...connected, eventsub: { state: 'reconnecting', since: 1, lastEventAt: null } });
    expect(el.textContent).toMatch(/EventSub: verbindet neu/);
  });
});
