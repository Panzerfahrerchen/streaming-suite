import { describe, it, expect, beforeEach } from 'vitest';

import { createCategory, type Category } from './category.js';

type Reply = { ok: boolean; status: number; json: () => Promise<unknown> };
const reply = (ok: boolean, body: unknown = {}): Reply => ({ ok, status: ok ? 200 : 401, json: async () => body });

let calls: { url: string; init?: { method?: string; body?: string } }[];
let answer: () => Promise<Reply>;
let captions: string[];
let logs: string[];
let scope: boolean;
let c: Category;

beforeEach(() => {
  calls = []; captions = []; logs = []; scope = true;
  answer = async () => reply(true);
  c = createCategory({
    api: async (url, init) => { calls.push({ url, init }); return answer(); },
    getUserId: () => '42',
    hasScope: () => scope,
    setCaption: (n) => { captions.push(n); },
    log: (m) => { logs.push(m); }
  });
});

describe('onChannelUpdate', () => {
  it('writes the category name as the caption', () => {
    c.onChannelUpdate({ category_name: 'Elden Ring' });
    expect(captions).toEqual(['Elden Ring']);
  });
  it.each([[{ category_name: '' }], [{}], [null], [{ category_name: 5 }]])('ignores %j', (event) => {
    c.onChannelUpdate(event);
    expect(captions).toEqual([]);
  });
});

describe('sync', () => {
  it('reads the channel and writes game_name as the caption', async () => {
    answer = async () => reply(true, { data: [{ game_name: 'Hades' }] });
    await c.sync();
    expect(calls.map((x) => x.url)).toEqual(['https://api.twitch.tv/helix/channels?broadcaster_id=42']);
    expect(captions).toEqual(['Hades']);
  });
  it('leaves the caption alone when Twitch answers with an error', async () => {
    answer = async () => reply(false);
    await c.sync();
    expect(captions).toEqual([]);
  });
  it('swallows a failing request and an empty game_name', async () => {
    answer = async () => { throw new Error('offline'); };
    await expect(c.sync()).resolves.toBeUndefined();
    answer = async () => reply(true, { data: [{ game_name: '' }] });
    await c.sync();
    expect(captions).toEqual([]);
  });
});

describe('a sync answer that is overtaken', () => {
  const slowRead = () => {
    let release: (r: Reply) => void = () => {};
    const pending = new Promise<Reply>((resolve) => { release = resolve; });
    answer = () => pending;
    return release;
  };
  it('is dropped when a set finished meanwhile', async () => {
    const release = slowRead();
    const syncing = c.sync();
    answer = async () => reply(true);
    await c.set('33214', 'Fortnite');
    release(reply(true, { data: [{ game_name: 'Old Game' }] }));
    await syncing;
    expect(captions).toEqual(['Fortnite']);
  });
  it('is dropped when a channel.update arrived meanwhile', async () => {
    const release = slowRead();
    const syncing = c.sync();
    c.onChannelUpdate({ category_name: 'Hades' });
    release(reply(true, { data: [{ game_name: 'Old Game' }] }));
    await syncing;
    expect(captions).toEqual(['Hades']);
  });
});

describe('search', () => {
  it('url-encodes the query and maps id and name', async () => {
    answer = async () => reply(true, { data: [{ id: '1', name: 'A & B', box_art_url: 'x' }] });
    expect(await c.search('a&b #1 ä')).toEqual([{ id: '1', name: 'A & B' }]);
    expect(calls[0]?.url).toBe('https://api.twitch.tv/helix/search/categories?first=20&query=' + encodeURIComponent('a&b #1 ä'));
  });
  it('makes no request for a blank query', async () => {
    expect(await c.search('  ')).toEqual([]);
    expect(calls).toEqual([]);
  });
  it('throws when Twitch answers with an error', async () => {
    answer = async () => reply(false);
    await expect(c.search('x')).rejects.toThrow('search');
  });
});

describe('top', () => {
  it('lists the five most popular categories as id and name', async () => {
    answer = async () => reply(true, { data: [{ id: '1', name: 'Just Chatting', box_art_url: 'x', igdb_id: '' }, { id: '2', name: 'Fortnite' }] });
    expect(await c.top()).toEqual([{ id: '1', name: 'Just Chatting' }, { id: '2', name: 'Fortnite' }]);
    expect(calls[0]?.url).toBe('https://api.twitch.tv/helix/games/top?first=5');
  });
  it('throws when Twitch answers with an error', async () => {
    answer = async () => reply(false);
    await expect(c.top()).rejects.toThrow('search');
  });
});

describe('set', () => {
  it('without the scope throws and makes no request', async () => {
    scope = false;
    await expect(c.set('33214', 'Fortnite')).rejects.toThrow('scope');
    expect(calls).toEqual([]);
  });
  it('PATCHes the channel, then writes the caption', async () => {
    await c.set('33214', 'Fortnite');
    expect(calls[0]?.url).toBe('https://api.twitch.tv/helix/channels?broadcaster_id=42');
    expect(calls[0]?.init?.method).toBe('PATCH');
    expect(JSON.parse(calls[0]?.init?.body ?? '')).toEqual({ game_id: '33214' });
    expect(captions).toEqual(['Fortnite']);
  });
  it('keeps the caption when Twitch refuses', async () => {
    answer = async () => reply(false);
    await expect(c.set('33214', 'Fortnite')).rejects.toThrow('twitch');
    expect(captions).toEqual([]);
  });
});
