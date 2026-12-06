import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import fs from 'node:fs';
import crypto from 'node:crypto';
import { createSecrets } from './index.js';
import { createFakeBackend } from './backends/fake.js';
import { migrate } from './migrate.js';

let root, key, backend, secrets;
const local = (f) => join(root, 'local', f);
const write = (f, o) => { mkdirSync(join(root, 'local'), { recursive: true }); writeFileSync(local(f), typeof o === 'string' ? o : JSON.stringify(o)); };
const rd = (f) => readFileSync(local(f), 'utf8');
const mk = () => { const s = createSecrets({ root, backend, log: () => {} }); s.init(); return s; };
const run = (extra = {}) => migrate({ root, secrets, backend, log: () => {}, fetch: vi.fn().mockRejectedValue(new Error('offline')), ...extra });
const legacy = () => {
  write('twitch.json', { clientId: 'test-client-id', login: 'streamer', clientSecret: 'SECRET-A', accessToken: 'ACCESS-B', refreshToken: 'REFRESH-C' });
  write('obs.json', { host: 'localhost', port: 4455, source: 'Cam', password: 'OBSPW-D' });
};

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'mig-')); key = crypto.randomBytes(32); backend = createFakeBackend({ key }); secrets = mk(); });
afterEach(() => { vi.restoreAllMocks(); rmSync(root, { recursive: true, force: true }); });

