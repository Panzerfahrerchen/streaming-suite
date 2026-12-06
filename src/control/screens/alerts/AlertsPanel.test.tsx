// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { AlertsPanel } from '../Alerts.tsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const KINDS = ['follow', 'sub', 'resub', 'giftbomb', 'gift', 'cheer', 'raid'];
const defaults = Object.fromEntries(KINDS.map((k) => [k, { enabled: true, label: 'L-' + k, extra: 'E-' + k, note: 'N-' + k, sound: '', volume: 0.8 }]));

let root; let el; let save; let calls;
const panel = (stored) => <AlertsPanel stored={stored} defaults={defaults} connected save={save} />;
async function mount(node, sounds = ['ding.mp3', 'horn.wav']) {
  calls = [];
  globalThis.fetch = vi.fn((url, opts) => {
    calls.push([url, opts && opts.method, opts && opts.body]);
    return Promise.resolve({ ok: true, json: () => Promise.resolve(url === '/api/twitch/sounds' ? sounds : { ok: true }) });
  });
  el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => { root.render(node); });
}
const rerender = (node) => act(async () => { root.render(node); });
const tick = (ms = 400) => act(async () => { vi.advanceTimersByTime(ms); });
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); save = vi.fn(() => Promise.resolve()); });
afterEach(() => { act(() => root.unmount()); el.remove(); vi.useRealTimers(); });

const type = (node, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, value);
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const rowBtn = (title) => [...el.querySelectorAll('button.ar-sum')].find((b) => b.textContent.includes(title));
const open = async (title) => { await act(async () => { rowBtn(title).click(); }); };
const field = (label) => [...el.querySelectorAll('label.lbl')].find((l) => l.textContent.startsWith(label)).querySelector('input,select');
const toggle = (title) => el.querySelector(`[aria-label="${title}: aktiviert"]`);
const last = () => save.mock.calls.at(-1)[0];

describe('alerts autosave', () => {
  it('toggling a kind saves the whole object with only that kind disabled, immediately', async () => {
    await mount(panel(undefined));
    await act(async () => { toggle('Raid').click(); });
    expect(Object.keys(last())).toHaveLength(7);
    expect(last().raid.enabled).toBe(false);
    expect(last().follow.enabled).toBe(true);
  });
  it('editing a label saves 400 ms after the last keystroke', async () => {
    await mount(panel(undefined));
    await open('Follow');
    await act(async () => { type(field('Überschrift'), 'Hi'); });
    expect(save).not.toHaveBeenCalled();
    await tick();
    expect(last().follow.label).toBe('Hi');
  });
  it('Test posts the kind', async () => {
    await mount(panel(undefined));
    await act(async () => { el.querySelector('[aria-label="Raid: Test"]').click(); });
    expect(calls.some(([u, m, b]) => u === '/api/twitch/test/alert' && m === 'POST' && JSON.parse(b).kind === 'raid')).toBe(true);
  });
  it('the sound select lists the fetched files and saves the choice; a stored file that is gone stays selectable', async () => {
    await mount(panel({ follow: { sound: 'gone.mp3' } }));
    await open('Follow');
    const sel = field('Sound');
    expect([...sel.options].map((o) => o.value)).toEqual(['', 'ding.mp3', 'horn.wav', 'gone.mp3']);
    await act(async () => { sel.value = 'horn.wav'; sel.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(last().follow.sound).toBe('horn.wav');
  });
  it('the volume slider is 0-1 in 0.05 steps and saves a number', async () => {
    await mount(panel(undefined));
    await open('Follow');
    const r = field('Lautstärke');
    expect([r.min, r.max, r.step]).toEqual(['0', '1', '0.05']);
    await act(async () => { type(r, '0.3'); });
    await act(async () => { type(r, '0.35'); });
    expect(save).not.toHaveBeenCalled();
    await tick(250);
    expect(save).toHaveBeenCalledTimes(1);
    expect(last().follow.volume).toBe(0.35);
  });
});

describe('round-trip races', () => {
  it('a stale echo of an earlier keystroke does not clobber newer typing', async () => {
    await mount(panel(undefined));
    await open('Follow');
    await act(async () => { type(field('Überschrift'), 'a'); });
    await tick();
    await act(async () => { type(field('Überschrift'), 'ab'); });
    await rerender(panel({ follow: { label: 'a' } })); // late echo of the first save
    expect(field('Überschrift').value).toBe('ab');
    await tick();
    expect(last().follow.label).toBe('ab');
  });
  it('an outside change still replaces the draft', async () => {
    await mount(panel(undefined));
    await open('Follow');
    await rerender(panel({ follow: { label: 'from sse' } }));
    expect(field('Überschrift').value).toBe('from sse');
  });
  it('two quick edits before props update both survive in the second save', async () => {
    await mount(panel(undefined));
    await open('Follow');
    await act(async () => { type(field('Überschrift'), 'X'); });
    await tick();
    await act(async () => { toggle('Raid').click(); });
    expect([last().follow.label, last().raid.enabled]).toEqual(['X', false]);
  });
  it('a rejected save is not re-sent with the next edit', async () => {
    await mount(panel(undefined));
    save.mockRejectedValueOnce(new Error('offline'));
    await act(async () => { toggle('Raid').click(); });
    await act(async () => { await Promise.resolve(); });
    await act(async () => { toggle('Bits').click(); });
    expect([last().cheer.enabled, last().raid.enabled]).toEqual([false, true]);
  });
});
