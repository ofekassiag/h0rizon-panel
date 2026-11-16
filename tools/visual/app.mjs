// Sign-in, the 2-step check and Home (signed in, mocked API) in Dark, Light and Charcoal at desktop and phone
// width: screenshots + axe with colour contrast + no horizontal scroll. Usage: ./run.sh app.mjs out/
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { axe, open, ORIGIN, serve, SIZES, THEMES } from './lib.mjs';

const out = process.argv[2] ?? 'out';
await mkdir(out, { recursive: true });

const settings = { app: { name: 'H0rizon', registration_enabled: true, password_login_enabled: true },
  captcha_provider: { type: 'none' }, webauthn: { enabled: true, allow_discoverable: true } };
const user = { uuid: 'u-1', username: 'steve', email: 's@example.com', name_first: 'Steve', admin: true,
  require_two_factor: false, two_factor_satisfied: true, require_email_verification: false, email_verified: true };
const srv = (n, name, extra = {}) => ({ uuid: `${n}0000000-0000-0000-0000-000000000000`, uuid_short: `${n}0000000`, name,
  status: null, is_owner: true, is_suspended: false, is_transferring: false, permissions: ['*'], node_uuid: 'n1',
  node_name: 'node1', egg: { name: 'Paper' }, allocation: { ip: '1.2.3.4', ip_alias: 'play.example.com', port: 25565 + n },
  limits: { cpu: 200, memory: 4096, swap: 0, disk: 10240 }, ...extra });
const servers = [srv(1, 'survival-smp'), srv(2, 'creative-plots'), srv(3, 'modded-fabric', { status: 'installing' })];
const res = (state, mem) => ({ resources: { state, cpu_absolute: state === 'running' ? 37.5 : 0, memory_bytes: mem,
  memory_limit_bytes: 4 * 1024 ** 3, disk_bytes: 2.4 * 1024 ** 3, trash_bytes: 0,
  network: { rx_bytes: 0, rx_packets: 0, tx_bytes: 0, tx_packets: 0 }, uptime: 7200000 } });
const signedIn = [
  [/^\/api\/settings$/, settings],
  [/^\/api\/client\/account$/, { user }],
  [/^\/api\/client\/servers$/, { servers: { total: 3, per_page: 100, page: 1, data: servers } }],
  [/^\/api\/client\/servers\/10000000\/resources$/, res('running', 3.7 * 1024 ** 3)],
  [/^\/api\/client\/servers\/[0-9]+\/resources$/, res('offline', 0)],
];
// The server page (ServerOverview): history from the preview's own curves, a fake Wings socket with log lines and stats.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
function history(req) {
  const q = new URL(req.url()).searchParams;
  const n = Number(q.get('points')), start = Date.parse(q.get('start')), end = Date.parse(q.get('end'));
  const step = (end - start) / n;
  const points = Array.from({ length: n }, (_, i) => {
    const w = Math.sin(i / 7) * 0.5 + 0.5, down = n > 40 && i > n * 0.42 && i < n * 0.47;
    return { start: new Date(start + i * step).toISOString(), sampled_seconds: 60,
      states: down ? { offline: 60, starting: 0, stopping: 0, running: 0 } : { offline: 0, starting: 0, stopping: 0, running: n === 30 && i === 11 ? 20 : 60 },
      cpu_average: down ? null : (10 + w * 30 + rnd() * 14) * 2, cpu_max: null,
      memory_average_bytes: down ? null : (28 + w * 22 + rnd() * 3) / 100 * 4 * 1024 ** 3, memory_max_bytes: null };
  });
  return { history: { resolution: step / 1000, points, limits: [] } };
}
function playersHistory(req) {
  const q = new URL(req.url()).searchParams;
  const n = Number(q.get('points')), start = Date.parse(q.get('start')), end = Date.parse(q.get('end'));
  const step = (end - start) / n;
  return { points: Array.from({ length: n }, (_, i) => {
    const t = start + i * step, h = new Date(t).getHours(), w = Math.sin(i / 7) * 0.5 + 0.5;
    return { start: new Date(t).toISOString(), players: Math.max(0, Math.round((h >= 17 ? 8 : h < 7 ? 0 : 3) + w * 6 + rnd() * 3)), max_players: 20 };
  }) };
}
const at = (minAgo) => new Date(Date.now() - minAgo * 60_000).toTimeString().slice(0, 8);
const LOG = [`[${at(121)} INFO]: Environment[sessionHost=https://sessionserver.mojang.com]`, `[${at(121)} INFO]: Loading 14 plugins`,
  `[${at(121)} INFO]: [LuckPerms] Loading LuckPerms v5.4.141`, `[${at(121)} WARN]: [EssentialsX] Version mismatch! Please update all EssentialsX jars.`,
  `[${at(120)} INFO]: Preparing level "world"`, `[${at(120)} INFO]: Done (8.123s)! For help, type "help"`, `[${at(118)} INFO]: Steve joined the game`,
  `[${at(117)} INFO]: <Steve> anyone up for the nether?`, `[${at(60)} WARN]: Can't keep up! Is the server overloaded? Running 2034ms or 40 ticks behind`,
  `[${at(40)} ERROR]: Could not pass event PlayerInteractEvent to Shops v2.1.0`,
  'java.lang.NullPointerException: Cannot invoke "org.bukkit.Location.getWorld()" because "loc" is null',
  `[${at(35)} ERROR]: Could not pass event PlayerInteractEvent to Shops v2.1.0`, `[${at(30)} ERROR]: Could not pass event BlockBreakEvent to Shops v2.1.0`,
  `[${at(25)} INFO]: Alex_02 joined the game`, `[${at(24)} INFO]: <Alex_02> hi!`, `[${at(3)} INFO]: Notch joined the game`];
