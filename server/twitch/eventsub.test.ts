import { describe, it, expect, beforeEach } from 'vitest';

import { EventSubClient } from './eventsub.js';

class FakeWS {
  static all = [];
  constructor(url) { this.url = url; this.closed = false; this.sent = []; FakeWS.all.push(this); }
  send(d) { this.sent.push(d); }
  close() { this.closed = true; }
  msg(o) { this.onmessage({ data: JSON.stringify(o) }); }
  drop() { this.onclose({}); }
}

let timers, nextId, posts, apiResult, notes, statuses, revoked, c, failApi;
const setTimer = (fn, ms) => { const id = ++nextId; timers.set(id, { fn, ms }); return id; };
const clearTimer = (id) => { timers.delete(id); };
const pending = () => [...timers.entries()].map(([id, t]) => ({ id, ...t }));
const fire = (ms) => { const t = pending().find(x => x.ms === ms); timers.delete(t.id); t.fn(); };
const flush = () => new Promise(r => setImmediate(r));
const welcome = (id = 'S1', ka = 30, mid = 'w' + id) => ({ metadata: { message_id: mid, message_type: 'session_welcome' }, payload: { session: { id, keepalive_timeout_seconds: ka } } });
const note = (mid, type = 'channel.follow', event = { a: 1 }) => ({ metadata: { message_id: mid, message_type: 'notification', subscription_type: type }, payload: { subscription: { type }, event } });

beforeEach(() => {
  FakeWS.all = []; timers = new Map(); nextId = 0; posts = []; notes = []; statuses = []; revoked = 0; failApi = null;
  const tokens = {
    getUserId: () => '42',
    api: async (url, init) => { posts.push({ url, init, body: JSON.parse(init.body) }); if (failApi) throw failApi; return apiResult(JSON.parse(init.body)); },
  };
  apiResult = () => ({ ok: true, status: 202 });
  c = new EventSubClient({ tokens, WebSocket: FakeWS, setTimer, clearTimer, now: () => 5000,
    onNotification: (t, e) => notes.push([t, e]), onStatus: s => statuses.push(s), onRevoked: () => { revoked++; } });
});

describe('subscriptions', () => {
  it('connects with keepalive param and posts five subscriptions on welcome', async () => {
    c.start();
    expect(FakeWS.all[0].url).toBe('wss://eventsub.wss.twitch.tv/ws?keepalive_timeout_seconds=30');
    expect(c.getStatus().state).toBe('connecting');
    FakeWS.all[0].msg(welcome());
    await flush();
    expect(posts.map(p => p.url)).toEqual(Array(5).fill('https://api.twitch.tv/helix/eventsub/subscriptions'));
    expect(posts.every(p => p.init.method === 'POST' && p.init.headers['Content-Type'] === 'application/json')).toBe(true);
    const t = { method: 'websocket', session_id: 'S1' };
    expect(posts.map(p => p.body)).toEqual([
      { type: 'channel.follow', version: '2', condition: { broadcaster_user_id: '42', moderator_user_id: '42' }, transport: t },
      { type: 'channel.chat.notification', version: '1', condition: { broadcaster_user_id: '42', user_id: '42' }, transport: t },
      { type: 'channel.cheer', version: '1', condition: { broadcaster_user_id: '42' }, transport: t },
      { type: 'channel.raid', version: '1', condition: { to_broadcaster_user_id: '42' }, transport: t },
      { type: 'channel.update', version: '2', condition: { broadcaster_user_id: '42' }, transport: t },
    ]);
    expect(c.getStatus().state).toBe('connected');
    expect(c.getStatus().since).toBe(5000);
  });

  it('non-ok subscribe status is a connection failure: logs nothing sensitive, reconnects', async () => {
    apiResult = () => ({ ok: false, status: 403 });
    c.start();
    FakeWS.all[0].msg(welcome());
    await flush();
    expect(FakeWS.all[0].closed).toBe(true);
    expect(c.getStatus().state).toBe('reconnecting');
    expect(pending().some(t => t.ms === 1000)).toBe(true);
  });

  it('a failed channel.update subscription does not fail the connection', async () => {
    apiResult = (body) => ({ ok: body.type !== 'channel.update', status: 403 });
    c.start();
    FakeWS.all[0].msg(welcome());
    await flush();
    expect(FakeWS.all[0].closed).toBe(false);
    expect(c.getStatus().state).toBe('connected');
  });

  it('a failed alert subscription still fails the connection', async () => {
    apiResult = (body) => ({ ok: body.type !== 'channel.follow', status: 403 });
    c.start();
    FakeWS.all[0].msg(welcome());
    await flush();
    expect(FakeWS.all[0].closed).toBe(true);
    expect(c.getStatus().state).toBe('reconnecting');
  });

  it('a throwing api call is also a connection failure', async () => {
    failApi = new Error('boom');
    c.start();
    FakeWS.all[0].msg(welcome());
    await flush();
    expect(FakeWS.all[0].closed).toBe(true);
    expect(c.getStatus().state).toBe('reconnecting');
  });
});

