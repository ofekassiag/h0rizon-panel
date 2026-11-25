// Admin › All servers (Focus: sentence, segment bar, table, Focus sheet, pill bar) under realistic worst-case data (break-ui). The data enters where the
// real data does: the mocked /api, including the extension 1.4 routes. States: demo (+ sheet, + 3 selected), worst,
// empty, one, huge (1,000 servers), error, no-extension, no saved views, the Saved views dialog.
// Usage: ./run.sh servers.mjs out/servers/ [path]   (path defaults to /manage/servers)
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { axe, open, ORIGIN, serve } from './lib.mjs';

const out = process.argv[2] ?? 'out/servers';
const path = process.argv[3] ?? '/manage/servers';
await mkdir(out, { recursive: true });

const settings = { app: { name: 'H0rizon', registration_enabled: true, password_login_enabled: true }, captcha_provider: { type: 'none' }, webauthn: { enabled: true, allow_discoverable: true } };
const user = { uuid: 'u-steve', username: 'steve', email: 'steve@example.com', name_first: 'Steve', admin: true, role: null, require_two_factor: false, two_factor_satisfied: true, require_email_verification: false, email_verified: true };
const node = (n, name = `node${n}`, location = n === 3 ? 'Helsinki' : 'Frankfurt', memory = 65536) => ({ uuid: `n${n}`, name, location: { uuid: `l-${location}`, name: location }, deployment_enabled: true, maintenance_enabled: false, url: `https://node${n}.example.com`, sftp_port: 2022, memory, disk: 1048576, created: '2026-01-01T00:00:00Z' });
const owner = (u, email = `${u}@example.com`) => ({ uuid: `u-${u}`, username: u, email, admin: false, role: null, created: '2026-01-02T00:00:00Z' });
let i = 0;
const srv = (name, nd, ow, egg, extra = {}) => {
  i += 1;
  const id = String(i).padStart(4, '0');
  return { uuid: `${id}aaaa-0000-4000-8000-00000000${id}`, uuid_short: `${id}aaaa`, name, node: nd, owner: ow, egg: { uuid: `e-${egg}`, name: egg }, nest: { uuid: 'ns', name: 'Minecraft' }, allocation: { ip: `10.0.${nd.uuid.slice(1)}.4`, ip_alias: null, port: 25564 + i }, status: null, is_suspended: false, is_transferring: false, limits: { cpu: 200, memory: 4096, memory_overhead: 0, swap: 0, disk: 20480 }, feature_limits: {}, labels: {}, ...extra };
};
const res = (state, mem) => ({ state, memory_bytes: mem, memory_limit_bytes: 0, disk_bytes: 8e9, cpu_absolute: 37, cpu_limit_absolute: 200, uptime: 7_200_000, network: { rx_bytes: 0, rx_packets: 0, tx_bytes: 0, tx_packets: 0 } });
const GiB = 1024 ** 3;

function demo() {
  i = 0;
  const n1 = node(1), n2 = node(2), n3 = node(3);
  const list = [
    srv('survival-smp', n1, owner('steve'), 'Paper', { startup: 'sh .h0/boot.sh' }), srv('skyblock', n1, owner('alex'), 'Purpur'),
    srv('lobby-2', n2, owner('mia'), 'Paper', { status: 'install_failed' }), srv('griefer-mc', n2, owner('xx_pvp'), 'Vanilla', { is_suspended: true }),
    srv('modded-fabric', n3, owner('alex'), 'Fabric', { is_transferring: true }), srv('creative', n1, owner('mia'), 'Paper'),
    // a Velocity proxy whose velocity.toml lists survival-smp and creative (owner, 2026-11-25: group a proxy's servers)
    srv('network', n1, owner('steve'), 'Velocity'),
  ];
  const live = { [list[0].uuid]: res('running', 2.2 * GiB), [list[1].uuid]: res('running', 3.1 * GiB), [list[5].uuid]: res('offline', 0), [list[6].uuid]: res('running', 0.5 * GiB) };
  return { list, nodes: [n1, n2, n3], live: { n1: live, n2: {}, n3: {} } };
}

