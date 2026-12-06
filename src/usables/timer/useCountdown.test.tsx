// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { setTree, setState } from '../../state/store.ts';
import { setClockOffset, syncClock } from '../../state/clock.ts';
import { useCountdown } from './useCountdown.ts';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const NOW = new Date('2026-01-15T12:00:00Z').getTime();

function Probe({ scene = 'starting', idle = 300 }) {
  const { total, running, done } = useCountdown(scene, idle);
  return <span id="out">{total}|{running ? 'run' : 'idle'}|{done ? 'done' : 'open'}</span>;
}

let container;
let root;
const text = () => container.querySelector('#out').textContent;
const mount = (props) => { act(() => { root.render(<Probe {...props} />); }); };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  setClockOffset(0);
  setTree({});
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('useCountdown, mounted', () => {
  it('stands still before the first start, however long it stays mounted', () => {
    mount();
    expect(text()).toBe('300|idle|open');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(text()).toBe('300|idle|open');
    expect(vi.getTimerCount()).toBe(0); // no interval while idle
  });

  it('counts down on its own once a run exists, and stops at zero', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 3_000, seconds: 3 } } } });
    mount();
    expect(text()).toBe('3|run|open');
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(text()).toBe('2|run|open');
    act(() => { vi.advanceTimersByTime(2_000); });
    expect(text()).toBe('0|idle|done');
    expect(vi.getTimerCount()).toBe(0); // the interval stopped itself
  });

  it('a run started after a long idle time shows its full duration at once, not a value from before', () => {
    mount();
    act(() => { vi.advanceTimersByTime(12_000); }); // idle for 12 s
    act(() => { setState('starting', 'timer.run', { endsAt: Date.now() + 300_000, seconds: 300 }, false); });
    expect(text()).toBe('300|run|open');
  });

  it('picks up a run that arrives later (the SSE state message) and shows it at once', () => {
    mount();
    expect(text()).toBe('300|idle|open');
    act(() => { setState('starting', 'timer.run', { endsAt: NOW + 90_000, seconds: 90 }, false); });
    expect(text()).toBe('90|run|open');
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(text()).toBe('85|run|open');
  });

  it('a restart (a new run) replaces the old one without a leftover interval', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 60_000, seconds: 60 } } } });
    mount();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(text()).toBe('50|run|open');
    act(() => { setState('starting', 'timer.run', { endsAt: Date.now() + 300_000, seconds: 300 }, false); });
    expect(text()).toBe('300|run|open');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('keeps running when the default duration changes', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 120_000, seconds: 120 } } } });
    mount({ idle: 300 });
    act(() => { vi.advanceTimersByTime(20_000); });
    mount({ idle: 600 });
    expect(text()).toBe('100|run|open');
  });

  it('stops its interval when it unmounts', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 60_000, seconds: 60 } } } });
    mount();
    expect(vi.getTimerCount()).toBe(1);
    act(() => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
    root = createRoot(container);
  });

  it('two scenes count on their own runs side by side', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 60_000, seconds: 60 } } }, intermission: { timer: { run: { endsAt: NOW + 20_000, seconds: 20 } } } });
    act(() => { root.render(<><Probe scene="starting" /><span id="out2"><Probe scene="intermission" /></span></>); });
    const outs = [...container.querySelectorAll('#out')].map((n) => n.textContent);
    expect(outs).toEqual(['60|run|open', '20|run|open']);
  });

  it('recovers when the server clock is measured after a run that looked finished (device clock ahead)', async () => {
    // This device is 31 s ahead of the server: against its own clock the run (30 s left) has already ended.
    vi.setSystemTime(NOW + 31_000);
    setTree({ starting: { timer: { run: { endsAt: NOW + 30_000, seconds: 300 } } } });
    mount();
    expect(text()).toBe('0|idle|done'); // before the clock is known
    await act(async () => { await syncClock(async () => ({ ok: true, json: async () => ({ now: NOW }) })); });
    expect(text()).toMatch(/^(30|29)\|run\|open$/); // the server says 30 s are left
  });
});
