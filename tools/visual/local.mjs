// Real-browser check of the LOCAL build (frontend/dist), served at the panel's own origin by Playwright, so
// features that aren't deployed yet can be checked. Every /api call is mocked (fixtures + the extension v0.5
// market routes); nothing reaches Calagopus or a marketplace. Usage: node local.mjs <outdir>
// (build first: cd frontend && npm run build). Prints console errors and axe violations per shot.
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';

const out = process.argv[2] ?? '.';
const DIST = new URL('../../frontend/dist/', import.meta.url).pathname;
const AXE = new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url).pathname;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon' };

const hit = (n) => ({
  project_id: `p${n}`, slug: `plugin-${n}`, title: `Example plugin ${n}`, description: 'Does a useful thing.',
  author: 'someone', downloads: 1200 * n, icon_url: null, categories: ['utility'], versions: ['1.21.4'],
  page_url: `https://hangar.papermc.io/someone/plugin-${n}`,
});
const MARKET = [
  [/\/h0rizon\/market\/providers$/, { providers: [
    { id: 'modrinth', name: 'Modrinth', enabled: true, kinds: ['plugin', 'mod'] },
    { id: 'hangar', name: 'Hangar', enabled: true, kinds: ['plugin'] },
    { id: 'curseforge', name: 'CurseForge', enabled: false, kinds: ['plugin', 'mod'] },
  ] }],
  [/\/h0rizon\/market\/[a-z]+\/search$/, { hits: [1, 2, 3, 4].map(hit), total_hits: 4, offset: 0 }],
  [/\/h0rizon\/market\/[a-z]+\/projects\/[^/]+\/versions$/, { versions: [{
    id: 'v1', name: '1.0.0', version_number: '1.0.0', version_type: 'release', game_versions: ['1.21.4'],
    loaders: ['paper'], date_published: '2026-11-01T00:00:00Z', dependencies: [], unavailable: null,
    files: [{ url: 'https://hangarcdn.papermc.io/x.jar', filename: 'x.jar', size: 1000, primary: true,
      hashes: { sha256: 'a'.repeat(64) } }],
  }] }],
];
const ROUTES = [...MARKET, ...EXTRA, ...FIX];


/** Serve dist/ at the panel origin and answer /api from `extra` routes first, then the shared ones. */
async function serve(p, extra) {
  await p.route('https://panel.ofekassiag.com/**', async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/')) {
      const m = [...extra, ...ROUTES].find(([re]) => re.test(u.pathname));
      if (!m) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["not mocked"]}' });
      const body = typeof m[1] === 'function' ? m[1]() : m[1];
      return typeof body === 'string'
        ? r.fulfill({ status: 200, contentType: 'text/plain', body })
        : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    const file = u.pathname.startsWith('/_h0/') || extname(u.pathname) ? u.pathname : '/index.html';
    try {
      const body = await readFile(join(DIST, file));
      return r.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? 'application/octet-stream', body });
    } catch {
      return r.fulfill({ status: 404, body: '' });
    }
  });
}

async function axe(p) {
  await p.addScriptTag({ path: AXE });
  return p.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    return r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical').map((x) => `${x.id} (${x.nodes.length})`);
  });
}

const b = await chromium.launch();
let bad = 0;
for (const theme of ['dark', 'light']) {
  for (const [w, h, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
    for (const source of ['Modrinth', 'Hangar']) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), theme);
      const p = await ctx.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(`pageerror ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text()) && errs.push(m.text().slice(0, 200)));
      await serve(p, []);
      await p.goto('https://panel.ofekassiag.com/servers/srv/addons', { waitUntil: 'networkidle' }).catch(() => {});
      await p.waitForTimeout(500);
      const btn = p.getByRole('radio', { name: source }).or(p.getByRole('tab', { name: source })).or(p.getByRole('button', { name: source }));
      if (await btn.count()) await btn.first().click().catch(() => {});
      else errs.push(`no "${source}" source control found`);
      await p.waitForTimeout(500);
      await p.screenshot({ path: `${out}/${theme}-${tag}-addons-${source.toLowerCase()}.png`, fullPage: tag === 'd' });
      const v = await axe(p);
      if (v.length || errs.length) bad++;
      console.log(theme, tag, source, v.length ? `axe: ${v.join(', ')}` : 'axe ok', errs.length ? `| ${errs.join(' || ')}` : '');
      await ctx.close();
    }
  }
}

// Setup gate (extension v0.4): a self-serve server that is installing, and one whose install failed.
const srvFix = ROUTES.find(([re]) => re.test('/api/client/servers/srv'));
for (const theme of ['dark', 'light']) {
  for (const [w, h, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
    for (const phase of ['installing', 'install_failed']) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), theme);
      const p = await ctx.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(`pageerror ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text()) && errs.push(m.text().slice(0, 200)));
      const server = srvFix && typeof srvFix[1] === 'object'
        ? { ...srvFix[1], server: { ...(srvFix[1].server ?? {}), status: phase } }
        : null;
      if (!server) errs.push('no server fixture to override');
      await serve(p, [
        [/\/api\/client\/h0rizon\/servers\/[^/]+\/setup$/, { self_serve: true, phase, can_retry: phase === 'install_failed' }],
        ...(server ? [[/^\/api\/client\/servers\/srv$/, server]] : []),
      ]);
      await p.goto('https://panel.ofekassiag.com/servers/srv', { waitUntil: 'networkidle' }).catch(() => {});
      await p.waitForTimeout(800);
      await p.screenshot({ path: `${out}/${theme}-${tag}-setup-${phase}.png`, fullPage: tag === 'd' });
      const v = await axe(p);
      if (v.length || errs.length) bad++;
      console.log(theme, tag, phase, v.length ? `axe: ${v.join(', ')}` : 'axe ok', errs.length ? `| ${errs.join(' || ')}` : '');
      await ctx.close();
    }
  }
}
await b.close();
console.log(bad ? `${bad} shot(s) with problems` : 'all clean');
