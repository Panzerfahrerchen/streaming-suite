import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';

import { createStore } from './twitch/store.js';
import { createFakeBackend } from './secrets/backends/fake.js';

const SECRET = 'FAKESECRET_abc123';
const ACCESS = 'FAKEACCESS_xyz';
const REFRESH = 'FAKEREFRESH_qrs';

let dir, api, seen, calls, sockets, tokenFails, validateScopes, patchFails;
const CID = 'test-client-id';

const res = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); };

async function fakeFetch(url, init = {}) {
  calls.push({ url, init });
  if (url.endsWith('/oauth2/validate')) return res(200, { user_id: '42', login: 'Examplechannel', scopes: validateScopes });
  if (url.endsWith('/oauth2/token') && tokenFails) return res(400, { message: 'bad code' });
  if (url.endsWith('/oauth2/token')) return res(200, { access_token: ACCESS, refresh_token: REFRESH });
  if (url.includes('/helix/eventsub/subscriptions')) return res(202, { data: [] });
  if (url.includes('/helix/games/top')) return res(200, { data: [{ id: '7', name: 'Just Chatting', box_art_url: 'x' }] });
  if (url.includes('/helix/search/categories')) return res(200, { data: [{ id: '1', name: 'Hades', box_art_url: 'x' }] });
  if (url.includes('/helix/channels') && init.method === 'PATCH') return patchFails ? res(401) : res(204);
  if (url.includes('/helix/channels')) return res(200, { data: [{ game_name: 'Elden Ring', title: 'Elden Ring Blind' }] });
  return res(200, {});
}
class FakeWS {
  constructor(url) { this.url = url; sockets.push(this); }
  close() { this.closed = true; }
  recv(obj) { this.onmessage({ data: JSON.stringify(obj) }); }
}

// secretsBackend injects an in-memory fake backend: these tests never touch a real keystore
// api.js keeps module-level state (state.json cache, Twitch/OBS singletons), so every test gets a fresh copy.
async function freshApi(path) {
  vi.resetModules();
  return import(path);
}

async function load(backend = createFakeBackend()) {
  process.env.STREAM_TOOL_ROOT = dir;
  const a = (await freshApi('./api.js'));
  a.getTwitch({ fetch: fakeFetch, WebSocket: FakeWS, log: () => {}, secretsBackend: backend });
  return a;
}
// default: the panel's own same-origin JSON fetch from the local machine
function call(method, url, body, { headers, remote = '127.0.0.1', raw } = {}) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.url = url;
    req.method = method;
    req.headers = headers || (method === 'POST'
      ? { host: 'localhost:4000', origin: 'http://localhost:4000', 'content-type': 'application/json' }
      : { host: 'localhost:4000' });
    req.socket = { remoteAddress: remote };
    const out = { status: 0, headers: {} };
    const res = {
      writeHead(s, h) { out.status = s; out.headers = h || {}; },
      end: (b) => { out.raw = b || ''; out.body = b ? JSON.parse(b) : null; resolve(out); }
    };
    expect(api.route(req, res)).toBe(true);
    if (raw !== undefined) req.emit('data', raw);
    else if (body !== undefined) req.emit('data', JSON.stringify(body));
    req.emit('end');
  });
}
// redirects send no body
function redirect(url, { remote = '127.0.0.1', host = 'localhost:4000' } = {}) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.url = url;
    req.method = 'GET';
    req.headers = { host };
    req.socket = { remoteAddress: remote };
    let status, headers;
    const res = { writeHead(s, h) { status = s; headers = h || {}; }, end: () => resolve({ status, location: headers.Location }) };
    expect(api.route(req, res)).toBe(true);
    req.emit('end');
  });
}
function listen() {
  const out = [];
  api.sseClients.add({ write: (s) => out.push(s) });
  return out;
}
const events = () => seen.map((s) => JSON.parse(s.replace(/^data: /, '').trim()));
const saveTokens = () => createStore({ root: dir, secrets: api.getSecrets() }).save({ clientId: CID, clientSecret: SECRET, accessToken: ACCESS, refreshToken: REFRESH, userId: '42', login: 'examplechannel', scopes: [] });

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'api-twitch-'));
  mkdirSync(join(dir, 'config'), { recursive: true });
  writeFileSync(join(dir, 'config', 'scenes.json'), '{}');
  mkdirSync(join(dir, 'local'), { recursive: true }); writeFileSync(join(dir, 'local', 'state.json'), '{}');
  calls = []; sockets = []; tokenFails = false; patchFails = false; validateScopes = ['bits:read'];
  api = await load();
  seen = listen();
});
afterEach(() => {
  api.getTwitch().stop();
  rmSync(dir, { recursive: true, force: true });
});

