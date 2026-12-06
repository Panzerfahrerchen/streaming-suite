import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { ChatClient } from './client.js';

class FakeWS {
  static instances = [];
  constructor(url) { this.url = url; this.sent = []; FakeWS.instances.push(this); }
  send(s) { this.sent.push(s); }
  close() { this.closed = true; if (this.onclose) this.onclose(); }
  open() { this.onopen && this.onopen(); }
  receive(...lines) { this.onmessage && this.onmessage({ data: lines.join('\r\n') + '\r\n' }); }
}

const PRIV = (text, tags = 'id=m1;badges=;display-name=Alice', user = 'alice') =>
  '@' + tags + ' :' + user + '!' + user + '@' + user + '.tmi.twitch.tv PRIVMSG #examplechannel :' + text;

let events;
let settings;
const make = (opts = {}) => new ChatClient({
  WebSocket: FakeWS,
  getSettings: () => settings,
  onEvent: (e, p) => events.push([e, p]),
  env: {},
  random: () => 0.123456,
  ...opts
});
const last = () => FakeWS.instances[FakeWS.instances.length - 1];
const names = () => events.map((e) => e[0]);

beforeEach(() => { vi.useFakeTimers(); FakeWS.instances = []; events = []; settings = { channel: 'examplechannel' }; });
afterEach(() => vi.useRealTimers());

describe('login', () => {
  it('logs in anonymously and joins the channel', () => {
    const c = make(); c.start(); last().open();
    expect(last().url).toBe('wss://irc-ws.chat.twitch.tv:443');
    expect(last().sent).toEqual([
      'CAP REQ :twitch.tv/tags twitch.tv/commands',
      'PASS SCHMOOPIIE',
      expect.stringMatching(/^NICK justinfan\d+$/),
      'JOIN #examplechannel'
    ]);
    expect(c.getStatus()).toMatchObject({ mode: 'anonymous', channel: 'examplechannel' });
  });

  it('uses the token login when TWITCH_CHAT_TOKEN and TWITCH_CHAT_LOGIN are set', () => {
    const c = make({ env: { TWITCH_CHAT_TOKEN: 'tok_secret_123', TWITCH_CHAT_LOGIN: 'MyBot' } }); c.start(); last().open();
    expect(last().sent).toContain('PASS oauth:tok_secret_123');
    expect(last().sent).toContain('NICK mybot');
    expect(c.getStatus().mode).toBe('token');
  });

  it('does not double the oauth: prefix', () => {
    const c = make({ env: { TWITCH_CHAT_TOKEN: 'oauth:abc', TWITCH_CHAT_LOGIN: 'bot' } }); c.start(); last().open();
    expect(last().sent).toContain('PASS oauth:abc');
  });

  it('stays anonymous when only one of token / login is set', () => {
    const c = make({ env: { TWITCH_CHAT_TOKEN: 'abc' } }); c.start(); last().open();
    expect(c.getStatus().mode).toBe('anonymous');
    expect(last().sent).toContain('PASS SCHMOOPIIE');
  });

  it('never exposes the token in status, events or history', () => {
    const c = make({ env: { TWITCH_CHAT_TOKEN: 'tok_secret_123', TWITCH_CHAT_LOGIN: 'bot' } }); c.start(); last().open();
    last().receive(':tmi.twitch.tv 001 bot :Welcome', PRIV('hi'));
    c.inject({ id: 'x', user: 'u', parts: [], text: 'hi', roles: [], subMonths: 0 });
    const everything = JSON.stringify([c.getStatus(), events, c.getHistory()]);
    expect(everything).not.toContain('tok_secret_123');
  });
});

describe('status and protocol', () => {
  it('is offline until started, connecting (reconnecting) after start, connected on 001', () => {
    const c = make();
    expect(c.getStatus().state).toBe('offline');
    c.start();
    expect(c.getStatus().state).toBe('reconnecting');
    last().open();
    last().receive(':tmi.twitch.tv 001 justinfan1 :Welcome, GLHF!');
    expect(c.getStatus().state).toBe('connected');
    expect(events).toContainEqual(['chat.status', { state: 'connected', mode: 'anonymous' }]);
  });

  it('answers PING with PONG', () => {
    const c = make(); c.start(); last().open();
    last().receive('PING :tmi.twitch.tv');
    expect(last().sent).toContain('PONG :tmi.twitch.tv');
  });

  it('survives a missing WebSocket implementation', () => {
    const c = make({ WebSocket: null });
    expect(() => c.start()).not.toThrow();
    expect(c.getStatus().state).toBe('offline');
  });
});

