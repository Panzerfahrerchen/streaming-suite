import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

import { runChecks } from './check.js';
import { createFakeBackend } from '../secrets/backends/fake.js';

const obsOk = (extra = {}) => async () => ({ ok: true, cameraFound: true, host: 'localhost', port: 4455, source: 'Cam', ...extra });
const twOk = async () => ({ ok: true, state: 'connected', login: 'streamer', network: 'ok' });
const run = (o = {}) => runChecks({ checkTwitch: twOk, checkObs: obsOk(), getChannel: () => '', timeoutMs: 200, ...o });
const hang = () => new Promise(() => {});

// api.js keeps module-level state (state.json cache, Twitch/OBS singletons), so every test gets a fresh copy.
async function freshApi(path) {
  vi.resetModules();
  return import(path);
}

describe('runChecks', () => {
  it('reports all three rows for a healthy install', async () => {
    expect(await run()).toEqual({
      twitch: { status: 'ok', code: 'login', login: 'streamer' },
      obs: { status: 'ok', host: 'localhost', port: 4455 },
      camera: { status: 'ok', source: 'Cam' }
    });
  });
  it('a throwing Twitch check only affects the Twitch row', async () => {
    const r = await run({ checkTwitch: async () => { throw new Error('boom'); } });
    expect(r.twitch).toEqual({ status: 'problem', code: 'invalid' });
    expect(r.obs.status).toBe('ok');
    expect(r.camera.status).toBe('ok');
  });
  it('a Twitch check that throws SECRETS_UNAVAILABLE maps to keystore', async () => {
    const e = Object.assign(new Error('x'), { code: 'SECRETS_UNAVAILABLE' });
    expect((await run({ checkTwitch: async () => { throw e; } })).twitch).toEqual({ status: 'problem', code: 'keystore' });
  });
  it('a throwing OBS check becomes a problem row without leaking the message', async () => {
    const r = await run({ checkObs: async () => { throw new Error('secret-pw'); } });
    expect(r.obs.status).toBe('problem');
    expect(JSON.stringify(r)).not.toContain('secret-pw');
    expect(r.camera).toMatchObject({ status: 'problem', code: 'obs-unreachable' });
    expect(r.twitch.status).toBe('ok');
  });
  it('an OBS check that hangs times out; Twitch unaffected, total time about timeoutMs', async () => {
    const t = Date.now();
    const r = await run({ checkObs: hang, timeoutMs: 100 });
    expect(Date.now() - t).toBeLessThan(1000);
    expect(r.obs).toMatchObject({ status: 'problem', error: 'timeout' });
    expect(r.camera).toMatchObject({ status: 'problem', code: 'obs-unreachable' });
    expect(r.twitch.status).toBe('ok');
  });
  it('a Twitch check that hangs becomes timeout', async () => {
    expect((await run({ checkTwitch: hang, timeoutMs: 50 })).twitch).toEqual({ status: 'problem', code: 'timeout' });
  });
  it('OBS down makes the camera obs-unreachable even with a saved source', async () => {
    const r = await run({ checkObs: async () => ({ ok: false, error: 'OBS not reachable', cameraFound: null, host: 'h', port: 1, source: 'Cam' }) });
    expect(r.obs).toEqual({ status: 'problem', host: 'h', port: 1, error: 'OBS not reachable' });
    expect(r.camera).toEqual({ status: 'problem', source: 'Cam', code: 'obs-unreachable' });
  });
  it('OBS down with no source is still obs-unreachable', async () => {
    const r = await run({ checkObs: async () => ({ ok: false, error: 'x', cameraFound: null, host: 'h', port: 1, source: '' }) });
    expect(r.camera).toMatchObject({ status: 'problem', code: 'obs-unreachable' });
  });
  it('OBS up with no source: camera neutral', async () => {
    expect((await run({ checkObs: obsOk({ source: '', cameraFound: null }) })).camera).toEqual({ status: 'neutral', code: 'no-source' });
  });
  it('OBS up, source missing: camera not-found', async () => {
    expect((await run({ checkObs: obsOk({ cameraFound: false }) })).camera).toEqual({ status: 'problem', source: 'Cam', code: 'not-found' });
  });
  it('no token + channel is anonymous, no token + no channel is a problem (not set up)', async () => {
    const tw = async () => ({ ok: false, state: 'disconnected', network: 'ok' });
    expect((await run({ checkTwitch: tw, getChannel: () => 'abc' })).twitch).toEqual({ status: 'ok', code: 'anonymous', channel: 'abc' });
    expect((await run({ checkTwitch: tw, getChannel: () => '  ' })).twitch).toEqual({ status: 'problem', code: 'none' });
  });
  it('maps expired, network, keystore and unknown failures', async () => {
    const t = (o) => run({ checkTwitch: async () => o }).then((r) => r.twitch);
    expect(await t({ ok: false, state: 'expired', network: 'ok' })).toEqual({ status: 'problem', code: 'expired' });
    expect(await t({ ok: false, state: 'connected', network: 'failing' })).toEqual({ status: 'problem', code: 'network' });
    expect(await t({ ok: false, state: 'keystore', network: 'ok' })).toEqual({ status: 'problem', code: 'keystore' });
    expect(await t({ ok: false, state: 'connected', network: 'ok' })).toEqual({ status: 'problem', code: 'invalid' });
  });
});

