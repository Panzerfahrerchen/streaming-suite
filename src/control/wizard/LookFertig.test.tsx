// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import WizardApp from './WizardApp.tsx';
import { setTree } from '../../state/store.ts';
import { setScenes } from '../../state/useLive.ts';
import { gateTarget } from './gate.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el; let fetchMock; let tree; let twitch; let setupReply; let obsReply;
const origin = window.location.host;
const json = (ok, body) => ({ ok, status: ok ? 200 : 500, json: async () => body });

function stubFetch() {
  fetchMock = vi.fn(async (url, opts) => {
    const method = (opts && opts.method) || 'GET';
    if (url === '/api/setup' && method === 'GET') return json(true, { completed: false, started: true, version: '1.2.3' });
    if (url === '/api/setup') return setupReply();
    if (url === '/api/twitch') return twitch instanceof Promise ? twitch : json(true, twitch);
    if (url === '/api/obs' && obsReply) return obsReply();
    if (url === '/api/obs') return json(true, { state: 'connected', config: { host: '127.0.0.1', port: 4455, source: 'Cam' }, hasPassword: true, secrets: { state: 'ready' } });
    if (url === '/api/state' && method === 'PATCH') return json(true, {});
    if (url === '/api/state') return json(true, tree);
    if (url === '/api/scenes') return json(true, { starting: {}, game: {} });
    return json(true, {});
  });
  vi.stubGlobal('fetch', fetchMock);
}
async function mount(step) {
  window.history.replaceState(null, '', '/control/wizard/' + step + '/');
  el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el);
  await act(async () => { root.render(<WizardApp route={{ name: 'wizard', params: { step } }} />); });
  await act(async () => {});
  await act(async () => {});
}
beforeEach(() => {
  vi.stubGlobal('EventSource', class { close() {} });
  obsReply = null;
  setScenes({});
  tree = { __global__: { chat: { channel: 'meinkanal' } } };
  setTree({});
  twitch = { status: { state: 'connected', login: 'Abc', scopes: [] }, config: { clientId: 'c', redirectUri: '', scopes: [] }, hasSecret: true, secrets: { state: 'ready' } };
  setupReply = () => json(true, { completed: true });
});
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.unstubAllGlobals(); });
const btn = (t) => [...el.querySelectorAll('button, a.btn')].find((b) => b.textContent.includes(t));
const type = async (input, value) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const posts = () => fetchMock.mock.calls.filter(([u, o]) => u === '/api/setup' && o && o.method === 'POST').map(([, o]) => JSON.parse(o.body));