describe('messages', () => {
  const connected = () => { const c = make(); c.start(); last().open(); last().receive(':tmi.twitch.tv 001 x :Welcome'); events.length = 0; return c; };

  it('emits a parsed chat.message and keeps it in history', () => {
    const c = connected();
    last().receive(PRIV('hello there'));
    expect(events).toHaveLength(1);
    expect(events[0][0]).toBe('chat.message');
    expect(events[0][1]).toMatchObject({ user: 'alice', displayName: 'Alice', text: 'hello there' });
    expect(c.getHistory().map((m) => m.text)).toEqual(['hello there']);
  });

  it('handles several lines in one frame', () => {
    const c = connected();
    last().receive(PRIV('one'), PRIV('two', 'id=m2;badges=;display-name=Bob', 'bob'));
    expect(c.getHistory().map((m) => m.text)).toEqual(['one', 'two']);
  });

  it('filters !commands and hidden users before they are emitted or stored', () => {
    const c = connected();
    last().receive(PRIV('!discord'), PRIV('beep', 'id=m3;badges=', 'nightbot'));
    expect(events).toEqual([]);
    expect(c.getHistory()).toEqual([]);
  });

  it('reads the filters fresh from the settings on every message', () => {
    const c = connected();
    settings = { hideCommands: false };
    last().receive(PRIV('!discord'));
    expect(c.getHistory()).toHaveLength(1);
  });

  it('keeps only the last historySize messages', () => {
    const c = make({ historySize: 3 }); c.start(); last().open(); last().receive(':tmi.twitch.tv 001 x :Hi');
    for (let i = 0; i < 5; i++) last().receive(PRIV('m' + i, 'id=m' + i + ';badges='));
    expect(c.getHistory().map((m) => m.text)).toEqual(['m2', 'm3', 'm4']);
  });

  it('deletes one message on CLEARMSG', () => {
    const c = connected();
    last().receive(PRIV('keep', 'id=a;badges='), PRIV('drop', 'id=b;badges='));
    events.length = 0;
    last().receive('@login=alice;target-msg-id=b :tmi.twitch.tv CLEARMSG #examplechannel :drop');
    expect(events).toEqual([['chat.delete', { id: 'b' }]]);
    expect(c.getHistory().map((m) => m.text)).toEqual(['keep']);
  });

  it('removes a user on CLEARCHAT with a user (timeout or ban)', () => {
    const c = connected();
    last().receive(PRIV('a1', 'id=a;badges=', 'alice'), PRIV('b1', 'id=b;badges=', 'bob'));
    events.length = 0;
    last().receive(':tmi.twitch.tv CLEARCHAT #examplechannel :Alice');
    expect(events).toEqual([['chat.clearUser', { user: 'alice' }]]);
    expect(c.getHistory().map((m) => m.user)).toEqual(['bob']);
  });

  it('clears everything on CLEARCHAT without a user', () => {
    const c = connected();
    last().receive(PRIV('a1'));
    events.length = 0;
    last().receive(':tmi.twitch.tv CLEARCHAT #examplechannel');
    expect(events).toEqual([['chat.clearAll', {}]]);
    expect(c.getHistory()).toEqual([]);
  });

  it('injects a message through the same event path', () => {
    const c = connected();
    c.inject({ id: 't1', user: 'tester', displayName: 'Tester', roles: [], subMonths: 0, parts: [{ type: 'text', text: 'hi' }], text: 'hi' });
    expect(names()).toEqual(['chat.message']);
    expect(c.getHistory()).toHaveLength(1);
  });

  it('clear() empties the history and announces it', () => {
    const c = connected();
    last().receive(PRIV('a1'));
    events.length = 0;
    c.clear();
    expect(events).toEqual([['chat.clearAll', {}]]);
    expect(c.getHistory()).toEqual([]);
  });
});

