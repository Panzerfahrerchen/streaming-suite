import { describe, it, expect, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createObs } from './index.js';
import { ObsClient } from './client.js';
import { testObsConnection } from './test.js';
import { createSecrets } from '../secrets/index.js';
import { createFakeBackend } from '../secrets/backends/fake.js';

const sha = (s) => crypto.createHash('sha256').update(s).digest('base64');

// A fake obs-websocket v5 server end of a WebSocket.
class FakeWS {
  static last = null;
  static password = null; // when set, Hello carries an auth challenge
  static sent = [];
  static failRequest = null; // requestType that answers with an error
  static count = 0;
  constructor(url, proto) {
    this.url = url; this.proto = proto; FakeWS.last = this; FakeWS.count++;
    queueMicrotask(() => this.reply({ op: 0, d: { obsWebSocketVersion: '5', rpcVersion: 1, ...(FakeWS.password ? { authentication: { challenge: 'ch', salt: 'sa' } } : {}) } }));
  }
  reply(m) { this.onmessage && this.onmessage({ data: JSON.stringify(m) }); }
  send(raw) {
    const m = JSON.parse(raw);
    FakeWS.sent.push(m);
    if (m.op === 1) {
      if (FakeWS.password && m.d.authentication !== sha(sha(FakeWS.password + 'sa') + 'ch')) { queueMicrotask(() => this.onclose({ code: 4009 })); return; }
      queueMicrotask(() => this.reply({ op: 2, d: { negotiatedRpcVersion: 1 } }));
    } else if (m.op === 6) {
      const { requestType, requestId } = m.d;
      const data = { GetVideoSettings: { baseWidth: 3840, baseHeight: 2160 }, GetSceneItemId: { sceneItemId: 7 }, SetSceneItemTransform: {}, GetInputList: { inputs: [{ inputName: 'Cam' }, { inputName: 'Mic' }] } }[requestType];
      const ok = !!data && FakeWS.failRequest !== requestType;
      queueMicrotask(() => this.reply({ op: 7, d: { requestType, requestId, requestStatus: { result: ok, code: ok ? 100 : 600, comment: 'No scene items were found' }, responseData: data } }));
    }
  }
  close() { this.closed = true; }
}
// OBS not running: the socket closes before any Hello
class DownWS {
  static count = 0;
  constructor() { DownWS.count++; queueMicrotask(() => this.onclose && this.onclose({ code: 1006 })); }
  send() {}
  close() {}
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const until = async (fn) => { for (let i = 0; i < 50 && !fn(); i++) await tick(); };
const quiet = () => {};

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'obs-')); FakeWS.sent = []; FakeWS.count = 0; DownWS.count = 0; FakeWS.password = null; FakeWS.failRequest = null; });

describe('ObsClient', () => {
  it('connects with the v5 subprotocol', async () => {
    const c = new ObsClient({ WebSocket: FakeWS, log: quiet });
    c.configure({ host: '127.0.0.1', port: 4455 });
    c.start();
    await until(() => c.getStatus().state === 'connected');
    expect(c.getStatus().state).toBe('connected');
    expect(FakeWS.last.url).toBe('ws://127.0.0.1:4455');
    expect(FakeWS.last.proto).toBe('obswebsocket.json');
    c.stop();
  });
  it('answers the auth challenge with the right hash', async () => {
    FakeWS.password = 'secret';
    const c = new ObsClient({ WebSocket: FakeWS, log: quiet });
    c.configure({ host: 'h', port: 1, password: 'secret' });
    c.start();
    await until(() => c.getStatus().state === 'connected');
    expect(c.getStatus().state).toBe('connected');
    c.stop();
  });
  it('reports a wrong password and does not retry', async () => {
    FakeWS.password = 'secret';
    let retried = false;
    const c = new ObsClient({ WebSocket: FakeWS, log: quiet, setTimeoutFn: () => { retried = true; return 0; } });
    c.configure({ host: 'h', port: 1, password: 'nope' });
    c.start();
    await until(() => c.getStatus().state === 'error');
    expect(c.getStatus().error).toMatch(/password/);
    expect(retried).toBe(false);
    c.stop();
  });
  it('rejects requests while not connected', async () => {
    const c = new ObsClient({ WebSocket: FakeWS, log: quiet });
    await expect(c.request('GetVersion')).rejects.toThrow(/not connected/);
  });
});

