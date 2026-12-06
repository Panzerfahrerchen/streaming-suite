// Alert sounds live in public/brand/sounds/ and are served from there at request time, so a sound
// dropped into the folder works without a rebuild (also in a downloaded release).
import fs from 'fs';
import path from 'path';

const SOUND_EXT = /\.(mp3|wav|ogg|m4a)$/i;

const soundsDir = (root: string) => path.join(root, 'public', 'brand', 'sounds');

function listSounds(root: string): string[] {
  const dir = soundsDir(root);
  try {
    return fs.readdirSync(dir)
      .filter((f) => SOUND_EXT.test(f) && fs.statSync(path.join(dir, f)).isFile())
      .sort();
  } catch (e) { return []; }
}

// The absolute path of a sound by plain file name, or null. Anything that is not a bare audio
// file name inside the folder (separators, dot segments, NUL, symlinks pointing elsewhere) is refused.
function resolveSound(root: string, name: unknown): string | null {
  if (typeof name !== 'string' || !/^[^/\\\0]+$/.test(name) || name === '.' || name === '..' || !SOUND_EXT.test(name)) return null;
  try {
    const dir = fs.realpathSync(soundsDir(root));
    const file = fs.realpathSync(path.join(dir, name));
    if (!file.startsWith(dir + path.sep) || !fs.statSync(file).isFile()) return null;
    return path.join(soundsDir(root), name);
  } catch (e) { return null; }
}

export { listSounds, resolveSound, SOUND_EXT };
