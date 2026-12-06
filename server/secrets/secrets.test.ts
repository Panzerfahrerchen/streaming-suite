import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, statSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import fs from 'node:fs';
import crypto from 'node:crypto';
import { createSecrets, SecretsUnavailableError } from './index.js';
import { createFakeBackend } from './backends/fake.js';
import { redact } from './redact.js';

let root, key;
const file = () => join(root, 'local', 'secrets.json');
const make = (backend) => { const s = createSecrets({ root, backend: backend || createFakeBackend({ key }), log: () => {} }); s.init(); return s; };
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'secrets-')); key = crypto.randomBytes(32); });
afterEach(() => { vi.restoreAllMocks(); rmSync(root, { recursive: true, force: true }); });

describe('secrets', () => {
  it('round-trips a value through a new instance after init', () => {
    const a = make();
    a.set('twitch.clientSecret', 'abc');
    expect(make().get('twitch.clientSecret')).toBe('abc');
    expect(a.status().state).toBe('ready');
  });
  it('file is 0600 and contains neither the value nor its base64 in plaintext', () => {
    make().set('obs.password', 'hunter2-secret');
    expect(statSync(file()).mode & 0o777).toBe(0o600);
    const raw = readFileSync(file(), 'utf8');
    expect(raw).not.toContain('hunter2-secret');
    expect(raw).not.toContain(Buffer.from('hunter2-secret').toString('base64'));
    expect(JSON.parse(raw).v).toBe(1);
  });
  it('delete removes the entry', () => {
    const s = make();
    s.set('streamlabs.token', 't');
    s.delete('streamlabs.token');
    expect(s.get('streamlabs.token')).toBeUndefined();
    expect(make().get('streamlabs.token')).toBeUndefined();
  });
  it('unknown name throws TypeError', () => {
    const s = make();
    expect(() => s.set('nope', 'x')).toThrow(TypeError);
    expect(() => s.get('nope')).toThrow(TypeError);
    expect(() => s.delete('nope')).toThrow(TypeError);
  });
  it('denied backend: init does not throw, status is unavailable, get is undefined, set throws', () => {
    const s = make(createFakeBackend({ key, deny: true }));
    expect(s.status().state).toBe('unavailable');
    expect(s.get('obs.password')).toBeUndefined();
    expect(() => s.set('obs.password', 'x')).toThrow(SecretsUnavailableError);
    expect(() => s.set('obs.password', 'x')).toThrow(expect.objectContaining({ code: 'SECRETS_UNAVAILABLE' }));
  });
  it('failed disk write leaves cache and file unchanged', () => {
    const s = make();
    s.set('obs.password', 'one');
    const before = readFileSync(file());
    vi.spyOn(fs, 'renameSync').mockImplementation(() => { throw new Error('disk full'); });
    expect(() => s.set('obs.password', 'two')).toThrow('disk full');
    expect(s.get('obs.password')).toBe('one');
    expect(readFileSync(file()).equals(before)).toBe(true);
    expect(fs.readdirSync(join(root, 'local')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
  it('creates local/ with mode 0700', () => {
    make().set('obs.password', 'x');
    expect(statSync(join(root, 'local')).mode & 0o777).toBe(0o700);
  });
  it('insecure backend yields state insecure and still works', () => {
    const b = createFakeBackend({ key });
    b.insecure = true;
    const s = make(b);
    expect(s.status().state).toBe('insecure');
    s.set('obs.password', 'x');
    expect(s.get('obs.password')).toBe('x');
  });
  it('corrupt file or wrong key: status unavailable with reason, file bytes unchanged after any set attempt', () => {
    make().set('obs.password', 'one');
    const before = readFileSync(file());
    const wrong = make(createFakeBackend({ key: crypto.randomBytes(32) }));
    expect(wrong.status().state).toBe('unavailable');
    expect(wrong.status().reason).toBeTruthy();
    expect(() => wrong.set('obs.password', 'x')).toThrow(SecretsUnavailableError);
    expect(readFileSync(file()).equals(before)).toBe(true);
    writeFileSync(file(), 'garbage{');
    const bad = make();
    expect(bad.status().state).toBe('unavailable');
    expect(() => bad.set('obs.password', 'x')).toThrow(SecretsUnavailableError);
    expect(readFileSync(file(), 'utf8')).toBe('garbage{');
  });
  it('values with quotes, newlines, unicode and 10 KB round-trip', () => {
    const vals = ['a"b\'c', 'l1\nl2\r\n', 'üñí 日本 🎉', 'x'.repeat(10240)];
    const s = make();
    vals.forEach((v, i) => s.set(['twitch.clientSecret', 'twitch.accessToken', 'twitch.refreshToken', 'obs.password'][i], v));
    const r = make();
    expect(['twitch.clientSecret', 'twitch.accessToken', 'twitch.refreshToken', 'obs.password'].map((n) => r.get(n))).toEqual(vals);
  });
  it('two sets in a row: file decrypts to the final state and the two IVs differ', () => {
    const s = make();
    s.set('twitch.accessToken', 'a');
    const iv1 = JSON.parse(readFileSync(file(), 'utf8')).iv;
    s.set('twitch.refreshToken', 'b');
    const env = JSON.parse(readFileSync(file(), 'utf8'));
    expect(env.iv).not.toBe(iv1);
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'));
    d.setAuthTag(Buffer.from(env.tag, 'base64'));
    const plain = Buffer.concat([d.update(Buffer.from(env.data, 'base64')), d.final()]).toString('utf8');
    expect(JSON.parse(plain)).toEqual({ 'twitch.accessToken': 'a', 'twitch.refreshToken': 'b' });
  });
  it('status never contains values', () => {
    const s = make();
    s.set('obs.password', 'topsecretvalue');
    expect(JSON.stringify(s.status())).not.toContain('topsecretvalue');
    expect(s.status()).toMatchObject({ state: 'ready', backend: 'fake' });
  });
  it('truncated tag or wrong-length IV: unavailable, file bytes unchanged', () => {
    make().set('obs.password', 'pw');
    const env = JSON.parse(readFileSync(file(), 'utf8'));
    const variants = [
      { ...env, tag: Buffer.from(env.tag, 'base64').subarray(0, 4).toString('base64') },
      { ...env, iv: crypto.randomBytes(16).toString('base64') },
      { ...env, iv: crypto.randomBytes(8).toString('base64') },
    ];
    for (const v of variants) {
      const text = JSON.stringify(v);
      writeFileSync(file(), text);
      const s = make();
      expect(s.status().state).toBe('unavailable');
      expect(() => s.set('obs.password', 'x')).toThrow(SecretsUnavailableError);
      expect(readFileSync(file(), 'utf8')).toBe(text);
    }
  });
  it('file present but backend has no key: unavailable, no new key created', () => {
    make().set('obs.password', 'one');
    const b = createFakeBackend({ key });
    b.getMasterKey = () => null;
    b.createMasterKey = vi.fn();
    const s = make(b);
    expect(s.status().state).toBe('unavailable');
    expect(b.createMasterKey).not.toHaveBeenCalled();
  });
  it('redact strips the given value and long token-shaped strings', () => {
    const t = 'a'.repeat(40);
    const out = redact(`pw=short1 token=${t} ok`, ['short1']);
    expect(out).not.toContain('short1');
    expect(out).not.toContain(t);
    expect(out).toContain('[redacted]');
    expect(out).toContain('ok');
  });
});
