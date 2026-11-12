import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
const out = process.argv[2];
const only = process.argv[3];
const theme = process.env.THEME; // 'light' to shoot the light theme
import { EXTRA } from './extra.mjs';
const ROUTES = [...EXTRA, ...FIX];
const pages = [
  ['dashboard', '/'],
  ['console', '/servers/srv'],
  ['files', '/servers/srv/files'],
  ['properties', '/servers/srv/properties'],
  ['backups', '/servers/srv/backups'],
  ['schedules', '/servers/srv/schedules'],
  ['users', '/servers/srv/users'],
  ['startup', '/servers/srv/startup'],
  ['settings', '/servers/srv/settings'],
  ['network', '/servers/srv/network'],
  ['account', '/me'],
  ['history', '/servers/srv/history'],
  ['trash', '/servers/srv/trash'],
  ['players', '/servers/srv/players'],
  ['addons', '/servers/srv/addons'],
  ['activity', '/servers/srv/activity'],
  ['databases', '/servers/srv/databases'],
  ['market', '/market'],
  ['instances', '/servers/srv/instances'],
];
const b = await chromium.launch();
for (const [w, h, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
  for (const [name, url] of pages) {
    if (only && !name.includes(only)) continue;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, ...(process.env.FORCED ? { forcedColors: 'active' } : {}) });
    const p = await ctx.newPage();
    if (theme) await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), theme);
    const errs = [];
    p.on('pageerror', (e) => errs.push(`pageerror ${e.message}`));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text()) && errs.push(m.text().slice(0, 200)));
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
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${out}/${process.env.FORCED ? 'hc-' : ''}${theme ? `${theme}-` : ''}${tag}-${name}.png`, fullPage: tag === 'd' });
    if (errs.length) console.log(tag, name, errs.join(' || '));
    await ctx.close();
  }
}
await b.close();
console.log('done');
