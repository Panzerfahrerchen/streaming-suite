import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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

// A request the way the panel sends it: same-origin JSON from the local machine.
function call(api, method, url, body, { headers, raw } = {}) {
  return new Promise((resolve) => {
    const req: any = new EventEmitter();
    req.url = url;
    req.method = method;
    req.socket = { remoteAddress: '127.0.0.1' };
    req.headers = headers || { host: 'localhost:4000', 'content-type': 'application/json' };
    let status = 200;
    const res = { writeHead(s) { status = s; }, end: (b) => resolve({ status, body: b ? JSON.parse(b) : null }) };
    api.route(req, res);
    if (raw !== undefined) req.emit('data', raw);
    else if (body !== undefined) req.emit('data', JSON.stringify(body));
    req.emit('end');
  });
}
function listen(api) {
  const seen = [];
  api.sseClients.add({ write: (s) => seen.push(JSON.parse(s.replace(/^data: /, '').trim())) });
  return seen;
}
const stateFile = () => JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'api-timer-'));
  mkdirSync(join(dir, 'config'), { recursive: true });
  writeFileSync(join(dir, 'config', 'scenes.json'), JSON.stringify({ starting: { name: 'Starting' }, intermission: { name: 'Pause' } }));
  mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), '{}');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-15T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('POST /api/timer/start', () => {
  it('stores the end time in the server clock, persists it and announces it as a state change', async () => {
    const api = await load();
    const seen = listen(api);
    const r = await call(api, 'POST', '/api/timer/start', { scene: 'starting', seconds: 300 });
    const endsAt = Date.now() + 300 * 1000;
    expect(r).toEqual({ status: 200, body: { ok: true, run: { endsAt, seconds: 300 } } });
    expect(stateFile().starting.timer.run).toEqual({ endsAt, seconds: 300 });
    expect(seen).toEqual([{ scene: 'starting', event: 'timer.run', keyPath: 'timer.run', value: { endsAt, seconds: 300 }, merge: false }]);
  });

  it('a second start replaces the run (a restart)', async () => {
    const api = await load();
    await call(api, 'POST', '/api/timer/start', { scene: 'starting', seconds: 300 });
    vi.setSystemTime(new Date('2026-01-15T12:01:00Z'));
    await call(api, 'POST', '/api/timer/start', { scene: 'starting', seconds: 90 });
    expect(stateFile().starting.timer.run).toEqual({ endsAt: Date.now() + 90 * 1000, seconds: 90 });
  });

  it('does not touch the stored default duration', async () => {
    mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), JSON.stringify({ starting: { timer: { config: { seconds: 300 } } } }));
    const api = await load();
    await call(api, 'POST', '/api/timer/start', { scene: 'starting', seconds: 60 });
    expect(stateFile().starting.timer.config).toEqual({ seconds: 300 });
  });

  it.each([
    [{ scene: 'starting' }], [{ scene: 'starting', seconds: 0 }], [{ scene: 'starting', seconds: -3 }],
    [{ scene: 'starting', seconds: '300' }], [{ scene: 'starting', seconds: null }], [{ scene: 'starting', seconds: 86401 }],
    [{ scene: 'starting', seconds: 0.5 }]
  ])('rejects %j with a 400 and stores nothing', async (body) => {
    const api = await load();
    const seen = listen(api);
    const r = await call(api, 'POST', '/api/timer/start', undefined, { raw: JSON.stringify(body) });
    expect(r.status).toBe(400);
    expect((r.body as any).error).toMatch(/scene and a duration/);
    expect(stateFile().starting).toBeUndefined();
    expect(seen).toEqual([]);
  });

  it('rejects an empty body, invalid JSON and a JSON null with a 400', async () => {
    const api = await load();
    expect((await call(api, 'POST', '/api/timer/start')).status).toBe(400);
    expect((await call(api, 'POST', '/api/timer/start', undefined, { raw: '{nope' })).status).toBe(400);
    expect((await call(api, 'POST', '/api/timer/start', undefined, { raw: 'null' })).status).toBe(400);
  });

  it('accepts the longest allowed duration', async () => {
    const api = await load();
    expect((await call(api, 'POST', '/api/timer/start', { scene: 'starting', seconds: 86400 })).status).toBe(200);
  });

  it.each(['nope', '__global__', '__proto__', 'constructor', 'prototype', 'toString', 'starting.timer', 'a.b', ' starting', '', 5, null, undefined])('only starts a scene from scenes.json: %j is refused and stores nothing', async (scene) => {
    const api = await load();
    const seen = listen(api);
    const r = await call(api, 'POST', '/api/timer/start', { scene, seconds: 60 });
    expect(r).toEqual({ status: 400, body: { error: 'unknown scene' } });
    expect(stateFile()).toEqual({});
    expect(({} as any).timer).toBeUndefined(); // nothing leaked onto Object.prototype
    expect(seen).toEqual([]);
  });

  it('works for any scene in scenes.json, each with its own run', async () => {
    const api = await load();
    await call(api, 'POST', '/api/timer/start', { scene: 'starting', seconds: 300 });
    await call(api, 'POST', '/api/timer/start', { scene: 'intermission', seconds: 60 });
    expect(stateFile().starting.timer.run.seconds).toBe(300);
    expect(stateFile().intermission.timer.run.seconds).toBe(60);
  });

});

describe('GET /api/time', () => {
  it('answers with the server clock', async () => {
    const api = await load();
    expect(await call(api, 'GET', '/api/time')).toEqual({ status: 200, body: { now: Date.now() } });
  });
});
