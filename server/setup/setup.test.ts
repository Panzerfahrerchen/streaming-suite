import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

import { deriveSetup } from './index.js';
import { createFakeBackend } from '../secrets/backends/fake.js';
import pkg from '../../package.json';

// api.js keeps module-level state (state.json cache, Twitch/OBS singletons), so every test gets a fresh copy.
async function freshApi(path) {
  vi.resetModules();
  return import(path);
}

describe('deriveSetup', () => {
  const base = { state: {}, obs: { hasPassword: false }, twitch: { state: 'disconnected' }, version: '1.0.0' };
  it('fresh install is not configured or completed', () => {
    expect(deriveSetup(base)).toEqual({ completed: false, started: false, lastVersion: null, version: '1.0.0', configured: false });
  });
  it('obs password alone counts as configured', () => {
    expect(deriveSetup({ ...base, obs: { hasPassword: true } }).configured).toBe(true);
  });
  it('chat channel alone counts as configured', () => {
    expect(deriveSetup({ ...base, state: { __global__: { chat: { channel: 'abc' } } } }).configured).toBe(true);
  });
  it('expired twitch token counts as configured', () => {
    expect(deriveSetup({ ...base, twitch: { state: 'expired' } }).configured).toBe(true);
  });
  it('an unavailable keystore counts as configured (a stored login exists but cannot be read)', () => {
    expect(deriveSetup({ ...base, twitch: { state: 'keystore' } }).configured).toBe(true);
  });
});

describe('/api/setup', () => {
  let dir, api;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'setup-'));
    mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), '{}');
    process.env.STREAM_TOOL_ROOT = dir;
    api = (await freshApi('../api.js'));
    api.getTwitch({ fetch: async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' }), log: () => {}, secretsBackend: createFakeBackend() });
    api.getObs({ secretsBackend: createFakeBackend(), log: () => {} });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function call(method, body, { headers, raw } = {}) {
    return new Promise((resolve) => {
      const req = new EventEmitter();
      req.url = '/api/setup';
      req.method = method;
      req.headers = headers || (method === 'POST'
        ? { host: 'localhost:4000', origin: 'http://localhost:4000', 'content-type': 'application/json' }
        : { host: 'localhost:4000' });
      req.socket = { remoteAddress: '127.0.0.1' };
      const out = {};
      const res = {
        writeHead(s) { out.status = s; },
        end: (b) => { out.body = b ? JSON.parse(b) : null; resolve(out); }
      };
      expect(api.route(req, res)).toBe(true);
      if (raw !== undefined) req.emit('data', raw);
      else if (body !== undefined) req.emit('data', JSON.stringify(body));
      req.emit('end');
    });
  }

  it('GET returns the record with the package version', async () => {
    const r = await call('GET');
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ completed: false, started: false, version: pkg.version, configured: false });
  });
  it('GET reports configured through api.route when a chat channel is saved', async () => {
    mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), JSON.stringify({ __global__: { chat: { channel: 'abc' } } }));
    const r = await call('GET');
    expect(r.body.configured).toBe(true);
  });
  it('POST persists to state.json', async () => {
    const r = await call('POST', { completed: true, lastVersion: '0.2.1' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ completed: true, lastVersion: '0.2.1' });
    expect(JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).__global__.setup).toEqual({ completed: true, lastVersion: '0.2.1' });
  });
  it('sets lastVersion itself when completed arrives without one, an explicit one wins', async () => {
    const r = await call('POST', { completed: true });
    expect(r.body).toMatchObject({ completed: true, lastVersion: pkg.version });
    expect((await call('POST', { completed: true, lastVersion: '0.0.1' })).body.lastVersion).toBe('0.0.1');
    expect((await call('POST', { started: true })).body.lastVersion).toBe('0.0.1');
  });
  it('rejects unknown keys and wrong types', async () => {
    expect((await call('POST', { bogus: 1 })).status).toBe(400);
    expect((await call('POST', { completed: 'yes' })).status).toBe(400);
  });
  it('rejects cross-origin POST with 403', async () => {
    const r = await call('POST', { started: true }, { headers: { host: 'localhost:4000', origin: 'http://evil.example', 'content-type': 'application/json' } });
    expect(r.status).toBe(403);
  });
  it('rejects non-JSON POST with 415', async () => {
    const r = await call('POST', undefined, { headers: { host: 'localhost:4000', origin: 'http://localhost:4000', 'content-type': 'text/plain' }, raw: 'x' });
    expect(r.status).toBe(415);
  });
});
