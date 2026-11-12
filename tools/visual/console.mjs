// The reworked console page (overview, level filter, mclo.gs sharing) in a real browser, both themes, desktop and
// phone. Everything is mocked: /api fixtures, a fake Wings socket (page.routeWebSocket) that sends a Paper boot log,
// and api.mclo.gs (nothing is uploaded). Usage: node console.mjs <outdir>
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const out = process.argv[2];
const WS = 'wss://panel.ofekassiag.com/__h0_fake_ws';
const H = Date.now();
const points = Array.from({ length: 96 }, (_, i) => {
  const t = H - (95 - i) * 900_000;
  const wave = Math.sin(i / 5) * 0.5 + 0.5;
  const spike = i % 17 === 0 ? 0.4 : 0;
  const down = i > 40 && i < 44;
  return {
    start: new Date(t).toISOString(),
    states: down ? { offline: 60, starting: 0, stopping: 0, running: 0 } : { offline: 0, starting: 0, stopping: 0, running: 60 },
    sampled_seconds: 60,
    cpu_average: down ? null : 30 + wave * 60 + spike * 100,
    cpu_max: down ? null : 50 + wave * 90,
    memory_average_bytes: down ? null : (1.4 + wave * 1.2 + spike) * 1e9,
    memory_max_bytes: down ? null : (1.8 + wave * 1.3) * 1e9,
    disk_bytes: 3.1e9,
    network_rx_bytes: 1e6,
    network_tx_bytes: 2e6,
  };
});
const ROUTES = [
  [/\/websocket$/, { token: 'x', url: WS }],
  [/\/resources\/history$/, { history: { resolution: 900, points, limits: [] } }],
  [/\/h0rizon\/minecraft\/status$/, { reachable: true, motd: 'Welcome home', version: 'Paper 1.21.4', players_online: 3, players_max: 20, sample: [{ name: 'Steve', id: '1' }, { name: 'Alex_02', id: '2' }, { name: 'Notch', id: '3' }], latency_ms: 4 }],
  [/\/startup\/variables$/, { variables: [{ name: 'Jar', env_variable: 'SERVER_JARFILE', value: 'paper-1.21.4-232.jar', default_value: 'server.jar', is_editable: true, is_secret: false, rules: [] }] }],
  ...EXTRA,
  ...FIX,
];
const LOG = [
  '[12:00:00 INFO]: Environment: Environment[sessionHost=https://sessionserver.mojang.com]',
  '[12:00:01 INFO]: Loading 14 plugins',
  '[12:00:02 INFO]: [LuckPerms] Loading LuckPerms v5.4.141',
  '[12:00:03 WARN]: [EssentialsX] Version mismatch! Please update all EssentialsX jars.',
  '[12:00:05 INFO]: Preparing level "world"',
  '[12:00:08 INFO]: Done (8.123s)! For help, type "help"',
  '[12:01:10 INFO]: Steve[/203.0.113.9:51234] logged in with entity id 211',
  '[12:01:10 INFO]: Steve joined the game',
  '[12:01:22 INFO]: <Steve> anyone up for the nether?',
  "[12:02:00 WARN]: Can't keep up! Is the server overloaded? Running 2034ms or 40 ticks behind",
  '[12:03:41 ERROR]: Could not pass event PlayerInteractEvent to Shops v2.1.0',
  'java.lang.NullPointerException: Cannot invoke "org.bukkit.Location.getWorld()" because "loc" is null',
  '\tat dev.shops.listeners.ClickListener.onClick(ClickListener.java:88)',
  '[12:04:02 INFO]: Alex_02 joined the game',
  '[12:04:30 INFO]: <Alex_02> hi!',
];
const b = await chromium.launch();
async function open(url, { w = 2000, h = 1000, theme = 'dark' } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(([t, now]) => {
    try {
      localStorage.setItem('h0.theme', t);
      // players seen by this browser over the last day (the chart's players line), with a gap overnight
      const s = [];
      for (let i = 0; i < 24 * 60; i += 10) if (i < 500 || i > 800) s.push({ t: now - (24 * 60 - i) * 60_000, n: Math.max(0, Math.round(6 + 5 * Math.sin(i / 90) + (i % 70 === 0 ? 4 : 0))), max: 20 });
      localStorage.setItem('h0.players.srv', JSON.stringify(s));
    } catch {}
  }, [theme, H]);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  p.on('console', (m) => m.type() === 'error' && /Content Security|Refused/.test(m.text()) && console.log('CSP', m.text()));
  await p.routeWebSocket(WS, (ws) => {
    ws.onMessage((m) => {
      const e = JSON.parse(String(m));
      if (e.event === 'auth') {
        ws.send(JSON.stringify({ event: 'auth success' }));
        ws.send(JSON.stringify({ event: 'status', args: ['running'] }));
      }
      if (e.event === 'send logs') for (const l of LOG) ws.send(JSON.stringify({ event: 'console output', args: [l] }));
    });
  });
  await p.route('https://api.mclo.gs/**', (r) => {
    const u = r.request().url();
    if (r.request().method() === 'POST')
      return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, id: 'Xy7Kq2p', url: 'https://mclo.gs/Xy7Kq2p', raw: 'https://api.mclo.gs/1/raw/Xy7Kq2p', lines: 15, errors: 2, expires: Math.floor(H / 1000) + 90 * 86400 }) });
    if (u.includes('/1/log/Xy7Kq2p'))
      return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, content: { insights: { problems: [{ message: "The plugin 'Shops' threw an error while handling PlayerInteractEvent.", counter: 1, entry: { lines: [{ number: 11 }] }, solutions: [{ message: "Update or remove the plugin 'Shops'." }] }, { message: 'EssentialsX jars have different versions.', counter: 1, entry: { lines: [{ number: 4 }] }, solutions: [{ message: 'Install the same version of every EssentialsX jar.' }] }], information: [{ label: 'Minecraft version', value: '1.21.4' }, { label: 'Software', value: 'Paper' }] } } }) });
    return r.fulfill({ status: 404, body: '{}' });
  });
  await p.route('**/api/**', (r) => {
    const u = new URL(r.request().url());
    const hit = ROUTES.find(([re]) => re.test(u.pathname));
    if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["not mocked"]}' });
    const body = hit[1];
    return typeof body === 'string'
      ? r.fulfill({ status: 200, contentType: 'text/plain', body })
      : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await p.goto('https://panel.ofekassiag.com' + url, { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(800);
  return p;
}
for (const theme of ['dark', 'light']) {
  let p = await open('/servers/srv', { theme });
  await p.screenshot({ path: `${out}/c-${theme}-page.png` }); await p.setViewportSize({ width: 2000, height: 1800 }); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/c-${theme}-tall.png` }); await p.setViewportSize({ width: 2000, height: 1000 }); await p.getByRole('region', { name: 'Usage and players' }).scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await p.getByRole('region', { name: 'Usage and players' }).hover({ position: { x: 700, y: 200 } }).catch(() => {}); await p.waitForTimeout(200); await p.getByRole('region', { name: 'Usage and players' }).screenshot({ path: `${out}/c-${theme}-chart.png` });
  await p.getByRole('radio', { name: /^Errors/ }).click().catch((e) => console.log('errors', e.message.slice(0, 100)));
  await p.waitForTimeout(200);
  await p.locator('.ovconsole').screenshot({ path: `${out}/c-${theme}-errors.png` }).catch(() => {});
  await p.getByRole('button', { name: 'Share log to mclo.gs' }).click();
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/c-${theme}-share.png` });
  await p.getByRole('dialog').getByRole('button', { name: 'Share log' }).click();
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/c-${theme}-shared.png` });
}
const p = await open('/servers/srv', { w: 390, h: 844 });
await p.setViewportSize({ width: 390, height: 3200 }); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/c-mobile.png` });
for (const u of ['/', '/servers/srv/files', '/servers/srv/settings', '/servers/srv/players']) {
  const q = await open(u, { w: 2000, h: 1000 });
  await q.screenshot({ path: `${out}/w-${u.replace(/\W+/g, '_')}.png` });
}
const t = await open('/servers/srv', { w: 1100, h: 900 });
await t.screenshot({ path: `${out}/c-1100.png` });
for (const [w, h] of [[2560, 1440], [1920, 1080], [1440, 900]]) {
  const v = await open('/servers/srv', { w, h });
  await v.screenshot({ path: `${out}/c-${w}x${h}.png` });
  if (w === 1920) {
    await v.getByLabel('Console command').click();
    await v.keyboard.type('whi');
    await v.waitForTimeout(200);
    await v.locator('.ovconsole').screenshot({ path: `${out}/c-composer.png` });
    await v.getByRole('button', { name: 'More console actions' }).click();
    await v.waitForTimeout(200);
    await v.screenshot({ path: `${out}/c-menu.png` });
  }
}
await b.close();
console.log('done');
