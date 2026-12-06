// Throwaway server for click-tests and screenshots: a temp data root (copy of config/, no
// state.json, OBS pointed at an unused port), the in-memory fake secrets backend (never the OS keychain) and the
// production server on a fixed port. 4000 by default so the Twitch redirect URL matches.
// Runs the compiled server (dist/server/), like a release does. Run `npm run build` first. Stop it with the returned stop() (also on exit and Ctrl+C).
//   node scripts/sandbox.ts          chat, Twitch and OBS stay off (nothing connects out)
//   node scripts/sandbox.ts --live   the server starts them like a real run (for status pills)
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// The sandbox points its OBS settings at this port, which nothing should listen on, so the OBS probes (update
// check, connection status) never reach a real OBS running on this machine and screenshots stay the same.
const DEFAULT_OBS_PORT = 59455;
const OBS_PORT = Number(process.env.SANDBOX_OBS_PORT) || DEFAULT_OBS_PORT; // SANDBOX_OBS_PORT=4455 aims a --live sandbox at a real OBS
const listening = (port: number) => new Promise<boolean>((resolve) => {
  const s = connect({ host: '127.0.0.1', port });
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('error', () => resolve(false));
});

const BOOT = `
  import { getSecrets } from './dist/server/api.js';
  import { createFakeBackend } from './dist/server/secrets/backends/fake.js';
  getSecrets(createFakeBackend());
  await import('./dist/server/index.js');
`;

export async function startSandbox({ port = process.env.SANDBOX_PORT || '4000', live = false, env = {} }: { port?: string | number; live?: boolean; env?: Record<string, string> } = {}): Promise<{ base: string; root: string; stop: () => Promise<void> }> {
  if (!existsSync(join(ROOT, 'dist/server', 'index.js'))) throw new Error('dist/server/index.js missing - run `npm run build` first');
  if (OBS_PORT === DEFAULT_OBS_PORT && await listening(OBS_PORT)) throw new Error('something is listening on ' + OBS_PORT + ', the sandbox\'s OBS port; stop it first');
  const base = 'http://localhost:' + port;
  // Never adopt a server that is already there: it would be somebody's real one.
  const taken = await fetch(base + '/api/scenes').then(() => true, () => false);
  if (taken) throw new Error('port ' + port + ' is already in use; stop that server or set SANDBOX_PORT');

  // A fixed name per port, not a random one: the panel prints the data root (Stinger path), so a
  // random name would make every screenshot run differ.
  const root = join(tmpdir(), 'stream-tool-sandbox-' + port);
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  cpSync(join(ROOT, 'config'), join(root, 'config'), { recursive: true });
  mkdirSync(join(root, 'local'), { recursive: true });
  writeFileSync(join(root, 'local', 'obs.json'), JSON.stringify({ host: '127.0.0.1', port: OBS_PORT, source: '' }));

  const child = spawn('node', ['--input-type=module', '-e', BOOT], {
    cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, STREAM_TOOL_ROOT: root, PORT: String(port), ...(live ? {} : { STREAM_TOOL_NO_CHAT: '1' }), ...env }
  });
  let exited = false;
  const gone = new Promise<void>((resolve) => child.once('exit', () => { exited = true; resolve(); }));

  const stop = async () => {
    process.off('exit', killNow);
    if (!exited) { child.kill(); await gone; }
    rmSync(root, { recursive: true, force: true });
  };
  const killNow = () => { child.kill(); };
  process.once('exit', killNow);

  try {
    for (let i = 0; ; i++) {
      if (exited) throw new Error('sandbox server exited during start (port ' + port + ' busy?)');
      try { if ((await fetch(base + '/api/scenes')).ok) break; } catch (_) { /* not up yet */ }
      if (i > 100) throw new Error('sandbox server did not start on ' + base);
      await new Promise((r) => setTimeout(r, 100));
    }
  } catch (e) { await stop(); throw e; }
  return { base, root, stop };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const s = await startSandbox({ live: process.argv.includes('--live') });
  console.log('Sandbox on ' + s.base + '  (data root ' + s.root + ')  Ctrl+C to stop');
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await s.stop(); process.exit(0); });
}
