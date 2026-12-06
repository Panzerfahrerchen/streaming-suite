import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PORT = 4300 + Math.floor(Math.random() * 600);
const base = 'http://localhost:' + PORT;
let server;

beforeAll(async () => {
  // The server is TypeScript now, which plain Node cannot run from source: this test starts the compiled one.
  if (!existsSync(join(ROOT, 'dist/server', 'index.js'))) throw new Error('dist/server/index.js missing - run `npm run build:server` (npm test does it for you)');
  const data = mkdtempSync(join(tmpdir(), 'srv-sounds-'));
  mkdirSync(join(data, 'public', 'brand', 'sounds'), { recursive: true });
  writeFileSync(join(data, 'public', 'brand', 'sounds', 'ding.mp3'), 'AUDIO');
  writeFileSync(join(data, 'public', 'brand', 'sounds', 'notes.txt'), 'no');
  writeFileSync(join(data, 'secret.mp3'), 'SECRET');
  mkdirSync(join(data, 'config'), { recursive: true });
  writeFileSync(join(data, 'config', 'scenes.json'), '{}');
  mkdirSync(join(data, 'local'), { recursive: true }); writeFileSync(join(data, 'local', 'state.json'), '{}');
  server = spawn('node', ['dist/server/index.js'], {
    cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), STREAM_TOOL_ROOT: data, STREAM_TOOL_NO_CHAT: '1' }
  });
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + '/api/scenes')).ok) break; } catch (_) { /* not up yet */ }
    if (i > 80) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 100));
  }
});
afterAll(() => { if (server) server.kill(); });

describe('GET /brand/sounds/*', () => {
  it('serves a sound straight from public/brand/sounds (no build needed) with an audio type', async () => {
    const r = await fetch(base + '/brand/sounds/ding.mp3');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('audio/mpeg');
    expect(await r.text()).toBe('AUDIO');
  });
  it.each(['/brand/sounds/notes.txt', '/brand/sounds/missing.mp3', '/brand/sounds/..%2F..%2F..%2Fsecret.mp3', '/brand/sounds/../../../secret.mp3', '/brand/sounds/'])(
    'answers 404 for %s', async (path) => {
      const r = await fetch(base + path);
      expect(r.status).toBe(404);
      expect(await r.text()).not.toContain('SECRET');
    });
});