/** Every realistic worst case at once, spread over the first rows (what's on screen). */
function worst() {
  i = 0;
  const fra = node(1, 'fra-1-dedicated-ryzen9-7950x3d-nvme', 'Frankfurt am Main (Hetzner FSN1-DC14)', 131072);
  const hel = node(2, 'hel1', 'Helsinki');
  const tiny = node(3, 'n3', 'Tel Aviv', 8192);
  const longOwner = owner('aleksandra_wisniewska_kowalczyk', 'bartholomew.fitzgerald@northwind-industries-holdings.example.com');
  const list = [
    // long, real-looking names (limit 255)
    srv('Survival SMP — Season 7 (whitelist only, 1.21.4 Paper) — DO NOT RESTART during Saturday events', fra, longOwner, 'Forge Enhanced (supports 1.7.10 – 1.21.x, installs the modpack from CurseForge)', { allocation: { ip: '10.0.1.4', ip_alias: 'survival-smp-season-7.play.northwind-industries-holdings.example.com', port: 25565 } }),
    srv('mc', hel, owner('jo'), 'Paper'),
    srv('🦊 Fox Network Hub', fra, owner('fox'), 'Velocity'),
    srv('王秀英的服务器', hel, owner('wang_xiuying'), 'Paper'),
    srv('نور الهدى سيرفر', tiny, owner('nour'), 'Paper'),
    srv('Đặng Thị Ngọc Hân — Vietnamese SMP', fra, owner('dang_han'), 'Purpur'),
    srv('<script>alert(1)</script> &amp; **bold**', hel, owner('xx_pvp'), 'Vanilla'),
    srv('Konstantin Oberhauser-Wettstein’s Creative Build Server', fra, owner('konstantin'), 'Paper', { limits: { cpu: 0, memory: 0, memory_overhead: 0, swap: 0, disk: 0 } }), // unlimited
    srv('modpack-overcommitted', tiny, owner('alex'), 'Forge', { limits: { cpu: 400, memory: 8192, memory_overhead: 0, swap: 0, disk: 0 } }), // using more than its limit
    srv('Benachrichtigungseinstellungen-Testserver', fra, owner('dana'), 'Paper', { allocation: null }), // no allocation
    // every condition
    srv('lobby-2', hel, owner('mia'), 'Paper', { status: 'install_failed' }),
    srv('restored-world', hel, owner('mia'), 'Paper', { status: 'backup_restore_failed' }),
    srv('griefer-mc', fra, owner('xx_pvp'), 'Vanilla', { is_suspended: true }),
    srv('modded-fabric', tiny, owner('alex'), 'Fabric', { is_transferring: true }),
    srv('pixelmon', fra, owner('alex'), 'Forge', { status: 'installing' }),
    srv('restoring-now', fra, owner('alex'), 'Paper', { status: 'restoring_backup' }),
    srv('skyblock', fra, owner('alex'), 'Purpur'),
    srv('h0rizon-egg-server', hel, owner('jo'), 'H0rizon Minecraft (multi-instance)'), // the plain "Minecraft" type, offline
  ];
  const at = (k) => list[k].uuid;
  const live = {
    n1: { [at(0)]: res('running', 7.9 * GiB), [at(2)]: res('starting', 0.4 * GiB), [at(5)]: res('stopping', 1.2 * GiB), [at(7)]: res('running', 22.4 * GiB), [at(9)]: res('running', 1.0 * GiB), [at(16)]: res('running', 3.9 * GiB) },
    n2: { [at(1)]: res('running', 0.2 * GiB), [at(3)]: res('offline', 0), [at(6)]: res('running', 4.0 * GiB) },
    n3: { [at(8)]: res('running', 9.6 * GiB), [at(4)]: res('running', 1.1 * GiB) },
  };
  // what the game answers a ping with: vanilla says only the number, proxies add build tags, plugins rewrite the
  // version to colour-coded text, and some networks put their own name there
  const versions = {
    [at(0)]: 'Forge 1.20.1-47.3.12 (NeoForge compatible, 214 mods)',
    [at(1)]: '1.21.4',
    [at(2)]: 'Velocity 3.4.0-SNAPSHOT (git-4b1c9a72-b465)',
    [at(6)]: '§c§lMAINTENANCE §7- back soon',
    [at(7)]: '狐狸网络 1.8-1.21',
    [at(9)]: 'Paper 1.21.4',
  };
  return { list, nodes: [fra, hel, tiny], live, versions };
}

