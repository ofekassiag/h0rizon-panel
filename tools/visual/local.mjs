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
const DIST = process.env.DIST ?? new URL('../../frontend/dist/', import.meta.url).pathname;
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
// extension v0.6 catalog (MARKETPLACE_PLAN.md §5)
const DETAIL = {
  provider: 'modrinth', project_id: 'p1', slug: 'plugin-1', title: 'Example plugin 1', description: 'Does a useful thing.',
  body: '## Features\n\n- **Fast** setup\n- Works with *Paper* and Purpur\n\n| Command | What |\n|---|---|\n| `/ex` | opens the menu |\n\n> Tip: restart after installing.',
  body_format: 'markdown', icon_url: null,
  gallery: [1, 2, 3].map((n) => ({ url: `https://cdn.modrinth.com/g${n}.png`, title: `Screenshot ${n}`, description: null, featured: n === 1 })),
  authors: [{ id: 'u1', name: 'someone', role: 'Owner' }], license: { id: 'MIT', name: 'MIT License' },
  links: { page: 'https://modrinth.com/plugin/plugin-1', source: 'https://github.com/x/y', issues: 'https://github.com/x/y/issues' },
  categories: ['utility'], game_versions: ['1.20.6', '1.21.1', '1.21.4'], loaders: ['paper', 'purpur'], downloads: 123456,
  followers: 789, server_side: 'required', published: '2025-01-01T00:00:00Z', updated: '2026-11-01T00:00:00Z', category: 'plugin',
};
const V06 = [
  [/\/h0rizon\/market\/categories$/, { categories: [
    { id: 'plugin', label: 'Plugins', description: 'Server-side plugins for Paper, Purpur and proxies.', providers: ['modrinth', 'hangar'], install: 'supported' },
    { id: 'mod', label: 'Mods', description: 'Fabric and Forge mods that run on the server.', providers: ['modrinth'], install: 'supported' },
    { id: 'datapack', label: 'Datapacks', description: 'World datapacks.', providers: ['modrinth'], install: 'supported' },
    { id: 'resourcepack', label: 'Resource packs', description: 'Server resource packs.', providers: ['modrinth'], install: 'supported' },
    { id: 'world', label: 'Worlds', description: 'Maps and worlds.', providers: ['curseforge'], install: 'planned' },
    { id: 'modpack', label: 'Modpacks', description: 'Complete mod collections.', providers: ['modrinth'], install: 'planned' },
  ] }],
  [/\/h0rizon\/market\/home$/, { sections: [
    { id: 'featured', title: 'Featured', items: [1, 2, 3, 4].map(hit) },
    { id: 'trending', title: 'Trending', items: [5, 6, 7, 8, 9, 10, 11, 12].map(hit) },
    { id: 'popular', title: 'Most downloaded', items: [2, 4, 6, 8].map(hit) },
  ] }],
  [/\/h0rizon\/market\/modrinth\/projects\/[^/]+$/, DETAIL],
  [/\/h0rizon\/market\/flags\/check$/, { flags: [] }],
];
// v0.7/v0.8 mocks (docs/marketplace-api-presets-community.md)
const PMAN = { schema: 'h0preset/1', name: 'Survival+', version: '1.0.0', game: 'minecraft-java', software: { id: 'paper', version: '1.21.4', versions: ['1.21.4'] },
  resources: { memory_mb: { min: 3072, recommended: 6144 } }, properties: { difficulty: 'hard', 'view-distance': '10' },
  components: [1, 2, 3].map((n) => ({ id: `c${n}`, category: 'plugin', provider: 'modrinth', project: `p${n}`, version: 'v1', required: n < 3, title: `Example plugin ${n}` })),
  files: [{ path: 'bukkit.yml', mode: 'merge-yaml' }], world: null };
const PCARD = (n) => ({ id: `id${n}`, slug: `preset-${n}`, name: n === 1 ? 'Survival+' : `Preset ${n}`, summary: 'Hard survival with essentials and an economy.', tags: ['survival'], kind: n === 3 ? 'bundle' : 'preset',
  software: 'paper', version: '1.21.4', publisher: { uuid: 'u1', name: 'Alex', verified: n === 1 }, downloads: 120 * n, rating: { avg: 4.4, count: 9 * n },
  health: { score: 90 - n * 15, parts: { success_rate: 0.95, crash_rate: 0.02, days_since_update: 3, rating: 4.4 } }, verified_build: n === 1, cover_url: null, updated_at: '2026-11-10T00:00:00Z' });
