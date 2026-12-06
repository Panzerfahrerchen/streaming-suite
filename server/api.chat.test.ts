import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

let dir;

// api.js keeps module-level state (state.json cache, Twitch/OBS singletons), so every test gets a fresh copy.
async function freshApi(path) {
  vi.resetModules();
  return import(path);
}

async function load() {
  process.env.STREAM_TOOL_ROOT = dir;
  return (await freshApi('./api.js'));
}
function call(api, method, url, body) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.url = url;
    req.method = method;
    const res = { writeHead() {}, end: (b) => resolve(b ? JSON.parse(b) : null) };
    api.route(req, res);
    if (body !== undefined) { req.emit('data', JSON.stringify(body)); }
    req.emit('end');
  });
}
function listen(api) {
  const seen = [];
  api.sseClients.add({ write: (s) => seen.push(JSON.parse(s.replace(/^data: /, '').trim())) });
  return seen;
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'api-chat-'));
  mkdirSync(join(dir, 'config'), { recursive: true });
  writeFileSync(join(dir, 'config', 'scenes.json'), '{}');
  mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), '{}');
});

describe('chat API', () => {
  it('reports an offline status and an empty history before anything is read', async () => {
    const api = await load();
    expect(await call(api, 'GET', '/api/chat')).toEqual({
      status: { state: 'offline', mode: 'anonymous', channel: '' },
      messages: []
    });
  });

  it('test message: rotates Viewer / Sub 6 / VIP / Mod, with an emote, over the SSE path', async () => {
    const api = await load();
    const seen = listen(api);
    for (let i = 0; i < 4; i++) await call(api, 'POST', '/api/chat/test');
    const msgs = seen.filter((e) => e.event === 'chat.message');
    expect(msgs).toHaveLength(4);
    expect(msgs.every((e) => e.scene === '__global__')).toBe(true);
    const roles = msgs.map((e) => e.value.roles);
    expect(roles).toEqual([[], ['subscriber'], ['vip'], ['moderator']]);
    expect(msgs[1].value.subMonths).toBe(6);
    expect(msgs.some((e) => e.value.parts.some((p) => p.type === 'emote'))).toBe(true);
  });

  it('keeps test messages in the history for a reloading browser source', async () => {
    const api = await load();
    await call(api, 'POST', '/api/chat/test');
    await call(api, 'POST', '/api/chat/test');
    expect((await call(api, 'GET', '/api/chat')).messages).toHaveLength(2);
  });

  it('clear: announces chat.clearAll and empties the history', async () => {
    const api = await load();
    const seen = listen(api);
    await call(api, 'POST', '/api/chat/test');
    await call(api, 'POST', '/api/chat/clear');
    expect(seen.map((e) => e.event)).toEqual(['chat.message', 'chat.clearAll']);
    expect((await call(api, 'GET', '/api/chat')).messages).toEqual([]);
  });

  it('never writes chat messages into state.json', async () => {
    const api = await load();
    await call(api, 'POST', '/api/chat/test');
    const onDisk = readFileSync(join(dir, 'local', 'state.json'), 'utf8');
    expect(onDisk).not.toMatch(/chat\.message|Kappa|displayName/);
  });

  it('rejoins when the channel setting changes in the panel', async () => {
    const api = await load();
    await call(api, 'PATCH', '/api/state', { scene: '__global__', keyPath: 'chat', value: { channel: 'Other_Channel' }, merge: false });
    expect(api.getChat().getStatus().channel).toBe('other_channel');
  });

  it('applies the saved filters to the client', async () => {
    const api = await load();
    await call(api, 'PATCH', '/api/state', { scene: '__global__', keyPath: 'chat', value: { hideCommands: false }, merge: false });
    // the client reads its settings fresh from state on every message
    expect(api.getChat().getSettings().hideCommands).toBe(false);
  });

  it('does not start a network connection just by being loaded', async () => {
    const api = await load();
    expect(api.getChat().getStatus().state).toBe('offline');
  });
});