describe('twitch API', () => {
  it('GET /api/twitch on an empty root: setup, no secret, config + defaults', async () => {
    const r = await call('GET', '/api/twitch');
    expect(r.status).toBe(200);
    expect(r.body.status.state).toBe('setup');
    expect(r.body.hasSecret).toBe(false);
    expect(r.body.eventsub.state).toBe('off');
    expect(r.body.config).toEqual({
      clientId: '',
      redirectUri: 'http://localhost:4000/auth/twitch/callback',
      scopes: ['moderator:read:followers', 'bits:read', 'user:read:chat', 'user:write:chat', 'channel:manage:broadcast']
    });
    expect(r.body.defaults.alerts.follow).toMatchObject({ enabled: true, label: 'Neuer Follower' });
    expect(r.body.defaults.commands.map((c) => c.trigger)).toEqual(['!discord', '!socials', '!lurk']);
    expect(r.raw).not.toMatch(/clientSecret|accessToken|refreshToken/);
  });

  it('POST secret: hasSecret true, secret never echoed, stored encrypted, files are 0600', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    const p = await call('POST', '/api/twitch/secret', { secret: SECRET });
    expect(p.body).toEqual({ ok: true });
    const r = await call('GET', '/api/twitch');
    expect(r.body.hasSecret).toBe(true);
    expect(r.body.status.state).toBe('disconnected');
    expect(r.raw).not.toContain(SECRET);
    expect(p.raw).not.toContain(SECRET);
    expect(statSync(join(dir, 'local', 'twitch.json')).mode & 0o777).toBe(0o600);
    expect(statSync(join(dir, 'local', 'secrets.json')).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(dir, 'local', 'twitch.json'), 'utf8')).not.toContain(SECRET);
    expect(readFileSync(join(dir, 'local', 'secrets.json'), 'utf8')).not.toContain(SECRET);
    expect(events().some((e) => e.event === 'twitch.status' && e.scene === '__global__')).toBe(true);
  });

  it('rejects an empty or non-string secret', async () => {
    expect((await call('POST', '/api/twitch/secret', { secret: '' })).status).toBe(400);
    expect((await call('POST', '/api/twitch/secret', { secret: 5 })).status).toBe(400);
    expect((await call('GET', '/api/twitch')).body.hasSecret).toBe(false);
  });

  it('POST client-id saves the user Client ID and an empty string clears it', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: 'otherid' });
    expect((await call('GET', '/api/twitch')).body.config.clientId).toBe('otherid');
    await call('POST', '/api/twitch/client-id', { clientId: '' });
    expect((await call('GET', '/api/twitch')).body.config.clientId).toBe('');
  });

  it('with an unavailable keystore: state keystore and saving the secret is a 503', async () => {
    api.getTwitch().stop();
    api = await load(createFakeBackend({ deny: true }));
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    const r = await call('GET', '/api/twitch');
    expect(r.body.status.state).toBe('keystore');
    const p = await call('POST', '/api/twitch/secret', { secret: SECRET });
    expect(p.status).toBe(503);
    expect(p.body).toEqual({ error: 'keystore unavailable' });
    expect(p.raw).not.toContain(SECRET);
    expect(r.body.secrets).toEqual({ state: 'unavailable', backend: 'fake' });
    // the Client ID is plain config: it still saves
    expect((await call('POST', '/api/twitch/client-id', { clientId: 'other' })).status).toBe(200);
  });

  it('GET reports the secrets status (state and backend only) and flags an insecure store', async () => {
    const r = await call('GET', '/api/twitch');
    expect(r.body.secrets).toEqual({ state: 'ready', backend: 'fake' });
    api.getTwitch().stop();
    const insecure = createFakeBackend();
    insecure.insecure = true;
    api = await load(insecure);
    expect((await call('GET', '/api/twitch')).body.secrets.state).toBe('insecure');
  });

  it('the fake-backend env hook only works under vitest', () => {
    expect(api.fakeBackendAllowed({ VITEST: 'true', STREAM_TOOL_SECRETS_BACKEND: 'fake' })).toBe(true);
    expect(api.fakeBackendAllowed({ STREAM_TOOL_SECRETS_BACKEND: 'fake' })).toBe(false);
    expect(api.fakeBackendAllowed({ VITEST: 'true' })).toBe(false);
  });

  it('runMigration moves legacy plaintext into the secrets store once, without network under tests', async () => {
    mkdirSync(join(dir, 'local'), { recursive: true });
    writeFileSync(join(dir, 'local', 'twitch.json'), JSON.stringify({ clientId: CID, clientSecret: SECRET, login: 'x' }));
    writeFileSync(join(dir, 'local', 'obs.json'), JSON.stringify({ host: '127.0.0.1', password: 'OBSPW' }));
    const logs = [];
    const r = await api.runMigration({ log: (m) => logs.push(m) });
    expect(r.migrated.sort()).toEqual(['obs.password', 'twitch.clientSecret']);
    expect(api.getSecrets().get('twitch.clientSecret')).toBe(SECRET);
    expect(readFileSync(join(dir, 'local', 'twitch.json'), 'utf8')).not.toContain(SECRET);
    expect(readFileSync(join(dir, 'local', 'obs.json'), 'utf8')).not.toContain('OBSPW');
    expect(logs.join('\n')).not.toContain(SECRET);
    expect(await api.runMigration()).toBe(r);
    expect(calls.length).toBe(0);
  });

  it('shares the secrets store with OBS', async () => {
    api.getSecrets().set('obs.password', 'OBSPW');
    const r = await call('GET', '/api/obs');
    expect(r.status).toBe(200);
    expect(r.body.hasPassword).toBe(true);
    expect(r.raw).not.toContain('OBSPW');
  });

  it('/auth/twitch/start redirects to the Twitch authorize URL', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    const r = await redirect('/auth/twitch/start');
    expect(r.status).toBe(302);
    const redirectUri = encodeURIComponent('http://localhost:4000/auth/twitch/callback');
    const scope = encodeURIComponent('moderator:read:followers bits:read user:read:chat user:write:chat channel:manage:broadcast').replace(/%20/g, '+');
    expect(r.location).toMatch(new RegExp('^https://id\\.twitch\\.tv/oauth2/authorize\\?response_type=code&client_id=' + CID
      + '&redirect_uri=' + redirectUri.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      + '&scope=' + scope.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '&state=[0-9a-f]{32}$'));
    expect(new URL(r.location).searchParams.get('scope')).toBe('moderator:read:followers bits:read user:read:chat user:write:chat channel:manage:broadcast');
  });

  it('/auth/twitch/start without a saved Client ID or secret goes back to the panel, not to Twitch', async () => {
    const none = await redirect('/auth/twitch/start');
    expect(none).toEqual({ status: 302, location: '/control/setup/?result=error#twitch' });
    expect((await redirect('/auth/twitch/start?from=wizard')).location).toBe('/control/wizard/twitch/?result=error');
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    expect((await redirect('/auth/twitch/start')).location).toBe('/control/setup/?result=error#twitch');
    expect((await redirect('/auth/twitch/start?from=wizard')).location).toBe('/control/wizard/twitch/?result=error');
  });
  it('/auth/twitch/start with a Client ID but no secret goes back to the panel', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    expect((await redirect('/auth/twitch/start')).location).toBe('/control/setup/?result=error#twitch');
  });
  it('a refused start registers no state', async () => {
    await redirect('/auth/twitch/start?from=wizard');
    expect((await redirect('/auth/twitch/callback?code=x&state=whatever')).location).toBe('/control/setup/?result=error#twitch');
  });
  it('/auth/twitch/start with Client ID and secret still redirects to Twitch', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    expect((await redirect('/auth/twitch/start')).location).toMatch(/^https:\/\/id\.twitch\.tv\/oauth2\/authorize\?/);
  });

  it('callback with a bad state redirects with result=error, denied with result=denied', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    expect(await redirect('/auth/twitch/callback?code=x&state=nope')).toEqual({ status: 302, location: '/control/setup/?result=error#twitch' });
    const { searchParams } = new URL((await redirect('/auth/twitch/start')).location);
    expect(await redirect('/auth/twitch/callback?error=access_denied&state=' + searchParams.get('state')))
      .toEqual({ status: 302, location: '/control/setup/?result=denied#twitch' });
  });

  it('callback after start?from=wizard returns to the wizard, once', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    const { searchParams } = new URL((await redirect('/auth/twitch/start?from=wizard')).location);
    const state = searchParams.get('state');
    expect(await redirect('/auth/twitch/callback?error=access_denied&state=' + state))
      .toEqual({ status: 302, location: '/control/wizard/twitch/?result=denied' });
    expect((await redirect('/auth/twitch/callback?code=x&state=' + state)).location).toBe('/control/setup/?result=error#twitch');
  });
  it('wizard origin needs the exact value from=wizard', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    for (const q of ['from=wizard2', 'from=Wizard', 'from=']) {
      const { searchParams } = new URL((await redirect('/auth/twitch/start?' + q)).location);
      expect((await redirect('/auth/twitch/callback?error=access_denied&state=' + searchParams.get('state'))).location)
        .toBe('/control/setup/?result=denied#twitch');
    }
  });
  it('a wizard error callback redirects to the wizard with result=error', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    const { searchParams } = new URL((await redirect('/auth/twitch/start?from=wizard')).location);
    tokenFails = true;
    expect(await redirect('/auth/twitch/callback?code=x&state=' + searchParams.get('state')))
      .toEqual({ status: 302, location: '/control/wizard/twitch/?result=error' });
  });
  it('start?from=wizard&fix=1 returns to the fix URL for ok, denied and error', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    const start = async () => new URL((await redirect('/auth/twitch/start?from=wizard&fix=1')).location).searchParams.get('state');
    expect((await redirect('/auth/twitch/callback?error=access_denied&state=' + await start())).location).toBe('/control/wizard/twitch/?fix=1&result=denied');
    expect((await redirect('/auth/twitch/callback?code=CODE1&state=' + await start())).location).toBe('/control/wizard/twitch/?fix=1&result=ok');
    tokenFails = true;
    expect((await redirect('/auth/twitch/callback?code=x&state=' + await start())).location).toBe('/control/wizard/twitch/?fix=1&result=error');
  });
  it('fix=1 needs from=wizard and an exact value', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    const back = async (q) => {
      const { searchParams } = new URL((await redirect('/auth/twitch/start?' + q)).location);
      return (await redirect('/auth/twitch/callback?error=access_denied&state=' + searchParams.get('state'))).location;
    };
    expect(await back('from=wizard&fix=2')).toBe('/control/wizard/twitch/?result=denied');
    expect(await back('from=wizard&fix=')).toBe('/control/wizard/twitch/?result=denied');
    expect(await back('from=wizard')).toBe('/control/wizard/twitch/?result=denied');
    expect(await back('fix=1')).toBe('/control/setup/?result=denied#twitch');
  });
  it('an origin older than the TTL is gone, a newer one still works', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const stale = new URL((await redirect('/auth/twitch/start?from=wizard&fix=1')).location).searchParams.get('state');
      vi.advanceTimersByTime(10 * 60 * 1000 + 1000);
      const fresh = new URL((await redirect('/auth/twitch/start?from=wizard&fix=1')).location).searchParams.get('state');
      expect((await redirect('/auth/twitch/callback?error=access_denied&state=' + stale)).location).toBe('/control/setup/?result=denied#twitch');
      expect((await redirect('/auth/twitch/callback?error=access_denied&state=' + fresh)).location).toBe('/control/wizard/twitch/?fix=1&result=denied');
    } finally { vi.useRealTimers(); }
  });
  it('a refused fix start returns to the fix URL', async () => {
    expect((await redirect('/auth/twitch/start?from=wizard&fix=1')).location).toBe('/control/wizard/twitch/?fix=1&result=error');
  });
  it('an unknown state falls back to the Einrichtung error redirect even after a wizard start', async () => {
    await redirect('/auth/twitch/start?from=wizard');
    expect((await redirect('/auth/twitch/callback?code=x&state=nope')).location).toBe('/control/setup/?result=error#twitch');
  });

  it('good callback stores tokens, redirects ok and starts EventSub', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    const { searchParams } = new URL((await redirect('/auth/twitch/start')).location);
    const r = await redirect('/auth/twitch/callback?code=CODE1&state=' + searchParams.get('state'));
    expect(r.location).toBe('/control/setup/?result=ok#twitch');
    expect(calls.some((c) => c.url.endsWith('/oauth2/token'))).toBe(true);
    expect(sockets).toHaveLength(1);
    expect((await call('GET', '/api/twitch')).body.status.state).toBe('connected');
  });

  describe('chat channel while logged in', () => {
    const login = async () => {
      await call('POST', '/api/twitch/client-id', { clientId: CID });
      await call('POST', '/api/twitch/secret', { secret: SECRET });
      const { searchParams } = new URL((await redirect('/auth/twitch/start')).location);
      await redirect('/auth/twitch/callback?code=CODE1&state=' + searchParams.get('state'));
    };
    const savedChat = () => JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).__global__.chat;

    it('stays free while not logged in', () => {
      api.setState('__global__', 'chat', { channel: 'someoneelse', maxMessages: 10 });
      expect(savedChat().channel).toBe('someoneelse');
    });
    it('a login overwrites a different saved channel with the login name and keeps the other chat settings', async () => {
      api.setState('__global__', 'chat', { channel: 'someoneelse', maxMessages: 10 });
      await login();
      expect(savedChat()).toMatchObject({ channel: 'examplechannel', maxMessages: 10 });
    });
    it('while logged in, a panel write cannot change the channel (the other settings still save)', async () => {
      await login();
      api.setState('__global__', 'chat', { channel: 'other', maxMessages: 5 });
      expect(savedChat()).toMatchObject({ channel: 'examplechannel', maxMessages: 5 });
      api.setState('__global__', 'chat.channel', 'other');
      expect(savedChat().channel).toBe('examplechannel');
    });
  });

  it('test alert writes the alert slice into state.json and emits SSE with a keyPath', async () => {
    const r = await call('POST', '/api/twitch/test/alert', { kind: 'follow' });
    expect(r.body).toEqual({ ok: true });
    const disk = JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8'));
    expect(disk.alert.alert.update).toEqual({
      visible: true, headline: 'TestViewer', subtext: 'Neuer Follower', extra: '', note: 'danke!',
      sound: '', volume: 0.8, ttlMs: 6000, id: 1, at: expect.any(Number)
    });
    const ev = events().find((e) => e.scene === 'alert');
    expect(ev).toMatchObject({ event: 'alert.update', keyPath: 'alert.update' });
    expect(ev.value.headline).toBe('TestViewer');
  });

  it('GET /api/twitch/sounds lists audio basenames only, [] when the dir is missing', async () => {
    expect((await call('GET', '/api/twitch/sounds')).body).toEqual([]);
    const d = join(dir, 'public', 'brand', 'sounds');
    mkdirSync(d, { recursive: true });
    for (const f of ['b.wav', 'a.mp3', 'c.OGG', 'd.m4a', 'notes.txt', '.gitkeep']) writeFileSync(join(d, f), 'x');
    expect((await call('GET', '/api/twitch/sounds')).body).toEqual(['a.mp3', 'b.wav', 'c.OGG', 'd.m4a']);
  });

  it('test alert: unknown kind is a 400', async () => {
    const r = await call('POST', '/api/twitch/test/alert', { kind: 'nope' });
    expect(r.status).toBe(400);
    expect(r.body.error).toBeTruthy();
  });

  it('end-to-end: stored tokens -> validate -> EventSub -> follow notification -> alert slice', async () => {
    saveTokens();
    api.getTwitch().start();
    await flush();
    expect(calls.some((c) => c.url.endsWith('/oauth2/validate'))).toBe(true);
    expect(sockets).toHaveLength(1);
    sockets[0].recv({ metadata: { message_id: 'm1', message_type: 'session_welcome' }, payload: { session: { id: 'S1', keepalive_timeout_seconds: 30 } } });
    await flush();
    expect(calls.filter((c) => c.url.includes('/eventsub/subscriptions'))).toHaveLength(5);
    expect((await call('GET', '/api/twitch')).body.eventsub.state).toBe('connected');
    sockets[0].recv({ metadata: { message_id: 'm2', message_type: 'notification' },
      payload: { subscription: { type: 'channel.follow' }, event: { user_name: 'RealFollower' } } });
    const disk = JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8'));
    expect(disk.alert.alert.update).toMatchObject({ visible: true, headline: 'RealFollower', subtext: 'Neuer Follower', ttlMs: 6000 });
    expect(events().filter((e) => e.event === 'twitch.status').length).toBeGreaterThan(0);
  });

  it('EventSub revocation marks the connection expired and stops EventSub', async () => {
    saveTokens();
    api.getTwitch().start();
    await flush();
    sockets[0].recv({ metadata: { message_id: 'r1', message_type: 'revocation' }, payload: { subscription: { status: 'authorization_revoked' } } });
    const s = (await call('GET', '/api/twitch')).body;
    expect(s.status.state).toBe('expired');
    expect(s.eventsub.state).toBe('off');
  });

  it('disconnect revokes, clears tokens and stops EventSub', async () => {
    saveTokens();
    api.getTwitch().start();
    await flush();
    expect((await call('POST', '/api/twitch/disconnect')).body).toEqual({ ok: true });
    const s = (await call('GET', '/api/twitch')).body;
    expect(s.status.state).toBe('disconnected');
    expect(s.eventsub.state).toBe('off');
    expect(calls.some((c) => c.url.endsWith('/oauth2/revoke'))).toBe(true);
  });

  it('chat commands reply via Helix chat messages as the owner', async () => {
    saveTokens();
    api.getTwitch().onChatMessage({ user: 'viewer', displayName: 'Viewer', text: '!lurk' }, 'examplechannel');
    await flush();
    const send = calls.find((c) => c.url === 'https://api.twitch.tv/helix/chat/messages');
    expect(send.init.method).toBe('POST');
    expect(JSON.parse(send.init.body)).toEqual({ broadcaster_id: '42', sender_id: '42', message: 'Danke fürs Mitlaufen lassen, Viewer!' });
    expect(send.init.headers.Authorization).toBe('Bearer ' + ACCESS);
  });

  it('the owner can trigger commands in their own channel', async () => {
    saveTokens();
    api.getTwitch().onChatMessage({ user: 'ExampleChannel', displayName: 'ExampleChannel', text: '!discord' }, '#examplechannel');
    await flush();
    expect(calls.filter((c) => c.url === 'https://api.twitch.tv/helix/chat/messages')).toHaveLength(1);
  });

  it('chat commands stay silent while not connected', async () => {
    api.getTwitch().onChatMessage({ user: 'viewer', text: '!lurk' }, 'examplechannel');
    await flush();
    expect(calls).toHaveLength(0);
  });

  it('the chat client hands raw messages to the command runner', async () => {
    saveTokens();
    api.getChat().setChannel('examplechannel'); // the reader's own channel is what the line came from
    api.getChat().onRaw({ user: 'viewer', displayName: 'Viewer', text: '!socials' });
    await flush();
    expect(calls.some((c) => c.url === 'https://api.twitch.tv/helix/chat/messages')).toBe(true);
  });

  it('never leaks the secret or tokens into state.json or SSE', async () => {
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    saveTokens();
    api.getTwitch().start();
    await flush();
    sockets[0].recv({ metadata: { message_id: 'm1', message_type: 'session_welcome' }, payload: { session: { id: 'S1' } } });
    await flush();
    await call('POST', '/api/twitch/test/alert', { kind: 'raid' });
    await call('GET', '/api/twitch');
    await call('POST', '/api/twitch/disconnect');
    const all = readFileSync(join(dir, 'local', 'state.json'), 'utf8') + seen.join('\n');
    for (const t of [SECRET, ACCESS, REFRESH]) expect(all).not.toContain(t);
    expect(seen.length).toBeGreaterThan(0);
  });

  it('does not touch the network just by being loaded or routed', async () => {
    await call('GET', '/api/twitch');
    expect(calls).toHaveLength(0);
    expect(sockets).toHaveLength(0);
  });
});

