import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = 4300 + Math.floor(Math.random() * 600);
let server: ChildProcess | undefined;

beforeAll(async () => {
  if (!existsSync(join(ROOT, 'dist/server', 'index.js'))) throw new Error('dist/server/index.js missing - run `npm run build:server` (npm test does it for you)');
  const data = mkdtempSync(join(tmpdir(), 'srv-bind-'));
  mkdirSync(join(data, 'config'), { recursive: true });
  writeFileSync(join(data, 'config', 'scenes.json'), '{}');
  mkdirSync(join(data, 'local'), { recursive: true }); writeFileSync(join(data, 'local', 'state.json'), '{}');
  server = spawn('node', ['dist/server/index.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), STREAM_TOOL_ROOT: data, STREAM_TOOL_NO_CHAT: '1' }
  });
  for (let i = 0; ; i++) {
    try { if ((await fetch('http://127.0.0.1:' + PORT + '/api/scenes')).ok) break; } catch (_) { /* not up yet */ }
    if (i > 80) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
});
afterAll(() => { if (server) server.kill(); });

describe('server binding', () => {
  it('answers on 127.0.0.1 and on localhost', async () => {
    expect((await fetch('http://127.0.0.1:' + PORT + '/api/scenes')).ok).toBe(true);
    expect((await fetch('http://localhost:' + PORT + '/api/scenes')).ok).toBe(true);
  });

  it('refuses a connection on a non-loopback address of this machine', async (ctx) => {
    const lan = Object.values(networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal);
    if (!lan) return ctx.skip();
    await expect(fetch('http://' + lan.address + ':' + PORT + '/api/scenes')).rejects.toThrow();
  });
});
