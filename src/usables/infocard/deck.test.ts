import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createDeckScheduler, visibleCards } from './deck.ts';

const A = { command: '!discord', title: 'Discord' };
const B = { command: '!socials', title: 'Socials' };

describe('createDeckScheduler', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('walks idle -> entering -> shown -> exiting -> idle and moves to the next card', () => {
    const seen = [];
    const d = createDeckScheduler({ cards: [A, B], showSeconds: 12, gapSeconds: 90 }, (s) => seen.push(s));
    d.start();
    expect(seen).toEqual([{ index: null, phase: 'idle' }]);
    vi.advanceTimersByTime(90000);
    expect(seen.at(-1)).toEqual({ index: 0, phase: 'entering' });
    vi.advanceTimersByTime(600);
    expect(seen.at(-1)).toEqual({ index: 0, phase: 'shown' });
    vi.advanceTimersByTime(12000);
    expect(seen.at(-1)).toEqual({ index: 0, phase: 'exiting' });
    vi.advanceTimersByTime(450);
    expect(seen.at(-1)).toEqual({ index: null, phase: 'idle' });
    vi.advanceTimersByTime(90000);
    expect(seen.at(-1)).toEqual({ index: 1, phase: 'entering' });
    d.stop();
  });

  it('never schedules anything for an empty deck', () => {
    const seen = [];
    const d = createDeckScheduler({ cards: [] }, (s) => seen.push(s));
    d.start();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(1e6);
    expect(seen).toEqual([]);
  });

  it('skips cards without a title (the unfilled !socials default)', () => {
    expect(visibleCards([A, { command: '!socials', title: '' }, null])).toEqual([A]);
  });

  it.each([[0], ['abc'], [-5], [undefined]])('falls back to 12s/90s for timing %s', (bad) => {
    const seen = [];
    const d = createDeckScheduler({ cards: [A], showSeconds: bad, gapSeconds: bad }, (s) => seen.push(s));
    d.start();
    vi.advanceTimersByTime(89999);
    expect(seen).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(seen.at(-1).phase).toBe('entering');
    d.stop();
  });

  it('repeats the same card for a one-card deck', () => {
    const seen = [];
    const d = createDeckScheduler({ cards: [A], showSeconds: 1, gapSeconds: 1 }, (s) => seen.push(s));
    d.start();
    vi.advanceTimersByTime(1000 + 600 + 1000 + 450 + 1000);
    expect(seen.filter((s) => s.phase === 'entering').map((s) => s.index)).toEqual([0, 0]);
    d.stop();
  });

  it('stop() clears timers', () => {
    const d = createDeckScheduler({ cards: [A] }, () => {});
    d.start();
    d.stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('showNow', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows the requested card right away and carries on with the cycle afterwards', () => {
    const seen = [];
    const d = createDeckScheduler({ cards: [A, B], showSeconds: 12, gapSeconds: 90 }, (s) => seen.push(s));
    d.start();
    d.showNow(1);
    expect(seen.at(-1)).toEqual({ index: 1, phase: 'entering' });
    vi.advanceTimersByTime(600);
    expect(seen.at(-1)).toEqual({ index: 1, phase: 'shown' });
    vi.advanceTimersByTime(12000 + 450);
    expect(seen.at(-1)).toEqual({ index: null, phase: 'idle' });
    d.stop();
  });

  it('is a no-op on an empty deck and for an unknown index', () => {
    const seen = [];
    const empty = createDeckScheduler({ cards: [] }, (s) => seen.push(s));
    empty.showNow(0);
    const d = createDeckScheduler({ cards: [A] }, (s) => seen.push(s));
    d.start();
    const n = seen.length;
    d.showNow(5);
    expect(seen.length).toBe(n);
    d.stop();
  });
});
