import { describe, it, expect, vi } from 'vitest';
import { createDebouncer } from './useDraft.ts';

describe('createDebouncer', () => {
  it('fires once, with the last value, after the quiet period', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = createDebouncer(fn, 400);
    d.call('a'); d.call('ab'); d.call('abc');
    vi.advanceTimersByTime(399);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('abc');
    vi.useRealTimers();
  });
  it('flush fires a pending call immediately and only once', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const d = createDebouncer(fn, 400);
    d.call('x');
    d.flush();
    d.flush();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
  it('with 0 ms calls straight through', () => {
    const fn = vi.fn();
    createDebouncer(fn, 0).call('now');
    expect(fn).toHaveBeenCalledWith('now');
  });
});
