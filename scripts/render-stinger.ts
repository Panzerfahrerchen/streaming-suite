// npm run render:stinger [-- --out <file>]
// Re-renders the stinger (the double sweep) from /render/stinger/?t=<ms>: 39 frames at
// 60 fps on a transparent 1920x1080 page, encoded as VP9 with alpha. The look is neutral and the same for
// every user, so this only runs when the animation itself changes. It overwrites public/stinger/stinger.webm
// unless --out is given. The committed webm works without ffmpeg; this script is only for regenerating it.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { withPage } from './serve.ts';

// Same numbers as src/stinger/geometry.ts (pinned by its test); this script is plain Node ESM
// kept as literals so it has no dependency on the app source.
const FPS = 60;
const FRAME_COUNT = 39; // 650 ms

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const outArg = process.argv.indexOf('--out');
// a missing value after --out throws in resolve, as before
const out = resolve(outArg > -1 ? process.argv[outArg + 1] as string : join(ROOT, 'public', 'stinger', 'stinger.webm'));

if (spawnSync('ffmpeg', ['-version']).error) {
  console.error('ffmpeg was not found on your PATH. Install it (macOS: brew install ffmpeg) to re-render.\n'
    + 'The committed public/stinger/stinger.webm still works without it.');
  process.exit(1);
}
if (!existsSync(join(ROOT, 'dist', 'client', 'index.html'))) {
  console.error('dist/client/ is missing. Run "npm run build" first.');
  process.exit(1);
}

const frames = mkdtempSync(join(tmpdir(), 'stinger-'));
try {
  await withPage(async (page, base) => {
    await page.goto(base + '/render/stinger/');
    await page.waitForFunction(() => typeof window.__setT === 'function');
    for (let i = 0; i < FRAME_COUNT; i++) {
      await page.evaluate((t: number) => (window.__setT as (ms: number) => Promise<void>)(t), (i / FPS) * 1000);
      await page.screenshot({ path: join(frames, 'f' + String(i).padStart(3, '0') + '.png'), omitBackground: true });
    }
  });

  mkdirSync(resolve(out, '..'), { recursive: true });
  const enc = spawnSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frames, 'f%03d.png'),
    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '30', '-auto-alt-ref', '0',
    '-metadata:s:v:0', 'alpha_mode=1', out
  ], { stdio: 'inherit' });
  if (enc.status !== 0) { console.error('ffmpeg failed.'); process.exit(1); }
  console.log('wrote ' + out);
} finally {
  rmSync(frames, { recursive: true, force: true });
}
