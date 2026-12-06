import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, statSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import crypto from 'node:crypto';
import { createSecrets, SecretsUnavailableError } from './index.js';
import { selectBackend } from './backends/index.js';

let root;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'backends-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));
const exitErr = (status) => Object.assign(new Error('exit'), { status });

describe('darwin keychain backend', () => {
  it('returns null when the item is missing (exit 44)', () => {
    const exec = vi.fn(() => { throw exitErr(44); });
    const b = selectBackend({ platform: 'darwin', root, exec });
    expect(b.getMasterKey()).toBeNull();
    const args = exec.mock.calls[0][1];
    expect(args).toEqual(expect.arrayContaining(['find-generic-password', '-s', 'stream-tool', '-w']));
  });
  it('reads the stored key', () => {
    const key = crypto.randomBytes(32);
    const b = selectBackend({ platform: 'darwin', root, exec: () => key.toString('base64') + '\n' });
    expect(b.getMasterKey().equals(key)).toBe(true);
  });
  it('throws SecretsUnavailableError on denied/locked', () => {
    const b = selectBackend({ platform: 'darwin', root, exec: () => { throw exitErr(36); } });
    expect(() => b.getMasterKey()).toThrow(SecretsUnavailableError);
  });
  it('creates with add-generic-password -U and the key as the only secret', () => {
    const exec = vi.fn(() => '');
    const key = selectBackend({ platform: 'darwin', root, exec }).createMasterKey();
    const [cmd, args] = exec.mock.calls[0];
    expect(cmd).toMatch(/security$/);
    expect(args).toEqual(expect.arrayContaining(['add-generic-password', '-s', 'stream-tool', '-U']));
    expect(args[args.indexOf('-w') + 1]).toBe(key.toString('base64'));
    expect(key.length).toBe(32);
  });
  it('create failure throws SecretsUnavailableError', () => {
    const b = selectBackend({ platform: 'darwin', root, exec: () => { throw exitErr(1); } });
    expect(() => b.createMasterKey()).toThrow(SecretsUnavailableError);
  });
});

