import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// The folder holding package.json, config/ and public/. This file runs from server/ (tests, dev plugin)
// and from dist/server/ (build, release), so it walks up instead of counting `..`.
function findAppRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('app root (package.json) not found');
    dir = parent;
  }
  return dir;
}

export const APP_ROOT = findAppRoot();
