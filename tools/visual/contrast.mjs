// axe-core in a real browser (colour contrast + everything jsdom can't compute), mocked API, both themes.
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const AXE = new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url).pathname;
const ROUTES = [...EXTRA, ...FIX];
const pages = ['/', '/servers/srv', '/servers/srv/files', '/servers/srv/properties', '/servers/srv/backups', '/servers/srv/schedules', '/servers/srv/users', '/servers/srv/settings', '/servers/srv/network', '/servers/srv/startup', '/servers/srv/history', '/servers/srv/trash', '/servers/srv/addons', '/servers/srv/instances', '/servers/srv/players', '/servers/srv/activity', '/me', '/activity', '/market', '/servers/srv/databases', '/servers/srv/schedules/s', '/servers/srv/files?edit=%2Fserver.properties', '/popout/srv', '/login'];
const b = await chromium.launch();
const seen = new Map();
for (const theme of ['dark', 'light']) {
  for (const url of pages) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), theme);
    const p = await ctx.newPage();
    if (url !== '/login')
      await p.route('**/api/**', (r) => {
        const u = new URL(r.request().url());
        const hit = ROUTES.find(([re]) => re.test(u.pathname));
        if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["x"]}' });
        const body = hit[1];
        return typeof body === 'string'
          ? r.fulfill({ status: 200, contentType: 'text/plain', body })
          : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      });
    await p.goto('https://panel.ofekassiag.com' + url, { waitUntil: 'networkidle' }).catch(() => {});
    await p.waitForTimeout(500);
    // CSP blocks injected scripts from file; evaluate the source instead
    const src = (await import('node:fs')).readFileSync(AXE, 'utf8');
    await p.evaluate(src);
    const res = await p.evaluate(async () => {
      const r = await window.axe.run(document, { resultTypes: ['violations'] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} :: ${(n.any[0]?.message ?? n.failureSummary ?? '').slice(0, 160)}`) }));
    });
    for (const v of res) {
      const k = `${theme} ${v.id}`;
      if (!seen.has(k)) seen.set(k, []);
      seen.get(k).push(`${url} [${v.impact}]\n      ${v.nodes.join('\n      ')}`);
    }
    await ctx.close();
  }
}
for (const [k, v] of seen) console.log(`\n## ${k}\n  ${v.join('\n  ')}`);
console.log('\ndone');
await b.close();