describe('twitch API: cross-site and LAN guard', () => {
  const evil = { host: 'localhost:4000', origin: 'http://evil.example', 'content-type': 'application/json' };
  const lan = { host: '192.168.1.10:4000', origin: 'http://192.168.1.10:4000', 'content-type': 'application/json' };

  it('rejects a text/plain POST (simple cross-site form/fetch) with 415 and saves nothing', async () => {
    const r = await call('POST', '/api/twitch/secret', { secret: SECRET }, { headers: { host: 'localhost:4000', 'content-type': 'text/plain' } });
    expect(r.status).toBe(415);
    expect((await call('GET', '/api/twitch')).body.hasSecret).toBe(false);
  });

  it('rejects a POST without a Content-Type', async () => {
    expect((await call('POST', '/api/twitch/disconnect', undefined, { headers: { host: 'localhost:4000' } })).status).toBe(415);
    expect((await call('POST', '/api/twitch/test/alert', { kind: 'follow' }, { headers: { host: 'localhost:4000' } })).status).toBe(415);
  });

  it('accepts application/json with a charset and without an Origin header', async () => {
    const r = await call('POST', '/api/twitch/secret', { secret: SECRET }, { headers: { host: 'localhost:4000', 'content-type': 'application/json; charset=utf-8' } });
    expect(r.status).toBe(200);
  });

  it('rejects a cross-origin POST with 403', async () => {
    for (const url of ['/api/twitch/secret', '/api/twitch/client-id', '/api/twitch/disconnect', '/api/twitch/test/alert']) {
      const r = await call('POST', url, { secret: SECRET, clientId: 'x', kind: 'follow' }, { headers: evil });
      expect(r.status).toBe(403);
    }
    expect((await call('POST', '/api/twitch/secret', { secret: SECRET }, { headers: { ...evil, origin: 'null' } })).status).toBe(403);
    expect((await call('GET', '/api/twitch')).body.hasSecret).toBe(false);
  });

  it('rejects the sensitive routes from a non-loopback address', async () => {
    for (const url of ['/api/twitch/secret', '/api/twitch/client-id', '/api/twitch/disconnect']) {
      const r = await call('POST', url, { secret: SECRET, clientId: 'x' }, { headers: lan, remote: '192.168.1.20' });
      expect(r.status).toBe(403);
    }
    expect((await redirect('/auth/twitch/start', { remote: '192.168.1.20', host: '192.168.1.10:4000' })).status).toBe(403);
    expect((await redirect('/auth/twitch/callback?code=x&state=y', { remote: '192.168.1.20', host: '192.168.1.10:4000' })).status).toBe(403);
    expect((await call('GET', '/api/twitch')).body.hasSecret).toBe(false);
  });

  it('rejects the sensitive routes under a foreign Host name even from loopback (DNS rebinding)', async () => {
    const reb = { host: 'evil.example:4000', origin: 'http://evil.example:4000', 'content-type': 'application/json' };
    expect((await call('POST', '/api/twitch/secret', { secret: SECRET }, { headers: reb })).status).toBe(403);
    expect((await redirect('/auth/twitch/start', { host: 'evil.example:4000' })).status).toBe(403);
  });

  it('accepts loopback in all its forms', async () => {
    for (const remote of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
      expect((await call('POST', '/api/twitch/client-id', { clientId: 'x' }, { remote })).status).toBe(200);
    }
    expect((await redirect('/auth/twitch/start', { remote: '::1', host: '127.0.0.1:4000' })).status).toBe(302);
  });

  it('GET /api/twitch and the test alert still work from a same-origin LAN host', async () => {
    expect((await call('GET', '/api/twitch', undefined, { headers: { host: '192.168.1.10:4000' }, remote: '192.168.1.20' })).status).toBe(200);
    const r = await call('POST', '/api/twitch/test/alert', { kind: 'follow' }, { headers: lan, remote: '192.168.1.20' });
    expect(r.status).toBe(200);
  });

  it('a synchronous throw in a handler is a 500 without details, not "invalid JSON"', async () => {
    rmSync(join(dir, 'local'), { recursive: true }); // local/ held state.json; a plain file in its place makes the secret write throw
    writeFileSync(join(dir, 'local'), 'not a dir');
    const r = await call('POST', '/api/twitch/secret', { secret: SECRET });
    expect(r.status).toBe(500);
    expect(r.body).toEqual({ error: 'internal' });
  });

  it('a malformed body is still a 400', async () => {
    const r = await call('POST', '/api/twitch/secret', undefined, { raw: '{nope' });
    expect(r.status).toBe(400);
  });
});

