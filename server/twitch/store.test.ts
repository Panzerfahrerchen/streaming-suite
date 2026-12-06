import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, statSync, readdirSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createStore } from './store.js';
import { createSecrets } from '../secrets/index.js';
import { createFakeBackend } from '../secrets/backends/fake.js';

let root, secrets, store;
const raw = () => JSON.parse(readFileSync(join(root, 'local', 'twitch.json'), 'utf8'));
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'twstore-'));
  secrets = createSecrets({ root, backend: createFakeBackend(), log: () => {} });
  secrets.init();
  store = createStore({ root, secrets });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('store', () => {
  it('save creates local/twitch.json with mode 0600', () => {
    store.save({ clientId: 'cid' });
    expect(statSync(join(root, 'local', 'twitch.json')).mode & 0o777).toBe(0o600);
  });
  it('save merges and load returns secrets too', () => {
    store.save({ clientSecret: 's' });
    store.save({ accessToken: 'a', refreshToken: 'r', login: 'l' });
    expect(store.load()).toEqual({ clientSecret: 's', accessToken: 'a', refreshToken: 'r', login: 'l' });
  });
  it('never writes the secret or tokens into twitch.json', () => {
    store.save({ clientId: 'cid', clientSecret: 'SEKRET', accessToken: 'ACC', refreshToken: 'REF', login: 'l' });
    expect(raw()).toEqual({ clientId: 'cid', login: 'l' });
    expect(readFileSync(join(root, 'local', 'twitch.json'), 'utf8')).not.toMatch(/SEKRET|ACC|REF/);
    expect(secrets.get('twitch.clientSecret')).toBe('SEKRET');
    expect(secrets.get('twitch.accessToken')).toBe('ACC');
    expect(secrets.get('twitch.refreshToken')).toBe('REF');
  });
  it('skips undefined and non-string secret values instead of throwing', () => {
    expect(() => store.save({ accessToken: undefined, refreshToken: 5, clientSecret: null, login: 'l' })).not.toThrow();
    expect(secrets.get('twitch.accessToken')).toBeUndefined();
    expect(secrets.get('twitch.refreshToken')).toBeUndefined();
    expect(secrets.get('twitch.clientSecret')).toBeUndefined();
    expect(raw()).toEqual({ login: 'l' });
  });
  it('ignores legacy secrets still sitting in twitch.json', () => {
    mkdirSync(join(root, 'local'));
    writeFileSync(join(root, 'local', 'twitch.json'), JSON.stringify({ clientSecret: 'old', accessToken: 'o', login: 'l' }));
    expect(store.load()).toEqual({ login: 'l' });
  });
  it('clearTokens drops tokens and profile, keeps client id and secret', () => {
    store.save({ clientId: 'cid', clientSecret: 's', accessToken: 'a', refreshToken: 'r', userId: '1', login: 'l', scopes: ['a'], obtainedAt: 1 });
    store.clearTokens();
    expect(store.load()).toEqual({ clientId: 'cid', clientSecret: 's' });
    expect(secrets.get('twitch.accessToken')).toBeUndefined();
    expect(secrets.get('twitch.refreshToken')).toBeUndefined();
  });
  it('getConfig has an empty clientId until one is saved, no override handling', () => {
    expect(store.getConfig().clientId).toBe('');
    expect(store.getConfig().scopes).toContain('bits:read');
    expect(store.getConfig().redirectUri).toBe('http://localhost:4000/auth/twitch/callback');
    store.save({ clientIdOverride: 'x' });
    expect(store.getConfig().clientId).toBe('');
    store.save({ clientId: 'mine' });
    expect(store.getConfig().clientId).toBe('mine');
  });
  it('committed config/twitch.json has no clientId', () => {
    const c = JSON.parse(readFileSync(fileURLToPath(new URL('../../config/twitch.json', import.meta.url)), 'utf8'));
    expect(c).not.toHaveProperty('clientId');
  });
  it('secretsStatus proxies the secrets status', () => {
    expect(store.secretsStatus().state).toBe('ready');
  });
  it('garbage file loads as {}', () => {
    mkdirSync(join(root, 'local'));
    writeFileSync(join(root, 'local', 'twitch.json'), '{garbage');
    expect(store.load()).toEqual({});
  });
  it('leaves no tmp file', () => {
    store.save({ clientId: 'c' });
    store.save({ login: 'a' });
    expect(readdirSync(join(root, 'local')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  describe('keystore unavailable with legacy plaintext secrets', () => {
    const legacy = { clientId: 'c', clientSecret: 'LS', accessToken: 'LA', refreshToken: 'LR', login: 'x' };
    let st;
    beforeEach(() => {
      mkdirSync(join(root, 'local'), { recursive: true });
      writeFileSync(join(root, 'local', 'twitch.json'), JSON.stringify(legacy));
      const denied = createSecrets({ root, backend: createFakeBackend({ deny: true }), log: () => {} });
      denied.init();
      st = createStore({ root, secrets: denied });
    });
    it('save of a non-secret field keeps the legacy secrets in the file; load does not serve them', () => {
      st.save({ clientId: 'new' });
      expect(raw()).toMatchObject({ clientId: 'new', clientSecret: 'LS', accessToken: 'LA', refreshToken: 'LR' });
      expect(st.load()).toEqual({ clientId: 'new', login: 'x' });
    });
    it('clearTokens keeps the legacy secret keys in the file', () => {
      st.clearTokens();
      expect(raw()).toMatchObject({ clientId: 'c', clientSecret: 'LS', accessToken: 'LA', refreshToken: 'LR' });
      expect(st.load().accessToken).toBeUndefined();
    });
  });
});