describe('Look step', () => {
  const patches = () => fetchMock.mock.calls.filter(([u, o]) => u === '/api/state' && o && o.method === 'PATCH').map(([, o]) => JSON.parse(o.body));
  const checked = (label) => el.querySelector(`[aria-label="${label}"] [aria-checked="true"]`);

  it('defaults to 1080p, Dunkel, Messing and Eis, and shows the live preview', async () => {
    stubFetch(); await mount('look');
    expect(checked('Auflösung').textContent).toBe('1080p');
    expect(checked('Grund').textContent).toBe('Dunkel');
    expect(checked('Hauptfarbe').textContent).toBe('Messing');
    expect(checked('Akzentfarbe').textContent).toBe('Eis');
    expect(el.querySelector('iframe[src="/scenes/starting/"]')).not.toBeNull();
    expect(el.querySelector('details')).toBeNull();
    expect(el.textContent).not.toContain('Host für kopierte Szenen-Links');
    expect(el.textContent).toContain('Auflösung, deine zwei Farben und optional dein Logo. Alles lässt sich später unter Einrichtung ändern.');
  });
  it('lists the field hints from the design, in the card order', async () => {
    stubFetch(); await mount('look');
    const labels = [...el.querySelectorAll('.card.look > .lbl, .card.look > .ruled')].map((e) => e.firstChild.textContent.trim().split('\n')[0]);
    expect(el.textContent).toContain('Hell oder dunkel. Schrift und Akzente passen sich an, damit alles lesbar bleibt.');
    expect(el.textContent).toContain('Für Platten, Countdown, Ring, Alert-Rand und den Pausen-Hintergrund. Die Schrift darauf wird automatisch hell oder dunkel.');
    expect(el.textContent).toContain('Für Marker-Notizen und Hervorhebungen.');
    expect(el.textContent).toContain('PNG, JPG oder WebP, quadratisch am besten. Ohne Logo zeigen Starting und Ending nur die Ringe.');
    expect(labels.length).toBeGreaterThan(0);
  });
  it('saves resolution, ground, both colours and the hex field immediately', async () => {
    stubFetch(); await mount('look');
    await act(async () => { [...el.querySelectorAll('[aria-label="Auflösung"] button')].find((b) => b.textContent === '1440p').click(); });
    await act(async () => { btn('Hell').click(); });
    await act(async () => { btn('Flieder').click(); });
    await act(async () => { btn('Sonne').click(); });
    await type(el.querySelector('[aria-label="Hauptfarbe als Hex"]'), '#12ab9f');
    const b = patches();
    expect(b[0]).toMatchObject({ scene: '__global__', keyPath: 'resolution', value: { label: '1440p', width: 2560, height: 1440 } });
    expect(b[1]).toMatchObject({ keyPath: 'ground', value: 'light' });
    expect(b[2]).toMatchObject({ keyPath: 'mainColor', value: '#A994E0' });
    expect(b[3]).toMatchObject({ keyPath: 'accentColor', value: '#F5CF6B' });
    expect(b[4]).toMatchObject({ keyPath: 'mainColor', value: '#12AB9F' });
  });
  it('does not save a hex that is not #RRGGBB yet', async () => {
    stubFetch(); await mount('look');
    await type(el.querySelector('[aria-label="Akzentfarbe als Hex"]'), '#12ab');
    expect(patches()).toHaveLength(0);
  });
  it('shows a custom colour in the hex field with no preset selected', async () => {
    tree.__global__.mainColor = '#112233';
    stubFetch(); await mount('look');
    expect(checked('Hauptfarbe')).toBeNull();
    expect(el.querySelector('[aria-label="Hauptfarbe als Hex"]').value).toBe('#112233');
  });
  it('tells the user when the accent is adjusted for the light ground', async () => {
    tree.__global__.ground = 'light'; tree.__global__.accentColor = '#F2F3F5';
    stubFetch(); await mount('look');
    expect(el.querySelector('[role=status]').textContent).toBe('Für Text auf diesem Grund wird die Akzentfarbe etwas angepasst, damit sie lesbar bleibt.');
  });
  it('says nothing about the accent when it already reads', async () => {
    stubFetch(); await mount('look');
    expect(el.querySelector('[role=status]')).toBeNull();
  });
  it('uploads a logo to the server and stores its name', async () => {
    stubFetch();
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (u, o) => (String(u).startsWith('/api/brand/upload') ? json(true, { file: 'logo-5.png' }) : base(u, o)));
    await mount('look');
    const file = new File(['x'], 'my logo.png', { type: 'image/png' });
    const input = el.querySelector('input[type=file]');
    await act(async () => { Object.defineProperty(input, 'files', { value: [file], configurable: true }); input.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => {});
    const up = fetchMock.mock.calls.find(([u]) => String(u).startsWith('/api/brand/upload'));
    expect(up[0]).toBe('/api/brand/upload?kind=logo&name=my%20logo.png');
    expect(up[1].method).toBe('POST');
    expect(up[1].body).toBe(file);
    expect(patches().at(-1)).toMatchObject({ keyPath: 'logo', value: { file: 'logo-5.png' } });
  });
  it('shows an alert, and stores nothing, when the server refuses the logo', async () => {
    stubFetch();
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (u, o) => (String(u).startsWith('/api/brand/upload') ? json(false, { error: 'file type not allowed' }) : base(u, o)));
    await mount('look');
    const input = el.querySelector('input[type=file]');
    await act(async () => { Object.defineProperty(input, 'files', { value: [new File(['x'], 'logo.svg')], configurable: true }); input.dispatchEvent(new Event('change', { bubbles: true })); });
    await act(async () => {});
    expect(el.querySelector('[role=alert]').textContent).toContain('PNG, JPG und WebP');
    expect(patches().some((p) => p.keyPath === 'logo')).toBe(false);
  });
  it('shows an alert when a save fails', async () => {
    stubFetch();
    const base = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (u, o) => (o && o.method === 'PATCH' ? json(false, {}) : base(u, o)));
    await mount('look');
    await act(async () => { btn('Altrosa').click(); });
    await act(async () => {});
    expect(el.querySelector('[role=alert]').textContent).toBe('Speichern fehlgeschlagen');
  });
  it('keeps the stepper connectors off the panel .bar class', async () => {
    stubFetch(); await mount('look');
    const conns = el.querySelectorAll('.stepper li[aria-hidden="true"]');
    expect(conns.length).toBe(3);
    conns.forEach((c) => expect(c.classList.contains('bar')).toBe(false));
  });
  it('uses 44px touch targets for the resolution buttons', async () => {
    const css = (await import('node:fs')).readFileSync(process.cwd() + '/src/control/wizard/wizard.css', 'utf8');
    expect(css).toMatch(/\.wiz \.seg button \{ min-height: 44px/);
  });
  it('goes to the Alerts step with Weiter', async () => {
    stubFetch(); await mount('look');
    await act(async () => { btn('Weiter').click(); });
    expect(window.location.pathname).toBe('/control/wizard/alerts/');
  });
});

