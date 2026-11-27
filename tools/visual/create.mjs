// Admin › Create server (the Focus wizard, shadcn): every step, including a proxy with its network, then the install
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

const pack = (id, title, downloads) => ({ project_id: id, slug: id, title, description: 'Kitchen-sink pack with quests and 200+ mods', author: 'curse_dev', downloads, icon_url: null });
const ftbPack = (id, title, downloads) => ({ ...pack(id, title, downloads), author: 'FTB Team', description: 'Official Feed The Beast pack with quests, skyblock islands and progression' });
const routes = () => [
  [/^\/api\/client\/h0rizon\/market\/ftb\/search/, { hits: [ftbPack('79', 'FTB Skies', 3_100_000), ftbPack('126', 'FTB StoneBlock 3', 2_400_000), ftbPack('125', 'FTB Evolution', 1_200_000), ftbPack('130', 'FTB Presents Direwolf20 1.21 With An Unusually Long Name That Wraps', 900_000)], total_hits: 4, offset: 0 }],
  [/^\/api\/client\/h0rizon\/market\/atlauncher\/search/, { hits: [{ ...pack('SkyFactory4', 'SkyFactory 4', null), author: 'ATLauncher' }, { ...pack('Valhelsia', 'Valhelsia 6', null), author: 'ATLauncher' }], total_hits: 2, offset: 0 }],
  [/^\/api\/client\/h0rizon\/market\/modrinth\/search/, { hits: [pack('p1', 'All the Mods 10', 4_820_000), { ...pack('p4', 'Zombie Invade 100 Days', 15_400_000), description: '僵尸入侵 100 天（高版本惊变重制）—— Same as Forge Labs 100 Days Zombie Apocalypse in new Minecraft, with 300+ mods and quests' }, pack('p2', 'Cobblemon Official Modpack [Fabric]', 2_310_000), pack('p3', 'Fabulously Optimized', 18_400_000), pack('p5', 'COBBLEVERSE - Pokemon Adventure [Cobblemon]', 7_400_000), pack('p6', 'Better MC [FABRIC] - BMC2', 3_700_000), pack('p7', 'BattleArmory TACZ', 3_800_000)], total_hits: 3, offset: 0 }],
  [/^\/api\/client\/h0rizon\/market\/modrinth\/projects\/[^/]+\/versions/, { versions: [{ id: 'v1', version_number: '2.38', loaders: ['neoforge'], game_versions: ['1.21.1'], files: [{ url: 'https://cdn.modrinth.com/x.mrpack', filename: 'x.mrpack', size: 1 }] }] }],
  [/^\/api\/settings$/, settings],
  [/^\/api\/client\/account$/, { user }],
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

const mcTypes = { success: true, types: { recommended: Object.fromEntries([['PAPER', 'Paper', 'plugins'], ['PURPUR', 'Purpur', 'plugins'], ['FOLIA', 'Folia', 'plugins'], ['SPIGOT', 'Spigot', 'plugins'], ['FABRIC', 'Fabric', 'modded'], ['NEOFORGE', 'NeoForge', 'modded'], ['FORGE', 'Forge', 'modded'], ['QUILT', 'Quilt', 'modded'], ['VANILLA', 'Vanilla', 'vanilla'], ['VELOCITY', 'Velocity', 'proxy'], ['BUNGEECORD', 'BungeeCord', 'proxy'], ['WATERFALL', 'Waterfall', 'proxy']].map(([k, n, c]) => [k, { name: n, categories: [c] }])) } };
const mcVersions = (t) => {
  const proxy = t === 'VELOCITY' || t === 'BUNGEECORD';
  const ids = proxy ? ['3.4.0', '3.3.0', '3.2.0'] : ['25w46a', '1.21.5-pre2', '1.21.4', '1.21.3', '1.21.1', '1.20.6', '1.20.4', '1.20.1', '1.19.4', '1.18.2', '1.16.5', '1.12.2'];
  return { success: true, builds: Object.fromEntries(ids.map((id, k) => [id, { type: /w|pre/.test(id) ? 'SNAPSHOT' : 'RELEASE', java: 21, created: `2024-${String(12 - (k % 12)).padStart(2, '0')}-03`, latest: { id: 100 + k } }])) };
};
const mcBuilds = { success: true, builds: [232, 229, 214, 210].map((n, k) => ({ id: n, name: `#${n}`, buildNumber: n, experimental: k === 2, created: `2026-11-${String(20 - k * 3).padStart(2, '0')}` })) };

/** A store-only zip of empty files with these names (local headers, central directory, end record). */
function zipOf(names) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const n of names) {
    const name = Buffer.from(n);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    parts.push(local);
    const c = Buffer.alloc(46 + name.length);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(offset, 42);
    name.copy(c, 46);
    central.push(c);
    offset += local.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(central.reduce((a, c) => a + c.length, 0), 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}

async function mcjars(page) {
  await page.route('https://mcjars.app/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    const body = p === '/api/v2/types' ? mcTypes : /^\/api\/v2\/builds\/[A-Z_]+$/.test(p) ? mcVersions(p.split('/')[4]) : mcBuilds;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

const browser = await chromium.launch();
const results = [];
async function run(style, { w = 1440, h = 960, theme = 'dark', proxy = true, mode = '', tag = '' } = {}) {
  i = 0;
  const o = await open(browser, { theme, width: w, height: h });
  await serve(o.page, routes());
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
    const who = over
      ? await p.evaluate(() => {
          const d = document.querySelector('[role=dialog]');
          const box = d.querySelector('.h0d-autoh')?.getBoundingClientRect() ?? d.getBoundingClientRect();
          return [...d.querySelectorAll('*')]
            .filter((e) => e.getBoundingClientRect().right > box.right + 1 && !e.closest('.h0-ruler'))
            .slice(0, 4)
            .map((e) => `${e.tagName}.${String(e.className).slice(0, 60)} r=${Math.round(e.getBoundingClientRect().right)}/${Math.round(box.right)}`);
        })
      : [];
    const fit = await p.evaluate(() => {
      const b = document.querySelector('.h0d-autoh');
      const chips = [...document.querySelectorAll('[aria-label=Software] button[aria-pressed]')].map((c) => Math.round(c.getBoundingClientRect().top));
      return { scrolls: b ? b.scrollHeight > b.clientHeight + 1 : false, rows: new Set(chips).size, dlg: Math.round(document.querySelector('[role=dialog]')?.getBoundingClientRect().width ?? 0) };
    });
    results.push(`${file}${over ? ` OVERFLOW ${who.join(' | ')}` : ''}${fit.scrolls ? ' SCROLLS' : ''}${fit.rows ? ` chipRows=${fit.rows}` : ''} w=${fit.dlg}`);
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
  // mid-way through the grow to the software step's width and height
  await p.waitForTimeout(140);
  await p.screenshot({ path: `${out}/${name}-05a-growing.png` });
  await p.waitForTimeout(600);
  await snap('software');
  // drag the timeline two versions back (to the right)
  const r = p.getByRole('slider', { name: 'Version' });
  const b = await r.boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + 30);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2 + 70, b.y + 30, { steps: 6 });
  await p.mouse.move(b.x + b.width / 2 + 140, b.y + 30, { steps: 6 });
  await p.mouse.up();
  await snap('dragged');
  results.push(`  ruler now: ${await r.getAttribute('aria-valuetext')}`);
  // the version's digits mid-roll after one step newer
  await r.focus();
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(90);
  await p.screenshot({ path: `${out}/${name}-06b-rolling.png` });
  // Snapshots: the body must not show a scrollbar while it resizes
  const sb = await p.evaluate(async () => {
    const b = document.querySelector('.h0d-autoh');
    document.querySelector('[role=switch]')?.click();
    const seen = [];
    for (let k = 0; k < 8; k++) {
      await new Promise((r) => setTimeout(r, 40));
      seen.push(getComputedStyle(b).overflowY === 'auto' && b.scrollHeight > b.clientHeight + 1);
    }
    document.querySelector('[role=switch]')?.click();
    return seen.some(Boolean);
  });
  results.push(`  snapshots toggle scrollbar flash: ${sb}`);
  await p.waitForTimeout(500);
  if (mode === 'modpack') {
    await p.getByRole('radio', { name: 'Modpack' }).click();
    await snap('modpacks');
    results.push(`  modpacks axe=${JSON.stringify(await axe(p))}`);
    await p.getByRole('textbox', { name: 'Search modpacks' }).fill('sky');
    await p.waitForTimeout(800);
    await snap('modpacks-search');
    await p.getByRole('textbox', { name: 'Search modpacks' }).fill('');
    await p.waitForTimeout(800);
    await p.getByRole('button', { name: /All the Mods 10/ }).click();
    await snap('modpack-picked');
    // the upload popover by the start switch, then a Forge server pack in one folder (names only)
    await p.getByRole('button', { name: 'Upload zip' }).click();
    await p.getByRole('dialog', { name: 'Upload a modpack zip' }).waitFor();
    await p.waitForTimeout(300);
    await snap('upload-popover');
    results.push(`  upload popover axe=${JSON.stringify(await axe(p))}`);
    await p.locator('input[type=file]').first().setInputFiles({
      name: 'Tekkit 2 Server Pack - a long name the card has to truncate.zip',
      mimeType: 'application/zip',
      buffer: zipOf(['Tekkit 2/libraries/net/minecraftforge/forge/1.20.1-47.2.0/f.jar', 'Tekkit 2/mods/a.jar', 'Tekkit 2/mods/b.jar']),
    });
    await p.getByRole('button', { name: 'Take me there' }).waitFor();
    await p.waitForTimeout(300);
    await snap('upload-done');
    await p.getByRole('button', { name: 'Take me there' }).click();
    await p.getByText(/Read from the zip|MCJars doesn’t have/).waitFor();
    await p.waitForTimeout(400);
    await snap('modpack-upload');
    results.push(`  upload axe=${JSON.stringify(await axe(p))}`);
    // a zip dragged over the dialog, then dropped: the overlay, then the new zip's card
    const dt = await p.evaluateHandle((bytes) => {
      const d = new DataTransfer();
      d.items.add(new File([new Uint8Array(bytes)], 'dropped-pack.zip', { type: 'application/zip' }));
      return d;
    }, [...zipOf(['fabric-server-launch.jar', 'libraries/net/fabricmc/intermediary/1.20.4/i.jar', 'mods/a.jar'])]);
    const dlg = p.getByRole('dialog').first();
    await dlg.dispatchEvent('dragenter', { dataTransfer: dt });
    await dlg.dispatchEvent('dragover', { dataTransfer: dt });
    await p.waitForTimeout(250);
    await snap('drop-over');
    await dlg.dispatchEvent('drop', { dataTransfer: dt });
    await p.getByText('dropped-pack.zip').waitFor();
    await p.waitForTimeout(400);
    await snap('dropped');
    results.push(`  dropped: ${await p.getByRole('combobox', { name: 'Loader' }).textContent()} / ${await p.getByRole('combobox', { name: 'Minecraft version' }).textContent()}`);
  } else if (mode === 'preset') {
    await p.getByRole('radio', { name: 'Preset' }).click();
    await snap('presets');
  } else if (proxy) {
    await p.getByRole('button', { name: 'Velocity', exact: true }).click();
    await p.waitForTimeout(500);
    await p.getByRole('button', { name: 'Connect survival' }).click();
    await p.getByRole('button', { name: 'Connect creative' }).click();
    await snap('proxy');
    await p.getByRole('button', { name: 'Outside address' }).click();
    await p.waitForTimeout(90);
    await p.screenshot({ path: `${out}/${name}-07b-outside-opening.png` });
    await p.getByLabel('Outside address').fill('mc.friend.net:25565');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(110);
    await p.screenshot({ path: `${out}/${name}-07c-pill-arriving.png` });
    await snap('proxy-outside');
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

await run('ruler');
await run('ruler', { w: 390, h: 844, tag: '-phone' });
await run('ruler', { theme: 'light', tag: '-light', proxy: false, mode: 'modpack' });
await run('ruler', { w: 390, h: 844, tag: '-phone-modpack', proxy: false, mode: 'modpack' });
await run('ruler', { tag: '-preset', proxy: false, mode: 'preset' });
await run('ruler', { w: 1366, h: 768, tag: '-1366', proxy: false });
await run('ruler', { w: 1280, h: 720, tag: '-1280' });
console.log(results.join('\n'));
await browser.close();
