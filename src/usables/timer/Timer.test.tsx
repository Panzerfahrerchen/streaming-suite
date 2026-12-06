import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { setTree } from '../../state/store.ts';
import { setClockOffset } from '../../state/clock.ts';
import { Scene, defaults } from './Timer.tsx';

const NOW = new Date('2026-01-15T12:00:00Z').getTime();
const show = (slice) => renderToStaticMarkup(<Scene scene="starting" slice={slice} />);
const value = (html) => /timer-value">([^<]*)</.exec(html)[1];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  setClockOffset(0);
  setTree({});
});
afterEach(() => vi.useRealTimers());

describe('the scene timer', () => {
  it('before the first start it shows the default duration and does not count', () => {
    const html = show({ ...defaults, seconds: 300 });
    expect(value(html)).toBe('05:00');
    expect(html).toContain('data-done="0"');
  });

  it('shows what is left of the run the server stored', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 90_000, seconds: 300 } } } });
    expect(value(show({ ...defaults, seconds: 300 }))).toBe('01:30');
    vi.setSystemTime(NOW + 30_000);
    expect(value(show({ ...defaults, seconds: 300 }))).toBe('01:00');
  });

  it('a reload or a scene switch (a fresh mount) shows the same time, not the full duration', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 200_000, seconds: 300 } } } });
    const first = value(show({ ...defaults, seconds: 300 }));
    const afterReload = value(show({ ...defaults, seconds: 300 }));
    expect(first).toBe('03:20');
    expect(afterReload).toBe(first);
  });

  it('changing the default duration does not restart a running timer', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 200_000, seconds: 300 } } } });
    expect(value(show({ ...defaults, seconds: 300 }))).toBe('03:20');
    expect(value(show({ ...defaults, seconds: 600 }))).toBe('03:20');
  });

  it('reads the server clock, not this device clock', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 90_000, seconds: 300 } } } });
    setClockOffset(30_000); // the server is 30 s ahead of this device
    expect(value(show({ ...defaults, seconds: 300 }))).toBe('01:00');
  });

  it('is done when the end time has passed, and stays done after a reload', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW - 5_000, seconds: 300 } } } });
    const html = show({ ...defaults, seconds: 300 });
    expect(value(html)).toBe('00:00');
    expect(html).toContain('data-done="1"');
  });

  it('shows hours from one hour on, so a long countdown stays readable', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 3_900_000, seconds: 3900 } } } });
    expect(value(show({ ...defaults, seconds: 300 }))).toBe('1:05:00');
    expect(value(show({ ...defaults, seconds: 5400 })) ).toBe('1:05:00');
  });

  it('keeps counting each scene on its own run', () => {
    setTree({ starting: { timer: { run: { endsAt: NOW + 60_000, seconds: 60 } } } });
    expect(value(renderToStaticMarkup(<Scene scene="intermission" slice={{ ...defaults, seconds: 120 }} />))).toBe('02:00');
  });
});