describe('reconnecting', () => {
  it('retries with 1 s, 2 s, 4 s ... capped at 30 s', () => {
    const c = make(); c.start();
    const delays = [];
    for (let i = 0; i < 8; i++) {
      const before = FakeWS.instances.length;
      last().close();
      expect(c.getStatus().state).toBe('reconnecting');
      let waited = 0;
      while (FakeWS.instances.length === before && waited < 40000) { vi.advanceTimersByTime(500); waited += 500; }
      delays.push(waited);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });

  it('resets the backoff once it is connected again', () => {
    const c = make(); c.start();
    last().close(); vi.advanceTimersByTime(1000);
    last().close(); vi.advanceTimersByTime(2000);
    last().open(); last().receive(':tmi.twitch.tv 001 x :Hi');
    last().close();
    const n = FakeWS.instances.length;
    vi.advanceTimersByTime(1000);
    expect(FakeWS.instances.length).toBe(n + 1);
  });

  it('reconnects when Twitch asks with RECONNECT', () => {
    const c = make(); c.start(); last().open(); last().receive(':tmi.twitch.tv 001 x :Hi');
    const first = last();
    first.receive(':tmi.twitch.tv RECONNECT');
    expect(first.closed).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(last()).not.toBe(first);
  });

  it('does not reconnect after stop()', () => {
    const c = make(); c.start(); last().open();
    c.stop();
    expect(c.getStatus().state).toBe('offline');
    const n = FakeWS.instances.length;
    vi.advanceTimersByTime(100000);
    expect(FakeWS.instances.length).toBe(n);
  });

  it('reports the status changes it goes through', () => {
    const c = make(); c.start(); last().open(); last().receive(':tmi.twitch.tv 001 x :Hi');
    last().close();
    expect(events.filter((e) => e[0] === 'chat.status').map((e) => e[1].state)).toEqual(['reconnecting', 'connected', 'reconnecting']);
  });
});

describe('channel', () => {
  it('joins a changed channel and leaves the old one', () => {
    const c = make(); c.start(); last().open(); last().receive(':tmi.twitch.tv 001 x :Hi');
    c.setChannel('#SomeOne');
    expect(last().sent).toContain('PART #examplechannel');
    expect(last().sent).toContain('JOIN #someone');
    expect(c.getStatus().channel).toBe('someone');
  });
  it('ignores an invalid channel name', () => {
    const c = make(); c.start(); last().open();
    c.setChannel('not a channel!');
    expect(c.getStatus().channel).toBe('examplechannel');
  });
  it('uses the channel from the settings at connect time', () => {
    settings = { channel: 'other_channel' };
    const c = make(); c.start(); last().open();
    expect(last().sent).toContain('JOIN #other_channel');
  });
});

describe('onRaw', () => {
  it('sees commands even when hideCommands hides them from chat', () => {
    settings = { channel: 'examplechannel', hideCommands: true };
    const raw = [];
    const c = make({ onRaw: (m) => raw.push(m) }); c.start(); last().open();
    last().receive(PRIV('!discord'));
    expect(raw).toHaveLength(1);
    expect(raw[0]).toMatchObject({ user: 'alice', text: '!discord' });
    expect(names()).not.toContain('chat.message');
  });

  it('passes the channel the line came from', () => {
    const raw = [];
    const c = make({ onRaw: (m, ch) => raw.push(ch) }); c.start(); last().open();
    last().receive(PRIV('hi'));
    expect(raw).toEqual([c.getStatus().channel]);
  });

  it('a throwing onRaw does not break the reader', () => {
    const c = make({ onRaw: () => { throw new Error('boom'); } }); c.start(); last().open();
    last().receive(PRIV('hi'));
    expect(names()).toContain('chat.message');
  });
});

describe('no channel yet', () => {
  it('stays offline and does not open a socket until a channel is set', () => {
    settings = {};
    const c = make(); c.start();
    expect(FakeWS.instances).toHaveLength(0);
    expect(c.getStatus()).toMatchObject({ state: 'offline', channel: '' });
  });
  it('connects once the first channel is set', () => {
    settings = {};
    const c = make(); c.start();
    expect(c.setChannel('Newchannel')).toBe(true);
    expect(FakeWS.instances).toHaveLength(1);
    last().open();
    expect(last().sent).toContain('JOIN #newchannel');
  });
  it('does not connect on the first channel when the chat was never started', () => {
    settings = {};
    const c = make();
    c.setChannel('newchannel');
    expect(FakeWS.instances).toHaveLength(0);
  });
});