const files = (req) => {
  const dir = new URL(req.url()).searchParams.get('directory');
  const e = (name, directory = false) => ({ name, directory, mode: '', mode_bits: '', size: 1, size_physical: 1, editable: !directory, inner_editable: false, file: !directory, symlink: false, mime: '', created: '', modified: '' });
  const data = dir === '/' ? ['plugins', 'world', 'world_nether', 'world_the_end', 'logs'].map((n) => e(n, true)).concat([e('server.properties'), e('ops.json')])
    : dir === '/plugins' ? Array.from({ length: 14 }, (_, k) => e(`Plugin${k}.jar`))
    : dir?.startsWith('/world') ? [e('level.dat'), e('region', true)] : [];
  return { is_filesystem_primary: true, is_filesystem_writable: true, is_filesystem_fast: true, uploads: [], entries: { total: data.length, per_page: 500, page: 1, data } };
};
const serverRoutes = [
  ...signedIn,
  [/^\/api\/client\/servers\/10000000$/, { server: { ...servers[0], name: 'Survival', image: 'ghcr.io/pterodactyl/yolks:java_21', limits: { cpu: 400, memory: 4096, swap: 0, disk: 10240 } } }],
  [/^\/api\/client\/servers\/10000000\/websocket$/, { token: 'test', url: 'wss://node.example/api/servers/1/ws' }],
  [/^\/api\/client\/servers\/[0-9]+\/resources\/history$/, history],
  [/^\/api\/client\/servers\/[0-9]+\/backups$/, { backups: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'b1', name: 'nightly', is_successful: true, bytes: 1.2 * 1024 ** 3, created: new Date(Date.now() - 10_800_000).toISOString(), completed: new Date().toISOString() },
    { uuid: 'b2', name: 'manual', is_successful: true, bytes: 0.8 * 1024 ** 3, created: new Date(Date.now() - 90_000_000).toISOString(), completed: new Date().toISOString() }] } }],
  [/^\/api\/client\/servers\/10000000\/schedules$/, { schedules: { total: 2, per_page: 50, page: 1, data: [
    { uuid: 's1', name: 'Nightly backup', enabled: true, triggers: [{ type: 'cron', schedule: '0 0 3 * * *' }] },
    { uuid: 's2', name: 'Restart with warning', enabled: true, triggers: [{ type: 'cron', schedule: '0 0 6 * * *' }] }] } }],
  [/\/h0rizon\/minecraft\/players\/history$/, playersHistory],
  [/\/h0rizon\/minecraft\/status$/, { reachable: true, version: 'Paper 1.21.4', players_online: 3, players_max: 20, sample: [{ name: 'Steve', id: 'a' }, { name: 'Alex_02', id: 'b' }, { name: 'Notch', id: 'c' }] }],
  [/^\/api\/client\/servers\/10000000\/files\/list$/, files],
  [/^\/api\/client\/servers\/10000000\/files\/contents$/, [{ name: 'Steve', uuid: 'a', level: 4 }]],
  [/^\/api\/client\/servers\/10000000\/startup\/variables$/, { variables: [{ env_variable: 'SERVER_JARFILE', value: 'paper-1.21.4-232.jar' }] }],
  [/^\/api\/client\/servers\/10000000\/activity$/, { activities: { total: 3, per_page: 3, page: 1, data: [
    { event: 'server:power.start', user: { username: 'steve' }, created: new Date(Date.now() - 7_200_000).toISOString(), properties: {} },
    { event: 'server:file.write', user: { username: 'steve' }, created: new Date(Date.now() - 9_000_000).toISOString(), properties: {} },
    { event: 'server:backup.complete', user: null, created: new Date(Date.now() - 30_000_000).toISOString(), properties: {} }] } }],
];
async function fakeWings(page) {
  await page.routeWebSocket(/node\.example/, (ws) => {
    const send = (event, ...args) => ws.send(JSON.stringify({ event, args }));
    ws.onMessage((m) => {
      const { event } = JSON.parse(String(m));
      if (event === 'auth') send('auth success');
      if (event === 'send logs') for (const l of LOG) send('console output', l);
      if (event === 'send stats') {
        let i = 0;
        const tick = () => send('stats', JSON.stringify({ state: 'running', cpu_absolute: 30 + Math.sin(i / 5) * 12 + rnd() * 10, memory_bytes: (1.6 + Math.sin(i++ / 11) * 0.2 + rnd() * 0.05) * 1024 ** 3,
          memory_limit_bytes: 4 * 1024 ** 3, disk_bytes: 2.9 * 1024 ** 3, network: { rx_bytes: 0, tx_bytes: 0 }, uptime: 7_200_000 }));
        for (let k = 0; k < 40; k++) tick();
      }
    });
  });
}
const signedOut = [
  [/^\/api\/settings$/, settings],
  [/^\/api\/client\/account$/, { status: 401, body: { errors: ['unauthorized'] } }],
  [/^\/api\/auth\/login$/, { type: 'two_factor_required', token: 't', methods: ['totp', 'email'], user: { username: 'steve' } }],
];

