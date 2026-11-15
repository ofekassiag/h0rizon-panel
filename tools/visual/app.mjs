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
const signedOut = [
  [/^\/api\/settings$/, settings],
  [/^\/api\/client\/account$/, { status: 401, body: { errors: ['unauthorized'] } }],
  [/^\/api\/auth\/login$/, { type: 'two_factor_required', token: 't', methods: ['totp', 'email'], user: { username: 'steve' } }],
];

const b = await chromium.launch();
let bad = 0;
async function check(name, routes, path, theme, [width, height, tag], act) {
  const { ctx, page, errors } = await open(b, { theme, width, height });
  await serve(page, routes);
  await page.goto(`${ORIGIN}${path}`, { waitUntil: 'networkidle' });
  if (act) await act(page);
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
    await check('home', signedIn, '/', theme, size, (p) => p.getByText('Your servers').waitFor());
  }
}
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
