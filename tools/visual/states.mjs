// axe (incl. colour contrast) in interactive states the page-level check never opens. Usage: node states.mjs
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const ROUTES = [...EXTRA, ...FIX];
const AXE = readFileSync(new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const states = [
  ['palette', '/servers/srv', async (p) => { await p.keyboard.press('Control+k'); await p.keyboard.type('ba'); }],
  ['shortcuts', '/servers/srv', async (p) => { await p.locator('body').click({ position: { x: 5, y: 400 } }); await p.keyboard.press('Shift+?'); }],
  ['row menu', '/servers/srv/files', async (p) => { await p.getByRole('button', { name: 'Actions for server.properties' }).click(); }],
  ['dialog', '/servers/srv/files', async (p) => { await p.getByRole('button', { name: 'New folder' }).click(); }],
  ['account menu', '/', async (p) => { await p.locator('button[aria-label="Account menu"]:visible').first().click(); }],
  ['mobile menu', '/servers/srv', async (p) => { if (process.env.MOBILE) await p.getByRole('button', { name: 'Open menu' }).click(); }],
  ['console hints', '/servers/srv', async (p) => { await p.getByLabel('Console command').fill('ga'); }],
  ['editor search', '/servers/srv/files?edit=%2Fserver.properties', async (p) => { await p.locator('.cm-content').click(); await p.keyboard.press('Control+f'); }],
  ['schedule step menu', '/servers/srv/schedules/s', async (p) => { await p.getByRole('button', { name: /^Actions for/ }).first().click(); }],
  ['database details', '/servers/srv/databases', async (p) => { await p.getByRole('button', { name: 'Actions for s1_stats' }).click(); await p.getByRole('menuitem', { name: 'Details' }).click(); await p.getByRole('button', { name: 'Browse tables' }).click(); }],
  ['upload panel', '/servers/srv/files', async (p) => { await p.locator('input[type=file]').first().setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }); }],
];
const b = await chromium.launch();
let total = 0;
for (const theme of ['dark', 'light']) {
  for (const [name, url, act] of states) {
    const ctx = await b.newContext({ viewport: process.env.MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
    await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), theme);
    const p = await ctx.newPage();
    await p.route('**/api/**', (r) => {
      const u = new URL(r.request().url());
      const hit = ROUTES.find(([re]) => re.test(u.pathname));
      if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["x"]}' });
      return typeof hit[1] === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hit[1]) });
    });
    await p.goto('https://panel.ofekassiag.com' + url, { waitUntil: 'networkidle' });
    try { await act(p); } catch (e) { console.log(theme, name, 'could not open:', e.message.slice(0, 100)); }
    await p.waitForTimeout(400);
    await p.evaluate(AXE);
    const v = await p.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.flatMap((x) => x.nodes.slice(0, 3).map((n) => `${x.id} ${n.target.join(' ')} :: ${(n.any[0]?.message ?? n.failureSummary ?? '').slice(0, 140)}`)));
    total += v.length;
    if (v.length) console.log(theme, name, '\n  ' + v.join('\n  '));
    await ctx.close();
  }
}
console.log('violations:', total);
await b.close();