describe('win32 dpapi backend', () => {
  it('pipes the key via stdin, stores the blob, and reads it back', () => {
    const calls = [];
    const exec = (cmd, args, opts) => {
      calls.push({ cmd, args, opts });
      return opts.input.startsWith('BLOB:') ? opts.input.slice(5) : 'BLOB:' + opts.input;
    };
    const b = selectBackend({ platform: 'win32', root, exec });
    expect(b.getMasterKey()).toBeNull();
    const key = b.createMasterKey();
    const b64 = key.toString('base64');
    expect(calls[0].opts.input).toBe(b64);
    for (const c of calls) expect(c.args.join(' ')).not.toContain(b64);
    for (const c of calls) expect(c.args[c.args.length - 1]).toMatch(/^\$ErrorActionPreference='Stop';/);
    expect(readFileSync(join(root, 'local', 'masterkey.dpapi'), 'utf8')).toBe('BLOB:' + b64);
    expect(b.getMasterKey().equals(key)).toBe(true);
    expect(calls[calls.length - 1].args.join(' ')).toContain('Unprotect');
  });
  it('resolves powershell.exe via SystemRoot, falling back to the bare name', () => {
    const exec = vi.fn((c, a, o) => o.input);
    selectBackend({ platform: 'win32', root, exec, env: { SystemRoot: 'C:\\Windows' } }).createMasterKey();
    expect(exec.mock.calls[0][0]).toBe('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    const exec2 = vi.fn((c, a, o) => o.input);
    selectBackend({ platform: 'win32', root, exec: exec2, env: {} }).createMasterKey();
    expect(exec2.mock.calls[0][0]).toBe('powershell.exe');
  });
  it('unprotect failure throws SecretsUnavailableError', () => {
    let fail = false;
    const exec = (c, a, o) => { if (fail) throw new Error('boom'); return o.input; };
    const b = selectBackend({ platform: 'win32', root, exec });
    b.createMasterKey();
    fail = true;
    expect(() => b.getMasterKey()).toThrow(SecretsUnavailableError);
  });
});

describe('backend exec timeout', () => {
  const timeoutErr = () => Object.assign(new Error('spawnSync /usr/bin/security ETIMEDOUT SECRETKEYMATERIAL'), { code: 'ETIMEDOUT', killed: true });
  it('darwin passes timeout 60000 and maps a timeout to a fixed SecretsUnavailableError', () => {
    const exec = vi.fn(() => { throw timeoutErr(); });
    const b = selectBackend({ platform: 'darwin', root, exec });
    for (const fn of [() => b.getMasterKey(), () => b.createMasterKey()]) {
      let err;
      try { fn(); } catch (e) { err = e; }
      expect(err).toBeInstanceOf(SecretsUnavailableError);
      expect(err.message).not.toMatch(/security|SECRETKEYMATERIAL|-w/);
    }
    for (const c of exec.mock.calls) expect(c[2].timeout).toBe(60000);
  });
  it('win32 passes timeout 60000 and maps a timeout to a fixed SecretsUnavailableError', () => {
    const calls = [];
    let hang = false;
    const exec = (c, a, o) => { calls.push(o); if (hang) throw timeoutErr(); return o.input; };
    const b = selectBackend({ platform: 'win32', root, exec });
    b.createMasterKey();
    hang = true;
    for (const fn of [() => b.getMasterKey(), () => b.createMasterKey()]) {
      let err;
      try { fn(); } catch (e) { err = e; }
      expect(err).toBeInstanceOf(SecretsUnavailableError);
      expect(err.message).not.toMatch(/powershell|SECRETKEYMATERIAL|Command/i);
    }
    for (const o of calls) expect(o.timeout).toBe(60000);
  });
});

describe('insecure backend', () => {
  it('rejects a wrong-length key with SecretsUnavailableError', () => {
    const b = selectBackend({ platform: 'linux', env: { STREAM_TOOL_INSECURE_STORE: '1' }, root });
    b.createMasterKey();
    writeFileSync(join(root, 'local', 'masterkey.insecure'), Buffer.alloc(8).toString('base64'));
    expect(() => b.getMasterKey()).toThrow(SecretsUnavailableError);
  });
  it('creates its dir with mode 0700', () => {
    selectBackend({ platform: 'linux', env: { STREAM_TOOL_INSECURE_STORE: '1' }, root }).createMasterKey();
    expect(statSync(join(root, 'local')).mode & 0o777).toBe(0o700);
  });
});

describe('selectBackend fallback', () => {
  it('linux without env is unavailable', () => {
    const b = selectBackend({ platform: 'linux', env: {}, root });
    expect(() => b.getMasterKey()).toThrow(SecretsUnavailableError);
    const s = createSecrets({ root, backend: b, log: () => {} });
    s.init();
    expect(s.status().state).toBe('unavailable');
  });
  it('linux with STREAM_TOOL_INSECURE_STORE=1 is insecure and 0600', () => {
    const env = { STREAM_TOOL_INSECURE_STORE: '1' };
    const b = selectBackend({ platform: 'linux', env, root });
    expect(b.name).toBe('insecure');
    const s = createSecrets({ root, backend: b, log: () => {} });
    s.init();
    expect(s.status().state).toBe('insecure');
    s.set('obs.password', 'x');
    expect(statSync(join(root, 'local', 'masterkey.insecure')).mode & 0o777).toBe(0o600);
    const s2 = createSecrets({ root, backend: selectBackend({ platform: 'linux', env, root }), log: () => {} });
    s2.init();
    expect(s2.get('obs.password')).toBe('x');
    expect(existsSync(join(root, 'local', 'secrets.json'))).toBe(true);
  });
});
