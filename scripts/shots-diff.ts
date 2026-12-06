// npm run shots:diff  ->  compares exports/shots/baseline with exports/shots/current, byte for
// byte (zero tolerance: a refactor must not change a pixel). Exit 1 on any difference.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const A = process.argv[2] || 'exports/shots/baseline';
const B = process.argv[3] || 'exports/shots/current';

const walk = (dir: string, base = dir): string[] => !existsSync(dir) ? [] : readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p, base) : [p.slice(base.length + 1)];
});
const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

const a = new Set(walk(A));
const b = new Set(walk(B));
if (!a.size) { console.error('No baseline in ' + A + ' - run `npm run shots:baseline` on main first.'); process.exit(2); }
const problems = [
  ...[...a].filter((f) => !b.has(f)).map((f) => 'missing in ' + B + ': ' + f),
  ...[...b].filter((f) => !a.has(f)).map((f) => 'new in ' + B + ': ' + f),
  ...[...a].filter((f) => b.has(f) && sha(join(A, f)) !== sha(join(B, f))).map((f) => 'differs: ' + f)
];
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('all ' + a.size + ' screenshots identical');
