// Every page with the API failing: account + server load, everything else answers 500 / 403 / garbage JSON / hangs.
// Flags page crashes (route error screen, uncaught errors), blank main areas and stuck spinners. Usage: node failures.mjs
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const ROUTES = [...EXTRA, ...FIX];
const KEEP = [/^\/api\/client\/account$/, /^\/api\/client\/servers\/srv$/, /^\/api\/settings$/, /^\/api\/client\/permissions$/];
const pages = ['/', '/activity', '/market', '/me', '/me?tab=security', '/me?tab=passkeys', '/me?tab=ssh', '/me?tab=api', '/me?tab=sessions', '/servers/srv', '/servers/srv/files', '/servers/srv/files?edit=%2Fserver.properties', '/servers/srv/properties', '/servers/srv/players', '/servers/srv/backups', '/servers/srv/schedules', '/servers/srv/schedules/s', '/servers/srv/users', '/servers/srv/settings', '/servers/srv/network', '/servers/srv/network?tab=firewall', '/servers/srv/startup', '/servers/srv/databases', '/servers/srv/activity', '/servers/srv/history', '/servers/srv/trash', '/servers/srv/addons', '/servers/srv/instances', '/popout/srv'];
const MODES = (process.env.MODES ?? '500,403,junk').split(',');
const b = await chromium.launch();
let bad = 0;
for (const mode of MODES) {
  for (const url of pages) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
    await p.route('**/api/**', (r) => {
      const u = new URL(r.request().url());
      if (KEEP.some((re) => re.test(u.pathname))) {
        const hit = ROUTES.find(([re]) => re.test(u.pathname));
        if (hit) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hit[1]) });
      }
      if (mode === 'hang') return; // never answered
      if (mode === 'junk') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"unexpected":true}' });
      return r.fulfill({ status: Number(mode), contentType: 'application/json', body: JSON.stringify({ errors: [`fake ${mode}`] }) });
    });
    await p.goto('https://panel.ofekassiag.com' + url, { waitUntil: mode === 'hang' ? 'domcontentloaded' : 'networkidle', timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(mode === 'hang' ? 3000 : 800);
    const r = await p.evaluate(() => {
      const main = document.querySelector('main');
      const text = (main?.innerText ?? document.body.innerText).trim();
      return {
        crashed: /Something went wrong on this page|Unexpected Application Error/.test(document.body.innerText),
        blank: text.length < 3,
        text: text.replace(/\s+/g, ' ').slice(0, 110),
      };
    });
    const issues = [];
    if (r.crashed) issues.push('route error screen');
    if (r.blank) issues.push('blank main');
    if (errs.length) issues.push(`uncaught: ${[...new Set(errs)].join(' | ')}`);
    if (issues.length) { bad++; console.log(`${mode} ${url}: ${issues.join('; ')}\n    "${r.text}"`); }
    await ctx.close();
  }
}
console.log('pages with problems:', bad);
await b.close();
