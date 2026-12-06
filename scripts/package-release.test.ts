import { describe, it, expect, beforeEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assemble, addRuntime, verifyClean, INCLUDE, TARGETS } from './package-release.ts';
import { scanTree } from './check-release-secrets.ts';

let root;
let out;
const put = (rel, body = 'x') => { mkdirSync(join(root, rel, '..'), { recursive: true }); writeFileSync(join(root, rel), body); };

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'rel-root-'));
  out = join(mkdtempSync(join(tmpdir(), 'rel-out-')), 'pkg');
  for (const f of ['dist/client/index.html', 'dist/client/assets/app.js', 'dist/server/index.js', 'dist/server/api.js', 'dist/server/staticFile.js', 'dist/server/chat/client.js', 'dist/server/twitch/index.js', 'dist/server/obs/index.js', 'dist/server/secrets/index.js',
    'config/twitch.json', 'config/scenes.json', 'config/state.example.json', 'package.json', 'README.md', 'LICENSE', 'release/start.command', 'release/start.bat']) put(f);
  // local / dev things that must never ship
  for (const f of ['state.json', 'local/twitch.json', 'node_modules/x/index.js', '.git/config', 'src/main.jsx', 'server/index.js', 'docs/plan.md', '.env', 'exports/a.png']) put(f, 'SECRET');
});

describe('assemble version stamp', () => {
  const shipped = () => JSON.parse(readFileSync(join(out, 'package.json'), 'utf8'));
  beforeEach(() => { put('package.json', JSON.stringify({ name: 'streaming-suite', version: '0.0.0', scripts: { start: 'x' } })); });

  it('stamps a tag into the shipped package.json and leaves the source alone', () => {
    assemble({ root, outDir: out, target: 'darwin-arm64', version: 'v1.2.3' });
    expect(shipped()).toEqual({ name: 'streaming-suite', version: '1.2.3', scripts: { start: 'x' } });
    expect(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version).toBe('0.0.0');
  });
  it('accepts a bare number and a prerelease', () => {
    assemble({ root, outDir: out, target: 'darwin-arm64', version: '2.0.0-rc.1' });
    expect(shipped().version).toBe('2.0.0-rc.1');
  });
  it('keeps the placeholder for no version, a branch name or junk', () => {
    for (const v of [undefined, 'main', 'dev', 'v1.2', 'v1.2.3; rm -rf /']) {
      assemble({ root, outDir: out, target: 'darwin-arm64', version: v });
      expect(shipped().version).toBe('0.0.0');
    }
  });
});

describe('assemble', () => {
  it('copies the app and the target launcher', () => {
    assemble({ root, outDir: out, target: 'darwin-arm64' });
    for (const f of ['dist/client/index.html', 'dist/server/index.js', 'dist/server/api.js', 'dist/server/chat/client.js', 'dist/server/twitch/index.js', 'config/twitch.json', 'config/state.example.json', 'start.command']) {
      expect(existsSync(join(out, f)), f).toBe(true);
    }
    expect(existsSync(join(out, 'start.bat'))).toBe(false);
  });

  it('ships the LICENSE and refuses to build a release without it', () => {
    assemble({ root, outDir: out, target: 'darwin-arm64' });
    expect(existsSync(join(out, 'LICENSE'))).toBe(true);
    rmSync(join(root, 'LICENSE'));
    expect(() => assemble({ root, outDir: out, target: 'darwin-arm64' })).toThrow(/LICENSE/);
  });

  it('never includes local data or dev files (state.json, local/, node_modules, src, .git, .env)', () => {
    assemble({ root, outDir: out, target: 'win-x64' });
    for (const f of ['state.json', 'local', 'node_modules', 'src', 'server', '.git', '.env', 'docs', 'exports']) {
      expect(existsSync(join(out, f)), f).toBe(false);
    }
    expect(existsSync(join(out, 'start.bat'))).toBe(true);
  });

  it('skips .DS_Store files', () => {
    put('dist/client/.DS_Store');
    assemble({ root, outDir: out, target: 'darwin-arm64' });
    expect(readdirSync(join(out, 'dist', 'client'))).not.toContain('.DS_Store');
  });

  it('fails clearly when dist is not built or a required file is missing', () => {
    expect(() => assemble({ root: mkdtempSync(join(tmpdir(), 'rel-empty-')), outDir: out, target: 'darwin-arm64' })).toThrow(/npm run build/);
    mkdirSync(join(root, 'dist', 'client'), { recursive: true });
    writeFileSync(join(root, 'dist/client/index.html'), 'x');
    rmSync(join(root, 'dist/server'), { recursive: true });
    expect(() => assemble({ root, outDir: out, target: 'darwin-arm64' })).toThrow(/dist\/server/);
  });

  it('rejects an unknown target', () => {
    expect(() => assemble({ root, outDir: out, target: 'plan9' })).toThrow(/unknown target/);
  });

  it('allowlist never names local state', () => {
    const names = INCLUDE.map((i) => i.path);
    expect(names).not.toContain('state.json');
    expect(names.some((n) => n.startsWith('local'))).toBe(false);
    expect(Object.keys(TARGETS)).toEqual(['darwin-arm64', 'win-x64']);
  });
});

