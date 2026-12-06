// @vitest-environment jsdom
// Button rule: primary (.p) = critical/progress actions, always primary and a real disabled control until
// their condition is met; secondary (plain .btn) = copy and non-critical actions.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import WizardApp from './WizardApp.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let twitch; let obs; let setupRec;
const json = (ok, body) => ({ ok, status: ok ? 200 : 500, json: async () => body });
const tw = (over) => ({ status: { state: 'setup', login: null, scopes: [] }, config: { clientId: '', redirectUri: 'http://localhost:4000/cb', scopes: [] }, hasSecret: false, secrets: { state: 'ready' }, ...over });

function stubFetch() {
  vi.stubGlobal('fetch', vi.fn(async (url, opts) => {
    const method = (opts && opts.method) || 'GET';
    if (url === '/api/setup') return json(true, setupRec);
    if (url === '/api/twitch') return json(true, twitch);
    if (url === '/api/obs') return json(true, obs);
    if (url === '/api/state') return json(true, { __global__: {} });
    if (url === '/api/scenes') return json(true, {});
    return json(true, {});
  }));
}
async function mount(step) {
  window.history.replaceState(null, '', '/control/wizard/' + step + '/');
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<WizardApp route={{ name: 'wizard', params: { step } }} />); });
  await act(async () => {}); await act(async () => {});
}
beforeEach(() => {
  vi.stubGlobal('EventSource', class { close() {} });
  twitch = tw();
  obs = { state: 'offline', error: null, config: { host: '127.0.0.1', port: 4455, source: '' }, hasPassword: false, secrets: { state: 'ready', backend: 'x' } };
  setupRec = { completed: false, started: true, version: '1.2.3' };
});
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); });
const btn = (t) => [...el.querySelectorAll('button, a.btn')].find((b) => b.textContent.includes(t));
const primary = (t) => btn(t).classList.contains('p');

describe('Twitch step buttons follow the button rule', () => {
  const states = [
    ['no Client ID', {}, { id: 'Erst die Client ID eintragen', secret: 'Erst die Client ID speichern', connect: 'Erst Client ID und Secret speichern' }],
    ['Client ID saved, no secret', { config: { clientId: 'cid', redirectUri: 'http://x/cb', scopes: [] } }, { id: 'Client ID ist bereits gespeichert', secret: 'Erst das Secret eintragen', connect: 'Erst Client ID und Secret speichern' }],
    ['keystore locked', { status: { state: 'keystore', login: null, scopes: [] }, config: { clientId: 'cid', redirectUri: 'http://x/cb', scopes: [] }, hasSecret: true }, { id: 'Schlüsselbund nicht verfügbar', secret: 'Schlüsselbund nicht verfügbar', connect: 'Schlüsselbund nicht verfügbar' }],
  ];
  for (const [name, over, titles] of states) {
    it('stays primary and is a real disabled button with a reason: ' + name, async () => {
      twitch = tw(over); stubFetch(); await mount('twitch');
      for (const [label, key] of [['Client ID speichern', 'id'], ['Secret speichern', 'secret'], ['Bei Twitch verbinden', 'connect']]) {
        const b = btn(label);
        expect(b.tagName, label).toBe('BUTTON');
        expect(primary(label), label).toBe(true);
        expect(b.disabled, label).toBe(true);
        expect(b.title, label).toBe(titles[key]);
      }
      expect(primary('Kopieren')).toBe(false);
      expect(primary('Anzeigen')).toBe(false);
      expect(primary('Ohne Anmeldung')).toBe(false);
      expect(primary('Zurück')).toBe(false);
      expect(primary('Assistent schließen')).toBe(false);
      expect(btn('Zurück').classList.contains('g')).toBe(false);
    });
  }
  it('both saved: connect is the enabled primary link, the save buttons stay primary', async () => {
    twitch = tw({ config: { clientId: 'cid', redirectUri: 'http://x/cb', scopes: [] }, hasSecret: true }); stubFetch(); await mount('twitch');
    const c = btn('Bei Twitch verbinden');
    expect(c.tagName).toBe('A');
    expect(c.classList.contains('p')).toBe(true);
    expect(c.getAttribute('href')).toBe('/auth/twitch/start?from=wizard');
    expect(primary('Client ID speichern')).toBe(true);
    expect(primary('Secret speichern')).toBe(true);
    expect(primary('Kopieren')).toBe(false);
  });
});

describe('OBS step buttons follow the button rule', () => {
  it('Verbindung testen and Weiter are primary and disabled with a reason', async () => {
    stubFetch(); await mount('obs');
    for (const [label, title] of [['Verbindung testen', 'Erst das Passwort eintragen'], ['Weiter', 'Erst die Verbindung testen']]) {
      const b = btn(label);
      expect(b.classList.contains('p'), label).toBe(true);
      expect(b.disabled, label).toBe(true);
      expect(b.title, label).toBe(title);
    }
    expect(primary('Zurück')).toBe(false);
    expect(btn('Zurück').classList.contains('g')).toBe(false);
  });
});

describe('Willkommen and Fertig buttons follow the button rule', () => {
  it('Willkommen: Einrichtung starten is primary, Überspringen is plain secondary', async () => {
    setupRec = { completed: false, started: false, lastVersion: null, version: '1.2.3', configured: false };
    stubFetch(); await mount('start');
    expect(primary('Einrichtung starten')).toBe(true);
    expect(primary('Überspringen')).toBe(false);
    expect(btn('Überspringen').classList.contains('g')).toBe(false);
  });
  it('Fertig: Einrichtung abschließen is primary, the Ändern/Jetzt anmelden links are not', async () => {
    stubFetch(); await mount('done');
    expect(primary('Einrichtung abschließen')).toBe(true);
    const links = [...el.querySelectorAll('.sum a.btn')];
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) { expect(a.classList.contains('p')).toBe(false); expect(a.classList.contains('g')).toBe(false); }
    expect(btn('Jetzt anmelden').classList.contains('warnbtn')).toBe(true);
  });
});

describe('disabled primary buttons have no hover recolor', () => {
  it.each(['src/control/wizard/wizard.css', 'src/control/ui/panel.css'])('%s', (f) => {
    const css = readFileSync(process.cwd() + '/' + f, 'utf8');
    expect(css).not.toMatch(/\.btn\.p:hover\s*\{/);
    expect(css).toMatch(/\.btn\.p:hover:not\(:disabled\)\s*\{/);
  });
});