describe('twitch API: lifecycle fixes', () => {
  const welcome = (ws, id) => ws.recv({ metadata: { message_id: 'w' + id, message_type: 'session_welcome' }, payload: { session: { id: 'S' + id, keepalive_timeout_seconds: 30 } } });

  it('restarts EventSub when the login recovers from expired', async () => {
    saveTokens();
    api.getTwitch().start();
    await flush();
    sockets[0].recv({ metadata: { message_id: 'r1', message_type: 'revocation' }, payload: { subscription: { status: 'authorization_revoked' } } });
    expect((await call('GET', '/api/twitch')).body.eventsub.state).toBe('off');
    expect(await api.getTwitch()._tokens.refresh()).toBe(true);
    await flush();
    const s = (await call('GET', '/api/twitch')).body;
    expect(s.status.state).toBe('connected');
    expect(sockets).toHaveLength(2);
    expect(s.eventsub.state).not.toBe('off');
  });

  it('a new login restarts EventSub so old subscriptions go away', async () => {
    saveTokens();
    api.getTwitch().start();
    await flush();
    welcome(sockets[0], 1);
    await flush();
    const { searchParams } = new URL((await redirect('/auth/twitch/start')).location);
    expect((await redirect('/auth/twitch/callback?code=C&state=' + searchParams.get('state'))).location).toBe('/control/setup/?result=ok#twitch');
    expect(sockets[0].closed).toBe(true);
    expect(sockets.at(-1).closed).toBeFalsy();
    expect(sockets.length).toBeGreaterThanOrEqual(2);
  });

  it('commands only answer when the chat reader reads the owner\'s channel', async () => {
    saveTokens();
    api.getTwitch().onChatMessage({ user: 'viewer', displayName: 'Viewer', text: '!lurk' }, 'someoneelse');
    api.getTwitch().onChatMessage({ user: 'viewer', displayName: 'Viewer', text: '!lurk' });
    await flush();
    expect(calls.some((c) => c.url === 'https://api.twitch.tv/helix/chat/messages')).toBe(false);
    api.getTwitch().onChatMessage({ user: 'viewer', displayName: 'Viewer', text: '!lurk' }, 'ExampleChannel');
    await flush();
    expect(calls.some((c) => c.url === 'https://api.twitch.tv/helix/chat/messages')).toBe(true);
  });

  it('the chat client passes the message channel to the command runner', async () => {
    saveTokens();
    api.getChat().onRaw({ user: 'viewer', displayName: 'Viewer', text: '!socials' }, 'otherchannel');
    await flush();
    expect(calls.some((c) => c.url === 'https://api.twitch.tv/helix/chat/messages')).toBe(false);
  });

  it('hides the alert slice in state.json when its slot ends, then shows the next one', async () => {
    api.getTwitch().stop();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      api = await load();
      seen = listen();
      await call('POST', '/api/twitch/test/alert', { kind: 'follow' });
      await call('POST', '/api/twitch/test/alert', { kind: 'raid' });
      const slice = () => JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).alert.alert.update;
      expect(slice()).toMatchObject({ visible: true, id: 1, headline: 'TestViewer' });
      vi.advanceTimersByTime(6000 + 450 + 800);
      expect(slice()).toMatchObject({ visible: true, id: 2, subtext: 'Raid' });
      const hide = events().find((e) => e.scene === 'alert' && e.value.visible === false);
      expect(hide.value).toMatchObject({ id: 1, headline: 'TestViewer' });
      vi.advanceTimersByTime(6000 + 450 + 800);
      expect(slice()).toMatchObject({ visible: false, id: 2 });
    } finally { vi.useRealTimers(); }
  });
});

