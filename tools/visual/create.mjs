// Admin › Create server (the Focus wizard, shadcn): every step, in each software-step style (Sentence, Map, Catalog,
// set by the mocked GET /api/admin/h0rizon/settings/wizard), including a proxy with its network, then the install
// progress with the wiring rows. Mocked /api and MCJars only: nothing reaches Calagopus or the owner's servers.
// Usage: ./run.sh create.mjs out/create/
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { axe, open, ORIGIN, serve } from './lib.mjs';

const out = process.argv[2] ?? 'out/create';
await mkdir(out, { recursive: true });

const settings = { app: { name: 'H0rizon', registration_enabled: true, password_login_enabled: true }, captcha_provider: { type: 'none' }, webauthn: { enabled: true, allow_discoverable: true } };
const user = { uuid: 'u-steve', username: 'steve', email: 'steve@example.com', name_first: 'Steve', admin: true, role: null, require_two_factor: false, two_factor_satisfied: true, require_email_verification: false, email_verified: true };
const node = (n, name, location) => ({ uuid: `n${n}`, name, location: { uuid: `l-${location}`, name: location }, deployment_enabled: true, maintenance_enabled: n === 3, url: `https://node${n}.example.com:8080`, sftp_port: 2022, memory: 65536, disk: 1048576, created: '2026-01-01T00:00:00Z' });
const nodes = [node(1, 'fra-1', 'Frankfurt'), node(2, 'fra-2', 'Frankfurt'), node(3, 'tlv-1', 'Tel Aviv')];
const maya = { uuid: 'u-maya', username: 'maya', email: 'maya.cohen@outlook.com', admin: false, role: null, created: '2026-01-02T00:00:00Z' };
const users = [maya, { uuid: 'u-noa', username: 'noa.levi', email: 'noa.levi@gmail.com', admin: false, role: null, created: '' }, { uuid: 'u-al', username: 'aleksandra_wisniewska_kowalczyk', email: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com', admin: false, role: null, created: '' }];
let i = 0;
const srv = (name, egg, extra = {}) => {
  i += 1;
  const id = String(i).padStart(4, '0');
  return { uuid: `${id}aaaa-0000-4000-8000-00000000${id}`, uuid_short: `${id}aaaa`, name, node: nodes[0], owner: maya, egg: { uuid: `e-${egg}`, name: egg }, nest: { uuid: 'ns', name: 'Minecraft' }, allocation: { ip: '0.0.0.0', ip_alias: null, port: 25564 + i }, status: null, is_suspended: false, is_transferring: false, startup: 'sh .h0/boot.sh', limits: { cpu: 200, memory: 4096, memory_overhead: 0, swap: 0, disk: 20480 }, feature_limits: {}, labels: {}, ...extra };
};
const servers = [srv('survival', 'H0rizon Minecraft (multi-instance)'), srv('creative', 'H0rizon Minecraft (multi-instance)'), srv('skyblock', 'Purpur'), srv('minigames', 'Paper')];
const res = (state) => ({ state, memory_bytes: 2e9, memory_limit_bytes: 0, disk_bytes: 8e9, cpu_absolute: 37, cpu_limit_absolute: 200, uptime: 7_200_000, network: { rx_bytes: 0, rx_packets: 0, tx_bytes: 0, tx_packets: 0 } });
const nstats = { stats: { cpu: { used: 34, threads: 8, model: 'x' }, memory: { used: 48e9, used_process: 0, total: 68719476736 }, disk: { used: 4e11, total: 1099511627776 }, network: {} } };
const page1 = (key, data) => ({ [key]: { total: data.length, per_page: 100, page: 1, data } });
const preset = (id, name, software, version, by) => ({ id, slug: id, name, summary: 'Spawn, ranks and 12 plugins, configured', tags: [], kind: 'preset', software, version, publisher: { uuid: 'p', name: by, verified: true }, downloads: 10, rating: { avg: null, count: 0 }, health: null, verified_build: true, cover_url: null, updated_at: '' });

const routes = (style) => [
  [/^\/api\/settings$/, settings],
  [/^\/api\/client\/account$/, { user }],
  [/^\/api\/admin\/h0rizon\/settings\/wizard$/, { software_style: style }],
  [/^\/api\/admin\/servers$/, page1('servers', servers)],
  [/^\/api\/admin\/servers\/new1$/, { server: { status: 'installing' } }],
  [/^\/api\/admin\/nodes$/, page1('nodes', nodes)],
  [/^\/api\/admin\/nodes\/[^/]+\/system\/stats$/, nstats],
  [/^\/api\/admin\/nodes\/n1\/servers\/resources$/, { resources: { [servers[0].uuid]: res('running'), [servers[1].uuid]: res('running'), [servers[2].uuid]: res('offline') } }],
  [/^\/api\/admin\/nodes\/[^/]+\/servers\/resources$/, { resources: {} }],
  [/^\/api\/admin\/nodes\/[^/]+\/allocations\/available$/, page1('allocations', [25570, 25571, 25572].map((p) => ({ uuid: `a${p}`, ip: '49.12.88.11', ip_alias: null, port: p, created: '' })))],
  [/^\/api\/admin\/nests$/, page1('nests', [{ uuid: 'ns', name: 'Minecraft' }, { uuid: 'rs', name: 'Survival' }])],
  [/^\/api\/admin\/nests\/ns\/eggs$/, page1('eggs', [{ uuid: 'e1', name: 'Paper', description: 'The stock Paper egg' }, { uuid: 'e2', name: 'H0rizon Minecraft (multi-instance)', description: 'Every Minecraft server: any software, several instances' }])],
  [/^\/api\/admin\/nests\/rs\/eggs$/, page1('eggs', [{ uuid: 'e3', name: 'Rust', description: 'Facepunch dedicated server with Oxide' }])],
  [/^\/api\/admin\/nests\/[^/]+\/eggs\/[^/]+\/variables$/, { variables: [{ env_variable: 'VERSION', name: 'Version', default_value: 'latest', is_secret: false }] }],
  [/^\/api\/admin\/nests\/[^/]+\/eggs\/[^/]+$/, { egg: { startup_commands: { Default: 'sh .h0/boot.sh' }, docker_images: { 'Java 21': 'ghcr.io/h0rizon/java:21', 'Java 17': 'ghcr.io/h0rizon/java:17' } } }],
  [/^\/api\/admin\/users$/, page1('users', users)],
  [/^\/api\/client\/h0rizon\/market\/presets$/, { presets: [preset('survival-smp', 'Survival SMP', 'paper', '1.21.4', 'H0rizon'), preset('minigames-lobby', 'Minigames lobby', 'purpur', '1.21.4', 'H0rizon')], total: 2 }],
];

const mcTypes = { success: true, types: { recommended: Object.fromEntries([['PAPER', 'Paper', 'plugins'], ['PURPUR', 'Purpur', 'plugins'], ['FOLIA', 'Folia', 'plugins'], ['FABRIC', 'Fabric', 'modded'], ['NEOFORGE', 'NeoForge', 'modded'], ['VANILLA', 'Vanilla', 'vanilla'], ['VELOCITY', 'Velocity', 'proxy'], ['BUNGEECORD', 'BungeeCord', 'proxy']].map(([k, n, c]) => [k, { name: n, categories: [c] }])) } };
const mcVersions = (t) => {
  const proxy = t === 'VELOCITY' || t === 'BUNGEECORD';
  const ids = proxy ? ['3.4.0', '3.3.0', '3.2.0'] : ['25w46a', '1.21.5-pre2', '1.21.4', '1.21.3', '1.21.1', '1.20.6', '1.20.4', '1.20.1', '1.19.4', '1.18.2', '1.16.5', '1.12.2'];
  return { success: true, builds: Object.fromEntries(ids.map((id, k) => [id, { type: /w|pre/.test(id) ? 'SNAPSHOT' : 'RELEASE', java: 21, created: `2024-${String(12 - (k % 12)).padStart(2, '0')}-03`, latest: { id: 100 + k } }])) };
};
const mcBuilds = { success: true, builds: [232, 229, 214, 210].map((n, k) => ({ id: n, name: `#${n}`, buildNumber: n, experimental: k === 2, created: `2026-11-${String(20 - k * 3).padStart(2, '0')}` })) };

async function mcjars(page) {
  await page.route('https://mcjars.app/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    const body = p === '/api/v2/types' ? mcTypes : /^\/api\/v2\/builds\/[A-Z_]+$/.test(p) ? mcVersions(p.split('/')[4]) : mcBuilds;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

const browser = await chromium.launch();
const results = [];
async function run(style, { w = 1440, h = 960, theme = 'dark', proxy = true, tag = '' } = {}) {
  i = 0;
  const o = await open(browser, { theme, width: w, height: h });
  await serve(o.page, routes(style));
  await mcjars(o.page);
  const p = o.page;
  const name = `${style}${tag}`;
  let n = 0;
  const snap = async (label) => {
    await p.waitForTimeout(450);
    n += 1;
    const file = `${name}-${String(n).padStart(2, '0')}-${label}.png`;
    await p.screenshot({ path: `${out}/${file}` });
    const over = await p.evaluate(() => {
      const d = document.querySelector('[role=dialog]');
      return d ? [d, ...d.querySelectorAll('.overflow-y-auto')].some((e) => e.scrollWidth > e.clientWidth + 1) : false;
    });
    results.push(`${file}${over ? ' OVERFLOW' : ''}`);
  };
  await p.goto(`${ORIGIN}/manage/servers`);
  await p.getByRole('button', { name: 'Create server' }).click();
  const d = p.getByRole('dialog');
  await d.waitFor();
  await snap('name');
  await p.getByLabel('Name').fill(proxy ? 'network' : 'survival-smp');
  await p.getByRole('button', { name: 'Continue' }).click();
  await snap('egg');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByRole('radio', { name: /maya/ }).waitFor();
  await snap('owner');
  await p.getByRole('radio', { name: /maya/ }).click();
  await p.getByRole('radio', { name: /fra-1/ }).waitFor();
  await p.getByRole('radio', { name: /fra-1/ }).click();
  await snap('placement');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.waitForTimeout(600);
  await snap('software');
  if (proxy) {
    await p.getByRole('radio', { name: 'Proxy' }).first().click();
    await p.waitForTimeout(500);
    if (style === 'sentence') {
      await p.getByRole('button', { name: 'Servers it joins' }).click();
      await p.getByRole('checkbox').first().click();
      await p.getByRole('checkbox').nth(1).click();
      await p.keyboard.press('Escape');
    } else if (style === 'map') {
      await p.getByRole('button', { name: /^survival/ }).click();
      await p.getByRole('button', { name: /^creative/ }).click();
    } else {
      await p.getByRole('option', { name: /Velocity/ }).click().catch(() => {});
      await p.getByRole('checkbox', { name: 'Join survival' }).click();
      await p.getByRole('checkbox', { name: 'Join creative' }).click();
    }
    await snap('proxy');
  }
  await p.getByRole('button', { name: 'Continue' }).click();
  await snap('size');
  await p.getByRole('button', { name: 'Continue' }).click();
  await snap('review');
  const a = await axe(p);
  await p.route(`${ORIGIN}/api/admin/servers`, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ server: { uuid: 'new1', name: proxy ? 'network' : 'survival-smp' } }) }) : r.fallback()));
  await p.getByRole('button', { name: 'Create server' }).click();
  await snap('creating');
  console.log(`${name}: axe=${JSON.stringify(a)} errors=${JSON.stringify(o.errors)}`);
  await o.ctx.close();
}

await run('sentence');
await run('map');
await run('catalog');
await run('sentence', { w: 390, h: 844, tag: '-phone' });
await run('map', { w: 390, h: 844, tag: '-phone' });
await run('catalog', { theme: 'light', tag: '-light', proxy: false });
console.log(results.join('\n'));
await browser.close();
