// npm run shots [-- --out <dir>]  ->  <dir>/{scenes,panel,wizard}/<name>.png
// Renders every scene (1920x1080), every control panel screen and the setup wizard and update
// check (1440x900), plus a few panel screens at phone and dock width, against a throwaway server, so the output does not depend on your own
// state.json, local/ or keychain. Default dir is exports/shots/current; `npm run shots:baseline`
// writes exports/shots/baseline. Compare the two with `npm run shots:diff`.
// Animations are disabled and reduced motion is emulated so two runs of the same build match.
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { startSandbox } from './sandbox.ts';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(name);
  const value = process.argv[i + 1];
  return i > -1 && value ? value : fallback;
};
const OUT = arg('--out', 'exports/shots/current');
const SCENE_SIZE = { width: 1920, height: 1080 };
const PANEL_SIZE = { width: 1440, height: 900 };
const FIXED_TIME = new Date('2026-01-15T12:00:00Z'); // clocks, countdowns and relative times render the same on every run

const post = (base: string, path: string, body: unknown) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body)
});

rmSync(OUT, { recursive: true, force: true });
for (const g of ['scenes', 'panel', 'panel-narrow', 'wizard']) mkdirSync(join(OUT, g), { recursive: true });

const sandbox = await startSandbox();
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await sandbox.stop(); process.exit(130); });
let browser: Browser | undefined;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const shoot = async (group: string, name: string, path: string, { size, ready, settle = 1200, before }: { size: { width: number; height: number }; ready?: string; settle?: number; before?: (page: Page) => Promise<void> }) => {
    const ctx = await (browser as Browser).newContext({ viewport: size, reducedMotion: 'reduce', deviceScaleFactor: 1 });
    await ctx.clock.setFixedTime(FIXED_TIME);
    const page = await ctx.newPage();
    await page.goto(sandbox.base + path, { waitUntil: 'networkidle' });
    if (ready) await page.waitForSelector(ready);
    await page.evaluate(() => document.fonts.ready);
    if (before) await before(page);
    await page.waitForTimeout(settle);
    // The Live countdown is the one thing that ticks with real time; its digits are masked.
    await page.screenshot({
      path: join(OUT, group, name + '.png'), animations: 'disabled',
      mask: [page.getByText(/^\d\d:\d\d$/)], maskColor: '#ff00ff'
    });
    await ctx.close();
    console.log(join(group, name + '.png'));
  };

  const scenes = Object.keys(await (await fetch(sandbox.base + '/api/scenes')).json());
  for (const id of scenes) await shoot('scenes', id, '/scenes/' + id + '/', { size: SCENE_SIZE, ready: '#scene-root', settle: 2600 });

  // Fresh install: the wizard steps. Nothing is saved, so every step renders its empty state.
  for (const step of ['', 'twitch', 'obs', 'look', 'done']) {
    await shoot('wizard', step || 'start', '/control/wizard/' + (step ? step + '/' : ''), { size: PANEL_SIZE });
  }

  // Mark setup done for this version, then the panel and the update check.
  const { version } = await (await fetch(sandbox.base + '/api/setup')).json();
  await post(sandbox.base, '/api/setup', { started: true, completed: true, lastVersion: version });
  const panel: [string, string][] = [['live', '/control/'], ...scenes.map((id): [string, string] => ['scene-' + id, '/control/scenes/' + id + '/']),
    ['alerts', '/control/alerts/'], ['commands', '/control/commands/'],
    ['setup', '/control/setup/'], ['setup-look', '/control/setup/look/'], ['setup-stinger', '/control/setup/stinger/']];
  for (const [name, path] of panel) await shoot('panel', name, path, { size: PANEL_SIZE });
  await shoot('panel', 'update-check', '/control/update/', { size: PANEL_SIZE, settle: 4000 });

  // Narrow windows (phone, OBS dock): the compact nav, the browser-source row, the stacked command rows.
  for (const width of [390, 820]) {
    const narrowScreens: [string, string][] = [['live', '/control/'], ['scene-starting', '/control/scenes/starting/'], ['commands', '/control/commands/'], ['alerts', '/control/alerts/']];
    for (const [name, path] of narrowScreens) {
      await shoot('panel-narrow', name + '-' + width, path, { size: { width, height: 900 } });
    }
  }
  await shoot('panel-narrow', 'live-390-menu', '/control/', { size: { width: 390, height: 900 }, before: async (page) => { await page.click('.menu-btn'); } });
} finally {
  if (browser) await browser.close();
  await sandbox.stop();
}
