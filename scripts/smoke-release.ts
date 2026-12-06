// npm run smoke  ->  assembles a release folder from dist/ (client + server) + config/ and boots it the way
// a user would (its own package.json, no src/ or server/ around it), then probes the real HTTP surface.
// Catches what unit tests cannot: a missing file in the release allowlist, a path that only works in the
// repo checkout, a broken ESM build. Needs `npm run build` first. Uses the in-memory fake secrets backend
// (never the OS keychain) and the release folder (in the temp dir) as its data root, so it is safe to run on a developer machine.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assemble } from './package-release.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const freePort = () => new Promise((resolve, reject) => {
  const s = createServer();
  s.once('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); });
});

const BOOT = `
  import { getSecrets } from './dist/server/api.js';
  import { createFakeBackend } from './dist/server/secrets/backends/fake.js';
  getSecrets(createFakeBackend());
  await import('./dist/server/index.js');
`;

const work = mkdtempSync(join(tmpdir(), 'stream-tool-smoke-'));
const pkg = join(work, 'release');
let child: ChildProcess | undefined;
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { if (child) child.kill(); rmSync(work, { recursive: true, force: true }); process.exit(130); });
const failures = [];
const check = (name: string, ok: boolean, detail = '') => {
  console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  ' + detail));
  if (!ok) failures.push(name);
};

try {
  assemble({ root: ROOT, outDir: pkg, target: 'darwin-arm64' });
  const port = await freePort();
  const base = 'http://127.0.0.1:' + port;
  let log = '';
  child = spawn(process.execPath, ['--input-type=module', '-e', BOOT], {
    cwd: pkg,
    env: { ...process.env, PORT: String(port), STREAM_TOOL_NO_CHAT: '1' }, // no STREAM_TOOL_ROOT: the release folder is its own data root, as for a user
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout?.on('data', (d) => { log += d; });
  child.stderr?.on('data', (d) => { log += d; });
  let exited = false;
  child.once('exit', () => { exited = true; });

  for (let i = 0; ; i++) {
    if (exited) throw new Error('the release server exited during start:\n' + log);
    try { if ((await fetch(base + '/api/scenes')).ok) break; } catch (_) { /* not up yet */ }
    if (i > 100) throw new Error('the release server did not start on ' + base + '\n' + log);
    await new Promise((r) => setTimeout(r, 100));
  }

  const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
  const status = async (path: string) => (await fetch(base + path)).status;

  const scenes = await (await fetch(base + '/api/scenes')).json();
  check('GET /api/scenes lists the scenes from config/scenes.json', Object.keys(scenes).length > 0 && !!scenes.starting, JSON.stringify(Object.keys(scenes)));
  const setup = await (await fetch(base + '/api/setup')).json();
  check('GET /api/setup reports the version from the release package.json', setup.version === version, setup.version + ' vs ' + version);
  const state = await (await fetch(base + '/api/state')).json();
  check('GET /api/state is seeded from config/state.example.json', !!(state && state.__global__ && state.__global__.resolution));
  for (const path of ['/control/', '/scenes/starting/', '/render/stinger/', '/stinger/stinger.webm', '/fonts/Unbounded.ttf']) {
    const s = await status(path);
    check('GET ' + path + ' is served', s === 200, 'status ' + s);
  }
  check('an unknown path is a 404, not a crash', (await status('/nope/nothing.png')) === 404);
  for (const path of ['/server/api.js', '/server/index.js', '/dist/server/api.js', '/api.js', '/index.js']) {
    const s = await status(path);
    check('the compiled server is not served: GET ' + path, s === 404, 'status ' + s);
  }
} catch (e) {
  failures.push('setup');
  console.error((e instanceof Error && e.message) || String(e));
} finally {
  if (child && !child.killed) child.kill();
  rmSync(work, { recursive: true, force: true });
}
if (failures.length) { console.error('\nrelease smoke test failed: ' + failures.join(', ')); process.exit(1); }
console.log('\nrelease smoke test passed');
