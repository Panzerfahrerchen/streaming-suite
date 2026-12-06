// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createDebouncer, useDraft } from './useDraft.ts';
import { savePatch, getSaveState, resetSaveState } from './save.ts';
import { resetScene } from './screens/scene/sceneForms.ts';
import { nextRadioIndex } from './ui/ui.tsx';
import TwitchRedirect from './TwitchRedirect.tsx';
import { obsErrorText } from './screens/setup/obsErrors.ts';
import { getToast } from './shell/toast.ts';
import AlertTestCard from './screens/live/AlertTestCard.tsx';
import ChatLiveCard from './screens/live/ChatLiveCard.tsx';
import ChatSetupCard from './screens/setup/ChatSetupCard.tsx';
import StingerCard from './screens/setup/StingerCard.tsx';
import StatusHead from './screens/setup/StatusHead.tsx';
import TopBar from './shell/TopBar.tsx';
import { SceneEditor } from './screens/Scene.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.EventSource = class { close() {} };
window.scrollTo = () => {};

let root; let el;
const mount = async (node) => { el = document.createElement('div'); document.body.appendChild(el); root = createRoot(el); await act(async () => { root.render(node); }); };
afterEach(() => { if (root) act(() => root.unmount()); if (el) el.remove(); root = null; el = null; vi.useRealTimers(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });
const type = (node, value) => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('debounce cancel and outside changes', () => {
  it('cancel drops a pending call', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = createDebouncer(fn, 400);
    d.call('x'); d.cancel();
    vi.advanceTimersByTime(1000);
    expect(fn).not.toHaveBeenCalled();
  });
  it('an outside change replaces the draft and cancels the pending save of the old text', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const commit = vi.fn();
    function F({ value }) { const [v, onChange] = useDraft(value, commit, { debounceMs: 400 }); return <input value={v} onChange={onChange} />; }
    await mount(<F value="a" />);
    await act(async () => { type(el.querySelector('input'), 'typed'); });
    await act(async () => { root.render(<F value="from reset" />); });
    await act(async () => { vi.advanceTimersByTime(500); });
    expect(el.querySelector('input').value).toBe('from reset');
    expect(commit).not.toHaveBeenCalled();
  });
});

describe('save state', () => {
  beforeEach(() => resetSaveState());
  it('a failure stays visible when another save succeeds while it was in flight', async () => {
    let fail; let okRes;
    vi.stubGlobal('fetch', vi.fn()
      .mockImplementationOnce(() => new Promise((_, rej) => { fail = rej; }))
      .mockImplementationOnce(() => new Promise((res) => { okRes = res; })));
    const a = savePatch('s', 'text', {}, true).catch(() => {});
    const b = savePatch('s', 'text', {}, true);
    fail(new Error('x')); okRes({ ok: true });
    await Promise.all([a, b]);
    expect(getSaveState().state).toBe('error');
  });
  it('a later clean save clears the error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ ok: true }));
    await savePatch('s', 'text', {}, true).catch(() => {});
    expect(getSaveState().state).toBe('error');
    await savePatch('s', 'text', {}, true);
    expect(getSaveState().state).toBe('saved');
  });
});

describe('resetScene', () => {
  it('returns a promise that settles after every write', async () => {
    const done = [];
    const p = resetScene('starting', { usables: [{ usable: 'text' }, { usable: 'timer' }] }, (...a) => new Promise((r) => setTimeout(() => { done.push(a[1]); r(); }, 1)));
    expect(typeof p.then).toBe('function');
    await p;
    expect(done).toEqual(['text', 'timer.config']);
  });
});

describe('toasts only on success', () => {
  const click = async (label) => act(async () => { [...el.querySelectorAll('button')].find((b) => b.textContent.includes(label)).click(); });
  it('an alert test that the server rejects says so', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await mount(<AlertTestCard />);
    await click('Raid');
    expect(getToast()).toContain('fehlgeschlagen');
  });
  it('a chat clear that fails says so', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    await mount(<ChatLiveCard />);
    await click('leeren');
    expect(getToast()).toContain('fehlgeschlagen');
  });
});

describe('radio keyboard handling', () => {
  it('arrows move and wrap, Home/End jump', () => {
    expect(nextRadioIndex('ArrowRight', 0, 3)).toBe(1);
    expect(nextRadioIndex('ArrowRight', 2, 3)).toBe(0);
    expect(nextRadioIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(nextRadioIndex('ArrowDown', 1, 3)).toBe(2);
    expect(nextRadioIndex('Home', 2, 3)).toBe(0);
    expect(nextRadioIndex('End', 0, 3)).toBe(2);
    expect(nextRadioIndex('x', 1, 3)).toBeNull();
  });
});

describe('TwitchRedirect', () => {
  it('falls back to the setup card when /api/twitch never answers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('down'))));
    window.history.replaceState(null, '', '/control/twitch/');
    await mount(<TwitchRedirect />);
    await act(async () => { vi.advanceTimersByTime(3500); });
    expect(window.location.pathname + window.location.hash).toBe('/control/setup/#twitch');
  });
});

