import { describe, it, expect } from 'vitest';

import { AlertQueue, DEFAULT_ALERTS, type QueuedAlert } from './alerts.js';

function setup(suppressed?: () => boolean) {
  const out: QueuedAlert[] = [];
  const timers: Array<() => void> = [];
  const q = new AlertQueue({
    getSettings: () => DEFAULT_ALERTS,
    emit: (a) => out.push(a),
    setTimer: (fn) => { timers.push(fn); },
    suppressed
  });
  return { q, out, timers };
}

describe('alerts suppressed', () => {
  it('emits and queues nothing while suppressed', () => {
    const { q, out } = setup(() => true);
    q.push('channel.follow', { user_name: 'A' });
    q.push('channel.follow', { user_name: 'B' });
    expect(out).toEqual([]);
    expect(q.size()).toBe(0);
  });

  it('also silences the manual test alert', () => {
    const { q, out } = setup(() => true);
    q.pushTest('follow');
    expect(out).toEqual([]);
    expect(q.size()).toBe(0);
  });

  it('emits as before when not suppressed', () => {
    const { q, out } = setup(() => false);
    q.push('channel.follow', { user_name: 'A' });
    expect(out.map((a) => a.name)).toEqual(['A']);
  });

  it('emits as before without the option', () => {
    const { q, out } = setup();
    q.push('channel.follow', { user_name: 'A' });
    expect(out.length).toBe(1);
  });

  it('suppresses only the enqueue made after the flip', () => {
    let off = false;
    const { q, out } = setup(() => off);
    q.push('channel.follow', { user_name: 'A' });
    off = true;
    q.push('channel.follow', { user_name: 'B' });
    expect(out.map((a) => a.name)).toEqual(['A']);
    expect(q.size()).toBe(0);
  });

  it('drops pending alerts instead of emitting them after the flip', () => {
    let off = false;
    const { q, out, timers } = setup(() => off);
    q.push('channel.follow', { user_name: 'A' });
    q.push('channel.follow', { user_name: 'B' });
    expect(q.size()).toBe(1);
    off = true;
    timers[0]!();
    expect(out.map((a) => a.name)).toEqual(['A']);
    expect(q.size()).toBe(0);
  });

  it('emits normally again after flipping back', () => {
    let off = false;
    const { q, out, timers } = setup(() => off);
    q.push('channel.follow', { user_name: 'A' });
    q.push('channel.follow', { user_name: 'B' });
    off = true;
    timers[0]!();
    off = false;
    q.push('channel.follow', { user_name: 'C' });
    expect(out.map((a) => a.name)).toEqual(['A', 'C']);
  });
});
