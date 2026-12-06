import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createFakeBackend } from './secrets/backends/fake.js';

let dir;
// api.js keeps module-level state (state.json cache, Twitch/OBS singletons), so every test gets a fresh copy.
async function freshApi(path) {
  vi.resetModules();
  return import(path);
}

async function load() {
  process.env.STREAM_TOOL_ROOT = dir;
  return (await freshApi('./api.js'));
}
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'apimig-')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe('start after migration', () => {
  it('still starts when migrate rejects', async () => {
    const api = await load();
    api.getTwitch({ secretsBackend: createFakeBackend(), log: () => {} });
    await api.runMigration({ log: () => {}, migrateFn: () => Promise.reject(Object.assign(new Error('x'), { code: 'BOOM' })) });
    const start = vi.fn();
    await api.startAfterMigration(start, () => {});
    expect(start).toHaveBeenCalledTimes(1);
  });
  it('starts only after migration resolved', async () => {
    const api = await load();
    api.getTwitch({ secretsBackend: createFakeBackend(), log: () => {} });
    const order = [];
    let release;
    const gate = new Promise((r) => { release = r; });
    api.runMigration({ log: () => {}, migrateFn: async () => { await gate; order.push('migrated'); return { migrated: [], clientId: 'missing' }; } });
    const done = api.startAfterMigration(() => order.push('started'), () => {});
    await new Promise((r) => setTimeout(r, 5));
    expect(order).toEqual([]);
    release();
    await done;
    expect(order).toEqual(['migrated', 'started']);
  });
  it('a throwing start is logged by code only, never an unhandled rejection', async () => {
    const api = await load();
    api.getTwitch({ secretsBackend: createFakeBackend(), log: () => {} });
    const log = vi.fn();
    await api.runMigration({ log: () => {}, migrateFn: async () => ({ migrated: [] }) });
    await expect(api.startAfterMigration(() => { throw Object.assign(new Error('token=SECRET123'), { code: 'E1' }); }, log)).resolves.toBeUndefined();
    expect(log.mock.calls.join(' ')).toContain('E1');
    expect(log.mock.calls.join(' ')).not.toContain('SECRET123');
  });
  it('emits a twitch status update after migration', async () => {
    const api = await load();
    const t = api.getTwitch({ secretsBackend: createFakeBackend(), log: () => {} });
    const spy = vi.spyOn(t, 'refreshStatus');
    await api.runMigration({ log: () => {}, migrateFn: async () => ({ migrated: [] }) });
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it('getObs uses the backend injected through it when it runs first', async () => {
    const api = await load();
    api.getObs({ secretsBackend: createFakeBackend(), log: () => {} });
    expect(api.getSecrets().status().backend).toBe('fake');
  });
});