describe('twitch check()', () => {
  const fetched = () => calls.filter((c) => c.url.includes('twitch.tv'));

  it('without credentials: setup, no network call', async () => {
    const r = await api.getTwitch().check();
    expect(r).toEqual({ ok: false, state: 'setup', login: null, network: 'ok' });
    expect(fetched()).toHaveLength(0);
  });
  it('with credentials but no login: disconnected, no network call', async () => {
    await call('POST', '/api/twitch/client-id', { clientId: CID });
    await call('POST', '/api/twitch/secret', { secret: SECRET });
    const r = await api.getTwitch().check();
    expect(r).toMatchObject({ ok: false, state: 'disconnected', login: null });
    expect(fetched()).toHaveLength(0);
  });
  it('a valid token: ok with the login', async () => {
    saveTokens();
    const r = await api.getTwitch().check();
    expect(r).toEqual({ ok: true, state: 'connected', login: 'Examplechannel', network: 'ok' });
    expect(calls.some((c) => c.url.endsWith('/oauth2/validate'))).toBe(true);
  });
  it('validate 401 and the refresh rejected: expired', async () => {
    saveTokens();
    const t = api.getTwitch();
    t._tokens._fetch = async (url) => (url.endsWith('/oauth2/validate') ? res(401, {}) : res(400, {}));
    const r = await t.check();
    expect(r).toMatchObject({ ok: false, state: 'expired', network: 'ok' });
  });
  it('a network error: not ok, network failing', async () => {
    saveTokens();
    const t = api.getTwitch();
    t._tokens._fetch = async () => { throw new Error('ECONNREFUSED'); };
    const r = await t.check();
    expect(r).toMatchObject({ ok: false, state: 'connected', network: 'failing' });
  });
});

