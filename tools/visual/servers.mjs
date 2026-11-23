// Admin › All servers (Triage, Files-style layout with the side column, D-039) under realistic worst-case data (break-ui). The data enters where the
// real data does: the mocked /api. States: demo, worst, empty, one, huge (1,000 servers), error.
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
    srv('survival-smp', n1, owner('steve'), 'Paper'), srv('skyblock', n1, owner('alex'), 'Purpur'),
    srv('lobby-2', n2, owner('mia'), 'Paper', { status: 'install_failed' }), srv('griefer-mc', n2, owner('xx_pvp'), 'Vanilla', { is_suspended: true }),
    srv('modded-fabric', n3, owner('alex'), 'Fabric', { is_transferring: true }), srv('creative', n1, owner('mia'), 'Paper'),
  ];
  const live = { [list[0].uuid]: res('running', 2.2 * GiB), [list[1].uuid]: res('running', 3.1 * GiB), [list[5].uuid]: res('offline', 0) };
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
  ];
  const at = (k) => list[k].uuid;
  const live = {
    n1: { [at(0)]: res('running', 7.9 * GiB), [at(2)]: res('starting', 0.4 * GiB), [at(5)]: res('stopping', 1.2 * GiB), [at(7)]: res('running', 22.4 * GiB), [at(9)]: res('running', 1.0 * GiB), [at(16)]: res('running', 3.9 * GiB) },
    n2: { [at(1)]: res('running', 0.2 * GiB), [at(3)]: res('offline', 0), [at(6)]: res('running', 4.0 * GiB) },
    n3: { [at(8)]: res('running', 9.6 * GiB), [at(4)]: res('running', 1.1 * GiB) },
  };
  return { list, nodes: [fra, hel, tiny], live };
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

function routes(d, error = false) {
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
    [/^\/api\/admin\/nodes\/[^/]+\/servers\/resources$/, (req) => ({ resources: d.live[new URL(req.url()).pathname.split('/')[4]] ?? {} })],
  ];
}

const browser = await chromium.launch();
const shot = async (name, d, { theme = 'dark', w = 1440, h = 900, lang, zoom, error, wait = 'All', act } = {}) => {
  const o = await open(browser, { theme, width: w, height: h, lang });
  await serve(o.page, routes(d, error));
  const t0 = Date.now();
  await o.page.goto(`${ORIGIN}${path}`);
  await o.page.locator('.h0-ss, .erow').first().waitFor({ timeout: 20000 });
  await o.page.waitForTimeout(700);
  const ms = Date.now() - t0;
  if (zoom) await o.page.evaluate((z) => { document.documentElement.style.zoom = String(z); }, zoom);
  if (act) await act(o.page);
  await o.page.waitForTimeout(250);
  await o.page.screenshot({ path: `${out}/${name}.png` });
  const hs = await o.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || [...document.querySelectorAll('.atb .r, .h0-sl-grp')].some((r) => r.scrollWidth > r.clientWidth + 1));
  const rows = await o.page.locator('.atb .r:not(.h)').count();
  const a = name.startsWith('worst-desktop') || name === 'empty' ? await axe(o.page) : [];
  console.log(`${name}: ${ms}ms rows=${rows} overflow=${hs} errors=${JSON.stringify(o.errors)}${a.length ? ` axe=${JSON.stringify(a)}` : ''}`);
  await o.ctx.close();
};
const W = worst();
await shot('demo', demo());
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
  await p.locator('.h0-sl-tool').scrollIntoViewIfNeeded();
} });
await shot('worst-needs', W, { act: (p) => p.getByRole('group', { name: 'Show' }).getByRole('button', { name: /Needs you/ }).click() });
await shot('demo-selection', demo(), { act: async (p) => {
  await p.getByRole('checkbox', { name: 'Select survival-smp' }).check(); await p.getByRole('checkbox', { name: 'Select skyblock' }).check();
} });
await shot('demo-rail', demo(), { act: async (p) => { await p.keyboard.press('Control+b'); await p.waitForTimeout(300); await p.getByRole('link', { name: 'Manage' }).first().hover().catch(() => {}); } });
await shot('demo-light-sheet', demo(), { theme: 'light', w: 390, h: 844, act: (p) => p.getByRole('button', { name: /All servers/ }).first().click() });
await shot('empty', { list: [], nodes: [node(1)], live: {} });
await shot('one', one());
await shot('one-group-status', one(), { act: async (p) => { await p.getByRole('combobox', { name: 'Group by' }).click(); await p.getByRole('option', { name: 'Status' }).click(); } });
await shot('huge', huge());
await shot('error', demo(), { error: true });
await browser.close();