function one() {
  i = 0;
  const n1 = node(1);
  const list = [srv('survival-smp', n1, owner('steve'), 'Paper', { status: 'install_failed' })];
  return { list, nodes: [n1], live: { n1: {} } };
}

function huge() {
  i = 0;
  const nodes = Array.from({ length: 12 }, (_, k) => node(k + 1, `node${k + 1}`, ['Frankfurt', 'Helsinki', 'Ashburn', 'Singapore'][k % 4]));
  const eggs = ['Paper', 'Purpur', 'Fabric', 'Forge', 'Velocity', 'Vanilla'];
  const list = Array.from({ length: 1000 }, (_, k) => srv(`mc-${String(k + 1).padStart(4, '0')}`, nodes[k % 12], owner(`user${k % 140}`), eggs[k % 6], k % 97 === 0 ? { status: 'install_failed' } : k % 53 === 0 ? { is_suspended: true } : {}));
  const live = Object.fromEntries(nodes.map((n) => [n.uuid, Object.fromEntries(list.filter((s) => s.node.uuid === n.uuid && s.status == null && !s.is_suspended).map((s, k) => [s.uuid, k % 3 ? res('running', (1 + (k % 4)) * GiB * 0.8) : res('offline', 0)]))]));
  return { list, nodes, live };
}

