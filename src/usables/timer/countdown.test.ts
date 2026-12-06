import { describe, it, expect } from 'vitest';
import { remaining, validRun } from './countdown.ts';

const END = 1_000_000_000_000; // an arbitrary end time, epoch ms

describe('remaining', () => {
  it('without a run it is idle: the default duration, standing still', () => {
    expect(remaining(undefined, END, 300)).toEqual({ total: 300, running: false, done: false });
    expect(remaining(null, END + 10_000_000, 300)).toEqual({ total: 300, running: false, done: false });
  });
  it('an idle timer with no duration is done (nothing to count down)', () => {
    expect(remaining(undefined, END, 0)).toEqual({ total: 0, running: false, done: true });
    expect(remaining(undefined, END, undefined)).toEqual({ total: 0, running: false, done: true });
  });
  it('a fresh run shows its whole duration, then counts down in whole seconds, rounded up', () => {
    const run = { endsAt: END, seconds: 90 };
    expect(remaining(run, END - 90_000, 300)).toEqual({ total: 90, running: true, done: false });
    expect(remaining(run, END - 89_100, 300).total).toBe(90);
    expect(remaining(run, END - 89_000, 300).total).toBe(89);
    expect(remaining(run, END - 1, 300)).toEqual({ total: 1, running: true, done: false });
  });
  it('is done at the end time and stays done', () => {
    const run = { endsAt: END, seconds: 90 };
    expect(remaining(run, END, 300)).toEqual({ total: 0, running: false, done: true });
    expect(remaining(run, END + 3_600_000, 300)).toEqual({ total: 0, running: false, done: true });
  });
  it('ignores the default duration once there is a run, so editing the default never restarts it', () => {
    const run = { endsAt: END, seconds: 90 };
    expect(remaining(run, END - 30_000, 300)).toEqual(remaining(run, END - 30_000, 600));
    expect(remaining(run, END - 30_000, 0).total).toBe(30);
  });
  it('two views of the same run at the same time agree, whatever they were loaded with', () => {
    const run = { endsAt: END, seconds: 300 };
    expect(remaining(run, END - 123_456, 300)).toEqual(remaining(run, END - 123_456, 60));
  });
  it.each([{}, { endsAt: NaN }, { endsAt: 'soon' }, { endsAt: null }, 'x', 5, [], true])('treats %j as no run', (garbage) => {
    expect(remaining(garbage, END, 300)).toEqual({ total: 300, running: false, done: false });
  });
});

describe('validRun', () => {
  it('needs a finite end time', () => {
    expect(validRun({ endsAt: END, seconds: 1 })).toBe(true);
    expect(validRun({ endsAt: Infinity })).toBe(false);
    expect(validRun(undefined)).toBe(false);
  });
});
