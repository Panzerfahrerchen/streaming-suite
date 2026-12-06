// Release leak scanner: run on the assembled release folder before it is zipped.
// scanTree(dir) returns the relative paths of offenders:
//   - anything under local/ (the user's data dir never ships)
//   - any token-shaped string (30+ chars of [A-Za-z0-9_-] mixing lower, upper and digits) in a
//     text file outside dist/client/ and public/.
// dist/client/ is exempt from the token check because minified bundles contain long identifiers and
// hashes (the compiled server in dist/server/ stays scanned); public/ holds binary assets and fonts.
// Binary files (NUL bytes) are skipped.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const TOKEN = /[A-Za-z0-9_-]{30,}/g;
const EXEMPT = ['dist/client/', 'public/'];

// Twitch tokens and client secrets are exactly 30 chars of [a-z0-9]. A run of exactly 30 (word
// boundaries on both sides, so 32/40-char md5/sha hex digests never match) holding a digit and a
// letter. Checked on the real release tree: no false positives.
const TWITCH_SHAPE = /\b[a-z0-9]{30}\b/g;

function tokenShaped(text: string): boolean {
  for (const m of text.match(TWITCH_SHAPE) || []) {
    if (/\d/.test(m) && /[a-z]/.test(m)) return true;
  }
  for (const m of text.match(TOKEN) || []) {
    if (/[a-z]/.test(m) && /[A-Z]/.test(m) && /\d/.test(m)) return true;
  }
  return false;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

export function scanTree(dir: string): string[] {
  const bad: string[] = [];
  for (const file of walk(dir)) {
    const rel = relative(dir, file).split(sep).join('/');
    if (rel === 'local' || rel.startsWith('local/')) { bad.push(rel); continue; }
    const buf = readFileSync(file);
    const text = buf.toString('latin1');
    if (EXEMPT.some((e) => rel.startsWith(e)) || buf.includes(0)) continue;
    if (tokenShaped(text)) bad.push(rel);
  }
  return bad.sort();
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: node scripts/check-release-secrets.ts <dir>'); process.exit(2); }
  const bad = scanTree(dir);
  if (bad.length) { console.error('release leak check failed:\n' + bad.join('\n')); process.exit(1); }
  console.log('release leak check passed');
}