describe('addRuntime', () => {
  it('refuses a download whose checksum does not match', async () => {
    const file = TARGETS['darwin-arm64'].archive('9.9.9');
    const fetchFn = async (url) => (url.endsWith('SHASUMS256.txt')
      ? { text: async () => `${'0'.repeat(64)}  ${file}\n` }
      : { ok: true, arrayBuffer: async () => Buffer.from('not node').buffer.slice(0, 8) });
    await expect(addRuntime({ outDir: out, target: 'darwin-arm64', version: '9.9.9', fetchFn })).rejects.toThrow(/checksum mismatch/);
  });

  it('fails when the checksum list does not mention the archive', async () => {
    const fetchFn = async () => ({ text: async () => 'abc  something-else.tar.gz\n' });
    await expect(addRuntime({ outDir: out, target: 'win-x64', version: '9.9.9', fetchFn })).rejects.toThrow(/no checksum/);
  });
});

describe('release leak guards', () => {
  const SENT = 'SENTINEL-SECRET-VALUE-1234567890abcdef';

  it('ships the compiled server with the secrets module the api requires', () => {
    expect(INCLUDE.some((i) => i.path === 'dist')).toBe(true); // dist/ holds client and server
    // the TypeScript/JS sources of the server never ship, only the compiled output
    expect(INCLUDE.map((i) => i.path)).not.toContain('server');
  });

  it('scanTree passes a clean tree, including long lowercase identifiers and dist bundles', () => {
    put('dist/server/secrets/index.js', 'const some_really_long_identifier_name_without_digits = 1;');
    put('dist/client/assets/app.js', 'var a="' + SENT + '"');
    assemble({ root, outDir: out, target: 'darwin-arm64' });
    expect(scanTree(out)).toEqual([]);
  });

  it('flags anything under local/', () => {
    assemble({ root, outDir: out, target: 'darwin-arm64' });
    mkdirSync(join(out, 'local'), { recursive: true });
    writeFileSync(join(out, 'local', 'x.json'), '{}');
    expect(scanTree(out)).toEqual(['local/x.json']);
  });

  it('flags a token-shaped string outside dist/client/ and public/', () => {
    assemble({ root, outDir: out, target: 'darwin-arm64' });
    writeFileSync(join(out, 'dist/server', 'twitch', 'index.js'), 'const t = "' + SENT + '";');
    expect(scanTree(out)).toEqual(['dist/server/twitch/index.js']);
  });

  it('verifyClean throws on offenders and names them', () => {
    assemble({ root, outDir: out, target: 'darwin-arm64' });
    writeFileSync(join(out, 'dist/server', 'twitch', 'index.js'), SENT);
    expect(() => verifyClean(out)).toThrow(/dist\/server\/twitch\/index\.js/);
    writeFileSync(join(out, 'dist/server', 'twitch', 'index.js'), 'ok');
    expect(() => verifyClean(out)).not.toThrow();
  });

  it('flags a 30-char lowercase alphanumeric credential, but not words or md5/sha hex digests', () => {
    assemble({ root, outDir: out, target: 'darwin-arm64' });
    writeFileSync(join(out, 'dist/server', 'twitch', 'index.js'), 'x = "abcd1234efgh5678ijkl9012mnop34"');
    expect(scanTree(out)).toEqual(['dist/server/twitch/index.js']);
    writeFileSync(join(out, 'dist/server', 'twitch', 'index.js'), 'a "internationalizationlocalisation" b md5 d41d8cd98f00b204e9800998ecf8427e sha1 da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(scanTree(out)).toEqual([]);
  });

});
