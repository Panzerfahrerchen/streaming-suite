import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createStore } from './store.js';
import { TokenManager } from './tokens.js';
import { createSecrets } from '../secrets/index.js';
import { createFakeBackend } from '../secrets/backends/fake.js';

const res = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

let root, secrets, store, calls, logs, statuses, handler, tm;
const mk = () => new TokenManager({
  store, now: () => 1000,
  fetch: async (url, init = {}) => { calls.push({ url, init }); return handler(url, init, calls); },
  onStatus: s => statuses.push(s), log: (...a) => logs.push(a.join(' ')),
});
const withTokens = () => store.save({ clientId: 'test-client-id', clientSecret: 'SECRETX', accessToken: 'ACC1', refreshToken: 'REF 1/+', userId: '42', login: 'bob', scopes: ['bits:read'] });
const tokenPosts = () => calls.filter(c => c.url.endsWith('/oauth2/token'));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'twtok-'));
  secrets = createSecrets({ root, backend: createFakeBackend(), log: () => {} }); secrets.init();
  store = createStore({ root, secrets }); calls = []; logs = []; statuses = [];
  handler = () => res(200);
  tm = mk();
});
afterEach(() => { tm.stop(); rmSync(root, { recursive: true, force: true }); });

describe('status', () => {
  it('setup without secret', () => expect(tm.getStatus().state).toBe('setup'));
  it('setup without client id even with a secret', () => {
    tm.setSecret('s');
    expect(tm.getStatus().state).toBe('setup');
  });
  it('keystore when the secrets store is unavailable', () => {
    const dead = createSecrets({ root, backend: createFakeBackend({ deny: true }), log: () => {} });
    dead.init();
    const t = new TokenManager({ store: createStore({ root, secrets: dead }), log: () => {} });
    expect(t.getStatus().state).toBe('keystore');
  });
  it('disconnected with secret, client id and no tokens', () => {
    tm.setClientId('test-client-id');
    tm.setSecret('s');
    expect(tm.getStatus().state).toBe('disconnected');
  });
  it('connected with tokens, no secrets in status', () => {
    withTokens();
    const s = tm.getStatus();
    expect(s).toMatchObject({ state: 'connected', login: 'bob', network: 'ok', networkFailingSince: null });
    expect(JSON.stringify(s)).not.toMatch(/ACC1|SECRETX|REF/);
  });
});

describe('login', () => {
  beforeEach(() => { tm.setClientId('test-client-id'); tm.setSecret('SECRETX'); });
  it('authorizeUrl has state and params', () => {
    const { url, state } = tm.authorizeUrl();
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://id.twitch.tv/oauth2/authorize');
    expect(u.searchParams.get('state')).toBe(state);
    expect(u.searchParams.get('response_type')).toBe('code');
    expect(u.searchParams.get('scope')).toContain('bits:read');
  });
  it('wrong state is rejected without token POST', async () => {
    tm.authorizeUrl();
    expect(await tm.handleCallback({ code: 'c', state: 'nope' })).toEqual({ ok: false, reason: 'state' });
    expect(tokenPosts()).toHaveLength(0);
  });
  it('access_denied', async () => {
    const { state } = tm.authorizeUrl();
    expect(await tm.handleCallback({ error: 'access_denied', state })).toEqual({ ok: false, reason: 'denied' });
  });
  it('good callback exchanges, validates, stores', async () => {
    handler = url => url.endsWith('/oauth2/token') ? res(200, { access_token: 'A', refresh_token: 'R', expires_in: 14000 })
      : res(200, { user_id: '7', login: 'zed', scopes: ['bits:read'] });
    const { state } = tm.authorizeUrl();
    expect(await tm.handleCallback({ code: 'CODE', state })).toEqual({ ok: true });
    const b = new URLSearchParams(tokenPosts()[0].init.body);
    expect(Object.fromEntries(b)).toMatchObject({ grant_type: 'authorization_code', client_id: store.getConfig().clientId, client_secret: 'SECRETX', code: 'CODE', redirect_uri: store.getConfig().redirectUri });
    expect(store.load()).toMatchObject({ accessToken: 'A', refreshToken: 'R', userId: '7', login: 'zed', scopes: ['bits:read'] });
    expect(tm.getStatus().state).toBe('connected');
    expect(tm.getUserId()).toBe('7');
    expect(tm.getAccessToken()).toBe('A');
    expect(statuses.at(-1).state).toBe('connected');
  });
  it('state is single-use; exchange failure', async () => {
    handler = () => res(400, { message: 'bad' });
    const { state } = tm.authorizeUrl();
    expect(await tm.handleCallback({ code: 'c', state })).toEqual({ ok: false, reason: 'exchange' });
    expect(await tm.handleCallback({ code: 'c', state })).toEqual({ ok: false, reason: 'state' });
  });
});