describe('twitch API: category', () => {
  const welcome = { metadata: { message_id: 'm1', message_type: 'session_welcome' }, payload: { session: { id: 'S1', keepalive_timeout_seconds: 30 } } };
  const kicker = () => JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).game?.text?.kicker;
  async function connect(scopes) {
    validateScopes = scopes;
    saveTokens();
    api.getTwitch().start();
    await flush();
    sockets[0].recv(welcome);
    await flush();
  }

  it('answers 409 while Twitch is not connected', async () => {
    expect((await call('GET', '/api/twitch/categories?q=he')).status).toBe(409);
    expect((await call('POST', '/api/twitch/category', { id: '1', name: 'Hades' })).status).toBe(409);
  });

  it('GET categories returns id and name only', async () => {
    await connect(['channel:manage:broadcast']);
    const r = await call('GET', '/api/twitch/categories?q=hades');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([{ id: '1', name: 'Hades' }]);
  });

  it('GET categories without a query lists the most popular ones', async () => {
    await connect(['channel:manage:broadcast']);
    const r = await call('GET', '/api/twitch/categories?q=');
    expect(r.body).toEqual([{ id: '7', name: 'Just Chatting' }]);
    expect(calls.some((c) => c.url.includes('/helix/search/categories'))).toBe(false);
  });

  it('POST category without the scope is a 409 and never calls Twitch', async () => {
    await connect(['bits:read']);
    const r = await call('POST', '/api/twitch/category', { id: '1', name: 'Hades' });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: 'scope' });
    expect(calls.some((c) => c.init.method === 'PATCH')).toBe(false);
  });

  it('POST category rejects a body without string id and name', async () => {
    await connect(['channel:manage:broadcast']);
    expect((await call('POST', '/api/twitch/category', { id: '', name: 'Hades' })).status).toBe(400);
    expect((await call('POST', '/api/twitch/category', { id: '1', name: 5 })).status).toBe(400);
  });

  it('POST category rejects a name that is too long', async () => {
    await connect(['channel:manage:broadcast']);
    const r = await call('POST', '/api/twitch/category', { id: '1', name: 'x'.repeat(141) });
    expect(r.status).toBe(400);
    expect(calls.some((c) => c.init.method === 'PATCH')).toBe(false);
  });

  it('every reconnect reads the category again', async () => {
    await connect(['channel:manage:broadcast']);
    const reads = () => calls.filter((c) => c.url.includes('/helix/channels') && !c.init.method).length; // one for the category, one for the title
    expect(reads()).toBe(2);
    sockets[0].onclose({});
    await new Promise((r) => setTimeout(r, 1100));
    sockets[1].recv({ ...welcome, metadata: { ...welcome.metadata, message_id: 'm9' } }); // a replayed message id would be dropped as a duplicate
    await flush();
    expect(reads()).toBe(4);
  });

  it('POST category patches the channel and writes the game scene kicker', async () => {
    await connect(['channel:manage:broadcast']);
    const r = await call('POST', '/api/twitch/category', { id: '1', name: 'Hades' });
    expect(r.status).toBe(200);
    expect(JSON.parse(calls.find((c) => c.init.method === 'PATCH').init.body)).toEqual({ game_id: '1' });
    expect(kicker()).toBe('Hades');
  });

  it('connecting reads the current category once', async () => {
    await connect(['channel:manage:broadcast']);
    expect(calls.filter((c) => c.url.includes('/helix/channels') && !c.init.method)).toHaveLength(2); // the second read is the title's
    expect(kicker()).toBe('Elden Ring');
  });

  it('a channel.update notification writes the kicker and raises no alert', async () => {
    await connect(['channel:manage:broadcast']);
    sockets[0].recv({ metadata: { message_id: 'm2', message_type: 'notification' },
      payload: { subscription: { type: 'channel.update' }, event: { category_name: 'Hades II' } } });
    expect(kicker()).toBe('Hades II');
    expect(JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).alert).toBeUndefined();
  });
});