const scenes = {
  game: { name: 'Game', layout: 'game', usables: [{ usable: 'cam' }, { usable: 'text' }] },
  'just-chatting': { name: 'Just Chatting', layout: 'talk', usables: [{ usable: 'cam' }] },
  starting: { name: 'Starting', layout: 'starting', usables: [{ usable: 'text' }] }
};
const localReq = { method: 'POST', headers: { 'content-type': 'application/json', host: 'localhost:4000' }, socket: { remoteAddress: '127.0.0.1' } };
const URL_OBS = new URL('http://localhost:4000/api/obs');

function mkSecrets(deny = false) {
  const secrets = createSecrets({ root, backend: createFakeBackend({ deny }) });
  secrets.init();
  return secrets;
}

// saves `saved` through the settings route, then connects
async function connected(state, saved, secrets = mkSecrets()) {
  const obs = createObs({ root, secrets, getState: () => state, getScenes: () => scenes, log: quiet, WebSocket: FakeWS, collectBody: (r, cb) => cb(null, { password: 'pw', ...saved }) });
  let status = 0;
  obs.route(localReq, { writeHead: (s) => { status = s; }, end: () => {} }, URL_OBS);
  obs.start();
  await until(() => obs.status().state === 'connected');
  return { obs, status, secrets };
}

