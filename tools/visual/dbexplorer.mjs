// Database table browser in a real browser against a fake API. Usage: node dbexplorer.mjs [outdir]
// Mocks the database list, hosts, explorer/schema and explorer/rows (230 rows → 3 pages); prints the row requests.
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { readFileSync } from 'node:fs';
import { EXTRA } from './extra.mjs';
const AXE = readFileSync(new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const out = process.argv[2];
const P = '/api/client/servers/srv/databases';
const DB = '/api/client/servers/srv/databases/d1';
const page = (data) => ({ total: data.length, per_page: 100, page: 1, data });
const db = { uuid: 'd1', database_host_uuid: 'h1', type: 'mysql', host: '10.0.0.9', port: 3306, name: 's1_stats', is_locked: false, username: 'u1_stats', created: '2026-11-01T00:00:00Z' };
const host = { uuid: 'h1', name: 'Main MySQL', maintenance_enabled: false, type: 'mysql', host: '10.0.0.9', port: 3306 };
const tables = [
  { schema: null, name: 'players', view: false, row_estimate: 230, columns: [] },
  { schema: null, name: 'empty_log', view: false, row_estimate: 0, columns: [] },
  { schema: null, name: 'top_players', view: true, row_estimate: null, columns: [] },
];
const TOTAL = 230;
const t = (value, truncated = false) => ({ type: 'text', value, truncated });
const calls = [];
const errors = [];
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
p.on('console', (m) => m.type() === 'error' && !/WebSocket|net::|404/.test(m.text()) && errors.push(m.text()));
await p.route('**/api/**', async (r) => {
  const req = r.request();
  const u = new URL(req.url());
  const json = (s, body) => r.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
  if (u.pathname === P && req.method() === 'GET') return json(200, { databases: page([db]) });
  if (u.pathname === `${P}/hosts`) return json(200, { database_hosts: [host] });
  if (u.pathname === `${P}/instances`) return json(200, { instances: page([]) });
  if (u.pathname === `${P}/instances/templates`) return json(200, { templates: [] });
  if (u.pathname === DB) return json(200, { database: { ...db, password: 'fake-password' } });
  if (u.pathname === `${DB}/explorer/schema`) return json(200, { tables, truncated: false });
  if (u.pathname === `${DB}/explorer/rows`) {
    const body = JSON.parse(req.postData() ?? '{}');
    calls.push(`${req.method()} explorer/rows ${JSON.stringify(body)}`);
    if (req.method() !== 'POST') return json(405, { errors: ['method'] });
    const columns = [
      { name: 'id', type_name: 'INT', binary: false },
      { name: 'name', type_name: 'VARCHAR', binary: false },
      { name: 'last_seen', type_name: 'DATETIME', binary: false },
      { name: 'skin', type_name: 'BLOB', binary: true },
      { name: 'notes', type_name: 'TEXT', binary: false },
    ];
    if (body.table === 'empty_log') return json(200, { result: { columns, rows: [], rows_affected: 0, truncated: false } });
    if (body.table === 'top_players') return json(400, { errors: ['view is broken'] });
    const n = Math.max(0, Math.min(body.limit, TOTAL - body.offset));
    const rows = Array.from({ length: n }, (_, i) => {
      const id = body.offset + i + 1;
      return [
        t(String(id)),
        t(`Player${id}`),
        id % 3 ? t('2026-11-10 12:00:00') : { type: 'null' },
        { type: 'binary', value: 'deadbeef', truncated: id % 2 === 0 },
        id === 1 ? t('a'.repeat(300), true) : { type: 'null' },
      ];
    });
    return json(200, { result: { columns, rows, rows_affected: 0, truncated: false } });
  }
  const hit = [...EXTRA, ...FIX].find(([re]) => re.test(u.pathname));
  if (!hit) return json(404, { errors: ['not mocked'] });
  return typeof hit[1] === 'string'
    ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] })
    : json(200, hit[1]);
});

const results = [];
const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
await p.goto('https://panel.ofekassiag.com/servers/srv/databases', { waitUntil: 'networkidle' }).catch(() => {});
await p.getByRole('button', { name: 'Actions for s1_stats' }).click();
await p.getByRole('menuitem', { name: 'Details' }).click();
await p.getByRole('button', { name: 'Browse tables' }).click();
const sel = p.getByRole('combobox').last();
await sel.waitFor();
const opts = await sel.locator('option').allTextContents();
check(`table list: ${JSON.stringify(opts)}`, opts.length === 4 && opts[3].includes('(view)') && opts[1].includes('~230 rows'));
await sel.selectOption('.players');
const grid = p.getByRole('region', { name: 'Rows of players' });
await grid.getByText('Player1', { exact: true }).waitFor();
check('page 1 rows', (await grid.locator('tbody tr').count()) === 100);
check('NULL shown', (await grid.getByText('NULL', { exact: true }).count()) > 0);
check('binary + truncation marks', (await grid.getByText('0xdeadbeef…').count()) > 0 && (await grid.getByText('0xdeadbeef', { exact: true }).count()) > 0);
check('Previous disabled on page 1', await p.getByRole('button', { name: 'Previous' }).isDisabled());
check('row range label', (await p.getByText('Rows 1–100').count()) === 1);
await axe('rows');
const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
check('no horizontal page scroll', !wide);
if (out) await p.screenshot({ path: `${out}/db-page1${process.env.MOBILE ? '-m' : ''}.png`, fullPage: false });
await p.getByRole('button', { name: 'Next' }).click();
await grid.getByText('Player101', { exact: true }).waitFor();
await p.getByRole('button', { name: 'Next' }).click();
await grid.getByText('Player230', { exact: true }).waitFor();
check('last page has 30 rows', (await grid.locator('tbody tr').count()) === 30);
check('Next disabled on last page', await p.getByRole('button', { name: 'Next' }).isDisabled());
check('range on last page', (await p.getByText('Rows 201–230').count()) === 1);
await p.getByRole('button', { name: 'Previous' }).click();
await grid.getByText('Player101', { exact: true }).waitFor();
check('Previous goes back', (await p.getByText('Rows 101–200').count()) === 1);
// keyboard: the scrollable region is focusable
await grid.focus();
check('grid region focusable', await grid.evaluate((el) => el === document.activeElement));
await sel.selectOption('.empty_log');
await p.getByText('This table is empty.').waitFor();
check('empty table message + offset reset', calls.at(-1).includes('"offset":0'));
await sel.selectOption('.top_players');
await p.getByText('view is broken').waitFor({ timeout: 3000 }).then(() => check('rows error shown', true), () => check('rows error shown', false));
await axe('error');
if (out) await p.screenshot({ path: `${out}/db-error${process.env.MOBILE ? '-m' : ''}.png`, fullPage: false });
check('read-only note', (await p.getByText('Read-only. To edit rows or run SQL, use the classic panel.').count()) === 1);
check('no write requests', !calls.some((c) => !c.startsWith('POST explorer/rows')));
console.log(calls.join('\n'));
console.log(results.join('\n'));
console.log(errors.length ? `errors:\n${errors.join('\n')}` : 'no console errors');
await b.close();
