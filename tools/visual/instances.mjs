// Instances page in a real browser against a fake multi-instance server. Usage: node instances.mjs [outdir]
// Mocks a small volume (files list/contents/write/delete) and power; creates, switches and deletes instances.
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { readFileSync } from 'node:fs';
import { EXTRA } from './extra.mjs';
const AXE = readFileSync(new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.argv[2];
const S = '/api/client/servers/srv';
const meta = (o) => JSON.stringify({ software: 'paper', version: '1.21.4', ...o });
const files = {
  '/.h0/active': 'survival\n',
  '/instances/survival/.h0/instance.json': meta({ name: 'Survival', build: '232', java: 21, installed: '2026-11-12T00:00:00Z' }),
  '/instances/modded/server.properties': 'motd=Modded\nwhite-list=false\n',
  '/instances/modded/.h0/instance.json': meta({ name: 'Modded test', software: 'fabric', version: '1.20.1', build: 'loader 0.16.9', java: 17, installed: '2026-11-12T00:00:00Z' }),
};
let power = 'running';
const reads = [];
const calls = [];
const errors = [];
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: process.env.MOBILE ? { width: 390, height: 844 } : { width: 1440, height: 900 } });
await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), process.env.THEME ?? 'dark');
const p = await ctx.newPage();
const results = [];
const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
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
  const body = req.postData() ?? '';
  if (req.method() !== 'GET') calls.push(`${req.method()} ${u.pathname.replace(S, '')}${u.search} ${body.slice(0, 80)}`);
  if (u.pathname === `${S}/files/list`) {
    const dir = u.searchParams.get('directory');
    const kids = [...new Set(Object.keys(files).filter((f) => f.startsWith(`${dir}/`)).map((f) => f.slice(dir.length + 1).split('/')[0]))];
    if (!kids.length) return json(404, { errors: ['not found'] });
    return json(200, { entries: { total: kids.length, per_page: 100, page: 1, data: kids.map((name) => ({ name, directory: true, file: false, mode: 'drwxr-xr-x', size: 0, editable: false, symlink: false, virtual: false, mime: 'inode/directory', created: '2026-11-12T00:00:00Z', modified: '2026-11-12T00:00:00Z' })) } });
  }
  if (u.pathname === `${S}/files/contents`) {
    const f = u.searchParams.get('file');
    reads.push(f);
    return f in files ? r.fulfill({ status: 200, contentType: 'text/plain', body: files[f] }) : json(404, { errors: ['not found'] });
  }
  if (u.pathname === `${S}/files/write`) { files[u.searchParams.get('file')] = body; return json(200, {}); }
  if (u.pathname === `${S}/files/delete`) {
    const d = JSON.parse(body);
    for (const n of d.files) for (const f of Object.keys(files)) if (f.startsWith(`${d.root}/${n}/`)) delete files[f];
    return json(200, {});
  }
  if (u.pathname === `${S}/files/directory-sizes`) return json(200, { directory_sizes: { name: 'instances', size: 0, children: [{ name: 'survival', size: 2147483648, children: [] }, { name: 'modded', size: 734003200, children: [] }] } });
  if (u.pathname === `${S}/files/copy`) {
    const d = JSON.parse(body);
    const dest = `${d.path.slice(0, d.path.lastIndexOf('/'))}/${d.destination}`;
    for (const f of Object.keys(files)) if (f.startsWith(`${d.path}/`)) files[dest + f.slice(d.path.length)] = files[f];
    return json(200, { entry: { name: d.destination, directory: true, file: false } });
  }
  if (u.pathname === `${S}/power`) { power = JSON.parse(body).action === 'stop' ? 'offline' : 'running'; return json(200, {}); }
  if (u.pathname === `${S}/settings/install` || u.pathname === `${S}/startup/docker-image`) return json(200, {});
  const hit = [...EXTRA, ...FIX].find(([re]) => re.test(u.pathname));
  if (!hit) return json(404, { errors: ['not mocked'] });
  if (typeof hit[1] === 'string') return r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] });
  let data = hit[1];
  if (u.pathname === S) data = { ...data, server: { ...data.server, startup: 'sh .h0/boot.sh', image: 'ghcr.io/ptero-eggs/yolks:java_21', egg: { ...data.server.egg, startup_commands: { Default: 'sh .h0/boot.sh' }, docker_images: { 'Java 21': 'ghcr.io/ptero-eggs/yolks:java_21', 'Java 17': 'ghcr.io/ptero-eggs/yolks:java_17' } } } };
  if (u.pathname === `${S}/resources`) data = { ...data, resources: { ...data.resources, state: power } };
  return json(200, data);
});

