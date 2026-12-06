import { describe, it, expect } from 'vitest';

import { AlertQueue, DEFAULT_ALERTS, resolveAlerts } from './alerts.js';

const N = 'channel.chat.notification';
const SLOT = 6000 + 450 + 800;

function setup(settings = DEFAULT_ALERTS) {
  const timers = [];
  let now = 0;
  const out = [];
  const hidden = [];
  const q = new AlertQueue({
    getSettings: () => settings, emit: (a) => out.push(a), hide: (a) => hidden.push(a),
    setTimer: (fn, ms) => { timers.push({ fn, at: now + ms }); },
  });
  const advance = (ms) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift(); now = t.at; t.fn();
    }
    now = end;
  };
  return { q, out, hidden, advance };
}
const follow = (n) => ({ user_name: n });
const gift = (id, r) => ({ chatter_user_name: 'G', notice_type: 'sub_gift', sub_gift: { community_gift_id: id, recipient_user_name: r } });
const bomb = (id, total) => ({ chatter_user_name: 'G', notice_type: 'community_sub_gift', community_sub_gift: { id, total } });

describe('alerts', () => {
  it('emits one at a time in order', () => {
    const { q, out, advance } = setup();
    q.push('channel.follow', follow('A')); q.push('channel.follow', follow('B')); q.push('channel.follow', follow('C'));
    expect(out.map((a) => a.name)).toEqual(['A']);
    advance(SLOT - 1); expect(out.length).toBe(1);
    advance(1); expect(out.map((a) => a.name)).toEqual(['A', 'B']);
    advance(SLOT); expect(out.map((a) => a.name)).toEqual(['A', 'B', 'C']);
    expect(out[0]).toMatchObject({ kind: 'follow', sound: '', volume: 0.8 });
  });
  it('drops disabled kinds', () => {
    const { q, out } = setup(resolveAlerts({ follow: { enabled: false } }));
    q.push('channel.follow', follow('A'));
    expect(out).toEqual([]); expect(q.size()).toBe(0);
  });
  it('pushTest emits a sample, even when disabled', () => {
    const { q, out } = setup(resolveAlerts({ giftbomb: { enabled: false } }));
    q.pushTest('giftbomb');
    expect(out[0]).toMatchObject({ kind: 'giftbomb', name: 'TestViewer' });
  });
  it('pushTest works for all kinds', () => {
    for (const k of Object.keys(DEFAULT_ALERTS)) {
      const { q, out } = setup(); q.pushTest(k);
      expect(out[0]).toMatchObject({ kind: k, name: 'TestViewer' });
    }
  });
  it('gift bomb of 5 yields one alert, gifts first', () => {
    const { q, out, advance } = setup();
    for (let i = 0; i < 5; i++) q.push(N, gift('b1', 'r' + i));
    advance(500); q.push(N, bomb('b1', 5));
    advance(5000);
    expect(out.map((a) => a.kind)).toEqual(['giftbomb']); expect(q.size()).toBe(0);
  });
  it('gift bomb of 5 yields one alert, bomb first', () => {
    const { q, out, advance } = setup();
    q.push(N, bomb('b2', 5));
    for (let i = 0; i < 5; i++) q.push(N, gift('b2', 'r' + i));
    advance(5000); advance(SLOT * 2);
    expect(out.map((a) => a.kind)).toEqual(['giftbomb']);
  });
  it('lone sub_gift emits after grace', () => {
    const { q, out, advance } = setup();
    q.push(N, gift(undefined, 'Rec'));
    advance(1499); expect(out).toEqual([]);
    advance(1); expect(out[0]).toMatchObject({ kind: 'gift', extra: 'an Rec' });
  });
  it('resolveAlerts defaults and garbage', () => {
    expect(resolveAlerts({})).toEqual(DEFAULT_ALERTS);
    expect(resolveAlerts(null)).toEqual(DEFAULT_ALERTS);
    expect(resolveAlerts('x')).toEqual(DEFAULT_ALERTS);
    expect(resolveAlerts({ raid: 5 })).toEqual(DEFAULT_ALERTS);
    expect(resolveAlerts({ raid: { volume: 0.2 } }).raid).toMatchObject({ volume: 0.2, enabled: true, label: 'Raid' });
  });
  it('edited label is used', () => {
    const { q, out } = setup(resolveAlerts({ follow: { label: 'Hallo' } }));
    q.push('channel.follow', follow('A'));
    expect(out[0].label).toBe('Hallo');
  });
  it('caps pending at 20, dropping oldest', () => {
    const { q, out } = setup();
    for (let i = 0; i < 30; i++) q.push('channel.follow', follow('n' + i));
    expect(out.length).toBe(1); expect(q.size()).toBe(20);
    expect(out[0].name).toBe('n0');
  });
  it('survives a throwing emit', () => {
    const timers = []; const out = []; let first = true;
    const q = new AlertQueue({
      getSettings: () => DEFAULT_ALERTS,
      emit: (a) => { if (first) { first = false; throw new Error('closed'); } out.push(a); },
      setTimer: (fn, ms) => timers.push({ fn, ms }),
    });
    expect(() => q.push('channel.follow', follow('A'))).not.toThrow();
    q.push('channel.follow', follow('B'));
    timers.shift().fn();
    expect(out.map((a) => a.name)).toEqual(['B']);
  });
  it('hides each alert when its slot ends, before the next one shows', () => {
    const { q, out, hidden, advance } = setup();
    const order = [];
    q.emitFn = (a) => { out.push(a); order.push('show ' + a.name); };
    q.hideFn = (a) => { hidden.push(a); order.push('hide ' + a.name); };
    q.push('channel.follow', follow('A')); q.push('channel.follow', follow('B'));
    advance(SLOT - 1); expect(hidden).toEqual([]);
    advance(1); advance(SLOT);
    expect(order).toEqual(['show A', 'hide A', 'show B', 'hide B']);
    expect(hidden[0]).toBe(out[0]);
  });
  it('survives a throwing hide and keeps draining', () => {
    const { q, out, advance } = setup();
    q.hideFn = () => { throw new Error('closed'); };
    q.push('channel.follow', follow('A')); q.push('channel.follow', follow('B'));
    advance(SLOT);
    expect(out.map((a) => a.name)).toEqual(['A', 'B']);
  });
});
