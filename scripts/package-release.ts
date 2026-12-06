// Builds release zips: the prebuilt app (dist/client + dist/server) plus a bundled Node runtime, so a
// download needs no install and no build. Run `npm run build` first.
//   node scripts/package-release.ts --version v1.0.0 [--targets darwin-arm64,win-x64] [--out release-out] [--no-runtime]
// Local data (state.json, local/, .git, node_modules, src) is never listed here, so it can never ship.
import { cpSync, existsSync, mkdirSync, rmSync, readFileSync, writeFileSync, chmodSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, dirname, basename, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { errorMessage } from '../server/errors.ts';
import { scanTree } from './check-release-secrets.ts';

export const NODE_VERSION = '26.14.0';

// Allowlist: only these paths go into a release. `optional` ones may be absent.
export const INCLUDE = [
  { path: 'dist' }, { path: 'config' },
  { path: 'package.json' }, { path: 'README.md' }, { path: 'LICENSE' },
  { path: 'public/stinger/stinger.webm', optional: true },
  { path: 'public/brand/sounds', optional: true }
];

interface Target { launcher: string; archive: (version: string) => string; binary: string; runtime: string }

export const TARGETS: Record<string, Target> = {
  'darwin-arm64': { launcher: 'start.command', archive: (v) => `node-v${v}-darwin-arm64.tar.gz`, binary: 'bin/node', runtime: 'node' },
  'win-x64': { launcher: 'start.bat', archive: (v) => `node-v${v}-win-x64.zip`, binary: 'node.exe', runtime: 'node.exe' }
};

const skip = (src: string) => basename(src) !== '.DS_Store';

// The repo's package.json carries a 0.0.0 placeholder; a release gets its real version stamped into the copy it ships.
// `version` is the tag (v1.2.3) or the bare number; anything else (a branch name for a test build) keeps the placeholder.
function stampVersion(file: string, version: string): void {
  const m = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(version);
  if (!m) return;
  const pkg = JSON.parse(readFileSync(file, 'utf8')) as { version: string };
  pkg.version = m[1] as string; // group 1 always matches when the pattern does
  writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
}

// Copies the allowlist and the target's launcher into outDir. Returns the copied top-level paths.
export function assemble({ root, outDir, target, version }: { root: string; outDir: string; target: string; version?: string }): string[] {
  const t = TARGETS[target];
  if (!t) throw new Error('unknown target: ' + target);
  if (!existsSync(join(root, 'dist', 'client', 'index.html'))) throw new Error('dist/client/index.html missing - run `npm run build` first');
  if (!existsSync(join(root, 'dist', 'server', 'index.js'))) throw new Error('dist/server/index.js missing - run `npm run build` first');
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const copied: string[] = [];
  for (const { path: p, optional } of INCLUDE) {
    const from = join(root, p);
    if (!existsSync(from)) {
      if (optional) continue;
      throw new Error('required release file missing: ' + p);
    }
    const to = join(outDir, p);
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to, { recursive: true, filter: skip });
    copied.push(p);
  }
  if (version) stampVersion(join(outDir, 'package.json'), version);
  const launcher = join(root, 'release', t.launcher);
  cpSync(launcher, join(outDir, t.launcher));
  chmodSync(join(outDir, t.launcher), 0o755);
  copied.push(t.launcher);
  return copied;
}

// Downloads the pinned Node archive for a target, verifies its SHA-256 against nodejs.org's
// SHASUMS256.txt, and copies the binary (plus Node's LICENSE) into outDir/runtime/.
export async function addRuntime({ outDir, target, version = NODE_VERSION, fetchFn = fetch, work = tmpdir() }: { outDir: string; target: string; version?: string; fetchFn?: typeof fetch; work?: string }): Promise<void> {
  const t = TARGETS[target];
  if (!t) throw new Error('unknown target: ' + target);
  const base = `https://nodejs.org/dist/v${version}/`;
  const file = t.archive(version);
  const sums = await (await fetchFn(base + 'SHASUMS256.txt')).text();
  const line = sums.split('\n').find((l) => l.trim().endsWith('  ' + file));
  if (!line) throw new Error('no checksum for ' + file);
  const expected = line.trim().split(/\s+/)[0];
  const res = await fetchFn(base + file);
  if (!res.ok) throw new Error('download failed: ' + file + ' HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  const actual = createHash('sha256').update(buf).digest('hex');
  if (actual !== expected) throw new Error('checksum mismatch for ' + file);

  const dir = join(work, 'stream-tool-node-' + target + '-' + process.pid);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const archive = join(dir, file);
  writeFileSync(archive, buf);
  if (file.endsWith('.zip')) execFileSync('unzip', ['-q', archive, '-d', dir]);
  else execFileSync('tar', ['-xzf', archive, '-C', dir]);
  const top = join(dir, file.replace(/\.(tar\.gz|zip)$/, ''));
  const runtime = join(outDir, 'runtime');
  mkdirSync(runtime, { recursive: true });
  cpSync(join(top, t.binary), join(runtime, t.runtime));
  chmodSync(join(runtime, t.runtime), 0o755);
  if (existsSync(join(top, 'LICENSE'))) cpSync(join(top, 'LICENSE'), join(runtime, 'LICENSE-node.txt'));
  rmSync(dir, { recursive: true, force: true });
}

// Throws when the assembled folder holds local data or a token-shaped string.
export function verifyClean(folder: string): void {
  const bad = scanTree(folder);
  if (bad.length) throw new Error('release leak check failed, refusing to zip:\n' + bad.join('\n'));
}

function zip(folder: string, zipPath: string): void {
  rmSync(zipPath, { force: true });
  execFileSync('zip', ['-qr', zipPath, basename(folder)], { cwd: dirname(folder) });
}

function arg(name: string, fallback: string): string | true {
  const i = process.argv.indexOf('--' + name);
  const value = process.argv[i + 1];
  return i === -1 ? fallback : (value && !value.startsWith('--') ? value : true);
}

async function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const version = String(arg('version', 'dev'));
  const out = resolve(root, String(arg('out', 'release-out')));
  const targets = String(arg('targets', Object.keys(TARGETS).join(','))).split(',');
  const withRuntime = !process.argv.includes('--no-runtime');
  mkdirSync(out, { recursive: true });
  for (const target of targets) {
    const name = `streaming-suite-${version}-${target}`;
    const folder = join(out, name);
    assemble({ root, outDir: folder, target, version });
    if (withRuntime) await addRuntime({ outDir: folder, target });
    verifyClean(folder);
    const zipPath = join(out, name + '.zip');
    zip(folder, zipPath);
    rmSync(folder, { recursive: true, force: true });
    console.log(zipPath, (statSync(zipPath).size / 1e6).toFixed(1) + ' MB');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(errorMessage(e)); process.exit(1); });
}