const PRE = [
  [/\/h0rizon\/market\/presets\/preset-1$/, { preset: { ...PCARD(1), body: '## Survival+\n\nA tuned **hard survival** setup.', gallery: [], current_version: '1.0.0',
    versions: [{ id: 'v', version: '1.0.0', changelog: 'First version.', created_at: '2026-11-10T00:00:00Z', status: 'published' }], manifest: PMAN, based_on: null,
    estimate: { memory_mb_p50: 4096, players_peak_p90: 14, samples: 6 }, mine: false, status: 'published', visibility: 'public', reject_reason: null } }],
  [/\/h0rizon\/market\/presets$/, { presets: [1, 2, 3, 4].map(PCARD), total: 4 }],
  [/\/h0rizon\/market\/presets\/mine$/, { presets: [{ ...PCARD(2), status: 'pending', visibility: 'public' }, { ...PCARD(4), status: 'draft', visibility: 'private' }] }],
  [/\/h0rizon\/market\/library$/, { items: [1, 2, 3].map((n) => ({ category: 'plugin', provider: 'modrinth', project_id: `p${n}`, version_id: 'v1', version_number: '1.0.0', path: `plugins/p${n}.jar`, size: 1000,
    origin: n === 3 ? 'adopted' : 'marketplace', title: `Example plugin ${n}`, update: n === 1, latest_version_number: '1.1.0', installed_at: '2026-11-11T00:00:00Z', server: 'srv', server_name: 'Survival', instance: n === 3 ? 'creative' : 'survival', flag: n === 2 ? { level: 'vulnerable', note: 'CVE' } : null })) }],
];
// Preset creator: POST .../presets/capture (a read of the instance), with and without a flagged secret.
const CAPTURED = { manifest: { ...PMAN, name: 'Main', components: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: `c${n}`, category: 'plugin', provider: 'modrinth', project: `p${n}`, version: 'v1', required: false, title: `Example plugin ${n}` })),
  properties: Object.fromEntries(['difficulty', 'view-distance', 'simulation-distance', 'spawn-protection', 'pvp', 'max-players'].map((k) => [k, '1'])),
  files: [{ path: 'bukkit.yml', mode: 'merge-yaml', content: 'a: 1' }, { path: 'plugins/Essentials/config.yml', mode: 'merge-yaml', content: 'b: 2' }] },
  secrets: [], unmatched: [{ path: 'plugins/Custom.jar', size: 1000 }], skipped: [] };
const CAPTURE_OK = [/\/presets\/capture$/, CAPTURED];
const CAPTURE_SECRET = [/\/presets\/capture$/, { ...CAPTURED, secrets: [{ path: 'plugins/Essentials/config.yml', line: 12, hint: 'looks like a password' }] }];
const ROUTES = [...PRE, ...V06, ...MARKET, ...EXTRA, ...FIX];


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
// Marketplace v2 pages (extension v0.6): home, category, item (overview + gallery tab).
for (const theme of ['dark', 'light']) {
  for (const [w, h, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
    for (const [name, path, tab, act] of [['market-home', '/market'], ['market-save-dialog', '/market', 'Save as preset'], ['market-save-read', '/market', 'Save as preset', 'read'], ['market-save-secret', '/market', 'Save as preset', 'secret'], ['market-mods', '/market/c/mod'], ['market-category', '/market/c/plugin'], ['market-item', '/market/p/modrinth/p1'], ['market-item-gallery', '/market/p/modrinth/p1', 'Gallery'], ['presets', '/market/c/preset'], ['preset', '/market/presets/preset-1'], ['preset-create', '/market/presets/preset-1?mode=create'], ['publish', '/market/publish'], ['library', '/market/library'], ['compare', '/market/presets/compare?a=preset-1&b=preset-1']]) {
      if (process.env.ONLY && !new RegExp(process.env.ONLY).test(name)) continue;
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), theme);
      const p = await ctx.newPage();
      const errs = [];
      p.on('pageerror', (e) => errs.push(`pageerror ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text()) && errs.push(m.text().slice(0, 200)));
      await serve(p, act === 'secret' ? [CAPTURE_SECRET] : act ? [CAPTURE_OK] : []);
      await p.goto(`https://panel.ofekassiag.com${path}`, { waitUntil: 'networkidle' }).catch(() => {});
      await p.waitForTimeout(600);
      if (tab) {
        const t = p.getByRole('tab', { name: new RegExp(tab) }).or(p.getByRole('button', { name: new RegExp(tab) }));
        if (await t.count()) await t.first().click().catch(() => {});
        else errs.push(`no "${tab}" control`);
        await p.waitForTimeout(400);
      }
      if (act) {
        await p.getByLabel('Config files to include').fill('bukkit.yml');
        await p.getByRole('button', { name: 'Add config file' }).click();
        await p.getByRole('button', { name: 'Read the instance' }).click();
        await p.getByLabel('One-line summary').waitFor();
        await p.waitForTimeout(300);
        await p.getByLabel('One-line summary').fill('Hard survival with essentials and an economy.');
        await p.getByRole('radio', { name: /Everyone/ }).click();
        await p.getByLabel('Tags').fill('survival');
        await p.getByRole('button', { name: 'Add tag' }).click();
        await p.waitForTimeout(300);
      }
      await p.screenshot({ path: `${out}/${theme}-${tag}-${name}.png`, fullPage: tag === 'd' });
      const v = await axe(p);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) errs.push('horizontal overflow');
      if (v.length || errs.length) bad++;
      console.log(theme, tag, name, v.length ? `axe: ${v.join(', ')}` : 'axe ok', errs.length ? `| ${errs.join(' || ')}` : '');
      await ctx.close();
    }
  }
}
await b.close();
console.log(bad ? `${bad} shot(s) with problems` : 'all clean');