await p.goto('https://panel.ofekassiag.com/servers/srv/instances', { waitUntil: 'networkidle' }).catch(() => {});
const list = p.getByRole('region', { name: 'Instances' });
check('lists both instances', (await list.getByText('Survival', { exact: true }).count()) === 1 && (await list.getByText('Modded test').count()) === 1);
check('sizes shown', (await list.getByText(/2(\.0)? GiB/).count()) === 1 && (await list.getByText(/700(\.0)? MiB/).count()) === 1);
check('active chip', (await list.getByText('Active', { exact: true }).count()) === 1);
check('nav shows Instances as current', (await p.locator('a[aria-current=page]', { hasText: 'Instances' }).count()) >= 1);
if (out) await p.screenshot({ path: `${out}/instances-list.png`, fullPage: true });
await axe('list');

await p.getByRole('button', { name: /New instance/ }).click();
await p.getByLabel('Instance name').fill('Creative 1.21');
check('slug auto', (await p.getByLabel('Folder name').inputValue()) === 'creative-1-21');
await p.getByLabel('Software').selectOption('vanilla');
if (out) await p.screenshot({ path: `${out}/instances-create.png`, fullPage: true });
await axe('create form');
await p.getByRole('button', { name: 'Create and install' }).click();
await p.waitForTimeout(800);
check('queued file written', files['/.h0/install'] === 'creative-1-21\n');
check('active unchanged', files['/.h0/active'] === 'survival\n');
check('reinstall without truncate', calls.some((c) => c.includes('/settings/install') && c.includes('"truncate_directory":false')));

await p.getByRole('button', { name: 'Actions for Modded test' }).click();
await p.getByRole('menuitem', { name: /Switch to this instance/ }).click();
await p.getByRole('dialog').getByRole('button', { name: 'Switch' }).click();
await p.waitForTimeout(9500);
check('switched marker', files['/.h0/active'] === 'modded\n');
check('java 17 image requested', calls.some((c) => c.includes('docker-image') && c.includes('java_17')));
check('started after', calls.at(-1)?.includes('"start"') ?? false);

await p.getByRole('button', { name: 'Actions for Survival', exact: true }).click();
await p.getByRole('menuitem', { name: /Duplicate/ }).click();
check('duplicate shows the folder', (await p.getByRole('dialog').getByText('Folder: instances/survival-copy').count()) === 1);
if (out) await p.screenshot({ path: `${out}/instances-duplicate.png` });
await axe('duplicate dialog');
await p.getByRole('dialog').getByRole('button', { name: 'Duplicate' }).click();
await p.waitForTimeout(800);
check('duplicate renamed the copy', /"Survival copy"/.test(files['/instances/survival-copy/.h0/instance.json'] ?? ''));
check('duplicate listed', (await p.getByText('Survival copy', { exact: true }).count()) === 1);

await p.getByRole('button', { name: 'Actions for Survival', exact: true }).click();
await p.getByRole('menuitem', { name: /Delete/ }).click();
await p.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
await p.waitForTimeout(800);
check('deleted to trash', calls.some((c) => c.includes('/files/delete') && c.includes('"permanent":false')));
if (out) await p.screenshot({ path: `${out}/instances-after.png`, fullPage: true });

// game pages follow the active instance (now "modded")
await p.goto('https://panel.ofekassiag.com/servers/srv/properties', { waitUntil: 'networkidle' }).catch(() => {});
check('properties reads the instance file', reads.includes('/instances/modded/server.properties') && !reads.includes('/server.properties'));
check('properties shows its MOTD', (await p.getByText('Modded', { exact: true }).count()) >= 1);
if (out) await p.screenshot({ path: `${out}/instances-properties.png`, fullPage: true });
await p.goto('https://panel.ofekassiag.com/servers/srv/addons', { waitUntil: 'networkidle' }).catch(() => {});
check('add-ons target the instance mods folder', (await p.getByText('/instances/modded/mods').count()) >= 1);
if (out) await p.screenshot({ path: `${out}/instances-addons.png`, fullPage: true });
console.log(calls.join('\n'));
console.log(results.join('\n'));
console.log(errors.length ? `ERRORS\n${errors.join('\n')}` : 'no page errors');
await b.close();
process.exit(results.some((r) => r.startsWith('FAIL')) || errors.length ? 1 : 0);
