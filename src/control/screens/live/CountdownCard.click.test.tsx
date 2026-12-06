// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import CountdownCard from './CountdownCard.tsx';
import { setTree, getState, getSlice, useStore } from '../../../state/store.ts';
import { setClockOffset } from '../../../state/clock.ts';
import { getToast } from '../../shell/toast.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const NOW = new Date('2026-01-15T12:00:00Z').getTime();
// The card the way the panel renders it: its slice follows the store, so a saved duration reaches it.
function Wired() {
  const slice = useStore(() => ({ seconds: 300, ...(getSlice('starting', 'timer.config') || {}) }));
  return <CountdownCard slice={slice} />;
}

let container;
let root;
let calls;

const button = (label) => [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); await Promise.resolve(); }); };
// Types into a controlled React input the way a browser does: set the value natively, then fire `input`.
const typeInto = async (el, value) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const field = (label) => container.querySelector('input[aria-label="' + label + '"]');
const enter = (el) => act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await Promise.resolve(); });
const leaveFields = (el) => act(async () => { el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null })); await Promise.resolve(); });
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

// A fake server: PATCH /api/state and POST /api/timer/start both succeed; the run is what the server would store.
function fakeFetch({ failStart = false } = {}) {
  return vi.fn(async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : undefined;
    calls.push([init && init.method, url, body]);
    if (url === '/api/timer/start') {
      if (failStart) return { ok: false };
      return { ok: true, json: async () => ({ ok: true, run: { endsAt: Date.now() + body.seconds * 1000, seconds: body.seconds } }) };
    }
    return { ok: true, json: async () => ({}) };
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(NOW);
  setClockOffset(0);
  setTree({});
  calls = [];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CountdownCard clicks', () => {
  it('Starten starts a run with the default duration, and the button then reads Neu starten', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    expect(button('Neu starten')).toBeUndefined();
    await click(button('Starten'));
    await flush();
    expect(calls).toEqual([['POST', '/api/timer/start', { scene: 'starting', seconds: 300 }]]);
    expect(getState().starting.timer.run).toEqual({ endsAt: NOW + 300_000, seconds: 300 });
    expect(button('Neu starten')).toBeDefined();
    expect(getToast()).toContain('Countdown gestartet');
  });

  it('Neu starten restarts with the default duration', async () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 100_000, seconds: 300 } } } });
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    await click(button('Neu starten'));
    await flush();
    expect(calls).toEqual([['POST', '/api/timer/start', { scene: 'starting', seconds: 300 }]]);
    expect(getToast()).toContain('neu gestartet');
  });

  it('a preset only saves the duration for the next start: it does not start anything', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    await click(button('10 min'));
    await flush();
    expect(calls.map(([m, u]) => m + ' ' + u)).toEqual(['PATCH /api/state']);
    expect(calls[0][2]).toMatchObject({ scene: 'starting', keyPath: 'timer.config', value: { seconds: 600 } });
    expect(getState().starting.timer.run).toBeUndefined();
    expect(getToast()).toContain('10 Minuten gespeichert');
  });

  it('picking a preset while a countdown runs leaves that countdown alone and says when it applies', async () => {
    const run = { endsAt: NOW + 100_000, seconds: 300 };
    setTree({ starting: { timer: { run } } });
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    await click(button('3 min'));
    await flush();
    expect(calls.map(([m, u]) => m + ' ' + u)).toEqual(['PATCH /api/state']); // no start request
    expect(getState().starting.timer.run).toEqual(run);
    expect(getToast()).toContain('ab dem nächsten Start');
  });

  it('the next Neu starten uses the duration that was picked', async () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 100_000, seconds: 300 } } } });
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 600 }} />); }); // the stored duration after picking 10 min
    await click(button('Neu starten'));
    await flush();
    expect(calls).toEqual([['POST', '/api/timer/start', { scene: 'starting', seconds: 600 }]]);
  });

  it('a typed custom time previews at once, and Enter saves it as the duration without starting anything', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    await typeInto(field('Minuten'), '7');
    await typeInto(field('Sekunden'), '30');
    expect(container.textContent).toContain('07:30'); // the preview
    expect(container.querySelector('[aria-pressed="true"]')?.textContent).not.toBe('5 min'); // no preset stays selected
    expect(calls).toEqual([]);
    await enter(field('Sekunden'));
    await flush();
    expect(calls.map(([m, u]) => m + ' ' + u)).toEqual(['PATCH /api/state']);
    expect(calls[0][2]).toMatchObject({ scene: 'starting', keyPath: 'timer.config', value: { seconds: 450 } });
    expect(getToast()).toContain('07:30 gespeichert');
  });

  it('there is one start button: with a custom time typed it saves the time and starts with it', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    await typeInto(field('Stunden'), '1');
    await typeInto(field('Minuten'), '30');
    await click(button('Starten'));
    await flush();
    expect(calls.map(([m, u]) => m + ' ' + u)).toEqual(['PATCH /api/state', 'POST /api/timer/start']);
    expect(calls[0][2]).toMatchObject({ keyPath: 'timer.config', value: { seconds: 5400 } });
    expect(calls[1][2]).toEqual({ scene: 'starting', seconds: 5400 });
    expect([...container.querySelectorAll('button')].filter((b) => /starten$/i.test(b.textContent.trim()))).toHaveLength(1);
  });

  it('leaving the fields keeps the typed time as the duration; pressing start right after still uses it', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<Wired />); });
    await typeInto(field('Minuten'), '12');
    await leaveFields(field('Minuten'));
    await click(button('Starten')); // right after leaving, whether or not the save has been answered
    await flush();
    const starts = calls.filter(([, u]) => u === '/api/timer/start');
    expect(starts).toEqual([['POST', '/api/timer/start', { scene: 'starting', seconds: 720 }]]);
    expect(calls.some(([m, u, b]) => m === 'PATCH' && b.value.seconds === 720)).toBe(true);
  });

  it('a typed time equal to the stored duration is not saved again', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 450 }} />); });
    await typeInto(field('Minuten'), '7');
    await typeInto(field('Sekunden'), '30');
    await enter(field('Sekunden'));
    await flush();
    expect(calls).toEqual([]);
  });

  it('an invalid time is not started or saved, and says why when asked to', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    await typeInto(field('Stunden'), '25');
    expect(container.querySelector('[role="alert"]')).toBeNull(); // quiet while typing
    await click(button('Starten'));
    await flush();
    expect(calls).toEqual([]);
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('1 Sekunde und 24 Stunden');
  });

  it('picking a preset drops a typed custom time', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    await typeInto(field('Minuten'), '7');
    await click(button('10 min'));
    await flush();
    expect(field('Minuten').value).toBe('');
    expect(calls[0][2]).toMatchObject({ value: { seconds: 600 } });
  });

  it('tells the user when the server refuses, and shows no run', async () => {
    vi.stubGlobal('fetch', fakeFetch({ failStart: true }));
    act(() => { root.render(<CountdownCard slice={{ seconds: 300 }} />); });
    await click(button('Starten'));
    await flush();
    expect(getToast()).toContain('konnte nicht gestartet werden');
    expect(getState().starting).toBeUndefined();
  });

  it('without a default duration it asks for one instead of sending a request that would be refused', async () => {
    vi.stubGlobal('fetch', fakeFetch());
    act(() => { root.render(<CountdownCard slice={{ seconds: 0 }} />); });
    await click(button('Starten'));
    await flush();
    expect(calls).toEqual([]);
    expect(getToast()).toContain('Dauer');
  });
});
