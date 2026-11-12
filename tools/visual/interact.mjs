// Interaction screenshots (palette, row menu, dialog, mobile menu) against mocked API. Usage: node interact.mjs <outdir>
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const out = process.argv[2];
const ROUTES = [...EXTRA, ...FIX];
const b = await chromium.launch();
async function open(url, w = 1440, h = 900) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', url, e.message));
  await p.route('**/api/**', (r) => {
    const u = new URL(r.request().url());
    const hit = ROUTES.find(([re]) => re.test(u.pathname));
    if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["not mocked"]}' });
    const body = hit[1];
    return typeof body === 'string'
      ? r.fulfill({ status: 200, contentType: 'text/plain', body })
      : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await p.goto('https://panel.ofekassiag.com' + url, { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(400);
  return p;
}
let p = await open('/servers/srv');
await p.keyboard.press('Control+k');
await p.waitForTimeout(300);
await p.keyboard.type('back');
await p.waitForTimeout(200);
await p.screenshot({ path: `${out}/i-palette.png` });
await p.keyboard.press('Escape');
await p.keyboard.press('Shift+?');
await p.waitForTimeout(300);
await p.screenshot({ path: `${out}/i-shortcuts.png` });

p = await open('/servers/srv/files');
await p.getByRole('button', { name: /actions for server\.properties|server\.properties actions|More/i }).first().click().catch((e) => console.log('row menu', e.message.slice(0, 120)));
await p.waitForTimeout(300);
await p.screenshot({ path: `${out}/i-rowmenu.png` });
await p.keyboard.press('Escape');
await p.getByRole('button', { name: 'New folder' }).click();
await p.waitForTimeout(300);
await p.screenshot({ path: `${out}/i-dialog.png` });

p = await open('/servers/srv', 390, 844);
await p.getByRole('button', { name: 'Open menu' }).click().catch((e) => console.log('menu', e.message.slice(0, 120)));
await p.waitForTimeout(400);
await p.screenshot({ path: `${out}/i-mobile-menu.png` });
await b.close();
console.log('done');