describe('twitch API: stream title', () => {
  const welcome = { metadata: { message_id: 'm1', message_type: 'session_welcome' }, payload: { session: { id: 'S1', keepalive_timeout_seconds: 30 } } };
  const titles = () => events().filter((e) => e.event === 'twitch.title').map((e) => e.value);
  async function connect(scopes) {
    validateScopes = scopes;
    saveTokens();
    api.getTwitch().start();
    await flush();
    sockets[0].recv(welcome);
    await flush();
  }

  it('answers 409 while Twitch is not connected', async () => {
    expect((await call('GET', '/api/twitch/title')).status).toBe(409);
    expect((await call('POST', '/api/twitch/title', { title: 'x' })).status).toBe(409);
  });

  it('GET returns the channel title', async () => {
    await connect(['channel:manage:broadcast']);
    const r = await call('GET', '/api/twitch/title');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ title: 'Elden Ring Blind' });
  });

  it('POST patches the title and emits one twitch.title event', async () => {
    await connect(['channel:manage:broadcast']);
    seen.length = 0;
    const r = await call('POST', '/api/twitch/title', { title: 'Hades run' });
    expect(r.status).toBe(200);
    expect(JSON.parse(calls.find((c) => c.init.method === 'PATCH').init.body)).toEqual({ title: 'Hades run' });
    expect(titles()).toEqual([{ title: 'Hades run' }]);
  });

  it.each([[''], ['   '], [5], ['x'.repeat(141)]])('POST rejects the title %j', async (title) => {
    await connect(['channel:manage:broadcast']);
    const r = await call('POST', '/api/twitch/title', { title });
    expect(r.status).toBe(400);
    expect(calls.some((c) => c.init.method === 'PATCH')).toBe(false);
  });

  it('POST accepts 140 emoji (counted as characters, not UTF-16 units)', async () => {
    await connect(['channel:manage:broadcast']);
    const r = await call('POST', '/api/twitch/title', { title: '😀'.repeat(140) });
    expect(r.status).toBe(200);
  });

  it('POST without the scope is a 409 and never calls Twitch', async () => {
    await connect(['bits:read']);
    const r = await call('POST', '/api/twitch/title', { title: 'x' });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: 'scope' });
    expect(calls.some((c) => c.init.method === 'PATCH')).toBe(false);
  });

  it('POST answers 502 when Twitch refuses the change', async () => {
    await connect(['channel:manage:broadcast']);
    patchFails = true;
    const r = await call('POST', '/api/twitch/title', { title: 'x' });
    expect(r.status).toBe(502);
    expect(r.body).toEqual({ error: 'twitch' });
  });

  it('connecting emits the current title', async () => {
    await connect(['channel:manage:broadcast']);
    expect(titles()).toEqual([{ title: 'Elden Ring Blind' }]);
  });

  it('a channel.update notification emits the title and still writes the kicker', async () => {
    await connect(['channel:manage:broadcast']);
    seen.length = 0;
    sockets[0].recv({ metadata: { message_id: 'm2', message_type: 'notification' },
      payload: { subscription: { type: 'channel.update' }, event: { category_name: 'Hades II', title: 'Hades II night' } } });
    expect(titles()).toEqual([{ title: 'Hades II night' }]);
    expect(JSON.parse(readFileSync(join(dir, 'local', 'state.json'), 'utf8')).game.text.kicker).toBe('Hades II');
  });
});