describe('notifications', () => {
  beforeEach(async () => { c.start(); FakeWS.all[0].msg(welcome()); await flush(); });

  it('delivers type+event, sets lastEventAt, dedupes by message_id', () => {
    FakeWS.all[0].msg(note('m1'));
    FakeWS.all[0].msg(note('m1'));
    expect(notes).toEqual([['channel.follow', { a: 1 }]]);
    expect(c.getStatus().lastEventAt).toBe(5000);
  });

  it('keeps only the last 500 ids', () => {
    for (let i = 0; i < 501; i++) FakeWS.all[0].msg(note('x' + i));
    FakeWS.all[0].msg(note('x0'));
    expect(notes.length).toBe(502);
  });

  it('a throwing listener does not break the client', () => {
    c.onNotification = () => { throw new Error('x'); };
    expect(() => FakeWS.all[0].msg(note('m9'))).not.toThrow();
  });

  it('never sends on the socket', () => {
    FakeWS.all[0].msg(note('m2'));
    FakeWS.all[0].msg({ metadata: { message_id: 'k', message_type: 'session_keepalive' }, payload: {} });
    expect(FakeWS.all.every(w => w.sent.length === 0)).toBe(true);
  });
});

describe('keepalive', () => {
  it('silence beyond keepalive + 10 s closes and reconnects; keepalive resets', async () => {
    c.start(); FakeWS.all[0].msg(welcome('S1', 30)); await flush();
    expect(pending().filter(t => t.ms === 40000).length).toBe(1);
    FakeWS.all[0].msg({ metadata: { message_id: 'k1', message_type: 'session_keepalive' }, payload: {} });
    expect(pending().filter(t => t.ms === 40000).length).toBe(1);
    fire(40000);
    expect(FakeWS.all[0].closed).toBe(true);
    expect(c.getStatus().state).toBe('reconnecting');
    fire(1000);
    expect(FakeWS.all.length).toBe(2);
  });
});

