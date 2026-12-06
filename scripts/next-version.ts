// Release version helper for the Release workflow.
//   node scripts/next-version.ts <latest-tag|""> <patch|minor|major>   -> prints the next vX.Y.Z
//   node scripts/next-version.ts --check <version>                     -> exit 1 unless vX.Y.Z
import { fileURLToPath } from 'node:url';
import { errorMessage } from '../server/errors.ts';

const VERSION = /^v(\d+)\.(\d+)\.(\d+)$/;

export const isVersion = (v: unknown) => typeof v === 'string' && VERSION.test(v);

export function nextVersion(latest: string | null | undefined, bump: string | undefined): string {
  if (!(['patch', 'minor', 'major'] as (string | undefined)[]).includes(bump)) throw new Error('unknown bump: ' + bump);
  const m = VERSION.exec(latest || 'v0.0.0');
  if (!m) throw new Error('latest tag is not vX.Y.Z: ' + latest);
  let [major = 0, minor = 0, patch = 0] = m.slice(1).map(Number); // the pattern always yields three numbers
  if (bump === 'major') { major += 1; minor = 0; patch = 0; }
  else if (bump === 'minor') { minor += 1; patch = 0; }
  else patch += 1;
  return `v${major}.${minor}.${patch}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const [a, b] = process.argv.slice(2);
    if (a === '--check') { if (!isVersion(b)) throw new Error('not a version (expected vX.Y.Z): ' + b); }
    else console.log(nextVersion(a, b));
  } catch (e) { console.error(errorMessage(e)); process.exit(1); }
}