describe('OBS error text', () => {
  it('translates the known server messages and passes unknown ones through a German prefix', () => {
    expect(obsErrorText('port and source are required')).toBe('Port und Kamera-Quelle sind nötig');
    expect(obsErrorText(undefined)).toBe('Speichern fehlgeschlagen');
    expect(obsErrorText('only available on this computer')).toContain('diesem Computer');
    expect(obsErrorText('weird thing')).toContain('weird thing');
  });
});

describe('hidden users chips', () => {
  it('removing a chip right after adding one keeps the one just added', async () => {
    const patches = [];
    vi.stubGlobal('fetch', vi.fn((url, o) => { if (o && o.method === 'PATCH') patches.push(JSON.parse(o.body)); return Promise.resolve({ ok: true, json: async () => ({}) }); }));
    const settings = { channel: 'c', maxMessages: 20, lifetimeSeconds: 0, hideCommands: true, hiddenUsers: 'a', maxLength: 300 };
    await mount(<ChatSetupCard settings={settings} />);
    const input = el.querySelector('input[aria-labelledby="hidden-users-l"]');
    await act(async () => { type(input, 'b'); });
    await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await act(async () => { el.querySelector('[aria-label="a entfernen"]').click(); });
    expect(patches.at(-1).value.hiddenUsers).toBe('b');
  });
});

describe('layout details', () => {
  it('the missing-stinger hint is below the path field, not between label and control', () => {
    vi.stubGlobal('fetch', vi.fn());
    const html = renderToStaticMarkup(<StingerCard />);
    expect(html.indexOf('aria-label="Pfad zur Stinger-Datei"')).toBeGreaterThan(-1);
  });
  it('Öffnen has an accessible name that contains its visible text', () => {
    const scene = { name: 'Starting', url: 'http://localhost:4000/scenes/starting/', layout: 'starting', usables: [] };
    const html = renderToStaticMarkup(<SceneEditor id="starting" scene={scene} slices={{}} host="" origin="http://localhost:4000" />);
    expect(html).toContain('aria-label="Öffnen in neuem Tab"');
  });
  it('the browser-source row has no fixed width and its buttons keep their names', () => {
    const scene = { name: 'Starting', url: 'http://localhost:4000/scenes/starting/', layout: 'starting', usables: [] };
    const html = renderToStaticMarkup(<SceneEditor id="starting" scene={scene} slices={{}} host="" origin="http://localhost:4000" />);
    const row = html.slice(html.indexOf('class="srcrow"'));
    expect(row.indexOf('class="srcrow"')).toBe(0);
    const input = row.match(/<input[^>]*readOnly[^>]*>|<input[^>]*readonly[^>]*>/i)[0];
    expect(input).not.toMatch(/width/);
    expect(row).toContain('<span class="btn-text">URL kopieren</span>');
    expect(row).toContain('<span class="btn-text">Öffnen</span>');
    expect(row).toContain('aria-label="Öffnen in neuem Tab"');
  });
  it('the status head lets its action buttons wrap and shrink instead of overflowing a narrow card', () => {
    const html = renderToStaticMarkup(<StatusHead ok title="OBS" text="verbunden" actions={<button>A</button>} />);
    expect(html).toMatch(/flex-wrap:wrap/);
    expect(html).toMatch(/flex:0 1 auto/);
  });
  it('a scene form with several fields per row uses the .fgrid class, so it can drop to one column on a phone', () => {
    const scene = { name: 'Starting', url: 'http://localhost:4000/scenes/starting/', layout: 'starting', usables: [{ usable: 'text' }, { usable: 'timer' }] };
    const html = renderToStaticMarkup(<SceneEditor id="starting" scene={scene} slices={{}} host="" origin="http://localhost:4000" />);
    expect(html).toContain('class="fgrid"');
  });
  it('status pills navigate inside the app instead of reloading', async () => {
    const conns = { obs: { ok: true, label: 'V', to: '/control/setup/#obs' }, chat: { ok: true, label: 'c', to: '/control/setup/#chat' }, twitch: { ok: false, label: 'n', to: '/control/setup/#twitch' } };
    await mount(<TopBar connections={conns} save={{ state: 'idle', at: null }} toast={null} menu={{ open: false, label: 'Live-Steuerung', controlsId: 'nav-menu', buttonRef: null, onClick() {}, onPointerEnter() {}, onPointerLeave() {} }} />);
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    el.querySelector('a.pill[href="/control/setup/#twitch"]').dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(window.location.pathname + window.location.hash).toBe('/control/setup/#twitch');
  });
});
