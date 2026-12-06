import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

import { createStore } from '../twitch/store.js';
import { createFakeBackend } from './backends/fake.js';

// One value pushed through every secret slot; it must surface nowhere outside secrets.json.
// Two forms: the long one is also caught by redact's generic token-shape rule; the short one has
// '.', '+' and '/' and is under 30 chars, so only the exact-value redaction can catch it.
const FORMS = { 'long, token-shaped': 'SENTINEL-SECRET-VALUE-1234567890abcdef', 'short, not token-shaped': 'SENT.sec+ret/9x' };
let SENT;
const CID = 'test-client-id';

let dir, api, logs, seen, sockets;

const tick = () => new Promise((r) => setTimeout(r, 0));
const flush = async () => { for (let i = 0; i < 15; i++) await tick(); };

// every Twitch network call fails with a message that echoes the secret, like a hostile proxy might
async function failingFetch() { throw new Error('connect ECONNREFUSED while sending client_secret=' + SENT + '&refresh_token=' + SENT); }

// OBS socket: connects, then answers every request with an error whose comment carries the password
class ObsWS {
  constructor() { sockets.push(this); queueMicrotask(() => this.reply({ op: 0, d: { obsWebSocketVersion: '5', rpcVersion: 1 } })); }
  reply(m) { this.onmessage && this.onmessage({ data: JSON.stringify(m) }); }
  send(raw) {
    const m = JSON.parse(raw);
    if (m.op === 1) queueMicrotask(() => this.reply({ op: 2, d: { negotiatedRpcVersion: 1 } }));
    else if (m.op === 6) {
      const { requestType, requestId } = m.d;
      queueMicrotask(() => this.reply({ op: 7, d: { requestType, requestId, requestStatus: { result: false, code: 600, comment: 'denied for ' + SENT } } }));
    }
  }
  close() {}
}

// api.js keeps module-level state (state.json cache, Twitch/OBS singletons), so every test gets a fresh copy.
async function freshApi(path) {
  vi.resetModules();
  return import(path);
}

async function load() {
  process.env.STREAM_TOOL_ROOT = dir;
  const a = (await freshApi('../api.js'));
  const log = (m) => logs.push(String(m));
  a.getTwitch({ fetch: failingFetch, WebSocket: class { close() {} }, log, secretsBackend: createFakeBackend() });
  a.getObs({ log, WebSocket: ObsWS });
  return a;
}

function call(method, url, body) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.url = url;
    req.method = method;
    req.headers = method === 'POST'
      ? { host: 'localhost:4000', origin: 'http://localhost:4000', 'content-type': 'application/json' }
      : { host: 'localhost:4000' };
    req.socket = { remoteAddress: '127.0.0.1' };
    const out = { status: 0 };
    const res = { writeHead(s) { out.status = s; }, end: (b) => { out.raw = b || ''; resolve(out); } };
    expect(api.route(req, res)).toBe(true);
    if (body !== undefined) req.emit('data', JSON.stringify(body));
    req.emit('end');
  });
}

function filesUnder(root) {
  const out = [];
  for (const n of readdirSync(root)) {
    const p = join(root, n);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p)); else out.push(p);
  }
  return out;
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'leak-'));
  mkdirSync(join(dir, 'config'), { recursive: true });
  writeFileSync(join(dir, 'config', 'scenes.json'), JSON.stringify({ main: { name: 'Main', layout: 'game', usables: [{ usable: 'cam' }] } }));
  mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), '{}');
  logs = []; sockets = [];
  process.env.VITEST = 'true';
  process.env.STREAM_TOOL_SECRETS_BACKEND = 'fake';
  api = await load();
  seen = [];
  api.sseClients.add({ write: (s) => seen.push(s) });
});
afterEach(() => {
  api.getTwitch().stop();
  api.getObs().stop();
  rmSync(dir, { recursive: true, force: true });
});

for (const [form, value] of Object.entries(FORMS)) describe('the sentinel never leaves the secrets store: ' + form, () => {
  it('stays out of every response, SSE frame, log line, state.json and local/ file', async () => {
    SENT = value;
    const responses = [];
    // put the sentinel into every secret slot
    createStore({ root: dir, secrets: api.getSecrets() }).save({ clientId: CID, clientSecret: SENT, accessToken: SENT, refreshToken: SENT, userId: '42', login: 'examplechannel', scopes: [] });
    responses.push(await call('POST', '/api/twitch/client-id', { clientId: CID }));
    responses.push(await call('POST', '/api/twitch/secret', { secret: SENT }));
    responses.push(await call('POST', '/api/obs', { host: '127.0.0.1', port: 4455, source: 'Cam', password: SENT }));
    expect(api.getSecrets().get('obs.password')).toBe(SENT);

    // OBS connects and the camera placement fails with the sentinel in OBS's own error text
    api.getObs().start();
    await flush();
    responses.push(await call('POST', '/api/obs/apply', {}));

    // a refresh whose fetch rejects with a message containing the sentinel
    expect(await api.getTwitch()._tokens.refresh()).toBe(false);
    await api.getTwitch()._tokens.validate().catch(() => {});
    await flush();

    // status changes reach SSE
    api.emitEvent('__global__', 'twitch.status', api.getTwitch().getStatus());
    responses.push(await call('POST', '/api/twitch/disconnect', {}));
    await flush();

    for (const p of ['/api/twitch', '/api/obs', '/api/state']) {
      const r = await call('GET', p);
      expect(r.status, p).toBe(200);
      responses.push(r);
    }

    // not vacuous: the failure paths ran and wrote log lines and SSE frames
    expect(logs.some((l) => l.includes('[twitch] network error'))).toBe(true);
    expect(logs.some((l) => l.includes('[obs] could not place the camera'))).toBe(true);
    expect(seen.length).toBeGreaterThan(0);

    expect(responses.map((r) => r.raw).join('\n')).not.toContain(SENT);
    expect(seen.join('\n')).not.toContain(SENT);
    expect(logs.join('\n')).not.toContain(SENT);
    expect(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).not.toContain(SENT);

    const files = filesUnder(join(dir, 'local')).filter((f) => !f.endsWith('secrets.json'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toContain(SENT);
  });
});

describe('OBS error redaction when the keystore throws', () => {
  it('falls back to token-shape redaction instead of throwing from the catch block', async () => {
    const { createObs } = await import('../obs/index.js');
    SENT = 'SENTINEL-SECRET-VALUE-1234567890abcdef';
    const lines = [];
    let armed = 0;
    const secrets = {
      get: () => { if (armed && armed++ > 1) throw new Error('keystore unavailable'); return 'pw'; },
      set() {}, status: () => ({ state: 'ready' })
    };
    mkdirSync(join(dir, 'local'), { recursive: true });
    writeFileSync(join(dir, 'local', 'obs.json'), JSON.stringify({ host: '127.0.0.1', port: 4455, source: 'Cam' }));
    const obs = createObs({
      root: dir, secrets, log: (m) => lines.push(m), WebSocket: ObsWS, emitEvent() {},
      getState: () => ({}), getScenes: () => ({ main: { name: 'Main', layout: 'game', usables: [{ usable: 'cam' }] } })
    });
    obs.start();
    await flush();
    armed = 1; // the next get (settings) works, the one inside the catch throws
    const r = await obs.applyScene('main');
    obs.stop();
    expect(r.ok).toBe(false);
    expect(r.error).not.toContain(SENT);
    expect(lines.join('\n')).not.toContain(SENT);
  });
});
