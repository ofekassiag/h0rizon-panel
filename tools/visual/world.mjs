// Import world end to end in a real browser: fake API + node upload + live socket. Usage: node world.mjs
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const calls = [];
let staging = '';
let sock;
const now = new Date().toISOString();
const dirEntry = (name) => ({ name, mode: 'drwxr-xr-x', size: 0, editable: false, directory: true, file: false, symlink: false, virtual: false, mime: 'inode/directory', created: now, modified: now });
const cors = { 'Access-Control-Allow-Origin': 'https://panel.ofekassiag.com', 'Access-Control-Allow-Methods': '*', 'Access-Control-Allow-Headers': '*' };
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 760 } })).newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.route('**/api/**', async (r) => {
  const req = r.request();
  const u = new URL(req.url());
  const path = u.pathname.replace('/api/client/servers/srv', '');
  const json = (s, body) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
  const body = req.method() === 'GET' ? null : (() => { try { return JSON.parse(req.postData() ?? 'null'); } catch { return null; } })();
  if (path.startsWith('/files/')) calls.push(`${req.method()} ${path} ${body ? JSON.stringify(body) : u.search}`);
  if (path === '/websocket') return json(200, { token: 't', url: 'wss://node.ofekassiag.com/api/servers/srv/ws' });
  if (path === '/files/upload') return json(200, { url: 'https://node.ofekassiag.com/upload/file?token=x' });
  if (path === '/files/create-directory') { staging = body.name; return json(200, {}); }
  if (path === '/files/list') {
    const dir = u.searchParams.get('directory');
    const names = dir === `/${staging}` ? ['MyWorld', 'MyWorld_nether'] : ['plugins'];
    return json(200, { is_filesystem_primary: true, is_filesystem_writable: true, is_filesystem_fast: true, entries: { total: names.length, per_page: 200, page: 1, data: names.map(dirEntry) }, uploads: [] });
  }
  if (path === '/files/stat') {
    const root = body.root;
    return root.endsWith('/MyWorld') || root === '/world' ? json(200, { entries: [{ name: 'level.dat' }] }) : json(404, { errors: ['not found'] });
  }
  if (path === '/files/decompress') {
    setTimeout(() => sock?.send(JSON.stringify({ event: 'operation completed', args: ['op-x'] })), 300);
    return json(202, { identifier: 'op-x' });
  }
  if (path === '/files/rename') return json(200, { renamed: body.files.length });
  if (path === '/files/delete') return json(200, { deleted: 1, entries: [] });
  const hit = [...EXTRA, ...FIX].find(([re]) => re.test(u.pathname));
  if (!hit) return json(404, { errors: ['x'] });
  return typeof hit[1] === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] }) : json(200, hit[1]);
});
await p.route('https://node.ofekassiag.com/upload/**', (r) => {
  if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
  calls.push(`${r.request().method()} node-upload ${new URL(r.request().url()).searchParams.get('directory')}`);
  return r.fulfill({ status: 200, headers: cors, body: '' });
});
await p.routeWebSocket('wss://node.ofekassiag.com/**', (ws) => {
  sock = ws;
  ws.onMessage((m) => { if (JSON.parse(String(m)).event === 'auth') ws.send(JSON.stringify({ event: 'auth success', args: [] })); });
});
await p.goto('https://panel.ofekassiag.com/servers/srv/properties', { waitUntil: 'networkidle' });
await p.getByLabel('World archive').setInputFiles({ name: 'My World.zip', mimeType: 'application/zip', buffer: Buffer.from('PK fake') });
const dlg = p.getByRole('dialog');
await dlg.getByRole('textbox').fill('lobby');
await dlg.getByRole('button', { name: 'Upload and import' }).click();
for (let i = 0; i < 30 && !calls.some((c) => c.includes('/files/rename')); i++) await p.waitForTimeout(300);
await p.waitForTimeout(600);
console.log(calls.filter((c) => !c.startsWith('GET /files/contents')).join('\n'));
console.log('toast:', await p.locator('[role=status], .toast').allInnerTexts().then((t) => t.filter((x) => /Imported|failed/i.test(x))));
await b.close();