describe('migrate', () => {
  it('moves a full legacy install into secrets and leaves no secret bytes', async () => {
    legacy();
    const r = await run();
    expect(r.migrated.sort()).toEqual(['obs.password', 'twitch.accessToken', 'twitch.clientSecret', 'twitch.refreshToken']);
    expect(r.clientId).toBe('kept');
    const s = mk();
    expect(s.get('twitch.clientSecret')).toBe('SECRET-A');
    expect(s.get('twitch.accessToken')).toBe('ACCESS-B');
    expect(s.get('twitch.refreshToken')).toBe('REFRESH-C');
    expect(s.get('obs.password')).toBe('OBSPW-D');
    for (const f of readdirSync(join(root, 'local')).filter((x) => x !== 'secrets.json')) {
      const raw = rd(f);
      for (const v of ['SECRET-A', 'ACCESS-B', 'REFRESH-C', 'OBSPW-D']) expect(raw).not.toContain(v);
    }
    expect(JSON.parse(rd('obs.json'))).toEqual({ host: 'localhost', port: 4455, source: 'Cam' });
    expect(JSON.parse(rd('twitch.json'))).toEqual({ clientId: 'test-client-id', login: 'streamer' });
  });

  it('deletes a legacy file that ends up empty and scrubs leftover tmp files', async () => {
    write('obs.json', { password: 'OBSPW-D' });
    write('obs.json.123.tmp', { password: 'OBSPW-D' });
    await run();
    expect(existsSync(local('obs.json'))).toBe(false);
    expect(readdirSync(join(root, 'local')).filter((f) => f.endsWith('.tmp') && f.startsWith('obs'))).toEqual([]);
  });

  it('override wins over the on-disk config id and is converted', async () => {
    mkdirSync(join(root, 'config'));
    writeFileSync(join(root, 'config', 'twitch.json'), JSON.stringify({ clientId: 'config-id' }));
    write('twitch.json', { clientIdOverride: 'override-id', accessToken: 'ACCESS-B' });
    const r = await run();
    expect(r.clientId).toBe('recovered');
    expect(JSON.parse(rd('twitch.json'))).toEqual({ clientId: 'override-id' });
  });

  it('uses the on-disk config clientId when no override', async () => {
    mkdirSync(join(root, 'config'));
    writeFileSync(join(root, 'config', 'twitch.json'), JSON.stringify({ clientId: 'config-id' }));
    write('twitch.json', { accessToken: 'ACCESS-B' });
    const f = vi.fn();
    const r = await run({ fetch: f });
    expect(r.clientId).toBe('recovered');
    expect(JSON.parse(rd('twitch.json')).clientId).toBe('config-id');
    expect(f).not.toHaveBeenCalled();
  });

  it('recovers the client id through validate', async () => {
    write('twitch.json', { accessToken: 'ACCESS-B', refreshToken: 'REFRESH-C' });
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ client_id: 'test-client-id' }) });
    const r = await run({ fetch: f });
    expect(r.clientId).toBe('recovered');
    expect(f).toHaveBeenCalledWith('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: 'OAuth ACCESS-B' }, signal: expect.any(AbortSignal) });
    expect(JSON.parse(rd('twitch.json'))).toEqual({ clientId: 'test-client-id' });
  });

  it('a client id the user saves during the validate fetch wins over the recovered one', async () => {
    write('twitch.json', { accessToken: 'ACCESS-B', refreshToken: 'REFRESH-C' });
    const f = vi.fn(async () => {
      write('twitch.json', { accessToken: 'ACCESS-B', refreshToken: 'REFRESH-C', clientId: 'user-saved-id' });
      return { ok: true, json: async () => ({ client_id: 'recovered-id' }) };
    });
    const r = await run({ fetch: f });
    expect(r.clientId).toBe('kept');
    expect(JSON.parse(rd('twitch.json'))).toEqual({ clientId: 'user-saved-id' });
    expect(mk().get('twitch.refreshToken')).toBe('REFRESH-C');
  });

  it('validate failure gives missing but still migrates secrets', async () => {
    write('twitch.json', { accessToken: 'ACCESS-B', refreshToken: 'REFRESH-C' });
    const r = await run({ fetch: vi.fn().mockResolvedValue({ ok: false, status: 401 }) });
    expect(r.clientId).toBe('missing');
    expect(r.migrated.sort()).toEqual(['twitch.accessToken', 'twitch.refreshToken']);
    expect(mk().get('twitch.refreshToken')).toBe('REFRESH-C');
    expect(existsSync(local('twitch.json'))).toBe(false);
  });

  it('is idempotent', async () => {
    legacy();
    await run();
    const snap = () => ({ t: rd('twitch.json'), o: rd('obs.json'), s: readFileSync(local('secrets.json'), 'utf8') });
    const before = snap();
    const r = await run();
    expect(r.migrated).toEqual([]);
    expect(snap()).toEqual(before);
  });

  it('crash after the secrets write loses nothing and the next run completes', async () => {
    legacy();
    const real = fs.renameSync;
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => {
      if (String(b).endsWith('twitch.json')) throw new Error('boom');
      return real(a, b);
    });
    await run().catch(() => {});
    vi.restoreAllMocks();
    expect(mk().get('twitch.clientSecret')).toBe('SECRET-A');
    expect(rd('twitch.json')).toContain('SECRET-A');
    secrets = mk();
    const r = await run();
    expect(r.clientId).toBe('kept');
    expect(rd('twitch.json')).not.toContain('SECRET-A');
    expect(rd('obs.json')).not.toContain('OBSPW-D');
    expect(mk().get('obs.password')).toBe('OBSPW-D');
    expect(mk().get('twitch.refreshToken')).toBe('REFRESH-C');
  });

  it('crash before the secrets write leaves legacy files byte-identical', async () => {
    legacy();
    const before = { t: rd('twitch.json'), o: rd('obs.json') };
    vi.spyOn(secrets, 'set').mockImplementation(() => { throw new Error('disk full'); });
    await run();
    expect({ t: rd('twitch.json'), o: rd('obs.json') }).toEqual(before);
  });

  it('unavailable keystore leaves legacy files untouched', async () => {
    legacy();
    const before = { t: rd('twitch.json'), o: rd('obs.json') };
    backend.denied = true;
    const s = mk();
    expect(s.status().state).toBe('unavailable');
    const r = await migrate({ root, secrets: s, backend, log: () => {} });
    expect(r.migrated).toEqual([]);
    expect({ t: rd('twitch.json'), o: rd('obs.json') }).toEqual(before);
  });

  it('skips garbage JSON, empty and non-string values without throwing or deleting', async () => {
    write('twitch.json', '{not json');
    write('obs.json', { password: '', host: 'h' });
    const r = await run();
    expect(r.migrated).toEqual([]);
    expect(rd('twitch.json')).toBe('{not json');
    expect(JSON.parse(rd('obs.json'))).toEqual({ password: '', host: 'h' });
    write('obs.json', { password: 12345, host: 'h' });
    await run();
    expect(JSON.parse(rd('obs.json'))).toEqual({ password: 12345, host: 'h' });
  });

  it('never logs secret values', async () => {
    legacy();
    const log = vi.fn();
    await run({ log });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/SECRET-A|ACCESS-B|REFRESH-C|OBSPW-D/);
  });

  it('keeps legacy files when the read-back differs from what was written', async () => {
    legacy();
    const before = { t: rd('twitch.json'), o: rd('obs.json') };
    const realSet = secrets.set;
    vi.spyOn(secrets, 'set').mockImplementation((n, v) => { realSet(n, v); writeFileSync(local('secrets.json'), '{"corrupt":true}'); });
    const r = await run();
    expect(r.migrated).toEqual([]);
    expect({ t: rd('twitch.json'), o: rd('obs.json') }).toEqual(before);
  });

  it('a validate timeout gives missing and still migrates secrets', async () => {
    write('twitch.json', { accessToken: 'ACCESS-B' });
    const err = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    const r = await run({ fetch: vi.fn().mockRejectedValue(err) });
    expect(r.clientId).toBe('missing');
    expect(r.migrated).toEqual(['twitch.accessToken']);
  });

  it('removes a stale clientIdOverride when a clientId already exists', async () => {
    write('twitch.json', { clientId: 'test-client-id', clientIdOverride: 'old' });
    await run();
    expect(JSON.parse(rd('twitch.json'))).toEqual({ clientId: 'test-client-id' });
  });
});
