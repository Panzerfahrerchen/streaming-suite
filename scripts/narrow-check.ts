// npm run narrow  ->  visits every control panel screen at four widths and fails when anything scrolls sideways:
// the page itself, or any element with its own horizontal scroll. Below 900 px it also opens the compact menu, and it checks the menu button is only there below 900 px.
// Needs `npm run build` first; uses the same throwaway server as `npm run shots` (nothing of yours is touched).
import { pathToFileURL } from 'node:url';
import { chromium, type Browser } from 'playwright-core';
import { startSandbox } from './sandbox.ts';
import { findOverflow } from './find-overflow.ts';

export const WIDTHS = [320, 480, 560, 600, 720, 768, 1024]; // includes the edges of the layout breakpoints (559, 599, 719, 899)
const COMPACT_BELOW = 900; // the nav is a menu below this width, a sidebar from it

const post = (base: string, path: string, body: unknown) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body)
});

async function main(): Promise<void> {
  const sandbox = await startSandbox();
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await sandbox.stop(); process.exit(130); });
  let browser: Browser | undefined;
  const failures: string[] = [];
  try {
    browser = await chromium.launch({ channel: 'chrome' });
    const scenes = Object.keys(await (await fetch(sandbox.base + '/api/scenes')).json() as Record<string, unknown>);
    const { version } = await (await fetch(sandbox.base + '/api/setup')).json() as { version: string };
    await post(sandbox.base, '/api/setup', { started: true, completed: true, lastVersion: version });
    const routes = ['/control/', ...scenes.map((id) => '/control/scenes/' + id + '/'), '/control/alerts/', '/control/commands/',
      '/control/setup/', '/control/setup/look/', '/control/setup/stinger/', '/control/update/'];
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      for (const route of routes) {
        await page.goto(sandbox.base + route, { waitUntil: 'networkidle' });
        await page.evaluate(() => document.fonts.ready);
        const check = async (state: string) => {
          const found = await page.evaluate(`(${findOverflow.toString()})(document)`) as string[];
          for (const sel of found) failures.push(`${route} @ ${width}${state}: ${sel}`);
        };
        await check('');
        const menu = page.locator('.menu-btn');
        const menuShown = await menu.isVisible();
        const hasNav = route !== '/control/update/'; // the update screen has no nav
        if (hasNav && menuShown !== width < COMPACT_BELOW) failures.push(`${route} @ ${width}: the menu button is ${menuShown ? 'visible' : 'missing'}`);
        if (menuShown) { await menu.click(); await check(' (menu open)'); }
      }
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close();
    await sandbox.stop();
  }
  if (failures.length) { console.error(failures.join('\n') + '\n\nhorizontal overflow found'); process.exit(1); }
  console.log('no horizontal overflow at ' + WIDTHS.join(', ') + ' px');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