function routes(d, error = false, ext = true, noViews = false) {
  const nstats = { stats: { cpu: { used: 34, threads: 8, model: 'x' }, memory: { used: 48e9, used_process: 0, total: 68719476736 }, disk: { used: 4e11, total: 1099511627776 }, network: {} } };
  return [
    [/^\/api\/settings$/, settings],
    [/^\/api\/client\/account$/, { user }],
    [/^\/api\/admin\/servers$/, error ? { status: 500, body: { errors: ['database connection lost'] } } : (req) => {
      const q = new URL(req.url()).searchParams, per = Number(q.get('per_page') ?? 100), page = Number(q.get('page') ?? 1);
      return { servers: { total: d.list.length, per_page: per, page, data: d.list.slice((page - 1) * per, page * per) } };
    }],
    [/^\/api\/admin\/nodes$/, { nodes: { total: d.nodes.length, per_page: 100, page: 1, data: d.nodes } }],
    [/^\/api\/admin\/nodes\/[^/]+\/system\/stats$/, nstats],
    [/^\/api\/admin\/h0rizon\/servers\/status$/, ext ? { servers: d.list.filter((s) => Object.values(d.live).some((m) => m[s.uuid]?.state === 'running')).map((s, k) => ({ uuid: s.uuid, reachable: true, players_online: (k * 7) % 41, players_max: 40, version: d.versions?.[s.uuid] ?? `${s.egg.name} 1.21.4`, has_icon: false, checked_at: 1 })) } : { status: 404, body: { errors: ['not found'] } }],
    [/^\/api\/admin\/h0rizon\/views$/, ext && noViews ? { views: [] } : ext ? { views: [{ id: 'v1', name: 'node2 Paper', query: { search: '', bucket: null, states: [], nodes: ['node2'], eggs: ['Paper'], group: 'none', sort: 'name' }, shared: false, mine: true, owner_username: 'steve' }, { id: 'v2', name: 'Big ones', query: { search: '', bucket: null, states: [], nodes: [], eggs: [], group: 'none', sort: 'memory' }, shared: true, mine: false, owner_username: 'mia' }] } : { status: 404, body: { errors: ['not found'] } }],
    [/^\/api\/client\/servers\/[^/]+\/resources$/, { resources: res('running', 2.2 * GiB) }],
    [/^\/api\/client\/servers\/[^/]+\/h0rizon\/minecraft\/players\/history$/, { points: Array.from({ length: 24 }, (_, k) => ({ start: new Date(Date.UTC(2026, 10, 24, 12 + k)).toISOString(), players: Math.max(0, Math.round(8 + 7 * Math.sin((k - 6) / 3.5))), max_players: 40 })) }],
    [/^\/api\/admin\/h0rizon\/servers\/[^/]+\/watch$/, { crash: true, memory_pct: 90 }],
    [/^\/api\/client\/servers\/[^/]+\/files\/contents$/, (req) => {
      const u = new URL(req.url()), id = u.pathname.split('/')[4], file = u.searchParams.get('file') ?? '';
      // survival-smp is a multi-instance server on Paper 1.21.4 build 258 (Update offers 262)
      if (file === '/.h0/active') return { raw: 'paper-1214\n' };
      if (file === '/instances/paper-1214/.h0/instance.json') return { raw: JSON.stringify({ name: 'Paper', software: 'paper', version: '1.21.4', build: '258' }) };
      const proxy = d.list.find((s) => s.name === 'network');
      if (!proxy || id !== proxy.uuid || !file.endsWith('velocity.toml')) return { status: 404, body: { errors: ['not found'] } };
      const port = (n) => d.list.find((s) => s.name === n)?.allocation.port;
      return { raw: `[servers]\nsurvival = "127.0.0.1:${port('survival-smp')}"\ncreative = "127.0.0.1:${port('creative')}"\ntry = ["survival"]\n` };
    }],
    [/^\/api\/client\/servers\/[^/]+\/files\/list$/, (req) => (new URL(req.url()).searchParams.get('directory') === '/instances' ? { entries: { total: 1, per_page: 100, page: 1, data: [{ name: 'paper-1214', directory: true, file: false, size: 0, mode: 'drwxr-xr-x', mime: 'inode/directory', modified: '', created: '' }] } } : { status: 404, body: { errors: ['not found'] } })],
    [/^\/api\/client\/servers\/[^/]+\/resources\/history$/, { history: { points: Array.from({ length: 60 }, (_, k) => ({ start: new Date(Date.UTC(2026, 10, 25, 10, 0, k * 10)).toISOString(), cpu_average: 20 + 15 * Math.sin(k / 6) + (k % 7), memory_average_bytes: (1.9 + 0.3 * Math.sin(k / 9)) * GiB, states: k === 9 ? { running: 40, offline: 20, starting: 0, stopping: 0 } : k === 17 ? { running: 0, offline: 60, starting: 0, stopping: 0 } : { running: 60, offline: 0, starting: 0, stopping: 0 } })) } }],
    [/^\/api\/admin\/nodes\/[^/]+\/servers\/resources$/, (req) => ({ resources: d.live[new URL(req.url()).pathname.split('/')[4]] ?? {} })],
  ];
}

