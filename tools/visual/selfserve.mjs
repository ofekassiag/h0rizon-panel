// Self-serve creation (extension v0.2) in a real browser with the h0rizon routes mocked. Usage: node selfserve.mjs [outdir]
// Dashboard "New server" → dialog → POST with Idempotency-Key → Instances; admin page: settings + quotas. Axe on both.
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { readFileSync } from 'node:fs';
import { EXTRA } from './extra.mjs';
const AXE = readFileSync(new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.argv[2];
let config = { enabled: false, node_uuid: null, egg_uuid: null, memory_mb: 4096, disk_mb: 20480, cpu_percent: 200, port_start: 25565, port_end: 25665, backups: 2, schedules: 5 };
const calls = [];
const errors = [];
const results = [];
const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: process.env.MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), process.env.THEME ?? 'dark');
const p = await ctx.newPage();
const axe = async (label) => {
  await p.evaluate(AXE);
  const v = await p.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((x) => `${x.impact} ${x.id}: ${x.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`));
  check(`axe ${label}: ${v.length ? `\n  ${v.join('\n  ')}` : 'clean'}`, !v.some((x) => /^(serious|critical)/.test(x)));
};
p.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
p.on('console', (m) => m.type() === 'error' && !/WebSocket|net::|404|127\.0\.0\.1:1/.test(m.text()) && errors.push(m.text()));
await p.route('**/api/**', async (r) => {
  const req = r.request();
  const u = new URL(req.url());
  const json = (s, body) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
  const page = (data) => ({ total: data.length, per_page: 100, page: 1, data });
  const body = req.postData() ?? '';
  if (req.method() !== 'GET') calls.push(`${req.method()} ${u.pathname} key=${req.headers()['idempotency-key'] ?? '-'} ${body.slice(0, 120)}`);
  if (u.pathname === '/api/client/h0rizon/servers/quota') return json(200, { enabled: true, max_servers: 2, used: 0, plan: { memory_mb: 4096, disk_mb: 20480, cpu_percent: 200, backups: 2 } });
  if (u.pathname === '/api/client/h0rizon/servers') return json(201, { server: 'srv', created: true });
  if (u.pathname === '/api/admin/h0rizon/selfserve') { if (req.method() === 'PUT') config = JSON.parse(body); return json(200, { config }); }
  if (u.pathname === '/api/admin/h0rizon/quotas') return json(200, { quotas: [{ user_uuid: 'u1', username: 'alice', max_servers: 2, used: 1 }] });
  if (u.pathname.startsWith('/api/admin/h0rizon/quotas/')) return json(200, JSON.parse(body));
  if (u.pathname === '/api/admin/nodes') return json(200, { nodes: page([{ uuid: 'n1', name: 'node1' }]) });
  if (u.pathname === '/api/admin/nests') return json(200, { nests: page([{ uuid: 'ne', name: 'Minecraft' }]) });
  if (u.pathname === '/api/admin/nests/ne/eggs') return json(200, { eggs: page([{ uuid: 'e1', name: 'H0rizon Minecraft (multi-instance)' }]) });
  if (u.pathname === '/api/admin/users') return json(200, { users: page([{ uuid: 'u2', username: 'bob', email: 'bob@example.com' }]) });
  const hit = [...EXTRA, ...FIX].find(([re]) => re.test(u.pathname));
  if (!hit) return json(404, { errors: ['not mocked'] });
  if (typeof hit[1] === 'string') return r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] });
  let data = hit[1];
  if (u.pathname === '/api/client/account') data = { ...data, user: { ...data.user, admin: true } };
  return json(200, data);
});

await p.goto('https://panel.ofekassiag.com/', { waitUntil: 'networkidle' }).catch(() => {});
const btn = p.getByRole('button', { name: 'New server' });
check('New server enabled', await btn.isEnabled().catch(() => false));
await btn.click();
const dlg = p.getByRole('dialog');
check('plan in dialog', /4 GiB memory, 20 GiB disk and 2 CPU cores/.test(await dlg.innerText()));
await dlg.getByLabel('Server name').fill('Survival');
if (out) await p.screenshot({ path: `${out}/selfserve-dialog.png` });
await axe('new server dialog');
await dlg.getByRole('button', { name: 'Create server' }).click();
await p.waitForURL('**/servers/srv/instances', { timeout: 5000 }).catch(() => {});
check('opened Instances', p.url().endsWith('/servers/srv/instances'));
check('POST had key + name', calls.some((c) => /POST \/api\/client\/h0rizon\/servers key=[\w-]{8,} \{"name":"Survival"\}/.test(c)));

await p.getByRole('button', { name: /account|OF|ofek/i }).first().click().catch(() => {});
await p.goto('https://panel.ofekassiag.com/manage/selfserve', { waitUntil: 'networkidle' }).catch(() => {});
await p.getByRole('switch', { name: 'Self-serve creation' }).click();
await p.getByLabel('Node').selectOption('n1');
await p.getByLabel('Egg').selectOption('e1');
if (out) await p.screenshot({ path: `${out}/selfserve-admin.png`, fullPage: true });
await axe('admin page');
await p.getByRole('button', { name: 'Save' }).click();
await p.waitForTimeout(500);
check('config saved', config.enabled === true && config.node_uuid === 'n1' && config.egg_uuid === 'e1');
check('quota row shown', (await p.getByText('1 of 2 used').count()) === 1);

console.log(calls.join('\n'));
console.log(results.join('\n'));
console.log(errors.length ? `ERRORS\n${errors.join('\n')}` : 'no page errors');
await b.close();
process.exit(results.some((r) => r.startsWith('FAIL')) || errors.length ? 1 : 0);