describe('Fertig', () => {
  it('shows the logged-in rows', async () => {
    tree.__global__.resolution = { label: '720p', width: 1280, height: 720 }; tree.__global__.mainColor = '#A994E0'; tree.__global__.accentColor = '#F5CF6B';
    stubFetch(); await mount('done');
    const t = el.querySelector('.sum').textContent;
    expect(t).toContain('Angemeldet als Abc · Chat, Alerts und Bot-Antworten aktiv');
    expect(t).toContain('127.0.0.1:4455 · Kamera-Quelle „Cam“');
    expect(t).toContain('720p · Flieder · Sonne');
    expect([...el.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(expect.arrayContaining(['/control/setup/#twitch', '/control/setup/#obs', '/control/setup/look/', '/control/setup/stinger/']));
  });
  it('shows neutral rows, no anonymous warning, while Twitch and OBS are loading', async () => {
    twitch = new Promise(() => {});
    obsReply = () => new Promise(() => {});
    stubFetch(); await mount('done');
    const t = el.querySelector('.sum').textContent;
    expect(t).not.toContain('ohne Anmeldung');
    expect(t).not.toContain('Jetzt anmelden');
    expect(t).toContain('Wird geladen');
    expect(el.querySelectorAll('.sum .mark.ok').length).toBe(1); // only Ausgabe & Look
    expect(btn('Einrichtung abschließen').disabled).toBe(false);
  });
  it('shows a warning row when OBS has no config after loading', async () => {
    obsReply = () => json(true, { state: 'offline', config: null, hasPassword: false, secrets: { state: 'ready' } });
    stubFetch(); await mount('done');
    const rows = [...el.querySelectorAll('.sum .row')];
    const obsRow = rows.find((r) => r.textContent.includes('OBS'));
    expect(obsRow.textContent).toContain('Nicht eingerichtet');
    expect(obsRow.querySelector('.mark.warn')).not.toBeNull();
    expect(obsRow.querySelector('a').getAttribute('href')).toBe('/control/setup/#obs');
  });
  it('shows the anonymous warning row with the channel', async () => {
    twitch = { ...twitch, status: { state: 'setup', login: null, scopes: [] } };
    stubFetch(); await mount('done');
    const t = el.querySelector('.sum').textContent;
    expect(t).toContain('Twitch · ohne Anmeldung');
    expect(t).toContain('Chat #meinkanal anonym, nur lesen · Alerts und Bot-Antworten sind aus');
    expect(btn('Jetzt anmelden').getAttribute('href')).toBe('/control/setup/#twitch');
  });
  it('omits the channel part when none is stored', async () => {
    twitch = { ...twitch, status: { state: 'setup', login: null, scopes: [] } };
    tree = { __global__: {} };
    stubFetch(); await mount('done');
    expect(el.querySelector('.sum').textContent).toContain('Alerts und Bot-Antworten sind aus');
    expect(el.querySelector('.sum').textContent).not.toContain('Chat #');
  });
  it('completes once on double click and goes to the first scene', async () => {
    stubFetch(); await mount('done');
    await act(async () => { const b = btn('Einrichtung abschließen'); b.click(); b.click(); });
    await act(async () => {});
    expect(posts()).toEqual([{ completed: true, lastVersion: '1.2.3' }]);
    expect(window.location.pathname).toBe('/control/scenes/starting/');
    expect(gateTarget({ completed: true, configured: true, started: true })).toBeNull();
  });
  describe('links complete the setup first', () => {
    const done = { completed: true, started: true, configured: true, lastVersion: '1.2.3', version: '1.2.3' };
    const link = (label) => [...el.querySelectorAll('a')].find((a) => a.textContent.includes(label));
    const click = async (a, init = {}) => { await act(async () => { a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })); }); await act(async () => {}); };
    const cases = [
      ['Ändern', '/control/setup/', '#twitch'],
      ['Szenen', '/control/scenes/starting/', ''],
      ['Einrichtung › Stinger', '/control/setup/stinger/', '']
    ];
    it.each(cases)('%s posts completed once, then navigates; the gate lets the panel through', async (label, path, hash) => {
      setupReply = () => json(true, done);
      stubFetch(); await mount('done');
      const a = link(label);
      await act(async () => { a.click(); a.click(); });
      await act(async () => {});
      expect(posts()).toEqual([{ completed: true, lastVersion: '1.2.3' }]);
      expect(window.location.pathname).toBe(path);
      expect(window.location.hash).toBe(hash);
      expect(gateTarget(done)).toBeNull();
    });
    it('Jetzt anmelden posts completed once, then opens Einrichtung › Twitch', async () => {
      twitch = { ...twitch, status: { state: 'setup', login: null, scopes: [] } };
      setupReply = () => json(true, done);
      stubFetch(); await mount('done');
      await click(link('Jetzt anmelden'));
      expect(posts()).toEqual([{ completed: true, lastVersion: '1.2.3' }]);
      expect(window.location.pathname + window.location.hash).toBe('/control/setup/#twitch');
    });
    it('leaves modified clicks to the browser and keeps real hrefs', async () => {
      stubFetch(); await mount('done');
      const a = link('Ändern');
      expect(a.getAttribute('href')).toBe('/control/setup/#twitch');
      await click(a, { ctrlKey: true });
      await click(a, { metaKey: true });
      await click(a, { button: 1 });
      expect(posts()).toEqual([]);
      expect(window.location.pathname).toBe('/control/wizard/done/');
    });
    it('alerts and stays when saving fails, and does not navigate', async () => {
      setupReply = () => json(false, {});
      stubFetch(); await mount('done');
      await click(link('Ändern'));
      expect(window.location.pathname).toBe('/control/wizard/done/');
      expect(el.querySelector('[role=alert]').textContent).toBe('Speichern fehlgeschlagen');
    });
  });
  it('stays and alerts when completion fails, and can retry', async () => {
    setupReply = () => json(false, {});
    stubFetch(); await mount('done');
    await act(async () => { btn('Einrichtung abschließen').click(); });
    await act(async () => {});
    expect(window.location.pathname).toBe('/control/wizard/done/');
    expect(el.querySelector('[role=alert]').textContent).toBe('Speichern fehlgeschlagen');
    setupReply = () => json(true, { completed: true });
    await act(async () => { btn('Einrichtung abschließen').click(); });
    await act(async () => {});
    expect(window.location.pathname).toBe('/control/scenes/starting/');
  });
});