const browser = await chromium.launch();
const shot = async (name, d, { theme = 'dark', w = 1440, h = 900, lang, zoom, error, ext = true, noViews = false, act } = {}) => {
  const o = await open(browser, { theme, width: w, height: h, lang });
  await serve(o.page, routes(d, error, ext, noViews));
  await o.page.route('https://mcjars.app/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    const body = p === '/api/v2/types' ? { success: true, types: { recommended: { PAPER: { name: 'Paper', categories: ['plugins'] } } } }
      : p === '/api/v2/builds/PAPER/1.21.4' ? { success: true, builds: [262, 261, 260, 259, 258].map((n, k) => ({ id: 9000 + n, name: `#${n}`, buildNumber: n, experimental: k === 1, created: `2026-11-${20 - k}` })) }
      : { success: true, types: {} };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const t0 = Date.now();
  await o.page.goto(`${ORIGIN}${path}`);
  await o.page.locator('[data-testid=fleet-sentence], [role=alert], [data-testid=fleet-empty]').first().waitFor({ timeout: 20000 });
  await o.page.waitForTimeout(700);
  const ms = Date.now() - t0;
  if (zoom) await o.page.evaluate((z) => { document.documentElement.style.zoom = String(z); }, zoom);
  if (act) await act(o.page);
  await o.page.waitForTimeout(250);
  await o.page.screenshot({ path: `${out}/${name}.png` });
  const hs = await o.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || [...document.querySelectorAll('.h0-fleet table')].some((t) => t.scrollWidth > t.parentElement.clientWidth + 1));
  const rows = await o.page.locator('.h0-fleet tbody tr[tabindex]').count();
  const a = /^(worst-desktop|empty|demo|worst-light|worst-phone|views-dialog|no-views)/.test(name) ? await axe(o.page) : [];
  console.log(`${name}: ${ms}ms rows=${rows} overflow=${hs} errors=${JSON.stringify(o.errors)}${a.length ? ` axe=${JSON.stringify(a)}` : ''}`);
  await o.ctx.close();
};
const W = worst();
await shot('demo', demo());
const sel3 = async (p) => { for (const n of ['survival-smp', 'skyblock', 'creative']) await p.getByRole('checkbox', { name: `Select ${n}` }).check(); };
await shot('demo-sheet', demo(), { act: (p) => p.getByRole('row', { name: /survival-smp/ }).click() });
// the very first open slides in (owner, 2026-11-25: it used to appear at once): mid-way the popup is still off its
// resting place
await shot('sheet-first-open', demo(), { act: async (p) => {
  await p.getByRole('row', { name: /survival-smp/ }).click();
  const xs = [];
  for (let k = 0; k < 6; k++) {
    xs.push(await p.evaluate(() => { const el = document.querySelector('[data-slot="drawer-popup"]'); return el ? Math.round(el.getBoundingClientRect().left) : null; }));
    await p.waitForTimeout(40);
  }
  await p.waitForTimeout(600);
  const end = await p.evaluate(() => Math.round(document.querySelector('[data-slot="drawer-popup"]').getBoundingClientRect().left));
  console.log(`  first-open: left over time ${JSON.stringify(xs)} → rest ${end} animated=${xs.some((x) => x !== null && x > end + 4)}`);
} });
await shot('update-popover', demo(), { act: async (p) => {
  await p.getByRole('row', { name: /survival-smp/ }).click();
  const b = p.getByRole('dialog', { name: 'survival-smp' }).getByRole('button', { name: /Update/ }).first();
  await b.waitFor({ timeout: 8000 });
  await b.click();
  await p.getByRole('dialog', { name: /^Update survival-smp/ }).waitFor();
  await p.waitForTimeout(300);
} });
await shot('update-popover-row', demo(), { act: async (p) => {
  const b = p.getByRole('row', { name: /survival-smp/ }).getByRole('button', { name: /Update/ }).first();
  await b.waitFor({ timeout: 8000 });
  await b.click();
  await p.waitForTimeout(300);
} });
await shot('proxy-sheet', demo(), { act: (p) => p.getByRole('row', { name: /network/ }).click() });
await shot('demo-selected', demo(), { act: sel3 });
// one server: the action bar sits at the bottom of the screen, not under the short table (owner, 2026-11-25)
const single = () => { const d = demo(); return { ...d, list: d.list.slice(0, 1) }; };
await shot('one-selected', single(), { act: (p) => p.getByRole('checkbox', { name: 'Select survival-smp' }).check() });
await shot('one-selected-phone', single(), { w: 390, h: 844, act: (p) => p.getByRole('checkbox', { name: 'Select survival-smp' }).check() });
// a confirm dialog opened from the sheet's ⋯ menu sits on top of the modal drawer: it must take focus and typing, and
// Esc must close only the dialog
await shot('demo-sheet-dialog', demo(), { act: async (p) => {
  await p.getByRole('row', { name: /survival-smp/ }).click();
  const drawer = p.getByRole('dialog', { name: 'survival-smp' });
  await drawer.waitFor();
  await drawer.getByRole('button', { name: 'More for survival-smp' }).click();
  await p.getByRole('menuitem', { name: /Delete/ }).click();
  const confirm = p.getByRole('alertdialog').or(p.getByRole('dialog').filter({ hasNot: p.locator('[data-slot=drawer-popup]') }).filter({ hasText: /Delete/ })).first();
  await confirm.waitFor({ timeout: 5000 });
  const box = confirm.getByRole('textbox').first();
  let typed = 'no field';
  if (await box.count()) { await box.click(); await p.keyboard.type('surv'); typed = await box.inputValue(); }
  const focusInDialog = await confirm.evaluate((el) => el.contains(document.activeElement));
  await p.screenshot({ path: `${out}/demo-sheet-dialog-open.png` });
  await p.keyboard.press('Escape');
  await p.waitForTimeout(600);
  console.log(`  sheet-dialog: typed=${JSON.stringify(typed)} focusInDialog=${focusInDialog} afterEsc dialog=${await confirm.isVisible()} drawer=${await drawer.isVisible()}`);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(700);
  console.log(`  sheet-dialog: second Esc drawer=${await drawer.isVisible()}`);
} });
await shot('demo-phone-sheet', demo(), { w: 390, h: 844, act: (p) => p.getByRole('row', { name: /lobby-2/ }).click() });
await shot('demo-1024-sheet', demo(), { w: 1024, h: 768, act: (p) => p.getByRole('row', { name: /survival-smp/ }).click() });
await shot('no-extension', demo(), { ext: false });
await shot('worst-desktop', W);
await shot('worst-1024', W, { w: 1024, h: 768 });
await shot('worst-phone', W, { w: 390, h: 844 });
await shot('worst-320', W, { w: 320, h: 700 });
// browser zoom 200% on a 1440px screen = a 720px-wide layout (CSS zoom would skip the media queries)
await shot('worst-zoom200', W, { w: 720, h: 450 });
await shot('worst-light', W, { theme: 'light' });
await shot('worst-rtl', W, { lang: 'he' });
await shot('worst-group-node', W, { act: async (p) => {
  await p.getByRole('combobox', { name: 'Group by' }).click(); await p.getByRole('option', { name: 'Node' }).click();
} });
await shot('worst-needs', W, { act: (p) => p.getByTestId('fleet-sentence').getByRole('button', { name: /need/ }).click() });
await shot('worst-sheet', W, { act: (p) => p.getByRole('row', { name: /Survival SMP/ }).click() });
await shot('worst-phone-sheet', W, { w: 390, h: 844, act: (p) => p.getByRole('row', { name: /^.*mc\b/ }).first().click() });
await shot('no-views', demo(), { noViews: true });
await shot('views-menu', demo(), { act: (p) => p.getByRole('button', { name: 'Views' }).click() });
await shot('views-dialog', demo(), { act: async (p) => { await p.getByRole('button', { name: 'Views' }).click(); await p.getByRole('menuitem', { name: 'Save or manage views…' }).click(); } });
await shot('views-dialog-phone', demo(), { w: 320, h: 700, noViews: true, act: async (p) => { await p.getByRole('button', { name: 'Views' }).click(); await p.getByRole('menuitem', { name: 'Save the current filters…' }).click(); } });
await shot('empty', { list: [], nodes: [node(1)], live: {} });
await shot('empty-wide', { list: [], nodes: [node(1)], live: {} }, { w: 2000, h: 700 });
await shot('empty-phone', { list: [], nodes: [node(1)], live: {} }, { w: 390, h: 844 });
await shot('empty-filtered', demo(), { act: (p) => p.getByRole('searchbox', { name: 'Search servers' }).fill('zzz-nothing') });
await shot('demo-wide', demo(), { w: 2000, h: 900 });
await shot('one', one());
await shot('one-group-status', one(), { act: async (p) => { await p.getByRole('combobox', { name: 'Group by' }).click(); await p.getByRole('option', { name: 'Status' }).click(); } });
await shot('huge', huge());
await shot('error', demo(), { error: true });
await browser.close();