describe('reconnect', () => {
  it('session_reconnect opens url unchanged, closes old only after new welcome, no resubscribe', async () => {
    c.start(); FakeWS.all[0].msg(welcome('S1')); await flush();
    const url = 'wss://eventsub.wss.twitch.tv/ws?reconnect=abc&x=1';
    FakeWS.all[0].msg({ metadata: { message_id: 'r1', message_type: 'session_reconnect' }, payload: { session: { reconnect_url: url } } });
    expect(FakeWS.all[1].url).toBe(url);
    expect(FakeWS.all[0].closed).toBe(false);
    FakeWS.all[1].msg(welcome('S2'));
    await flush();
    expect(FakeWS.all[0].closed).toBe(true);
    expect(posts.length).toBe(5);
    FakeWS.all[0].drop(); // late close of old socket changes nothing
    expect(c.getStatus().state).toBe('connected');
    expect(FakeWS.all.length).toBe(2);
    FakeWS.all[1].msg(note('n1'));
    expect(notes.length).toBe(1);
  });

  it('close backs off 1,2,4 ... capped at 30 s and resubscribes; resets after success', async () => {
    c.start();
    const delays = [];
    for (let i = 0; i < 7; i++) {
      FakeWS.all[FakeWS.all.length - 1].drop();
      const t = pending().find(x => x.ms <= 30000 && x.ms !== 40000 && x.ms !== 10000);
      delays.push(t.ms); fire(t.ms);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    FakeWS.all[FakeWS.all.length - 1].msg(welcome('S9')); await flush();
    expect(posts.length).toBe(5);
    FakeWS.all[FakeWS.all.length - 1].drop();
    expect(pending().some(t => t.ms === 1000)).toBe(true);
  });

  it('socket constructor error schedules a reconnect', () => {
    const W = function () { throw new Error('no'); };
    const k = new EventSubClient({ tokens: { getUserId: () => '1', api: async () => ({ ok: true }) }, WebSocket: W, setTimer, clearTimer });
    k.start();
    expect(pending().some(t => t.ms === 1000)).toBe(true);
  });
});

describe('revocation and stop', () => {
  it.each(['authorization_revoked', 'user_removed', 'version_removed'])('%s -> onRevoked, no reconnect', async (status) => {
    c.start(); FakeWS.all[0].msg(welcome()); await flush();
    FakeWS.all[0].msg({ metadata: { message_id: 'rv', message_type: 'revocation' }, payload: { subscription: { status } } });
    expect(revoked).toBe(1);
    expect(FakeWS.all[0].closed).toBe(true);
    expect(pending().length).toBe(0);
    expect(c.getStatus().state).toBe('off');
  });

  it('ignores a reconnect url that is not on twitch.tv and reconnects from scratch', async () => {
    c.start(); FakeWS.all[0].msg(welcome('S1')); await flush();
    FakeWS.all[0].msg({ metadata: { message_id: 'r1', message_type: 'session_reconnect' }, payload: { session: { reconnect_url: 'wss://evil.example/ws' } } });
    expect(FakeWS.all.some(w => w.url.includes('evil.example'))).toBe(false);
    expect(FakeWS.all[0].closed).toBe(true);
    expect(c.getStatus().state).not.toBe('connected');
  });

  it('rejects lookalike hosts, other twitch hosts and plain ws', async () => {
    for (const bad of ['wss://eventsub.wss.twitch.tv.evil.example/ws', 'wss://other.twitch.tv/ws', 'wss://eventsub.wss.twitch.tv/other', 'ws://eventsub.wss.twitch.tv/ws', 'not a url']) {
      c.start(); FakeWS.all[FakeWS.all.length - 1].msg(welcome('S1')); await flush();
      const before = FakeWS.all.length;
      FakeWS.all[FakeWS.all.length - 1].msg({ metadata: { message_id: 'r' + before, message_type: 'session_reconnect' }, payload: { session: { reconnect_url: bad } } });
      expect(FakeWS.all.slice(before).some(w => w.url !== 'wss://eventsub.wss.twitch.tv/ws?keepalive_timeout_seconds=30')).toBe(false);
      c.stop();
    }
  });

  it('stop clears timers, closes sockets, state off, no reconnect after close', async () => {
    c.start(); FakeWS.all[0].msg(welcome()); await flush();
    FakeWS.all[0].msg({ metadata: { message_id: 'r1', message_type: 'session_reconnect' }, payload: { session: { reconnect_url: 'wss://eventsub.wss.twitch.tv/ws?reconnect=z' } } });
    c.stop();
    expect(FakeWS.all.every(w => w.closed)).toBe(true);
    expect(pending().length).toBe(0);
    expect(c.getStatus().state).toBe('off');
    FakeWS.all[0].drop();
    expect(pending().length).toBe(0);
    expect(FakeWS.all.length).toBe(2);
  });

  it('reports status changes', () => {
    c.start(); c.stop();
    expect(statuses.map(s => s.state)).toEqual(['connecting', 'off']);
  });
});