describe('refresh', () => {
  beforeEach(withTokens);
  it('api retries once after 401 and persists the new refresh token (URL-encoded body)', async () => {
    let n = 0;
    handler = url => {
      if (url.endsWith('/oauth2/token')) return res(200, { access_token: 'ACC2', refresh_token: 'REF2' });
      return ++n === 1 ? res(401) : res(200, { ok: 1 });
    };
    const r = await tm.api('https://api.twitch.tv/helix/x', { method: 'GET' });
    expect(r.status).toBe(200);
    expect(tokenPosts()).toHaveLength(1);
    const body = tokenPosts()[0].init.body;
    expect(body).toContain('refresh_token=REF+1%2F%2B');
    expect(body).toContain('grant_type=refresh_token');
    expect(store.load()).toMatchObject({ accessToken: 'ACC2', refreshToken: 'REF2' });
    const api = calls.filter(c => c.url.includes('/helix/x'));
    expect(api).toHaveLength(2);
    expect(api[0].init.headers.Authorization).toBe('Bearer ACC1');
    expect(api[1].init.headers.Authorization).toBe('Bearer ACC2');
    expect(api[1].init.headers['Client-Id']).toBe(store.getConfig().clientId);
  });
  it('parallel 401s share one refresh', async () => {
    handler = (url, init) => {
      if (url.endsWith('/oauth2/token')) return new Promise(r => setTimeout(() => r(res(200, { access_token: 'ACC2', refresh_token: 'REF2' })), 10));
      return init.headers.Authorization === 'Bearer ACC1' ? res(401) : res(200);
    };
    const [a, b] = await Promise.all([tm.api('https://api.twitch.tv/a'), tm.api('https://api.twitch.tv/b')]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(tokenPosts()).toHaveLength(1);
  });
  it('400 on refresh -> expired, tokens retained', async () => {
    handler = () => res(400, { message: 'Invalid refresh token' });
    expect(await tm.refresh()).toBe(false);
    expect(tm.getStatus().state).toBe('expired');
    expect(store.load().refreshToken).toBe('REF 1/+');
    expect(statuses.at(-1).state).toBe('expired');
  });
  it('network error on refresh does not expire', async () => {
    handler = () => { throw new Error('ECONNRESET'); };
    expect(await tm.refresh()).toBe(false);
    const s = tm.getStatus();
    expect(s.state).toBe('connected');
    expect(s.network).toBe('failing');
    expect(s.networkFailingSince).toBe(1000);
  });
  it('validate 401 -> refresh -> ok', async () => {
    let v = 0;
    handler = url => url.endsWith('/oauth2/token') ? res(200, { access_token: 'ACC2', refresh_token: 'REF2' })
      : ++v === 1 ? res(401) : res(200, { user_id: '42', login: 'bob', scopes: ['bits:read'] });
    expect(await tm.validate()).toBe(true);
    expect(tokenPosts()).toHaveLength(1);
    expect(logs.join('\n')).toMatch(/\[twitch\] validated login=bob at /);
  });
});

describe('disconnect and logging', () => {
  it('revokes then clears tokens, keeps secret', async () => {
    withTokens();
    await tm.disconnect();
    expect(calls.at(-1).url).toMatch(/\/oauth2\/revoke$/);
    expect(calls.at(-1).init.body).toContain('token=ACC1');
    const s = store.load();
    expect(s.accessToken).toBeUndefined();
    expect(s.clientSecret).toBe('SECRETX');
    expect(tm.getStatus().state).toBe('disconnected');
  });
  it('never logs tokens or secret', async () => {
    withTokens();
    handler = url => url.endsWith('/oauth2/token') ? res(200, { access_token: 'ACC2', refresh_token: 'REF2' })
      : res(200, { user_id: '42', login: 'bob', scopes: [] });
    await tm.refresh(); await tm.validate();
    handler = () => { throw new Error('boom'); };
    await tm.refresh(); await tm.disconnect();
    const all = logs.join('\n');
    expect(logs.length).toBeGreaterThan(0);
    for (const t of ['ACC1', 'ACC2', 'REF2', 'REF 1', 'SECRETX']) expect(all).not.toContain(t);
  });
});

describe('task 8 fixes', () => {
  it('markExpired flips to expired and emits, keeping tokens', () => {
    withTokens();
    tm.markExpired();
    expect(tm.getStatus().state).toBe('expired');
    expect(statuses.at(-1).state).toBe('expired');
    expect(store.load().refreshToken).toBe('REF 1/+');
  });
  it('api never sends Bearer null: without an access token it fails like a 401 when refresh is impossible', async () => {
    tm.setSecret('SECRETX');
    const r = await tm.api('https://api.twitch.tv/helix/x', { method: 'POST' });
    expect(r.ok).toBe(false);
    expect(r.status).toBe(401);
    expect(calls.filter(c => c.url.includes('/helix/'))).toHaveLength(0);
  });
  it('api without an access token refreshes first, then sends the new token', async () => {
    store.save({ clientSecret: 'SECRETX', refreshToken: 'REF', userId: '42', login: 'bob' });
    handler = url => url.endsWith('/oauth2/token') ? res(200, { access_token: 'ACC2', refresh_token: 'REF2' }) : res(200);
    const r = await tm.api('https://api.twitch.tv/helix/x');
    expect(r.status).toBe(200);
    const api = calls.filter(c => c.url.includes('/helix/x'));
    expect(api).toHaveLength(1);
    expect(api[0].init.headers.Authorization).toBe('Bearer ACC2');
  });
  it('a failed code exchange logs the status code only', async () => {
    tm.setSecret('SECRETX');
    handler = () => res(400, { message: 'bad SECRETX' });
    const { state } = tm.authorizeUrl();
    await tm.handleCallback({ code: 'CODE', state });
    const all = logs.join('\n');
    expect(all).toMatch(/400/);
    expect(all).not.toMatch(/SECRETX|CODE|bad/);
  });
});

describe('final review fixes', () => {
  const deferred = () => { let resolve; const p = new Promise((r) => { resolve = r; }); return { p, resolve }; };

  it('disconnect during an in-flight refresh leaves tokens cleared and state disconnected', async () => {
    withTokens();
    const tok = deferred();
    handler = (url) => url.endsWith('/oauth2/token') ? tok.p : res(200);
    const pending = tm.refresh();
    await tm.disconnect();
    tok.resolve(res(200, { access_token: 'ACC2', refresh_token: 'REF2' }));
    expect(await pending).toBe(false);
    expect(store.load().accessToken).toBeUndefined();
    expect(store.load().refreshToken).toBeUndefined();
    expect(tm.getStatus().state).toBe('disconnected');
  });

  it('a refresh started while the revoke is in flight does not resurrect the login', async () => {
    withTokens();
    const rev = deferred();
    const tok = deferred();
    handler = (url) => url.endsWith('/oauth2/revoke') ? rev.p : url.endsWith('/oauth2/token') ? tok.p : res(200);
    const d = tm.disconnect();
    const pending = tm.refresh();
    rev.resolve(res(200));
    await d;
    tok.resolve(res(200, { access_token: 'ACC2', refresh_token: 'REF2' }));
    expect(await pending).toBe(false);
    expect(store.load().refreshToken).toBeUndefined();
    expect(tm.getStatus().state).toBe('disconnected');
  });

  it('a rejected refresh after disconnect does not flip the state to expired', async () => {
    withTokens();
    const tok = deferred();
    handler = (url) => url.endsWith('/oauth2/token') ? tok.p : res(200);
    const pending = tm.refresh();
    await tm.disconnect();
    tok.resolve(res(400));
    expect(await pending).toBe(false);
    expect(tm.getStatus().state).toBe('disconnected');
  });

  it('disconnect during an in-flight validate drops the validate save', async () => {
    withTokens();
    const v = deferred();
    handler = (url) => url.endsWith('/oauth2/validate') ? v.p : res(200);
    const pending = tm.validate();
    await tm.disconnect();
    v.resolve(res(200, { user_id: '9', login: 'mallory', scopes: [] }));
    expect(await pending).toBe(false);
    expect(store.load().login).toBeUndefined();
    expect(tm.getStatus().state).toBe('disconnected');
  });

  it('disconnect during an in-flight callback exchange drops the login', async () => {
    tm.setClientId('test-client-id');
    tm.setSecret('SECRETX');
    const tok = deferred();
    handler = (url) => url.endsWith('/oauth2/token') ? tok.p : res(200, { user_id: '7', login: 'zed', scopes: [] });
    const { state } = tm.authorizeUrl();
    const pending = tm.handleCallback({ code: 'CODE', state });
    await tm.disconnect();
    tok.resolve(res(200, { access_token: 'A', refresh_token: 'R' }));
    expect((await pending).ok).toBe(false);
    expect(store.load().refreshToken).toBeUndefined();
    expect(tm.getStatus().state).toBe('disconnected');
  });

  it('a new login drops the save of a refresh still in flight for the old login', async () => {
    withTokens();
    const tok = deferred();
    let n = 0;
    handler = (url) => {
      if (url.endsWith('/oauth2/token')) return ++n === 1 ? tok.p : res(200, { access_token: 'NEWA', refresh_token: 'NEWR' });
      return res(200, { user_id: '7', login: 'zed', scopes: [] });
    };
    const pending = tm.refresh();
    const { state } = tm.authorizeUrl();
    expect(await tm.handleCallback({ code: 'CODE', state })).toEqual({ ok: true });
    tok.resolve(res(200, { access_token: 'OLDA', refresh_token: 'OLDR' }));
    expect(await pending).toBe(false);
    expect(store.load()).toMatchObject({ accessToken: 'NEWA', refreshToken: 'NEWR', login: 'zed' });
  });

  it('logs a failed validate with the status code only', async () => {
    withTokens();
    handler = () => res(500, { message: 'oops ACC1' });
    expect(await tm.validate()).toBe(false);
    const all = logs.join('\n');
    expect(all).toMatch(/\[twitch\] validate failed status=500/);
    expect(all).not.toMatch(/ACC1|SECRETX|REF/);
  });

  it('logs a validate network error by message only', async () => {
    withTokens();
    handler = () => { throw new Error('ECONNREFUSED'); };
    expect(await tm.validate()).toBe(false);
    expect(logs.join('\n')).toMatch(/\[twitch\] validate failed: ECONNREFUSED/);
  });
});
