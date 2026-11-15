// The design-system gallery (/ds) in Dark, Light and Charcoal at desktop and phone width: screenshots + axe with
// colour contrast. Exit code 1 on any serious/critical violation or page error. Usage: ./run.sh ds.mjs out/
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { axe, open, ORIGIN, serve, SIZES, THEMES } from './lib.mjs';

const out = process.argv[2] ?? 'out';
await mkdir(out, { recursive: true });
const b = await chromium.launch();
let bad = 0;
for (const theme of THEMES) {
  for (const [width, height, tag] of SIZES) {
    const { ctx, page, errors } = await open(b, { theme, width, height });
    await serve(page);
    await page.goto(`${ORIGIN}/ds`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.thp');
    const shown = await page.evaluate(() => document.documentElement.dataset.theme);
    if (shown !== theme) errors.push(`theme is ${shown}, wanted ${theme}`);
    await page.screenshot({ path: `${out}/ds-${theme}-${tag}.png`, fullPage: true });
    const v = await axe(page);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (wide) errors.push('horizontal scroll');
    if (v.length || errors.length) bad++;
    console.log(theme.padEnd(8), tag.padEnd(7), v.length ? `axe: ${v.join(' ; ')}` : 'axe ok', errors.length ? `| ${errors.join(' || ')}` : '');
    await ctx.close();
  }
}
// Dialogs are portalled: open one and check it too (dark + light).
for (const theme of ['dark', 'light']) {
  const { ctx, page, errors } = await open(b, { theme, width: 1440, height: 900 });
  await serve(page);
  await page.goto(`${ORIGIN}/ds`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Delete…' }).click();
  await page.waitForSelector('[role=dialog]');
  await page.screenshot({ path: `${out}/ds-${theme}-dialog.png` });
  const v = await axe(page);
  if (v.length || errors.length) bad++;
  console.log(theme.padEnd(8), 'dialog ', v.length ? `axe: ${v.join(' ; ')}` : 'axe ok', errors.length ? `| ${errors.join(' || ')}` : '');
  await ctx.close();
}
await b.close();
process.exit(bad ? 1 : 0);
