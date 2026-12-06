import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMarkerCycle, markerStagger } from './motion.ts';

describe('createMarkerCycle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const opts = { writeMs: 1200, holdMs: 5000, fadeMs: 600, periodMs: 40000, startDelayMs: 1000 };

  it('walks hidden -> writing -> shown -> fading -> hidden -> writing', () => {
    const seen = [];
    const c = createMarkerCycle(opts, (p) => seen.push(p));
    c.start();
    expect(seen).toEqual(['hidden']);
    vi.advanceTimersByTime(1000);
    expect(seen.at(-1)).toBe('writing');
    vi.advanceTimersByTime(1200);
    expect(seen.at(-1)).toBe('shown');
    vi.advanceTimersByTime(5000);
    expect(seen.at(-1)).toBe('fading');
    vi.advanceTimersByTime(600);
    expect(seen.at(-1)).toBe('hidden');
    // next write starts periodMs after the previous write start (1000 + 40000)
    vi.advanceTimersByTime(33200); // 41000 (second write start) - 7800
    expect(seen.at(-1)).toBe('writing');
    c.stop();
  });

  it('stop() cancels every pending timer', () => {
    const seen = [];
    const c = createMarkerCycle(opts, (p) => seen.push(p));
    c.start();
    c.stop();
    vi.advanceTimersByTime(200000);
    expect(seen).toEqual(['hidden']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('derives the hold from gapMs so a note is only hidden ~gapMs between runs', () => {
    const seen = [];
    const c = createMarkerCycle({ writeMs: 1200, fadeMs: 600, periodMs: 40000, startDelayMs: 0, gapMs: 2000 }, (p) => seen.push(p));
    c.start();
    vi.advanceTimersByTime(0);
    expect(seen.at(-1)).toBe('writing');
    vi.advanceTimersByTime(1200);
    expect(seen.at(-1)).toBe('shown');
    vi.advanceTimersByTime(36200);
    expect(seen.at(-1)).toBe('fading');
    vi.advanceTimersByTime(600);
    expect(seen.at(-1)).toBe('hidden');
    vi.advanceTimersByTime(1999);
    expect(seen.at(-1)).toBe('hidden');
    vi.advanceTimersByTime(1);
    expect(seen.at(-1)).toBe('writing');
    c.stop();
  });
});

describe('markerStagger', () => {
  it('offsets start and period per note so notes never run in lockstep', () => {
    expect(markerStagger(0)).toEqual({ startDelayMs: 1000, periodMs: 40000 });
    expect(markerStagger(1)).toEqual({ startDelayMs: 2500, periodMs: 43000 });
    expect(markerStagger(2)).toEqual({ startDelayMs: 4000, periodMs: 46000 });
    expect(markerStagger(3)).toEqual(markerStagger(0));
  });
});
