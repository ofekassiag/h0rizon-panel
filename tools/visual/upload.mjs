// Resumable upload end to end in a real browser against a fake Wings upload endpoint (protocol of
// wings routes/upload as used by stock uploadManager.ts): HEAD offset, PATCH chunks, 409 on wrong offset,
// 5 uses per signed URL (api.max_jwt_uses), one dropped chunk. Usage: node upload.mjs
import { createHash, randomBytes } from 'node:crypto';
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const SIZE = 20 * 1024 * 1024 + 12345;
const file = randomBytes(SIZE);
let token = 0;
const ROUTES = [[/\/files\/upload$/, () => ({ url: `https://node.ofekassiag.com/upload/file?token=t${++token}` })], ...EXTRA, ...FIX];
const uses = {};
const log = [];
let stored = Buffer.alloc(0);
let dropped = false;
const cors = {
  'Access-Control-Allow-Origin': 'https://panel.ofekassiag.com',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, HEAD, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers': 'Upload-Offset',
};
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1440, height: 700 } })).newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.route('**/api/**', (r) => {
  const u = new URL(r.request().url());
  const hit = ROUTES.find(([re]) => re.test(u.pathname));
  if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["x"]}' });
  const body = typeof hit[1] === 'function' ? hit[1]() : hit[1];
  return typeof body === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});
await p.route('https://node.ofekassiag.com/upload/**', async (r) => {
  const req = r.request();
  const m = req.method();
  if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
  const t = new URL(req.url()).searchParams.get('token');
  uses[t] = (uses[t] ?? 0) + 1;
  if (uses[t] > 5) { log.push(`${m} ${t} → 401 (token used up)`); return r.fulfill({ status: 401, headers: cors, body: '' }); }
  if (m === 'HEAD') { log.push(`HEAD ${t} → ${stored.length}`); return r.fulfill({ status: 200, headers: { ...cors, 'Upload-Offset': String(stored.length) } }); }
  if (m === 'PATCH') {
    const off = Number(req.headers()['upload-offset']);
    if (off !== stored.length) { log.push(`PATCH ${t} @${off} → 409`); return r.fulfill({ status: 409, headers: { ...cors, 'Upload-Offset': String(stored.length) } }); }
    if (!dropped && off >= 8 * 1024 * 1024) { dropped = true; log.push(`PATCH ${t} @${off} → (connection dropped)`); return r.abort('connectionreset'); }
    const chunk = req.postDataBuffer() ?? Buffer.alloc(0);
    stored = Buffer.concat([stored, chunk]);
    const done = req.headers()['upload-complete'] === '?1';
    log.push(`PATCH ${t} @${off} +${chunk.length}${done ? ' (complete)' : ''}`);
    return r.fulfill({ status: done ? 200 : 204, headers: { ...cors, 'Upload-Offset': String(stored.length) } });
  }
  return r.fulfill({ status: 405, headers: cors });
});
await p.goto('https://panel.ofekassiag.com/servers/srv/files', { waitUntil: 'networkidle' });
await p.locator('input[type=file][multiple]').first().setInputFiles({ name: 'big.bin', mimeType: 'application/octet-stream', buffer: file });
for (let i = 0; i < 60 && !log.some((l) => l.includes('(complete)')); i++) await p.waitForTimeout(500);
await p.waitForTimeout(500);
const ok = createHash('sha256').update(stored).digest('hex') === createHash('sha256').update(file).digest('hex');
console.log(log.join('\n'));
console.log(`bytes: ${stored.length}/${SIZE} | identical: ${ok} | max uses per token: ${Math.max(...Object.values(uses))} | tokens: ${Object.keys(uses).length}`);
console.log('panel says:', (await p.locator('main').innerText()).match(/Upload[^\n]*\n?[^\n]*/)?.[0]?.replace(/\n/g, ' '));
await b.close();
