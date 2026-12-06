import { describe, it, expect, beforeEach } from 'vitest';

import { createTitle, type Title } from './title.js';

type Reply = { ok: boolean; status: number; json: () => Promise<unknown> };
const reply = (ok: boolean, body: unknown = {}): Reply => ({ ok, status: ok ? 200 : 401, json: async () => body });

let calls: { url: string; init?: { method?: string; headers?: Record<string, string>; body?: string } }[];
let answer: () => Promise<Reply>;
let emitted: string[];
let logs: string[];
let scope: boolean;
let userId: string | null;
let t: Title;

beforeEach(() => {
  calls = []; emitted = []; logs = []; scope = true; userId = '42';
  answer = async () => reply(true);
  t = createTitle({
    api: async (url, init) => { calls.push({ url, init }); return answer(); },
    getUserId: () => userId,
    hasScope: () => scope,
    emit: (title) => { emitted.push(title); },
    log: (m) => { logs.push(m); }
  });
});

describe('onChannelUpdate', () => {
  it('emits the title', () => {
    t.onChannelUpdate({ title: 'Hades run' });
    expect(emitted).toEqual(['Hades run']);
  });
  it.each([[{ title: '' }], [{}], [null], [{ title: 5 }]])('ignores %j', (event) => {
    t.onChannelUpdate(event);
    expect(emitted).toEqual([]);
  });
});

describe('sync', () => {
  it('reads the channel and emits its title', async () => {
    answer = async () => reply(true, { data: [{ title: 'Blind run' }] });
    await t.sync();
    expect(calls.map((x) => x.url)).toEqual(['https://api.twitch.tv/helix/channels?broadcaster_id=42']);
    expect(emitted).toEqual(['Blind run']);
  });
  it('logs the status and emits nothing when Twitch answers with an error', async () => {
    answer = async () => reply(false);
    await t.sync();
    expect(emitted).toEqual([]);
    expect(logs).toEqual(['title read failed, status 401']);
  });
  it('swallows a failing request', async () => {
    answer = async () => { throw new Error('offline'); };
    await expect(t.sync()).resolves.toBeUndefined();
    expect(logs).toEqual(['title read failed']);
    expect(emitted).toEqual([]);
  });
  it('makes no request without a user id', async () => {
    userId = null;
    await t.sync();
    expect(calls).toEqual([]);
  });
  it('drops a read that a channel.update overtook', async () => {
    let release: (r: Reply) => void = () => {};
    answer = () => new Promise<Reply>((resolve) => { release = resolve; });
    const syncing = t.sync();
    t.onChannelUpdate({ title: 'New title' });
    release(reply(true, { data: [{ title: 'Old title' }] }));
    await syncing;
    expect(emitted).toEqual(['New title']);
  });
});

describe('get', () => {
  it('resolves the current title', async () => {
    answer = async () => reply(true, { data: [{ title: 'Blind run' }] });
    await expect(t.get()).resolves.toBe('Blind run');
  });
  it('rejects with twitch when Twitch answers with an error', async () => {
    answer = async () => reply(false);
    await expect(t.get()).rejects.toThrow('twitch');
  });
  it('resolves an empty title: a channel may not have set one yet', async () => {
    answer = async () => reply(true, { data: [{ title: '' }] });
    await expect(t.get()).resolves.toBe('');
  });
  it('rejects with twitch when the answer has no title', async () => {
    answer = async () => reply(true, { data: [] });
    await expect(t.get()).rejects.toThrow('twitch');
  });
});

describe('set', () => {
  it('PATCHes the title, then emits it', async () => {
    await t.set('x');
    expect(calls[0]?.url).toBe('https://api.twitch.tv/helix/channels?broadcaster_id=42');
    expect(calls[0]?.init?.method).toBe('PATCH');
    expect(calls[0]?.init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(calls[0]?.init?.body ?? '')).toEqual({ title: 'x' });
    expect(emitted).toEqual(['x']);
  });
  it('without the scope throws and makes no request', async () => {
    scope = false;
    await expect(t.set('x')).rejects.toThrow('scope');
    expect(calls).toEqual([]);
  });
  it('without a user throws twitch', async () => {
    userId = null;
    await expect(t.set('x')).rejects.toThrow('twitch');
    expect(calls).toEqual([]);
  });
  it('emits nothing when Twitch refuses', async () => {
    answer = async () => reply(false);
    await expect(t.set('x')).rejects.toThrow('twitch');
    expect(emitted).toEqual([]);
  });
});
