// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Sidebar from './Sidebar.tsx';
import TopBar from './TopBar.tsx';

const scenes = {
  starting: { name: 'Starting' }, intermission: { name: 'Intermission' }, 'just-chatting': { name: 'Just Chatting' },
  game: { name: 'Game' }, ending: { name: 'Ending' }, alert: { name: 'Alert', group: 'tools' }, chat: { name: 'Chat overlay' }
};
const side = (view, id, extra = {}) => renderToStaticMarkup(<Sidebar view={view} id={id} scenes={scenes} alertCount={5} twitchOk {...extra} />);
const conns = { obs: { ok: true, label: 'Verbunden', to: '/control/setup/#obs' }, chat: { ok: false, label: 'Offline', to: '/control/setup/#chat' }, twitch: { ok: false, label: 'Nicht verbunden', to: '/control/setup/#twitch' } };

describe('Sidebar', () => {
  it.each([['live'], ['alerts'], ['commands']])('marks exactly one entry current on %s', (view) => {
    expect(side(view).match(/aria-current="page"/g)).toHaveLength(1);
  });
  it('marks the scene entry for a scene view', () => {
    const html = side('scene', 'game');
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*>[^<]*Game/);
  });
  it('lists scenes with German names for chat and alert overlays, and the alert count', () => {
    const html = side('live');
    expect(html).toContain('Chat-Overlay');
    expect(html).toContain('Alert-Overlay');
    expect(html).toContain('href="/control/scenes/just-chatting/"');
    expect(html).toMatch(/Alerts[\s\S]*>5</);
  });
  it.each([['setup', 'Verbindungen'], ['look', 'Ausgabe & Look'], ['stinger', 'Stinger']])('marks only %s (%s) in Einrichtung', (view, label) => {
    const doc = new DOMParser().parseFromString(side(view), 'text/html');
    const cur = [...doc.querySelectorAll('a[aria-current="page"]')];
    expect(cur.map((a) => a.textContent.trim())).toEqual([label]);
    expect(cur[0].classList.contains('on')).toBe(true);
  });
  it('links the three Einrichtung pages without anchors', () => {
    const html = side('live');
    for (const h of ['/control/setup/"', '/control/setup/look/"', '/control/setup/stinger/"']) expect(html).toContain('href="' + h);
  });
  it('shows a warning dot on Verbindungen only while Twitch is missing', () => {
    expect(side('live', undefined, { twitchOk: false })).toContain('data-warn="true"');
    expect(side('live')).not.toContain('data-warn="true"');
  });
});

const menu = { open: false, label: 'Live-Steuerung', controlsId: 'nav-menu', buttonRef: null, onClick() {}, onPointerEnter() {}, onPointerLeave() {} };

describe('TopBar', () => {
  it('renders a menu button that names the current page and follows aria-expanded', () => {
    const closed = renderToStaticMarkup(<TopBar connections={conns} save={{ state: 'idle', at: null }} toast={null} menu={menu} />);
    expect(closed).toMatch(/class="menu-btn"[^>]*aria-expanded="false"[^>]*aria-controls="nav-menu"|aria-controls="nav-menu"[^>]*aria-expanded="false"/);
    expect(closed).toContain('Live-Steuerung');
    expect(renderToStaticMarkup(<TopBar connections={conns} save={{ state: 'idle', at: null }} toast={null} menu={{ ...menu, open: true }} />)).toContain('aria-expanded="true"');
  });
  it('says "Menü" to assistive tech before the current page name', () => {
    const html = renderToStaticMarkup(<TopBar connections={conns} save={{ state: 'idle', at: null }} toast={null} menu={menu} />);
    expect(html).toContain('<span class="sr-only">Menü: </span>');
  });
  it('keeps the status word in .pill-state so a narrow screen can shorten the pill to its name', () => {
    const html = renderToStaticMarkup(<TopBar connections={conns} save={{ state: 'idle', at: null }} toast={null} menu={menu} />);
    expect(html).toContain('<span class="pill-text">OBS<span class="pill-state"> · Verbunden</span></span>');
  });
  it('renders the three pills as links with their text', () => {
    const html = renderToStaticMarkup(<TopBar connections={conns} save={{ state: 'idle', at: null }} toast={null} menu={menu} />);
    expect(html).toContain('href="/control/setup/#obs"');
    expect(html).toContain('href="/control/setup/#twitch"');
    expect(html).toContain('Nicht verbunden');
  });
  it.each([
    [{ state: 'idle', at: null }, 'Alles gespeichert'],
    [{ state: 'saving', at: null }, 'Speichert'],
    [{ state: 'saved', at: 1 }, 'Gespeichert · gerade eben'],
    [{ state: 'error', at: null }, 'Speichern fehlgeschlagen']
  ])('save indicator %j', (save, text) => {
    expect(renderToStaticMarkup(<TopBar connections={conns} save={save} toast={null} menu={menu} />)).toContain(text);
  });
  it('shows the toast text', () => {
    expect(renderToStaticMarkup(<TopBar connections={conns} save={{ state: 'idle', at: null }} toast="Test-Alert „Raid“ gesendet" menu={menu} />)).toContain('Raid');
  });
});
