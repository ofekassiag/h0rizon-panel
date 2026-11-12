// First-run dashboard (no servers, not an admin) in a real browser, mocked API. Usage: THEME=light|dark node firstrun.mjs [outdir]
// Cases: self-serve quota left (button enabled), no self-serve (404, reason shown in words). Axe on each.
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { readFileSync } from 'node:fs';
import { EXTRA } from './extra.mjs';
const AXE = readFileSync(new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.argv[2];
const results = [];
const errors = [];
const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
const b = await chromium.launch();
for (const mode of ['quota', 'none']) {
  const ctx = await b.newContext({ viewport: process.env.MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
  await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), process.env.THEME ?? 'dark');
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  await p.route('**/api/**', async (r) => {
    const u = new URL(r.request().url());
    const json = (s, body) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname === '/api/client/h0rizon/servers/quota')
      return mode === 'quota'
        ? json(200, { enabled: true, max_servers: 1, used: 0, plan: { memory_mb: 4096, disk_mb: 20480, cpu_percent: 200, backups: 2 } })
        : json(404, { errors: ['not found'] });
    if (u.pathname === '/api/client/servers') return json(200, { servers: { total: 0, per_page: 100, page: 1, data: [] } });
    const hit = [...EXTRA, ...FIX].find(([re]) => re.test(u.pathname));
    if (!hit) return json(404, { errors: ['not mocked'] });
    if (typeof hit[1] === 'string') return r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] });
    let data = hit[1];
    if (u.pathname === '/api/client/account') data = { ...data, user: { ...data.user, admin: false, role: null } };
    return json(200, data);
  });
  await p.goto('https://panel.ofekassiag.com/', { waitUntil: 'networkidle' }).catch(() => {});
  const card = p.getByRole('region', { name: 'Get started' });
  const text = await card.innerText().catch(() => '');
  check(`${mode}: card shown`, !!text);
  check(`${mode}: no empty stats`, (await p.getByText('Servers online', { exact: true }).count()) === 0);
  const btn = card.getByRole('button', { name: 'New server' });
  if (mode === 'quota') {
    check('quota: says one server', /You can create one server/.test(text));
    check('quota: button enabled', await btn.isEnabled().catch(() => false));
  } else {
    check('none: reason in words', /Ask an administrator to create one/.test(text));
    check('none: button disabled', await btn.isDisabled().catch(() => false));
  }
  if (out) await p.screenshot({ path: `${out}/firstrun-${mode}-${process.env.THEME ?? 'dark'}.png` });
  await p.evaluate(AXE);
  const v = await p.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => `${x.impact} ${x.id}`));
  check(`${mode}: axe ${v.length ? v.join(', ') : 'clean'}`, !v.some((x) => /^(serious|critical)/.test(x)));
  await ctx.close();
}
await b.close();
console.log(results.join('\n'));
if (errors.length) console.log(`errors:\n  ${errors.join('\n  ')}`);
process.exit(results.some((r) => r.startsWith('FAIL')) || errors.length ? 1 : 0);