describe('createObs', () => {
  it('connects to this computer only: a host in the request is not stored and not used', async () => {
    const { obs } = await connected({}, { host: '10.0.0.5', port: 4455, source: 'Cam' });
    expect(JSON.parse(readFileSync(join(root, 'local', 'obs.json'), 'utf8'))).toEqual({ port: 4455, source: 'Cam' });
    expect(FakeWS.last.url).toBe('ws://127.0.0.1:4455');
    expect(obs.status().config).toMatchObject({ host: '127.0.0.1' });
  });
  it('stores the password only in the encrypted store, never in obs.json, and never returns it', async () => {
    const { obs, status, secrets } = await connected({}, { port: 4455, source: 'Cam', password: 'pw' });
    expect(status).toBe(200);
    const file = join(root, 'local', 'obs.json');
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved).toEqual({ port: 4455, source: 'Cam' });
    expect(readFileSync(file, 'utf8')).not.toContain('pw');
    expect(secrets.get('obs.password')).toBe('pw');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(JSON.stringify(obs.status())).not.toContain('pw');
    expect(obs.status().hasPassword).toBe(true);
    obs.stop();
  });

  it('requires a secrets store', () => {
    expect(() => createObs({ root, getState: () => ({}), getScenes: () => ({}), log: quiet })).toThrow(/secrets/);
  });
  it('status exposes secrets state and backend, never the reason', () => {
    const obs = createObs({ root, secrets: mkSecrets(true), getState: () => ({}), getScenes: () => ({}), log: quiet, WebSocket: FakeWS, collectBody: (r, cb) => cb(null, {}) });
    const st = obs.status();
    expect(st.secrets).toEqual({ state: 'unavailable', backend: 'fake' });
    expect(JSON.stringify(st)).not.toContain('denied');
  });
  it('answers 503 and writes nothing when the keystore is unavailable', async () => {
    const secrets = mkSecrets(true);
    const obs = createObs({ root, secrets, getState: () => ({}), getScenes: () => scenes, log: quiet, WebSocket: FakeWS, collectBody: (r, cb) => cb(null, { port: 1, source: 'Cam', password: 'pw' }) });
    let status = 0; let body = '';
    obs.route(localReq, { writeHead: (s) => { status = s; }, end: (b) => { body = b; } }, URL_OBS);
    expect(status).toBe(503);
    expect(JSON.parse(body)).toEqual({ error: 'keystore unavailable' });
    expect(existsSync(join(root, 'local', 'obs.json'))).toBe(false);
    expect(JSON.stringify(obs.status())).not.toContain('pw');
  });

  it('ignores a legacy password in obs.json but leaves it in the file on save', async () => {
    mkdirSync(join(root, 'local'), { recursive: true });
    writeFileSync(join(root, 'local', 'obs.json'), JSON.stringify({ host: '127.0.0.1', port: 4455, source: 'Old', password: 'legacy' }));
    FakeWS.password = 'pw'; // the connection only succeeds with the stored secret
    const { obs, status, secrets } = await connected({}, { port: 4455, source: 'Cam' });
    expect(status).toBe(200);
    expect(secrets.get('obs.password')).toBe('pw');
    expect(obs.status().state).toBe('connected');
    const auth = FakeWS.sent.find((m) => m.op === 1).d.authentication;
    expect(auth).toBe(sha(sha('pw' + 'sa') + 'ch'));
    expect(auth).not.toBe(sha(sha('legacy' + 'sa') + 'ch'));
    expect(JSON.stringify(obs.status())).not.toContain('legacy');
    expect(JSON.parse(readFileSync(join(root, 'local', 'obs.json'), 'utf8'))).toEqual({ port: 4455, source: 'Cam', password: 'legacy' });
    obs.stop();
  });

  it('answers 503 and writes nothing when secrets.set throws', () => {
    const secrets = { get: () => undefined, status: () => ({ state: 'ready' }), set: () => { throw new Error('boom'); } };
    const obs = createObs({ root, secrets, getState: () => ({}), getScenes: () => scenes, log: quiet, WebSocket: FakeWS, collectBody: (r, cb) => cb(null, { port: 1, source: 'Cam', password: 'pw' }) });
    let status = 0; let body = '';
    obs.route(localReq, { writeHead: (s) => { status = s; }, end: (b) => { body = b; } }, URL_OBS);
    expect(status).toBe(503);
    expect(JSON.parse(body)).toEqual({ error: 'keystore unavailable' });
    expect(existsSync(join(root, 'local', 'obs.json'))).toBe(false);
  });

  it('keeps the stored secret when re-saved with an omitted or empty password', async () => {
    const secrets = mkSecrets();
    secrets.set('obs.password', 'pw');
    for (const extra of [{}, { password: '' }]) {
      const { obs } = await connected({}, { port: 4455, source: 'Cam', ...extra }, secrets);
      expect(secrets.get('obs.password')).toBe('pw');
      expect(obs.status().hasPassword).toBe(true);
      obs.stop();
    }
  });

  it('moves the cam source to the game position, scaled to the OBS canvas', async () => {
    const state = { game: { cam: { update: { position: 'top-right', obsScene: 'Gaming' } } } };
    const { obs } = await connected(state, { port: 4455, source: 'Cam' });
    await tick();
    FakeWS.sent = [];
    const r = await obs.applyScene('game');
    expect(r.ok).toBe(true);
    const reqs = FakeWS.sent.filter((m) => m.op === 6);
    expect(reqs.map((m) => m.d.requestType)).toEqual(['GetVideoSettings', 'GetSceneItemId', 'SetSceneItemTransform']);
    expect(reqs[1].d.requestData).toEqual({ sceneName: 'Gaming', sourceName: 'Cam' });
    const t = reqs[2].d.requestData;
    expect(t.sceneItemId).toBe(7);
    // top-right on the 1920 canvas is (1392, 48) 480x270; this OBS canvas is 2x
    expect(t.sceneItemTransform).toMatchObject({ positionX: 2784, positionY: 96, boundsWidth: 960, boundsHeight: 540, boundsType: 'OBS_BOUNDS_SCALE_OUTER' });
    obs.stop();
  });

  it('uses the scene name as OBS scene and bottom-left when nothing is stored', async () => {
    const { obs } = await connected({}, { port: 4455, source: 'Cam' });
    await tick();
    FakeWS.sent = [];
    await obs.applyScene('game');
    const id = FakeWS.sent.find((m) => m.d && m.d.requestType === 'GetSceneItemId').d.requestData;
    expect(id.sceneName).toBe('Game');
    const t = FakeWS.sent.find((m) => m.d && m.d.requestType === 'SetSceneItemTransform').d.requestData.sceneItemTransform;
    expect([t.positionX, t.positionY]).toEqual([96, 2 * (1080 - 96 - 270)]);
    obs.stop();
  });

  it('skips scenes without a cam frame and does nothing without a source name', async () => {
    const { obs } = await connected({}, { port: 4455, source: '' });
    expect((await obs.applyScene('starting')).skipped).toBe(true);
    expect((await obs.applyScene('game')).skipped).toBe(true);
    obs.stop();
  });

  it('reports an OBS error (e.g. unknown source) without throwing', async () => {
    const { obs } = await connected({}, { port: 4455, source: 'Cam' });
    FakeWS.failRequest = 'GetSceneItemId';
    const r = await obs.applyScene('game');
    expect(r).toMatchObject({ ok: false, error: 'No scene items were found' });
    obs.stop();
  });

  it('refuses settings from another origin, a LAN client and a non-JSON body', () => {
    const obs = createObs({ root, secrets: mkSecrets(), getState: () => ({}), getScenes: () => scenes, collectBody: (r, cb) => cb(null, {}), log: quiet, WebSocket: FakeWS });
    const call = (req) => { let s = 0; obs.route(req, { writeHead: (x) => { s = x; }, end: () => {} }, URL_OBS); return s; };
    expect(call({ ...localReq, headers: { ...localReq.headers, origin: 'http://evil.example' } })).toBe(403);
    expect(call({ ...localReq, socket: { remoteAddress: '192.168.1.5' } })).toBe(403);
    expect(call({ ...localReq, headers: { host: 'localhost:4000', 'content-type': 'text/plain' } })).toBe(415);
  });
});