describe('GET /api/setup/check', () => {
  let dir, api;
  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'setupcheck-'));
    mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), JSON.stringify({ __global__: { chat: { channel: 'abc' } } }));
    process.env.STREAM_TOOL_ROOT = dir;
    api = (await freshApi('../api.js'));
    api.getTwitch({ fetch: async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' }), log: () => {}, secretsBackend: createFakeBackend() });
    api.getObs({ secretsBackend: createFakeBackend(), log: () => {} });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function call(headers, method = 'GET', addr = '127.0.0.1') {
    return new Promise((resolve) => {
      const req = new EventEmitter();
      req.url = '/api/setup/check';
      req.method = method;
      req.headers = headers || { host: 'localhost:4000' };
      req.socket = { remoteAddress: addr };
      const out = {};
      const res = { writeHead(s) { out.status = s; }, end: (b) => { out.raw = b; out.body = b ? JSON.parse(b) : null; resolve(out); } };
      expect(api.route(req, res)).toBe(true);
    });
  }

  it('returns the three rows', async () => {
    const r = await call();
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['camera', 'obs', 'twitch']);
    expect(r.body.twitch).toEqual({ status: 'ok', code: 'anonymous', channel: 'abc' });
    expect(['ok', 'problem']).toContain(r.body.obs.status);
    expect(r.raw).not.toMatch(/refreshToken|clientSecret|"password"/);
  }, 15000);
  it('GET with a cross-origin Origin is refused with 403', async () => {
    expect((await call({ host: 'localhost:4000', origin: 'http://evil.example' })).status).toBe(403);
  });
  it('GET with a non-local Host is refused with 403', async () => {
    expect((await call({ host: 'evil.example' })).status).toBe(403);
  });
  it('GET from a non-loopback peer is refused with 403', async () => {
    expect((await call({ host: 'localhost:4000' }, 'GET', '10.0.0.5')).status).toBe(403);
  });
  it('same-origin loopback GET is allowed', async () => {
    expect((await call({ host: 'localhost:4000', origin: 'http://localhost:4000' })).status).toBe(200);
  }, 15000);
  it('a non-GET on the check route does not return 200', async () => {
    const req = new EventEmitter();
    req.url = '/api/setup/check'; req.method = 'POST';
    req.headers = { host: 'localhost:4000', origin: 'http://localhost:4000', 'content-type': 'application/json' };
    req.socket = { remoteAddress: '127.0.0.1' };
    const out = {};
    const res = { writeHead(s) { out.status = s; }, end() {} };
    api.route(req, res);
    expect(out.status).not.toBe(200);
  });
});
