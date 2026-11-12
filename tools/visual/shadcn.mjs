// shadcn/ui (Radix) components in the real browser: row menu as a phone bottom sheet, an open Select (desktop and
// phone), a Select inside a dialog, and the sign-in card, in both themes. Usage: node shadcn.mjs <outdir>
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const out = process.argv[2];
const ROUTES = [...EXTRA, ...FIX];
const b = await chromium.launch();
async function open(url, { w = 1440, h = 900, theme = 'dark' } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: theme });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', url, e.message));
  p.on('console', (m) => m.type() === 'error' && /Content Security|Refused/.test(m.text()) && console.log('CSP', m.text()));
  await p.route('**/api/**', (r) => {
    const u = new URL(r.request().url());
    if (url === '/login' && u.pathname === '/api/client/account') return r.fulfill({ status: 401, body: '{}' });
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
for (const theme of ['dark', 'light']) {
  let p = await open('/servers/srv/files', { w: 390, h: 844, theme });
  await p.getByRole('button', { name: /actions for server\.properties/i }).first().click().catch((e) => console.log('sheet', e.message.slice(0, 100)));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/s-${theme}-sheet.png` });

  p = await open('/servers/srv/startup', { theme });
  await p.getByRole('combobox', { name: 'Docker image' }).first().click().catch((e) => console.log('select', e.message.slice(0, 100)));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/s-${theme}-select.png` });
  await p.keyboard.press('ArrowDown');
  await p.waitForTimeout(150);
  await p.screenshot({ path: `${out}/s-${theme}-select-kbd.png` });

  p = await open('/servers/srv/startup', { w: 390, h: 844, theme });
  await p.getByRole('combobox', { name: 'Docker image' }).first().click().catch((e) => console.log('select m', e.message.slice(0, 100)));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/s-${theme}-select-m.png` });

  p = await open('/servers/srv/files', { theme });
  await p.getByRole('checkbox', { name: 'Select all' }).click().catch(() => {});
  await p.getByRole('toolbar').getByRole('button', { name: 'Compress' }).click().catch((e) => console.log('compress', e.message.slice(0, 100)));
  await p.waitForTimeout(300);
  await p.getByRole('combobox', { name: 'Format' }).click().catch((e) => console.log('format', e.message.slice(0, 100)));
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/s-${theme}-dialog-select.png` });

  p = await open('/login', { theme });
  await p.screenshot({ path: `${out}/s-${theme}-login.png` });
}
await b.close();
console.log('done');