describe('testObsConnection', () => {
  const run = (over = {}) => testObsConnection({ host: '127.0.0.1', port: 4455, password: '', source: 'Cam', ...over }, { WebSocket: FakeWS, log: quiet });
  it('fails when OBS authentication is off, even with a typed password', async () => {
    FakeWS.password = null;
    expect(await run({ password: 'whatever' })).toEqual({ ok: false, error: 'OBS authentication is off', cameraFound: null });
  });
  it('connects and finds the camera source', async () => {
    FakeWS.password = 'secret';
    expect(await run({ password: 'secret' })).toEqual({ ok: true, cameraFound: true });
  });
  it('reports a missing source as cameraFound false and an empty one as null', async () => {
    FakeWS.password = 'secret';
    expect(await run({ password: 'secret', source: 'Nope' })).toEqual({ ok: true, cameraFound: false });
    expect(await run({ password: 'secret', source: '' })).toEqual({ ok: true, cameraFound: null });
  });
  it('reports a wrong password', async () => {
    FakeWS.password = 'secret';
    const r = await run({ password: 'nope' });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/wrong OBS WebSocket password/);
    expect(r.cameraFound).toBe(null);
  });
});

describe('testObsConnection requireAuth:false', () => {
  const run = (opts, over = {}) => testObsConnection({ host: '127.0.0.1', port: 4455, password: '', source: 'Cam', ...over }, { WebSocket: FakeWS, log: quiet, ...opts });
  it('counts an OBS without authentication as connected', async () => {
    FakeWS.password = null;
    expect(await run({ requireAuth: false })).toEqual({ ok: true, cameraFound: true });
  });
  it('still fails on "authentication is off" by default and with requireAuth true', async () => {
    FakeWS.password = null;
    expect(await run({})).toEqual({ ok: false, error: 'OBS authentication is off', cameraFound: null });
    expect(await run({ requireAuth: true })).toEqual({ ok: false, error: 'OBS authentication is off', cameraFound: null });
  });
});