const b = await chromium.launch();
let bad = 0;
async function check(name, routes, path, theme, [width, height, tag], act) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return;
  const { ctx, page, errors } = await open(b, { theme, width, height });
  await serve(page, routes);
  if (routes === serverRoutes) await fakeWings(page);
  await page.route('https://challenges.cloudflare.com/**', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: 'window.turnstile={render:function(){return "w1"},remove:function(){}};' }));
  await page.goto(`${ORIGIN}${path}`, { waitUntil: 'networkidle' });
  if (act) await act(page).catch(async (e) => { errors.push(`act: ${e.message.split("\n")[0]}`); console.log(await page.evaluate(() => document.body.innerText.slice(0, 600))); });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}-${theme}-${tag}.png`, fullPage: tag === 'desktop' });
  const v = await axe(page);
  if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) errors.push('horizontal scroll');
  if (v.length || errors.length) bad++;
  console.log(name.padEnd(6), theme.padEnd(8), tag.padEnd(7), v.length ? `axe: ${v.join(' ; ')}` : 'axe ok', errors.length ? `| ${errors.join(' || ')}` : '');
  await ctx.close();
}
for (const theme of THEMES) {
  for (const size of SIZES) {
    await check('login', signedOut, '/login', theme, size, (p) => p.getByRole('heading', { name: 'Welcome back' }).waitFor());
    await check('twofa', signedOut, '/login', theme, size, async (p) => {
      await p.getByLabel('Username or email').fill('steve');
      await p.getByLabel('Password', { exact: true }).fill('pw-12345678');
      await p.getByRole('button', { name: 'Sign in', exact: true }).click();
      await p.getByRole('heading', { name: 'Two-step check' }).waitFor();
    });
    await check('home', serverRoutes, '/', theme, size, (p) => p.getByText('Your servers').waitFor());
    await check('server', serverRoutes, '/servers/10000000', theme, size, (p) => p.getByText('Usage and players').waitFor());
  }
}
// public pages (signed out; Status also signed in, with your nodes) and the sliding Sign in → Create account switch
for (const theme of THEMES)
  for (const size of SIZES) {
    await check('status', signedOut, '/status', theme, size, (p) => p.getByText('Panel and sign-in').waitFor());
    await check('terms', signedOut, '/terms', theme, size, (p) => p.getByRole('heading', { name: 'Terms of use' }).waitFor());
    await check('privacy', signedOut, '/privacy', theme, size, (p) => p.getByRole('heading', { name: 'Privacy', level: 1 }).waitFor());
  }
await check('statusin', serverRoutes, '/status', 'dark', SIZES[0], (p) => p.getByText('node1').waitFor());
// common-sense fix: the passkey key sits in the middle of its tile (the preview's CSS pushes it right)
await check('pkcentre', signedOut, '/login', 'dark', SIZES[0], async (p) => {
  await p.getByRole('heading', { name: 'Welcome back' }).waitFor();
  const off = await p.locator('.lg2-pk .ti').evaluate((t) => {
    const a = t.getBoundingClientRect();
    const b = t.querySelector('svg').getBoundingClientRect();
    return Math.abs(a.left + a.width / 2 - (b.left + b.width / 2)) + Math.abs(a.top + a.height / 2 - (b.top + b.height / 2));
  });
  if (off > 1) throw new Error(`passkey key is ${off}px off centre`);
});
await check('slide', signedOut, '/login', 'dark', SIZES[0], async (p) => {
  await p.getByRole('heading', { name: 'Welcome back' }).waitFor();
  const x = () => p.locator('.seg > .h0-ind').evaluate((e) => e.getBoundingClientRect().left);
  const before = await x();
  await p.getByRole('radio', { name: 'Create account' }).click();
  await p.waitForTimeout(400);
  const after = await x();
  if (!(after > before + 40)) throw new Error(`indicator did not slide right (${before} → ${after})`);
  await p.getByRole('heading', { name: 'Create your account' }).waitFor();
});
// the Captcha slot while Turnstile works invisibly: a fake api.js that renders nothing and never calls back
const captchaOut = signedOut.map(([re, v]) => [re, re.test('/api/settings') ? { ...settings, captcha_provider: { type: 'turnstile', site_key: 'test' } } : v]);
for (const theme of THEMES)
  await check('captcha', captchaOut, '/login', theme, SIZES[0], async (p) => {
    await p.getByText('Verifying…').waitFor();
  });
// overlays on Home: palette and account menu (dark + light, desktop)
for (const theme of ['dark', 'light']) {
  await check('palette', signedIn, '/', theme, SIZES[0], async (p) => {
    await p.getByText('Your servers').waitFor();
    await p.keyboard.press('Control+k');
    await p.getByRole('combobox').waitFor();
  });
  await check('acct', signedIn, '/', theme, SIZES[0], async (p) => {
    await p.getByText('Your servers').waitFor();
    await p.getByRole('button', { name: /^Account:/ }).first().click();
    await p.getByRole('menu').waitFor();
  });
}
await b.close();
process.exit(bad ? 1 : 0);
