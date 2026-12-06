// Shared helper: start the built prod server (dist/server/) on a spare port, open Chrome via
// playwright-core, run fn(page, base), then clean up. Run `npm run build` first.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright-core';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export async function withPage<T>(fn: (page: Page, base: string) => Promise<T>, { width = 1920, height = 1080 }: { width?: number; height?: number } = {}): Promise<T> {
  const port = process.env.EXPORT_PORT || '4010';
  const base = 'http://localhost:' + port;
  if (!existsSync(ROOT + 'dist/server/index.js')) throw new Error('dist/server/index.js missing - run `npm run build` first');
  const server = spawn('node', ['dist/server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: port }, stdio: 'ignore' });
  let exited = false;
  server.once('exit', () => { exited = true; });
  let browser: Browser | undefined;
  try {
    for (let i = 0; ; i++) {
      if (exited) throw new Error('the server exited during start (is port ' + port + ' busy?)');
      try { if ((await fetch(base + '/api/scenes')).ok) break; } catch (_) { /* not up yet */ }
      if (i > 50) throw new Error('server did not start on ' + base);
      await new Promise((r) => setTimeout(r, 100));
    }
    browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width, height } });
    return await fn(page, base);
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}
