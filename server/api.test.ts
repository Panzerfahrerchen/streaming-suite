import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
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
function get(api, url) {
  return new Promise((resolve) => {
    const res = { writeHead() {}, end: (b) => resolve(JSON.parse(b)) };
    api.route({ url, method: 'GET', on() {} }, res);
  });
}
function patch(api, body) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.url = '/api/state';
    req.method = 'PATCH';
    const res = { writeHead() {}, end: resolve };
    api.route(req, res);
    req.emit('data', JSON.stringify(body));
    req.emit('end');
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'api-'));
  mkdirSync(join(dir, 'config'), { recursive: true });
  writeFileSync(join(dir, 'config', 'scenes.json'), JSON.stringify({ a: { name: 'A' } }));
  mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), JSON.stringify({ a: { text: { headline: 'old' } } }));
});

describe('PATCH /api/state key paths', () => {
  it('rejects a key path that would reach Object.prototype', async () => {
    const api = await load();
    for (const keyPath of ['__proto__.polluted', 'a.constructor.prototype.polluted']) {
      const writes = [];
      await new Promise((resolve) => {
        const req = new EventEmitter();
        req.url = '/api/state'; req.method = 'PATCH';
        api.route(req, { writeHead: (code) => writes.push(code), end: resolve });
        req.emit('data', JSON.stringify({ scene: 'a', keyPath, value: true }));
        req.emit('end');
      });
      expect(writes).toEqual([400]);
    }
    expect({}.polluted).toBeUndefined();
  });
});

describe('api.js picks up file edits without a restart', () => {
  it('re-reads scenes.json on every request', async () => {
    const api = await load();
    expect(Object.keys(await get(api, '/api/scenes'))).toEqual(['a']);
    mkdirSync(join(dir, 'config'), { recursive: true });
    writeFileSync(join(dir, 'config', 'scenes.json'), JSON.stringify({ b: { name: 'B' } }));
    expect(Object.keys(await get(api, '/api/scenes'))).toEqual(['b']);
  });
  it('re-reads state.json on GET', async () => {
    const api = await load();
    mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), JSON.stringify({ a: { text: { headline: 'edited' } } }));
    expect((await get(api, '/api/state')).a.text.headline).toBe('edited');
  });
  it('does not clobber a hand-edited key when the next PATCH writes the file', async () => {
    const api = await load();
    mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), JSON.stringify({ a: { text: { headline: 'edited' } } }));
    await patch(api, { scene: '__global__', keyPath: 'mainColor', value: '#A994E0', merge: false });
    const onDisk = JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8'));
    expect(onDisk.a.text.headline).toBe('edited');
    expect(onDisk.__global__.mainColor).toBe('#A994E0');
  });
});

describe('GET /api/brand', () => {
  it('reports the stinger file path, cut point and duration', async () => {
    mkdirSync(join(dir, 'public', 'stinger'), { recursive: true });
    writeFileSync(join(dir, 'public', 'stinger', 'stinger.webm'), 'x');
    const api = await load();
    expect(await get(api, '/api/brand')).toEqual({
      stingerPath: join(dir, 'public', 'stinger', 'stinger.webm'),
      stingerExists: true,
      transitionPointMs: 380,
      durationMs: 650
    });
  });
  it('says so when the file is missing instead of failing', async () => {
    const api = await load();
    expect((await get(api, '/api/brand')).stingerExists).toBe(false);
  });
});
