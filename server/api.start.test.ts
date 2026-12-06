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

describe('startSafely', () => {
  it('starts and resolves', async () => {
    const api = await load();
    const start = vi.fn();
    await api.startSafely(start, () => {});
    expect(start).toHaveBeenCalledTimes(1);
  });
  it('a throwing start is logged by code only, never an unhandled rejection', async () => {
    const api = await load();
    const log = vi.fn();
    await expect(api.startSafely(() => { throw Object.assign(new Error('token=SECRET123'), { code: 'E1' }); }, log)).resolves.toBeUndefined();
    expect(log.mock.calls.join(' ')).toContain('E1');
    expect(log.mock.calls.join(' ')).not.toContain('SECRET123');
  });
  it('getObs uses the backend injected through it when it runs first', async () => {
    const api = await load();
    api.getObs({ secretsBackend: createFakeBackend(), log: () => {} });
    expect(api.getSecrets().status().backend).toBe('fake');
  });
});