describe('createObs check', () => {
  const mk = (secrets = mkSecrets(), WebSocket = FakeWS) => createObs({ root, secrets, getState: () => ({}), getScenes: () => scenes, log: quiet, WebSocket, collectBody: (r, cb) => cb(null, {}) });
  const store = (obj) => { mkdirSync(join(root, 'local'), { recursive: true }); writeFileSync(join(root, 'local', 'obs.json'), JSON.stringify(obj)); };

  it('finds the stored source: cameraFound true, always on this computer even when obs.json names another host', async () => {
    store({ host: '10.0.0.5', port: 4456, source: 'Cam' });
    const secrets = mkSecrets(); secrets.set('obs.password', 'pw');
    FakeWS.password = 'pw';
    expect(await mk(secrets).check()).toEqual({ ok: true, cameraFound: true, host: '127.0.0.1', port: 4456, source: 'Cam' });
    expect(FakeWS.last.url).toBe('ws://127.0.0.1:4456');
  });
  it('reports a source missing from OBS as false and an empty source as null', async () => {
    const secrets = mkSecrets(); secrets.set('obs.password', 'pw');
    FakeWS.password = 'pw';
    store({ port: 4455, source: 'Nope' });
    expect((await mk(secrets).check()).cameraFound).toBe(false);
    store({ port: 4455, source: '' });
    expect((await mk(secrets).check()).cameraFound).toBe(null);
  });
  it('connects to an OBS without authentication', async () => {
    store({ port: 4455, source: 'Cam' });
    FakeWS.password = null;
    expect((await mk().check()).ok).toBe(true);
  });
  it('OBS needs a password but none is stored', async () => {
    store({ port: 4455, source: 'Cam' });
    FakeWS.password = 'pw';
    const r = await mk().check();
    expect(r).toMatchObject({ ok: false, error: 'OBS needs a password', cameraFound: null });
  });
  it('unreachable OBS: ok false and the temporary client is stopped (no retries)', async () => {
    store({ port: 4455, source: 'Cam' });
    const r = await mk(mkSecrets(), DownWS).check();
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/not reachable/);
    await new Promise((res) => setTimeout(res, 50));
    expect(DownWS.count).toBe(1);
  });
  it('never puts the password into the error', async () => {
    store({ port: 4455, source: 'Cam' });
    const secrets = mkSecrets(); secrets.set('obs.password', 'hunter2');
    FakeWS.password = 'hunter2';
    FakeWS.failRequest = 'GetInputList';
    const r = await mk(secrets).check();
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain('hunter2');
    // an error that echoes the password is redacted
    class EchoWS extends FakeWS { send(raw) { const m = JSON.parse(raw); if (m.op === 6) { queueMicrotask(() => this.reply({ op: 7, d: { requestType: m.d.requestType, requestId: m.d.requestId, requestStatus: { result: false, code: 600, comment: 'bad hunter2 here' } } })); return; } super.send(raw); } }
    FakeWS.failRequest = null;
    const r2 = await mk(secrets, EchoWS).check();
    expect(r2.ok).toBe(false);
    expect(r2.error).toMatch(/bad/);
    expect(JSON.stringify(r2)).not.toContain('hunter2');
  });
});

describe('POST /api/obs/test and password rule', () => {
  const URL_TEST = new URL('http://localhost:4000/api/obs/test');
  function call(obs, url, body) {
    return new Promise((resolve) => {
      const o = createObs({ root, secrets: obs.secrets, getState: () => ({}), getScenes: () => scenes, log: quiet, WebSocket: FakeWS, collectBody: (r, cb) => cb(null, body) });
      o.route(localReq, { writeHead: (s) => { o.s = s; }, end: (b) => resolve({ status: o.s, body: JSON.parse(b), obs: o }) }, url);
    });
  }
  it('uses the typed password, else the stored one', async () => {
    const secrets = mkSecrets();
    secrets.set('obs.password', 'stored');
    FakeWS.password = 'stored';
    let r = await call({ secrets }, URL_TEST, { port: 4455, source: 'Cam', password: '' });
    expect(r).toMatchObject({ status: 200, body: { ok: true, cameraFound: true } });
    FakeWS.password = 'typed';
    r = await call({ secrets }, URL_TEST, { port: 4455, source: 'Cam', password: 'typed' });
    expect(r.body.ok).toBe(true);
  });
  it('answers 400 without any password', async () => {
    const r = await call({ secrets: mkSecrets() }, URL_TEST, { port: 4455, source: 'Cam' });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: 'password required' });
  });
  it('persists nothing, leaves the config alone and never leaks the password', async () => {
    const secrets = mkSecrets();
    secrets.set('obs.password', 'stored');
    const set = [];
    const spy = { ...secrets, get: secrets.get, status: secrets.status, set: (...a) => { set.push(a); } };
    FakeWS.password = 'right';
    const r = await call({ secrets: spy }, URL_TEST, { port: 1234, source: 'X', password: 'wrongpw' });
    expect(r.body.ok).toBe(false);
    expect(JSON.stringify(r.body)).not.toContain('wrongpw');
    expect(set).toEqual([]);
    expect(existsSync(join(root, 'local', 'obs.json'))).toBe(false);
    expect(r.obs.status().config).toMatchObject({ host: '127.0.0.1', port: 4455, source: '' });
  });
  it('POST /api/obs without typed or stored password is 400', async () => {
    const r = await call({ secrets: mkSecrets() }, URL_OBS, { port: 1, source: 'Cam' });
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: 'password required' });
    expect(existsSync(join(root, 'local', 'obs.json'))).toBe(false);
  });
});
