// Sign-in, the 2-step check and Home (signed in, mocked API) in Dark, Light and Charcoal at desktop and phone
// width: screenshots + axe with colour contrast + no horizontal scroll. Usage: ./run.sh app.mjs out/
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { capture } from './capture.mjs';
import { axe, open, ORIGIN, serve, SIZES, SIZES3, THEMES } from './lib.mjs';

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
      memory_average_bytes: down ? null : (28 + w * 22 + rnd() * 3) / 100 * 4 * 1024 ** 3, memory_max_bytes: null,
      disk_bytes: (2.2 + i / n * 0.7) * 1024 ** 3, network_rx_bytes: down ? 0 : (40 + w * 120 + rnd() * 30) * 1024 * step / 1000,
      network_tx_bytes: down ? 0 : (60 + w * 260 + rnd() * 40) * 1024 * step / 1000 };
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
import { gzipSync } from 'node:zlib';
function nbtBytes(root) {
  const out = [];
  const u16 = (n) => out.push((n >> 8) & 255, n & 255);
  const i32 = (n) => out.push((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
  const str = (x) => { const b = Buffer.from(x); u16(b.length); out.push(...b); };
  const typeOf = (v) => (typeof v === 'bigint' ? 4 : typeof v === 'number' ? 3 : typeof v === 'string' ? 8 : 10);
  const val = (v) => {
    if (typeof v === 'bigint') { const b = Buffer.alloc(8); b.writeBigInt64BE(v); out.push(...b); }
    else if (typeof v === 'number') i32(v); else if (typeof v === 'string') str(v); else comp(v);
  };
  const comp = (o) => { for (const [k, v] of Object.entries(o)) { out.push(typeOf(v)); str(k); val(v); } out.push(0); };
  out.push(10); str(''); comp(root);
  return gzipSync(Buffer.from(out));
}
const LEVEL_DAT = nbtBytes({ Data: { LevelName: 'world', SpawnX: 0, SpawnZ: 0, Difficulty: 2, GameType: 0, BorderSize: 6000, Version: { Name: '1.21.4' },
  WorldGenSettings: { seed: -4172140003311204111n, dimensions: { 'minecraft:overworld': { generator: { type: 'minecraft:noise', settings: 'minecraft:overworld' } } } },
  GameRules: { keepInventory: 'false', doDaylightCycle: 'true', mobGriefing: 'true', doFireTick: 'false', randomTickSpeed: '3', doWeatherCycle: 'true' } } });
const FLAT_DAT = nbtBytes({ Data: { LevelName: 'creative_flat', GameType: 1, Version: { Name: '1.21.4' }, LastPlayed: BigInt(Date.now() - 21 * 86_400_000),
  WorldGenSettings: { seed: 1n, dimensions: { 'minecraft:overworld': { generator: { type: 'minecraft:flat' } } } } } });
const files = (req) => {
  const dir = new URL(req.url()).searchParams.get('directory');
  const e = (name, directory = false, size = 24_100, ago = 180_000) => ({ name, directory, mode: '', mode_bits: '', size: directory ? 0 : size, size_physical: size, editable: !directory, inner_editable: false, file: !directory, symlink: false, mime: '', created: '', modified: new Date(Date.now() - ago).toISOString() });
  const data = dir === '/' ? ['plugins', 'world', 'world_nether', 'world_the_end', 'logs'].map((n) => e(n, true)).concat([e('server.properties'), e('ops.json'), e('paper-1.21.4-232.jar', false, 48_000_000)])
    : dir === '/plugins' ? [e('Essentials', true), e('LuckPerms', true), e('EssentialsX-2.21.0.jar', false, 1_200_000), e('LuckPerms-5.4.141.jar', false, 2_100_000)]
    : dir === '/plugins/Essentials' ? [e('backups', true, 0, 172_800_000), e('userdata', true, 0, 3_600_000), e('config.yml', false, 24_100, 180_000), e('worth.yml', false, 6_800, 259_200_000), e('kits.yml', false, 3_200, 432_000_000), e('items.csv', false, 412_000, 259_200_000), e('messages.properties', false, 18_000, 259_200_000), e('motd.txt', false, 400, 604_800_000)]
    : dir === '/world/region' ? [-3, -2, -1, 0, 1, 2].flatMap((x) => [-2, -1, 0, 1, 2].filter((z) => Math.abs(x) + Math.abs(z) < 5).map((z) => e(`r.${x}.${z}.mca`, false, 9_000_000)))
    : dir === '/world_nether/DIM-1/region' ? [e('r.0.0.mca'), e('r.-1.0.mca'), e('r.0.-1.mca')]
    : dir === '/world' ? [e('region', true), e('playerdata', true), e('stats', true), e('level.dat', false, 4000, 120_000)]
    : dir === '/world/stats' ? ['069a79f4-44e9-4726-a5be-fca90e38aaf5', 'ec561538-f3fd-461d-aff5-086b22154bce', '853c80ef-3c37-49fd-aa49-938b674adae6'].map((u) => ({ ...e(`${u}.json`), created: '2026-03-12T10:00:00Z' }))
    : dir?.startsWith('/world') ? [e('level.dat'), e('region', true)] : [];
  return { is_filesystem_primary: true, is_filesystem_writable: true, is_filesystem_fast: true, uploads: [], entries: { total: data.length, per_page: 500, page: 1, data } };
};
// Home › Marketplace (Shelf and Spotlight): the market home sections, modrinth search (Spotlight looks its pick up by
// slug) and the targets of server 10000000; installed add-ons come from serverRoutes (no CoreProtect, so it's suggested)
const hmHit = (id, title, author, description, downloads, categories = ['paper', 'spigot']) => ({ project_id: id, slug: id, title, author, description, downloads, categories, versions: ['1.21.4'], provider: 'modrinth' });
const hmHits = [
  hmHit('coreprotect', 'CoreProtect', 'Intelli', 'Fast block logging and rollback, so grief can be undone in one command.', 6_200_000),
  hmHit('chunky', 'Chunky', 'pop4959', 'Pre-generates chunks so new areas load without lag.', 3_100_000, ['paper', 'fabric']),
  hmHit('geyser', 'Geyser', 'GeyserMC', 'Lets Bedrock players on phones and consoles join your Java server.', 6_000_000),
  hmHit('spark', 'spark', 'lucko', 'A profiler that shows which plugin or chunk is causing lag.', 9_300_000),
  hmHit('bluemap', 'BlueMap', 'Blue', 'A 3D map of your world in the browser, updated live, with an unusually long description that wraps.', 1_380_000),
  hmHit('luckperms', 'LuckPerms', 'lucko', 'Permissions with groups, tracks and a web editor.', 9_800_000),
];
const homeMarket = [
  [/^\/api\/client\/h0rizon\/market\/home/, { sections: [{ id: 'popular', title: 'Popular', items: hmHits }, { id: 'new', title: 'New this week', items: [...hmHits].reverse() }] }],
  [/^\/api\/client\/h0rizon\/market\/modrinth\/search/, { hits: hmHits, total_hits: 6, offset: 0 }],
  [/^\/api\/client\/servers\/10000000\/h0rizon\/market\/targets$/, { targets: [{ instance: null, name: 'survival', root: '/', software: 'paper', version: '1.21.4', active: true }] }],
  [/^\/api\/client\/servers\/10000000\/h0rizon\/market\/recommendations/, { software: 'paper', version: '1.21.4', category: 'plugin', items: [
    { provider: 'modrinth', project_id: 'coreprotect', slug: 'coreprotect', title: 'CoreProtect', description: 'Fast block logging and rollback.', icon_url: null, downloads: 6200000, category: 'plugin', score: 50, signal: 'missing', headline: 'No block logger found on Survival', reason: 'CoreProtect records who placed and broke every block, so griefing can be rolled back.', reasons: ['CoreProtect records who placed and broke every block, so griefing can be rolled back.', 'Up to 14 players were online this week.', 'Has a release for Paper 1.21.4.'] },
    { provider: 'modrinth', project_id: 'chunky', slug: 'chunky', title: 'Chunky', description: 'Pre-generates chunks so new areas load without lag.', icon_url: null, downloads: 3100000, category: 'plugin', score: 50, signal: 'missing', headline: 'Pre-generate Survival’s world', reason: 'Chunky builds chunks ahead of time, so exploring doesn’t lag the server.', reasons: ['Has a release for Paper 1.21.4.'] },
    { provider: 'modrinth', project_id: 'geyser', slug: 'geyser', title: 'Geyser', description: 'Lets Bedrock players join your Java server.', icon_url: null, downloads: 6000000, category: 'plugin', score: 50, signal: 'peers', headline: 'Popular with servers like Survival', reason: 'Installed on 3 other servers here that share add-ons with Survival.', reasons: ['Installed on 3 other servers here that share add-ons with Survival.', 'Has a release for Paper 1.21.4.'] },
  ] }],
  [/^\/api\/client\/h0rizon\/home\/layout$/, { layout: null }],
];
const serverRoutes = [
  ...signedIn,
  [/^\/api\/client\/servers\/10000000$/, { server: { ...servers[0], feature_limits: { allocations: 3, databases: 3, backups: 5, schedules: 10 }, startup: 'java -Xms128M -Xmx{{SERVER_MEMORY}}M -XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -jar {{SERVER_JARFILE}} --nogui', egg: { name: 'Paper', docker_images: { 'Java 17': 'ghcr.io/pterodactyl/yolks:java_17', 'Java 21': 'ghcr.io/pterodactyl/yolks:java_21', 'Java 22': 'ghcr.io/pterodactyl/yolks:java_22' }, startup_commands: { Default: 'java -Xms128M -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}' } }, auto_kill: { enabled: true, seconds: 60 }, auto_start_behavior: 'unless_stopped', timezone: 'Europe/Berlin', trash: { custom: false, defaults: { retention: 604800, usage_threshold: 90 } }, node_name: 'node1', sftp_host: 'node1.example.com', sftp_port: 2022, name: 'Survival', image: 'ghcr.io/pterodactyl/yolks:java_21', limits: { cpu: 400, memory: 4096, swap: 0, disk: 10240 } } }],
  [/^\/api\/client\/servers\/10000000\/websocket$/, { token: 'test', url: 'wss://node.example/api/servers/1/ws' }],
  [/^\/api\/client\/servers\/20000000$/, { server: { ...servers[1], image: 'ghcr.io/pterodactyl/yolks:java_17', egg: { name: 'Paper', docker_images: { 'Java 17': 'ghcr.io/pterodactyl/yolks:java_17', 'Java 21': 'ghcr.io/pterodactyl/yolks:java_21' } } } }],
  [/^\/api\/client\/servers\/20000000\/websocket$/, { token: 'test', url: 'wss://node.example/api/servers/2/ws' }],
  [/^\/api\/client\/servers\/30000000$/, { server: { ...servers[2], egg: { name: 'H0rizon Minecraft' } } }],
  [/^\/api\/client\/servers\/30000000\/websocket$/, { token: 'test', url: 'wss://node.example/api/servers/3/ws' }],
  [/^\/api\/client\/servers\/[0-9]+\/resources\/history$/, history],
  [/^\/api\/client\/servers\/10000000\/h0rizon\/market\/installed$/, (() => {
    const it = (o) => ({ category: 'plugin', provider: 'modrinth', version_id: 'v', size: 2_400_000, origin: 'marketplace', installed_at: new Date(Date.now() - 3_600_000).toISOString(), required_by: [], update: false, latest_version_number: null, flag: null, icon_url: null, ...o });
    return { channel: 'release', unknown: [{ path: 'plugins/Shops-2.1.0.jar', size: 820_000 }], items: [
      it({ project_id: 'lp', title: 'LuckPerms', version_number: '5.4.141', path: 'plugins/LuckPerms-Bukkit-5.4.141.jar', update: true, latest_version_number: '5.4.145', required_by: ['ess', 'wm'] }),
      it({ project_id: 'ess', title: 'EssentialsX', provider: 'hangar', version_number: '2.20.1', path: 'plugins/EssentialsX-2.20.1.jar', update: true, latest_version_number: '2.21.0' }),
      it({ project_id: 'vault', title: 'Vault', provider: 'spigot', version_number: '1.7.3', path: 'plugins/Vault.jar', required_by: ['ess', 'wm'] }),
      it({ project_id: 'wm', title: 'Warp Master', version_number: '2.4.1', path: 'plugins/WarpMaster-2.4.1.jar', installed_at: new Date(Date.now() - 240_000).toISOString() }),
      it({ project_id: 'we', title: 'WorldEdit', version_number: '7.3.6', path: 'plugins/WorldEdit-7.3.6.jar', update: true, latest_version_number: '7.3.8' }),
      it({ category: 'datapack', project_id: 'dp', title: 'Terralith', version_number: '2.5.4', path: 'world/datapacks/Terralith.zip' }),
    ] };
  })()],
  [/^\/api\/client\/servers\/10000000\/startup\/variables$/, { variables: [
    { env_variable: 'SERVER_JARFILE', name: 'Server jar', description: 'Set by Server jar above.', value: 'paper-1.21.4-232.jar', is_editable: true, is_secret: false },
    { env_variable: 'MINECRAFT_VERSION', name: 'Version', description: 'Used when reinstalling.', value: '1.21.4', is_editable: true, is_secret: false },
    { env_variable: 'BUILD_NUMBER', name: 'Build', description: 'A number, or latest.', value: 'latest', is_editable: true, is_secret: false }] }],
  [/^\/api\/client\/servers\/10000000\/databases$/, { databases: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'd1', database_host_uuid: 'h1', type: 'mysql', host: 'db1.example.com', port: 3306, name: 's12_luckperms', is_locked: false, username: 'u12_x8Kd2', password: null, created: '2026-03-02T00:00:00Z' },
    { uuid: 'd2', database_host_uuid: 'h2', type: 'mysql', host: 'db2.example.com', port: 3306, name: 's12_coreprotect', is_locked: true, username: 'u12_Pq71m', password: null, created: '2026-06-14T00:00:00Z' }] } }],
  [/^\/api\/client\/servers\/10000000\/databases\/d1\/size$/, { size: 4.2e6 }],
  [/^\/api\/client\/servers\/10000000\/databases\/d2\/size$/, { size: 3.18e8 }],
  [/^\/api\/client\/servers\/10000000\/allocations$/, { allocations: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'a1', ip: '10.0.1.4', ip_alias: 'play.example.com', port: 25565, notes: null, is_primary: true, created: '' },
    { uuid: 'a2', ip: '10.0.1.4', ip_alias: null, port: 25566, notes: 'Query · Dynmap', is_primary: false, created: '' }] } }],
  [/^\/api\/client\/servers\/10000000\/firewall$/, { supported: true, allocation_ports: [25565, 25566], rules: [
    { action: 'allow', protocols: ['tcp'], sources: [], ports: [25565] },
    { action: 'deny', protocols: ['tcp', 'udp'], sources: ['203.0.113.0/24'], ports: null },
    { action: 'allow', protocols: ['tcp'], sources: ['10.0.1.0/24'], ports: [25566] }] }],
  [/^\/api\/client\/servers\/10000000\/mounts$/, { mounts: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'm1', name: 'maps', description: 'Shared maps', target: '/maps', read_only: true }] } }],
  [/^\/api\/client\/servers\/10000000\/subusers$/, { subusers: { total: 3, per_page: 100, page: 1, data: [
    { user: { uuid: 'u1', username: 'Alex', email: 'alex@example.com' }, permissions: ['*'], ignored_files: [], created: '2026-03-02T00:00:00Z' },
    { user: { uuid: 'u2', username: 'Mia', email: 'mia@example.com' }, permissions: ['control.read-console', 'activity.read', 'control.console', 'control.start', 'control.stop', 'control.restart', 'files.read', 'files.read-content', 'backups.read'], ignored_files: [], created: '2026-06-14T00:00:00Z' },
    { user: { uuid: 'u3', username: 'Jonas', email: 'jonas@example.com' }, permissions: ['control.read-console', 'activity.read', 'files.read', 'backups.read', 'schedules.read', 'allocations.read', 'startup.read'], ignored_files: [], created: '2026-11-14T00:00:00Z' }] } }],
  [/^\/api\/client\/servers\/[0-9]+\/backups$/, (() => {
    const bk = (uuid, name, h, o = {}) => ({ uuid, name, kind: 'server', ignored_files: [], is_successful: true, is_locked: false, is_browsable: true, is_streaming: false,
      checksum: `sha256:${uuid.repeat(16).slice(0, 64)}`, bytes: 812 * 1024 ** 2, files: 1200, metadata: {}, created: new Date(Date.now() - h * 3_600_000).toISOString(), completed: new Date(Date.now() - h * 3_600_000 + 60_000).toISOString(), ...o });
    return { backups: { total: 5, per_page: 100, page: 1, data: [
      bk('a1', 'Manual backup', 0.02, { completed: null, is_successful: false, checksum: null, bytes: 0 }),
      bk('b2', 'Automatic · 10:00', 3),
      bk('c3', 'Before 1.21.4 update', 90, { is_locked: true, bytes: 798 * 1024 ** 2 }),
      bk('d4', 'Automatic · 04:00', 9, { is_successful: false, checksum: null, bytes: 0 }),
      bk('e5', 'Spawn rebuild done', 330, { is_locked: true, bytes: 744 * 1024 ** 2 })] } };
  })()],
  [/^\/api\/client\/servers\/[0-9]+\/backups\/usage$/, { usage: { server: 3.1 * 1024 ** 3, database_instance: 0 } }],
  [/^\/api\/client\/servers\/10000000\/schedules\/s3\/steps$/, { schedule_steps: [
    { uuid: 'st1', order: 1, created: '', action: { type: 'send_command', command: 'save-all' } },
    { uuid: 'st2', order: 2, created: '', action: { type: 'create_backup', ignored_files: ['logs/', 'cache/', '*.tmp', 'dynmap/'] } }] }],
  [/^\/api\/client\/servers\/10000000\/schedules\/[a-z0-9]+\/steps$/, { schedule_steps: [] }],
  [/^\/api\/client\/servers\/10000000\/schedules$/, { schedules: { total: 2, per_page: 50, page: 1, data: [
    { uuid: 's1', name: 'Nightly backup', enabled: true, triggers: [{ type: 'cron', schedule: '0 0 3 * * *' }], condition: { type: 'none' }, last_run: new Date(Date.now() - 6 * 3_600_000).toISOString(), last_failure: null },
    { uuid: 's2', name: 'Restart with warning', enabled: true, triggers: [{ type: 'cron', schedule: '0 0 6 * * *' }], condition: { type: 'server_state', state: 'running' }, last_run: new Date(Date.now() - 3 * 3_600_000).toISOString(), last_failure: new Date(Date.now() - 3 * 3_600_000).toISOString() },
    { uuid: 's3', name: 'Automatic backups', enabled: true, triggers: [{ type: 'cron', schedule: '0 0 */6 * * *' }], condition: { type: 'none' }, last_run: null, last_failure: null }] } }],
  [/\/h0rizon\/minecraft\/players\/history$/, playersHistory],
  [/\/h0rizon\/minecraft\/status$/, { reachable: true, version: 'Paper 1.21.4', players_online: 3, players_max: 20, sample: [{ name: 'Steve', id: 'a' }, { name: 'Alex_02', id: 'b' }, { name: 'Notch', id: 'c' }] }],
  [/^\/api\/client\/servers\/10000000\/files\/list$/, files],
  [/^\/api\/client\/servers\/10000000\/files\/directory-sizes$/, (req) => new URL(req.url()).searchParams.get('depth') === '2' ? { directory_sizes: { name: '/', size: 2.6e9, size_physical: 0, files_size: 0, inaccessible_size: 0, other_size: 0, other_count: 0, truncated: false, children: [
    { name: 'world', size: 1.5e9, children: [{ name: 'region', size: 1.4e9 }, { name: 'playerdata', size: 1e6 }] },
    { name: 'world_nether', size: 3.3e8, children: [{ name: 'DIM-1', size: 3.3e8 }] },
    { name: 'world_the_end', size: 9.2e7, children: [{ name: 'DIM1', size: 9.2e7 }] },
    { name: 'creative_flat', size: 4.3e7, children: [{ name: 'region', size: 4e7 }] },
    { name: 'plugins', size: 4.3e8, children: [] }, { name: 'logs', size: 4e8, children: [] }] } } : { directory_sizes: { name: '/', size: 2.9 * 1024 ** 3, size_physical: 0, files_size: 0.1 * 1024 ** 3, inaccessible_size: 0, other_size: 0, other_count: 0, truncated: false,
    children: [{ name: 'world', size: 1.2 * 1024 ** 3 }, { name: 'world_nether', size: 0.7 * 1024 ** 3 }, { name: 'plugins', size: 412 * 1024 ** 2 }, { name: 'logs', size: 380 * 1024 ** 2 }, { name: 'cache', size: 110 * 1024 ** 2 }] } }],
  [/^\/api\/client\/servers\/10000000\/files\/trash$/, { entries: { total: 3, per_page: 100, page: 1, data: [
    { uuid: 't1', name: 'old-spawn', path: '/world/old-spawn', directory: true, file: false, size: 52_000_000, deleted: new Date(Date.now() - 86_400_000).toISOString() },
    { uuid: 't2', name: 'latest.log', path: '/logs/latest.log', directory: false, file: true, size: 1_200_000, deleted: new Date(Date.now() - 7_200_000).toISOString() },
    { uuid: 't3', name: 'shops.yml', path: '/plugins/Shops/shops.yml', directory: false, file: true, size: 8_000, deleted: new Date(Date.now() - 600_000).toISOString() }] } }],
  [/\/announcements$/, { announcements: [] }],
  [/^\/api\/client\/servers\/10000000\/files\/contents$/, (req) => /^\/world\/level\.dat$/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { bin: LEVEL_DAT }
    : /creative_flat\/level\.dat$/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { bin: FLAT_DAT }
    : /config\.yml$/.test(new URL(req.url()).searchParams.get('file') ?? '')
    ? { raw: "# EssentialsX configuration\n\nops-name-color: '4'\nnickname-prefix: '~'\nmax-nick-length: 15\n\nteleport-cooldown: 0\nteleport-delay: 3\nheal-cooldown: 60\n\n# Homes\nsethome-multiple:\n  default: 3\n  vip: 5\n  staff: 10\n\nspawn-on-join: false\nrespawn-at-home: true\n\ncurrency-symbol: '$'\nstarting-balance: 100\nmax-money: 10000000000000\n\nchat:\n  format: '<{DISPLAYNAME}> {MESSAGE}'\n  radius: 0\n" }
    : /\.properties$/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { raw: 'motd=\\u00A7aSurvival SMP \\u00A77\\u2014 \\u00A7eseason 4 is live\nmax-players=20\ndifficulty=normal\nview-distance=10\npvp=true\nonline-mode=true\nwhite-list=true\nlevel-name=world\n' }
    : /whitelist\.json$/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { raw: JSON.stringify([['Steve', '069a79f4-44e9-4726-a5be-fca90e38aaf5'], ['Alex_02', 'ec561538-f3fd-461d-aff5-086b22154bce'], ['Notch', '853c80ef-3c37-49fd-aa49-938b674adae6'], ['Herobrine', 'f84c6a79-0a4e-45e0-879b-cd49ebd4c4e2']].map(([name, uuid]) => ({ name, uuid }))) }
    : /banned-players\.json$/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { raw: JSON.stringify([{ name: 'Griefer9', uuid: '5c1d2b3e-0000-4000-8000-000000000009', created: '2026-11-10 10:00:00 +0000', source: 'Steve', expires: 'forever', reason: 'Griefing spawn' }]) }
    : /usercache\.json$/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { raw: JSON.stringify([['Steve', '069a79f4-44e9-4726-a5be-fca90e38aaf5', 0], ['Alex_02', 'ec561538-f3fd-461d-aff5-086b22154bce', 1], ['Notch', '853c80ef-3c37-49fd-aa49-938b674adae6', 0], ['Herobrine', 'f84c6a79-0a4e-45e0-879b-cd49ebd4c4e2', 4], ['Griefer9', '5c1d2b3e-0000-4000-8000-000000000009', 6]].map(([name, uuid, d]) => ({ name, uuid, expiresOn: new Date(Date.now() + 30 * 86_400_000 - d * 86_400_000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' +0000') }))) }
    : /stats\/069a79f4/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { raw: '{"stats":{"minecraft:custom":{"minecraft:play_time":22464000}}}' }
    : /stats\/ec561538/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { raw: '{"stats":{"minecraft:custom":{"minecraft:play_time":2952000}}}' }
    : /stats\/853c80ef/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { raw: '{"stats":{"minecraft:custom":{"minecraft:play_time":3600}}}' }
    : /server\.properties$/.test(new URL(req.url()).searchParams.get('file') ?? '') ? { raw: 'motd=\\u00A7aSurvival SMP \\u00A77\\u2014 \\u00A7eseason 4 is live\nmax-players=20\ndifficulty=normal\nview-distance=10\npvp=true\nonline-mode=true\nwhite-list=true\nlevel-name=world\n' }
    : [{ name: 'Steve', uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', level: 4 }]],
  [/^\/api\/client\/servers\/10000000\/activity$/, { activities: { total: 42, per_page: 25, page: 1, data: [
    { event: 'server:power.start', user: { uuid: 'u1', username: 'steve' }, is_api: false, is_schedule: false, ip: '203.0.113.7', created: new Date(Date.now() - 7_200_000).toISOString(), data: { action: 'start' } },
    { event: 'server:file.write', user: { uuid: 'u1', username: 'steve' }, is_api: false, is_schedule: false, ip: '203.0.113.7', created: new Date(Date.now() - 9_000_000).toISOString(), data: { file: '/plugins/Essentials/config.yml' } },
    { event: 'server:console.command', user: { uuid: 'u2', username: 'Mia' }, is_api: false, is_schedule: false, ip: '198.51.100.4', created: new Date(Date.now() - 12_000_000).toISOString(), data: { command: 'whitelist add Jonas' } },
    { event: 'server:backup.create', user: null, is_api: false, is_schedule: true, created: new Date(Date.now() - 30_000_000).toISOString(), data: { name: 'Automatic backup' } },
    { event: 'server:schedule.trigger', user: { uuid: 'u1', username: 'steve' }, is_api: true, is_schedule: false, ip: '203.0.113.7', created: new Date(Date.now() - 50_000_000).toISOString(), data: { name: 'Restart with warning' } },
    { event: 'server:file.trash', user: { uuid: 'u3', username: 'alex' }, is_api: false, is_schedule: false, ip: '192.0.2.9', created: new Date(Date.now() - 90_000_000).toISOString(), data: { directory: '/world', files: ['old-spawn'] } },
    { event: 'server:power.kill', user: null, is_api: false, is_schedule: false, created: new Date(Date.now() - 120_000_000).toISOString(), data: {} },
    { event: 'server:settings.rename', user: { uuid: 'u1', username: 'steve' }, is_api: false, is_schedule: false, ip: '203.0.113.7', created: new Date(Date.now() - 200_000_000).toISOString(), data: { name: 'Survival' } }] } }],
];
// Server 2 stopped on the EULA (with a Starting → Stopped marker); server 3 is installing (setup / lock checks).
const EULA_LOG = [`[${at(2)} INFO]: Starting minecraft server version 1.21.4`, `[${at(2)} INFO]: Loading properties`,
  '[ServerMain/WARN]: Failed to load eula.txt', '[ServerMain/INFO]: You need to agree to the EULA in order to run the server. Go to eula.txt for more info.'];
const INSTALL_LOG = ['[setup] Pulled eclipse-temurin:21-jre in 14 s', '[setup] Fetching the H0rizon launcher', '[setup] 29.1 MB / 47.0 MB'];
async function fakeWings(page) {
  await page.routeWebSocket(/node\.example/, (ws) => {
    const send = (event, ...args) => ws.send(JSON.stringify({ event, args }));
    const n = (ws.url().match(/servers\/(\d)/) ?? [])[1];
    ws.onMessage((m) => {
      const { event, args } = JSON.parse(String(m));
      if (event === 'auth') send('auth success');
      if (event === 'send command') send('console output', `[${at(0)} INFO]: Unknown or incomplete command, see below for error`);
      if (n === '2' && event === 'send logs') {
        send('status', 'starting');
        for (const l of EULA_LOG) send('console output', l);
        send('status', 'offline');
        return;
      }
      if (n === '3' && event === 'send logs') {
        for (const l of INSTALL_LOG) send('install output', l);
        send('install progress', JSON.stringify({ progress: 30, total: 100, label: '29 of 47 MB' }));
        setTimeout(() => send('install progress', JSON.stringify({ progress: 62, total: 100, label: '29 of 47 MB · 6.1 MB/s' })), 600);
        return;
      }
      // brief C: a Fabric server that is still starting (Home "Loading 112 mods…")
      if (n === '4' && event === 'send logs') {
        send('console output', `[${at(0)}] [main/INFO]: Loading Minecraft 1.21.4 with Fabric Loader 0.16.9`);
        send('console output', `[${at(0)}] [main/INFO]: Loading 112 mods:`);
        return;
      }
      if (n !== '1' && n !== undefined) return;
      if (event === 'send logs') {
        for (const l of LOG) send('console output', l);
        // a few more lines later, for the "Jump to latest" check
        setTimeout(() => { for (let k = 0; k < 5; k++) send('console output', `[${at(0)} INFO]: Saved the game (${k})`); }, 5000);
      }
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

// MCJars and SpigotMC are read by the browser: answer them here so every check is offline and stable
const ACAO = { 'access-control-allow-origin': '*' };
const mcVer = (type, created, java) => ({ type, supported: true, java, builds: 3, created, latest: { id: 1 } });
const MCJARS = {
  '/api/v2/types': { success: true, types: {
    recommended: {
      VANILLA: { name: 'Vanilla', categories: [], description: 'Mojang', versions: { minecraft: 90 } },
      PAPER: { name: 'Paper', categories: ['plugins'], description: 'Fast', versions: { minecraft: 68 } },
      FABRIC: { name: 'Fabric', categories: ['modded'], versions: { minecraft: 120 } },
      FORGE: { name: 'Forge', categories: ['modded'], versions: { minecraft: 80 } },
      NEOFORGE: { name: 'NeoForge', categories: ['modded'], versions: { minecraft: 20 } },
      VELOCITY: { name: 'Velocity', categories: ['plugins', 'proxy'], versions: { project: 40 } },
    },
    established: {
      PURPUR: { name: 'Purpur', categories: ['plugins'], versions: { minecraft: 60 } },
      FOLIA: { name: 'Folia', categories: ['plugins'], versions: { minecraft: 12 } },
      SPIGOT: { name: 'Spigot', categories: ['plugins'], versions: { minecraft: 70 } },
      BUNGEECORD: { name: 'BungeeCord', categories: ['plugins', 'proxy'], versions: { project: 30 } },
      WATERFALL: { name: 'Waterfall', categories: ['plugins', 'proxy'], deprecated: true },
    },
    experimental: { QUILT: { name: 'Quilt', categories: ['modded'], versions: { minecraft: 50 } } },
    miscellaneous: { LEAF: { name: 'Leaf', categories: ['plugins'], versions: { minecraft: 9 } }, CANVAS: { name: 'Canvas', categories: ['plugins'], versions: { minecraft: 4 } } },
  } },
  versions: { success: true, builds: {
    '1.20.1': mcVer('RELEASE', '2023-06-12T00:00:00', 17), '1.20.6': mcVer('RELEASE', '2024-04-29T00:00:00', 21),
    '1.21.1': mcVer('RELEASE', '2024-08-08T00:00:00', 21), '1.21.4': mcVer('RELEASE', '2024-12-03T00:00:00', 21),
    '1.21.8': mcVer('RELEASE', '2025-07-17T00:00:00', 21), '1.21.10': mcVer('RELEASE', '2025-10-07T00:00:00', 21),
    '25w46a': mcVer('SNAPSHOT', '2025-11-12T00:00:00', 21),
  } },
  builds: { success: true, builds: [233, 232, 231].map((n, i) => ({ id: n, name: `#${n}`, buildNumber: n, created: new Date(Date.now() - (i * 9 + 1) * 86_400_000).toISOString() })) },
};
const SPIGET = [
  { id: 28140, name: 'LuckPerms', tag: 'A permissions plugin', downloads: 2_100_000, testedVersions: ['1.20', '1.21'], author: { id: 1 }, rating: { count: 900, average: 4.9 }, likes: 1500, updateDate: Math.floor(Date.now() / 1000) - 86_400 * 4 },
  { id: 81534, name: 'Chunky', tag: 'Pre-generates chunks, quickly and efficiently', downloads: 650_713, testedVersions: ['1.21'], author: { id: 2 }, likes: 300, updateDate: Math.floor(Date.now() / 1000) - 86_400 * 20 },
  { id: 9089, name: 'EssentialsX', tag: 'The modern Essentials suite for Spigot and Paper.', downloads: 8_000_000, external: true, testedVersions: ['1.21'], author: { id: 3 }, likes: 900, updateDate: Math.floor(Date.now() / 1000) - 86_400 * 9 },
];
async function fakeOutside(page) {
  await page.route('https://mcjars.app/**', (r) => {
    const u = new URL(r.request().url());
    const body = u.pathname === '/api/v2/types' ? MCJARS['/api/v2/types'] : /^\/api\/v2\/builds\/[A-Z_]+$/.test(u.pathname) ? MCJARS.versions : /^\/api\/v2\/builds\//.test(u.pathname) ? MCJARS.builds : { success: false, errors: ['not in the fixtures'] };
    return r.fulfill({ status: body.success === false ? 404 : 200, contentType: 'application/json', headers: ACAO, body: JSON.stringify(body) });
  });
  await page.route('https://api.spiget.org/**', (r) => {
    const u = new URL(r.request().url());
    const body = /\/authors\/(\d+)/.test(u.pathname) ? { name: ['', 'Luck', 'pop4959', 'md678685'][Number(/\/authors\/(\d+)/.exec(u.pathname)[1])] ?? 'someone' } : SPIGET;
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { ...ACAO, 'x-page-count': '1' }, body: JSON.stringify(body) });
  });
}

const b = await chromium.launch();
let bad = 0;
async function check(name, routes, path, theme, [width, height, tag], act) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) return;
  // THEME=light|charcoal re-runs the chosen checks in another theme (with ONLY: e.g. the dark-only dialog checks)
  if (process.env.THEME) theme = process.env.THEME;
  const { ctx, page, errors } = await open(b, { theme, width, height });
  await serve(page, routes);
  if (routes.some((r) => String(r[0]).includes('websocket'))) await fakeWings(page);
  await fakeOutside(page);
  await page.route('https://challenges.cloudflare.com/**', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: 'window.turnstile={render:function(){return "w1"},remove:function(){}};' }));
  await page.goto(`${ORIGIN}${path}`, { waitUntil: 'networkidle' });
  if (act) await act(page).catch(async (e) => { errors.push(`act: ${e.message.split("\n")[0]}`); console.log(await page.evaluate(() => document.body.innerText.slice(0, 600))); });
  await page.waitForTimeout(300);
  // EVAL='js expression' prints what it returns on the page (a debugging aid)
  if (process.env.EVAL) console.log(name, JSON.stringify(await page.evaluate(process.env.EVAL)));
  // the desktop frame scrolls only its content area (round 4); for a full-page picture let it grow (FRAME=1 keeps it)
  // an open dialog is shot at viewport size, after its enter animation: a full-page shot can catch it half-faded
  const dlgOpen = await page.locator('[role=dialog]').count() > 0;
  if (dlgOpen) await page.waitForTimeout(500);
  // CAPTURE=<dir> saves the page as a design-system preview source (capture.mjs, tools/ds-site/from-app.mjs)
  if (process.env.CAPTURE && tag === 'desktop') await capture(page, process.env.CAPTURE, name);
  // VIEWPORT=1 shoots only what fits on the screen, as a person sees it
  const vp = !!process.env.VIEWPORT;
  if (tag === 'desktop' && !vp && !name.startsWith('frame') && !dlgOpen)
    await page.addStyleTag({ content: '.h0-dk{height:auto!important;overflow:visible!important}.h0-dk>.dk-c{overflow:visible!important}' });
  await page.screenshot({ path: `${out}/${name}-${theme}-${tag}.png`, fullPage: tag === 'desktop' && !vp && !name.startsWith('frame') && !dlgOpen });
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
    await check('home', [...homeMarket, ...serverRoutes], '/', theme, size, (p) => p.getByText('Your servers').waitFor());
    await check('home-edit', [...homeMarket, ...serverRoutes], '/', theme, size, async (p) => {
      await p.getByText('Your servers').waitFor();
      await p.getByRole('button', { name: 'Customize' }).click();
      await p.getByRole('button', { name: 'Move Marketplace up' }).click();
    });
    // empty states (owner, 2026-11-29: "when empty it's bugged"): no servers at all; one stopped server with no history,
    // no backups, no extension (everything that feeds the stat cards and side cards missing)
    await check('home-empty', [[/^\/api\/client\/servers$/, { servers: { total: 0, per_page: 100, page: 1, data: [] } }], ...serverRoutes], '/', theme, size, (p) => p.getByText('No servers yet').first().waitFor());
    await check('home-bare', [[/^\/api\/client\/servers$/, { servers: { total: 1, per_page: 100, page: 1, data: [{ ...servers[1], feature_limits: { ...servers[1].feature_limits, backups: 0 } }] } }], [/^\/api\/client\/servers\/[0-9]+\/resources$/, res('offline', 0)], [/\/(resources\/history|backups|schedules|activity|h0rizon\/.*)$/, { status: 404, body: { errors: ['not mocked'] } }], ...serverRoutes], '/', theme, size, (p) => p.getByText('Your servers').waitFor());
    await check('server', serverRoutes, '/servers/10000000', theme, size, (p) => p.getByText('Usage and players').waitFor());
    await check('files', serverRoutes, '/servers/10000000/files?path=%2Fplugins%2FEssentials', theme, size, async (p) => {
      await p.getByRole('checkbox', { name: 'Select config.yml' }).click();
      await p.getByRole('checkbox', { name: 'Select worth.yml' }).click();
      await p.getByRole('toolbar', { name: '2 selected' }).waitFor();
    });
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
// M2: console, pop-out, lock and setup, EULA prompt, history (dark; console also on phone)

// Instances: survival-smp on the H0rizon egg with three instances (overrides come first; the rest falls through)
const instMeta = {
  survival: { name: 'Survival', software: 'paper', version: '1.21.4', build: '232', java: 21, installed: '2026-10-12T09:00:00Z', activated: '2026-10-12T09:00:00Z', created: '2026-10-12T08:50:00Z' },
  skyblock: { name: 'Skyblock 1.21', software: 'purpur', version: '1.21.4', java: 21, installed: '2026-11-13T10:00:00Z', activated: '2026-11-14T10:00:00Z', created: '2026-11-13T09:55:00Z', origin: 'copied from Survival' },
  'modded-test': { name: 'Modded test', software: 'fabric', version: '1.20.1', java: 17, installed: '2026-10-24T10:00:00Z', created: '2026-10-24T09:50:00Z' },
  snapshot: { name: 'Snapshot 25w46a', software: 'vanilla', version: '25w46a', java: 21, created: '2026-11-15T09:50:00Z' },
};
const instEntry = (name, directory = false) => ({ name, directory, file: !directory, mode: '', mode_bits: '', size: 1000, size_physical: 1000, editable: !directory, inner_editable: false, symlink: false, mime: '', created: '', modified: '' });
const instList = (dirs, extra = []) => ({ is_filesystem_primary: true, is_filesystem_writable: true, is_filesystem_fast: true, uploads: [], entries: { total: 0, per_page: 500, page: 1, data: [...dirs.map((d) => instEntry(d, true)), ...extra.map((f) => instEntry(f))] } });
const instRoutes = [
  [/^\/api\/client\/servers\/10000000$/, { server: { ...servers[0], startup: 'sh .h0/boot.sh', image: 'ghcr.io/ptero-eggs/yolks:java_21', egg: { name: 'H0rizon Minecraft', docker_images: { 'Java 17': 'ghcr.io/ptero-eggs/yolks:java_17', 'Java 21': 'ghcr.io/ptero-eggs/yolks:java_21' } }, limits: { cpu: 400, memory: 4096, swap: 0, disk: 10240 }, sftp_host: 'node1.example.com', sftp_port: 2022, name: 'survival-smp' } }],
  [/^\/api\/client\/servers\/10000000\/files\/list$/, (req) => {
    const d = new URL(req.url()).searchParams.get('directory');
    if (d === '/instances') return instList(Object.keys(instMeta));
    if (d === '/instances/survival') return instList(['world', 'world_nether', 'world_the_end', 'plugins'], ['server.properties', 'ops.json', 'whitelist.json']);
    if (d === '/instances/survival/plugins') return instList([], Array.from({ length: 14 }, (_, i) => `plugin-${i}.jar`));
    if (d === '/instances/skyblock') return instList(['world', 'plugins'], ['server.properties']);
    if (d === '/instances/skyblock/plugins') return instList([], Array.from({ length: 9 }, (_, i) => `p-${i}.jar`));
    if (d === '/instances/modded-test') return instList(['world', 'mods'], ['server.properties']);
    if (d === '/instances/modded-test/mods') return instList([], Array.from({ length: 112 }, (_, i) => `m-${i}.jar`));
    if (d === '/instances/snapshot') return instList(['.h0']);
    return files(req);
  }],
  [/^\/api\/client\/servers\/10000000\/files\/contents$/, (req) => {
    const f = new URL(req.url()).searchParams.get('file') ?? '';
    if (f === '/.h0/active') return { raw: 'survival\n' };
    if (f === '/.h0/install') return { raw: 'snapshot\n' };
    const m = /^\/instances\/([a-z0-9-]+)\/\.h0\/instance\.json$/.exec(f);
    if (m && instMeta[m[1]]) return { raw: JSON.stringify(instMeta[m[1]]) };
    return { status: 404, body: { errors: ['not found'] } };
  }],
  [/^\/api\/client\/servers\/10000000\/files\/directory-sizes$/, (req) => new URL(req.url()).searchParams.get('directory') === '/instances'
    ? { directory_sizes: { name: '/instances', size: 5.1 * 1024 ** 3, children: [{ name: 'survival', size: 2.9 * 1024 ** 3 }, { name: 'modded-test', size: 1.8 * 1024 ** 3 }, { name: 'skyblock', size: 412 * 1024 ** 2 }, { name: 'snapshot', size: 96 * 1024 ** 2 }] } }
    : { directory_sizes: { name: '/', size: 5.1 * 1024 ** 3, children: [] } }],
  ...serverRoutes,
];

// Marketplace (catalog from the extension; nothing reaches Modrinth)
const mHit = (id, title, author, desc, dl, o = {}) => ({ project_id: id, slug: id, title, author, description: desc, downloads: dl, categories: ['paper', 'spigot', 'utility'], versions: ['1.21.4', '1.21.1'], provider: 'modrinth', follows: Math.round(dl / 900), date_modified: new Date(Date.now() - 2 * 86_400_000).toISOString(), ...o });
const mHits = [
  mHit('warpmaster', 'Warp Master', 'NovaDev', 'Warps, homes and teleport requests with per-rank limits.', 412_000),
  mHit('luckperms', 'LuckPerms', 'lucko', 'Permissions with groups, tracks and a web editor.', 9_800_000, { categories: ['paper', 'spigot', 'velocity', 'admin-tools'] }),
  mHit('chunky', 'Chunky', 'pop4959', 'Pre-generates chunks so new areas load without lag.', 3_100_000, { categories: ['paper', 'fabric', 'world-generation'] }),
  mHit('coreprotect', 'CoreProtect', 'Intelli', 'Fast block logging and rollback, so grief can be undone in one command.', 6_200_000, { categories: ['paper', 'admin-tools', 'protection'] }),
  mHit('sodium', 'Sodium', 'jellysquid', 'Rendering engine that boosts frame rates.', 48_000_000, { categories: ['fabric', 'optimization'] }),
];
const mPreset = (id, name, by, summary, software, version, downloads) => ({ id, slug: id, name, summary, tags: [], kind: 'preset', software, version, publisher: { uuid: `u-${by}`, name: by, verified: by === 'NovaDev' }, downloads, rating: { avg: 4.6, count: 12 }, health: null, verified_build: true, cover_url: null, updated_at: '2026-11-01T00:00:00Z' });
const marketRoutes = [
  // Social (D-046): votes, watches, installed together, save to collection (market::social)
  [/^\/api\/client\/h0rizon\/market\/social$/, (req) => ({ items: (new URL(req.url()).searchParams.get('items') ?? '').split(',').filter(Boolean).map((k, n) => { const [provider, project_id] = k.split(':'); const score = [1284, 312, 4021, 88, 9650, 41, 760][n % 7]; return { provider, project_id, score, up: score + 6, down: 6, my_vote: n === 1 ? 1 : n === 3 ? -1 : null, watchers: 12, watching: n === 0 || n === 2 }; }) })],
  [/^\/api\/client\/h0rizon\/market\/[a-z]+\/projects\/[^/]+\/social$/, (req) => { const p = new URL(req.url()).pathname.split('/'); return { social: { provider: p[5], project_id: p[7], score: 1284, up: 1290, down: 6, my_vote: 1, watchers: 40, watching: true } }; }],
  [/^\/api\/client\/h0rizon\/market\/[a-z]+\/projects\/[^/]+\/together$/, { servers: 9, min_servers: 2, items: [{ provider: 'modrinth', project_id: 'luckperms', category: 'plugin', title: 'LuckPerms', icon_url: null, servers: 7 }, { provider: 'modrinth', project_id: 'coreprotect', category: 'plugin', title: 'CoreProtect', icon_url: null, servers: 5 }, { provider: 'modrinth', project_id: 'chunky', category: 'plugin', title: 'Chunky', icon_url: null, servers: 3 }] }],
  [/^\/api\/client\/h0rizon\/market\/[a-z]+\/projects\/[^/]+\/collections$/, { collections: [{ id: 'c3', name: 'Event week', public: true, items_count: 4, contains: true }, { id: 'c4', name: 'Survival basics', public: false, items_count: 7, contains: false }] }],
  [/^\/api\/client\/h0rizon\/market\/watches$/, { watches: [
    { provider: 'modrinth', project_id: 'luckperms', category: 'plugin', title: 'LuckPerms', icon_url: null, created: '2026-11-02T00:00:00Z', latest_version_id: 'v', latest_version_number: '5.4.141', checked: new Date(Date.now() - 3 * 3_600_000).toISOString() },
    { provider: 'modrinth', project_id: 'warpmaster', category: 'plugin', title: 'Warp Master', icon_url: null, created: '2026-11-20T00:00:00Z', latest_version_id: 'v241', latest_version_number: '2.4.1', checked: new Date(Date.now() - 26 * 3_600_000).toISOString() },
    { provider: 'spigot', project_id: '9089', category: 'plugin', title: 'EssentialsX', icon_url: null, created: '2026-11-25T00:00:00Z', latest_version_id: null, latest_version_number: null, checked: null },
  ] }],
  [/^\/api\/client\/h0rizon\/market\/collections\/c[0-9]+$/, (req) => { const id = new URL(req.url()).pathname.split('/').pop(); const mine = id === 'c3'; return { collection: { id, name: mine ? 'Event week' : id === 'c2' ? 'Starter SMP' : 'Staff picks', description: mine ? 'For the build contest in December.' : 'What we install on every new server.', public: true, items_count: mHits.length, followers: 12, owner_name: mine ? 'steve' : 'H0rizon', mine, following: false, items: mHits.map((h, n) => ({ provider: 'modrinth', project_id: h.project_id, category: 'plugin', title: h.title, icon_url: null, note: n === 0 ? 'Set warps before the opening.' : null })) } }; }],
  // Discover (D-046): genres, resource packs, public collections, creator profiles and follows
  [/^\/api\/client\/h0rizon\/market\/categories$/, { categories: [{ id: 'plugin', label: 'Plugins', description: '', providers: ['modrinth', 'hangar'], install: 'supported', genres: [['admin-tools', 'Admin tools'], ['economy', 'Economy'], ['chat', 'Chat'], ['world-generation', 'World generation'], ['protection', 'Protection'], ['game-mechanics', 'Game mechanics'], ['optimization', 'Optimization'], ['minigame', 'Minigames'], ['library', 'Library'], ['storage', 'Storage']].map(([id, label]) => ({ id, label, providers: ['modrinth'] })) }, { id: 'mod', label: 'Mods', description: '', providers: ['modrinth'], install: 'supported' }] }],
  [/^\/api\/client\/h0rizon\/market\/modrinth\/search$/, (req) => new URL(req.url()).searchParams.get('category') === 'resourcepack' ? { hits: [mHit('freshanim', 'Fresh Animations', 'FreshLX', 'Mobs blink, breathe and move like they are alive.', 21_000_000), mHit('faithful', 'Faithful 32x', 'Faithful', 'The default look at twice the resolution.', 9_400_000), mHit('staytrue', 'Stay True', 'haldi4803', 'Vanilla textures, made more varied and natural.', 3_200_000), mHit('vt', 'Vanilla Tweaks Resources', 'VanillaTweaks', 'Pick the small visual fixes you want, like lower fire.', 2_600_000), mHit('betterleaves', 'Better Leaves', 'Motschen', 'Bushy 3D leaves on every tree.', 1_700_000)].map((h) => ({ ...h, categories: [] })), total_hits: 5, offset: 0 } : { hits: mHits.slice(0, 4), total_hits: 4212, offset: 0 }],
  [/^\/api\/client\/h0rizon\/market\/collections$/, { collections: [
    { id: 'c1', name: 'Staff picks', description: 'What we install on every new server.', public: true, items_count: 6, followers: 12, owner_name: 'H0rizon', mine: false, items: mHits.map((h) => ({ provider: 'modrinth', project_id: h.project_id, category: 'plugin', title: h.title, icon_url: null })) },
    { id: 'c2', name: 'Starter SMP', description: 'Everything a friendly survival server needs on day one.', public: true, items_count: 9, followers: 4, owner_name: 'H0rizon', mine: false },
    { id: 'c3', name: 'Event week', description: 'For the build contest in December.', public: true, items_count: 4, followers: 0, owner_name: 'steve', mine: true },
  ] }],
  [/^\/api\/client\/h0rizon\/market\/social$/, (req) => ({ items: (new URL(req.url()).searchParams.get('items') ?? '').split(',').filter(Boolean).map((x, n) => { const [provider, project_id] = x.split(':'); return { provider, project_id, score: 3181 - n * 412, up: 3300, down: 119, my_vote: n === 1 ? 1 : n === 3 ? -1 : null, watchers: 4, watching: false }; }) })],
  [/^\/api\/client\/h0rizon\/market\/(modrinth|hangar)\/authors\/[^/]+\/follow$/, (req) => ({ following: new URL(req.url()).pathname.includes('/lucko/'), followers: 120 })],
  [/^\/api\/client\/h0rizon\/market\/(modrinth|hangar)\/authors\/[^/]+$/, (req) => { const a = decodeURIComponent(new URL(req.url()).pathname.split('/').pop()); return { author: { id: a, name: a }, projects: mHits.filter((h) => h.author === a) }; }],
  [/^\/api\/client\/h0rizon\/market\/presets$/, { presets: [mPreset('skyblock-classic', 'Skyblock Classic', 'steve', '9 plugins · 1 world', 'paper', '1.21.4', 2100), mPreset('cozy-survival', 'Cozy Survival', 'Alex', '14 plugins · land claims, economy', 'paper', '1.21.4', 1600), mPreset('minigame-lobby', 'Minigame Lobby', 'NovaDev', '11 plugins · 3 worlds · parkour', 'purpur', '1.21.4', 880)], total: 214 }],
  [/^\/api\/client\/servers\/10000000\/h0rizon\/market\/installed$/, { channel: 'release', items: [{ category: 'plugin', provider: 'modrinth', project_id: 'luckperms', version_id: 'v', version_number: '5.4', path: 'plugins/LuckPerms.jar', size: 1, origin: 'marketplace' }], unknown: [] }],
  [/^\/api\/client\/h0rizon\/market\/hangar\/search$/, { hits: [], total_hits: 0, offset: 0 }],
  [/^\/api\/client\/servers\/10000000\/h0rizon\/market\/targets$/, { targets: [{ instance: null, name: 'survival-smp', root: '/', software: 'paper', version: '1.21.4', active: true }] }],
  [/^\/api\/client\/servers\/[0-9]+\/h0rizon\/market\/targets$/, { targets: [] }],
  [/^\/api\/client\/h0rizon\/market\/home$/, { sections: [{ id: 'featured', title: 'Popular for Paper 1.21.4', items: mHits }, { id: 'trending', title: 'Trending', items: [...mHits].slice(1) }, { id: 'new', title: 'New this week', items: [...mHits].reverse() }] }],
  [/^\/api\/client\/h0rizon\/market\/modrinth\/search$/, { hits: mHits.slice(0, 4), total_hits: 4212, offset: 0 }],
  [/^\/api\/client\/h0rizon\/market\/modrinth\/projects\/warpmaster$/, { provider: 'modrinth', project_id: 'warpmaster', slug: 'warpmaster', title: 'Warp Master', description: 'Warps, homes and teleport requests with GUIs.', body: 'Warp Master gives your players **warps**, homes and teleport requests.\n\n- Warps menu with icons and categories\n- Homes with per-rank limits\n- Teleport requests with a cooldown you control\n\nRestart the server after installing.', body_format: 'markdown', icon_url: null, gallery: [], authors: [{ id: 'nova', name: 'NovaDev' }], license: { id: 'MIT', name: 'MIT' }, links: { page: 'https://modrinth.com/plugin/warpmaster', source: 'https://github.com/example/warpmaster', issues: null }, categories: ['utility'], game_versions: ['1.20.6', '1.21.1', '1.21.4'], loaders: ['paper', 'purpur'], downloads: 320_000, followers: 4800, published: '2025-01-01T00:00:00Z', updated: new Date(Date.now() - 3 * 86_400_000).toISOString(), category: 'plugin' }],
  [/^\/api\/client\/h0rizon\/market\/modrinth\/projects\/warpmaster\/versions$/, { versions: [{ id: 'v241', name: '2.4.1', version_number: '2.4.1', version_type: 'release', game_versions: ['1.21.4'], loaders: ['paper', 'purpur'], date_published: new Date(Date.now() - 3 * 86_400_000).toISOString(), files: [], dependencies: [{ project_id: 'vault', dependency_type: 'required', name: 'Vault' }] }, { id: 'v240', name: '2.4.0', version_number: '2.4.0', version_type: 'beta', game_versions: ['1.21.1'], loaders: ['paper'], date_published: new Date(Date.now() - 30 * 86_400_000).toISOString(), files: [] }] }],
  [/^\/api\/client\/servers\/10000000\/h0rizon\/market\/plan$/, { plan: { sha256: 'p', target: { instance: null, root: '/' }, summary: { download_bytes: 420_000, adds: 2, replaces: 0, removes: 0, needs_restart: true }, restore_point: { kind: 'snapshot' }, ops: [], items: [{ category: 'plugin', provider: 'modrinth', project_id: 'warpmaster', version_id: 'v241', version_number: '2.4.1', title: 'Warp Master', required_by: [] }, { category: 'plugin', provider: 'modrinth', project_id: 'vault', version_id: 'v', version_number: '1.7.3', title: 'Vault', required_by: ['warpmaster'] }], warnings: [], conflicts: [], blocked: null } }],
  ...serverRoutes,
];
const setupRoute = (body) => [/\/h0rizon\/servers\/30000000\/setup$/, body];
for (const size of SIZES) {
  await check('console', serverRoutes, '/servers/10000000', 'dark', size, async (p) => {
    const box = p.getByRole('combobox', { name: 'Command' });
    await box.waitFor();
    await p.waitForFunction(() => !document.querySelector('.cmd input')?.disabled);
    await box.fill('gam');
    await p.locator('.sug li').first().waitFor();
    await p.locator('.con').scrollIntoViewIfNeeded();
  });
  await check('popout', serverRoutes, '/popout/10000000', 'dark', size, (p) => p.getByText('Console · Survival').waitFor());
}
await check('consoleshare', serverRoutes, '/servers/10000000', 'dark', SIZES[0], async (p) => {
  // never upload for real: answer mclo.gs here
  await p.route('https://api.mclo.gs/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, id: 'abc123', url: 'https://mclo.gs/abc123', raw: 'https://api.mclo.gs/1/raw/abc123', errors: 2 }) }));
  await p.waitForFunction(() => !document.querySelector('.cmd input')?.disabled);
  await p.getByRole('button', { name: 'Share' }).click();
  await p.getByRole('button', { name: /^Upload \d+ lines/ }).click();
  await p.getByRole('heading', { name: 'Your log is online' }).waitFor();
  await p.waitForTimeout(600);
});
await check('cmdbad', serverRoutes, '/servers/10000000', 'dark', SIZES[0], async (p) => {
  const box = p.getByRole('combobox', { name: 'Command' });
  await p.waitForFunction(() => !document.querySelector('.cmd input')?.disabled);
  await box.fill('op');
  await box.press('Escape');
  await box.press('Enter');
  await p.locator('.cmd.bad').getByText('Missing a player name').waitFor();
  await box.fill('say hi');
  await box.press('Enter');
  await p.locator('.term .m', { hasText: '> say hi' }).waitFor();
});
await check('jump', serverRoutes, '/servers/10000000', 'dark', SIZES[0], async (p) => {
  await p.locator('.term div').first().waitFor();
  await p.locator('.term').evaluate((el) => { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')); });
  await p.getByRole('button', { name: /Jump to latest/ }).waitFor({ timeout: 9000 });
  await p.locator('.con').scrollIntoViewIfNeeded();
});
await check('eula', serverRoutes, '/servers/20000000', 'dark', SIZES[0], async (p) => {
  await p.getByText('Accept the Minecraft EULA to start').waitFor();
  await p.locator('.term .mkr.sep', { hasText: 'Stopped while starting' }).waitFor();
});
for (const size of SIZES) {
  await check('setup', [...serverRoutes, setupRoute({ self_serve: true, phase: 'installing', can_retry: false })], '/servers/30000000', 'dark', size,
    (p) => p.getByRole('dialog', { name: /Setting up modded-fabric/ }).getByText('62 %').waitFor());
  await check('setupfail', [...serverRoutes, setupRoute({ self_serve: true, phase: 'install_failed', can_retry: true })], '/servers/30000000', 'dark', size,
    (p) => p.getByRole('button', { name: 'Try again' }).waitFor());
}
// PublishWizard (`split h0-pubw`) from the market: step 1 (details), step 2 (what is included) after a mocked capture
for (const size of SIZES) {
  const pubRoutes = [...marketRoutes, [/\/h0rizon\/market\/presets\/capture$/, { manifest: { software: { id: 'paper', version: '1.21.4' }, components: [{ id: 'essentialsx', title: 'EssentialsX', category: 'plugin' }, { id: 'vault', title: 'Vault', category: 'plugin' }] }, secrets: [], unmatched: [] }]];
  await check('pubwiz', pubRoutes, '/market', 'dark', size, async (p) => {
    await p.getByRole('button', { name: /change where to install/ }).click();
    await p.getByRole('menuitem', { name: 'Publish preset' }).click();
    await p.getByRole('dialog', { name: 'Publish preset' }).waitFor();
    await p.waitForTimeout(500);
  });
  await check('pubwiz2', pubRoutes, '/market', 'dark', size, async (p) => {
    await p.getByRole('button', { name: /change where to install/ }).click();
    await p.getByRole('menuitem', { name: 'Publish preset' }).click();
    const d = p.getByRole('dialog', { name: 'Publish preset' });
    await d.getByLabel('Name').fill('Skyblock Classic');
    await d.getByRole('button', { name: 'Continue' }).click();
    await d.getByText('Step 2 of 3').waitFor({ state: 'attached' });
    await p.waitForTimeout(800);
  });
}
await check('lock', [...serverRoutes, setupRoute({ status: 404, body: { errors: ['not found'] } })], '/servers/30000000', 'dark', SIZES[0],
  (p) => p.getByText('Installing', { exact: false }).first().waitFor());
await check('usage', serverRoutes, '/servers/10000000', 'dark', SIZES[0], async (p) => {
  await p.getByRole('radio', { name: 'Last 3 months' }).click();
  await p.getByRole('button', { name: 'Highlight disk in the usage chart' }).click();
  await p.locator('.h0-strip.on', { hasText: 'Disk' }).waitFor();
  await p.waitForTimeout(800); // the tile scrolls the chart into view smoothly
  await p.locator('#h0-usage .ch').first().hover({ position: { x: 600, y: 80 } });
  await p.locator('#h0-usage .ch-tip', { hasText: 'Network in' }).first().waitFor();
  // a vertical svg line has no width, so count lines that aren't hidden instead of "visible" ones
  const shown = await p.$$eval('#h0-usage .xh', (ls) => ls.filter((l) => l.style.display !== 'none').length);
  if (shown < 3) throw new Error(`hover line shown in ${shown} of 3 charts`);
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
for (const theme of ['dark', 'light'])
  await check('advanced', serverRoutes, '/servers/10000000/files?path=%2Fplugins%2FEssentials&view=advanced', theme, SIZES[0], async (p) => {
    await p.getByRole('button', { name: 'config.yml' }).click();
    const ed = p.getByRole('textbox', { name: 'config.yml' });
    await ed.waitFor();
    await ed.click({ position: { x: 200, y: 130 } });
    await p.keyboard.press('End');
    await p.keyboard.type(' ');
    await p.keyboard.press('Control+f');
    await p.getByRole('textbox', { name: 'Find' }).fill('teleport');
    await p.getByText('1 of 2').waitFor();
  });
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('backups', serverRoutes, '/servers/10000000/files?tab=backups', theme, size, (p) => p.getByText('Spawn rebuild done').waitFor());
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('players', serverRoutes, '/servers/10000000/players', theme, size, (p) => p.getByText('Operator · level 4').waitFor());
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('worlds', serverRoutes, '/servers/10000000/worlds', theme, size, (p) => p.getByText('-4172140003311204111').waitFor());
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('settings', serverRoutes, '/servers/10000000/settings', theme, size, (p) => p.getByRole('textbox', { name: 'Name' }).waitFor());
await check('settings-dirty', serverRoutes, '/servers/10000000/settings#java', 'dark', SIZES[0], async (p) => {
  await p.getByRole('radio', { name: '17' }).click();
  await p.getByText(/Unsaved changes/).waitFor();
});
for (const size of SIZES)
  await check('settings-software', serverRoutes, '/servers/10000000/settings#software', 'dark', size, async (p) => {
    const t = p.locator('.h0-setpane:not([hidden]) .strig').first();
    await t.waitFor();
    await p.waitForFunction(() => !document.querySelector('.h0-setpane:not([hidden]) .strig')?.disabled, null, { timeout: 15000 }).catch(() => {});
    await t.click();
    await p.getByRole('dialog', { name: 'Choose software' }).waitFor();
    await p.waitForTimeout(300);
  });
await check('navhover', serverRoutes, '/servers/10000000', 'dark', SIZES[0], async (p) => {
  await p.locator('.tnav .tn a').nth(1).hover();
  await p.waitForTimeout(200);
  await p.locator('.tnav .tn a').nth(2).hover();
  await p.waitForTimeout(400);
  const w = await p.$eval('.h0-glide', (e) => [getComputedStyle(e).opacity, e.style.width]);
  if (w[0] !== '1' || !parseFloat(w[1])) throw new Error(`glide not shown: ${w}`);
});
await check('railhover', serverRoutes, '/servers/10000000', 'dark', SIZES[0], async (p) => {
  await p.locator('.dk-rail .b').nth(1).hover();
  await p.waitForTimeout(400);
});
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('instances', instRoutes, '/servers/10000000/instances', theme, size, (p) => p.getByText('Modded test').first().waitFor());
await check('instwizard', instRoutes, '/servers/10000000/instances', 'dark', SIZES[0], async (p) => {
  await p.getByText('Modded test').first().waitFor();
  await p.getByRole('button', { name: 'New instance' }).first().click();
  await p.getByRole('dialog', { name: 'New instance' }).waitFor();
});
// Dialog shell final fixes (2026-11-25): measured values, printed as DLGFIX lines
const dlgfix = (tag, v) => console.log('DLGFIX', tag, JSON.stringify(v));
await check('dlgfix-wizard', instRoutes, '/servers/10000000/instances', 'dark', SIZES[1], async (p) => {
  await p.getByText('Modded test').first().waitFor();
  await p.getByRole('button', { name: 'New instance' }).first().click();
  const d = p.getByRole('dialog', { name: 'New instance' });
  await d.waitFor();
  await p.waitForTimeout(400);
  dlgfix('wizard-phone', await d.evaluate((el) => {
    const st = el.querySelector('.rdlg-ft-start');
    return { startDisplay: st && getComputedStyle(st).display, startText: st?.textContent, keys: [...el.querySelectorAll('.rdlg-ft-start .keys')].map((k) => getComputedStyle(k).display) };
  }));
});
await check('dlgfix-confirm', instRoutes, '/servers/10000000/instances', 'dark', SIZES[1], async (p) => {
  await p.getByText('Modded test').first().waitFor();
  await p.getByRole('button', { name: 'Switch to' }).first().click();
  const d = p.getByRole('dialog');
  await d.waitFor();
  await p.waitForTimeout(400);
  dlgfix('confirm-phone', await d.evaluate((el) => {
    const ft = el.querySelector('.rdlg-ft');
    const st = ft.querySelector('.rdlg-ft-start');
    return { footerStart: st ? { display: getComputedStyle(st).display, html: st.innerHTML.slice(0, 80), box: st.getBoundingClientRect().height } : null, flexItemsInFooter: [...ft.children].filter((c) => getComputedStyle(c).display !== 'none').length, footerGap: getComputedStyle(ft).gap };
  }));
});
for (const theme of ['dark', 'light'])
  await check('dlgfix-ctx', serverRoutes, '/servers/10000000/files?path=%2Fplugins%2FEssentials', theme, SIZES[0], async (p) => {
    await p.getByRole('button', { name: 'New folder' }).first().click();
    const d = p.getByRole('dialog');
    await d.waitFor();
    await p.waitForTimeout(400);
    dlgfix(`ctx-${theme}`, await d.evaluate((el) => { const c = getComputedStyle(el.querySelector('.h0d-ctx')); return { bg: c.backgroundColor, shadow: c.boxShadow, padding: c.padding, height: c.height }; }));
  });
await check('instswitch', instRoutes, '/servers/10000000/instances', 'dark', SIZES[0], async (p) => {
  await p.getByText('Modded test').first().waitFor();
  await p.getByRole('button', { name: 'Switch to' }).first().click();
  await p.getByRole('dialog').waitFor();
});
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('content', [[/^\/api\/client\/servers\/10000000\/files\/list$/, (req) => new URL(req.url()).searchParams.get('directory') === '/plugins/.disabled' ? { entries: { total: 1, per_page: 500, page: 1, data: [{ name: 'WorldEdit-7.3.6.jar', file: true, directory: false, size: 3_100_000 }] } } : files(req)], ...serverRoutes], '/servers/10000000/content', theme, size, (p) => p.getByText('Warp Master').first().waitFor());
// Discover shelves mount as they approach the viewport. Visit them through the real scrolling surface.
async function revealMarketplaceShelves(page) {
  await page.getByRole('heading', { name: 'Marketplace', exact: true }).waitFor();
  for (let i = 0; i < 16; i++) {
    if (await page.getByText('New this week', { exact: true }).first().count()) break;
    await page.evaluate(() => {
      const main = document.getElementById('main');
      if (main && main.scrollHeight > main.clientHeight) main.scrollBy(0, 550);
      else window.scrollBy(0, 550);
    });
    await page.waitForTimeout(180);
  }
  await page.getByText('New this week', { exact: true }).first().waitFor();
  await page.evaluate(() => { document.getElementById('main')?.scrollTo(0, 0); window.scrollTo(0, 0); });
}
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('market', [homeMarket.find(([r]) => String(r).includes('recommendations')), ...marketRoutes], '/market', theme, size, revealMarketplaceShelves);
const creatorRoutes = [
  [/^\/api\/client\/h0rizon\/market\/publishers\/[^/]+$/, { publisher: { uuid: 'u1', name: 'NovaDev', bio: 'We build small, fast presets for survival and skyblock servers.', verified: true, joined: '2024-03-02T00:00:00Z' }, presets: [
    { id: 'p1', slug: 'skyblock', name: 'Skyblock Classic', summary: 'One island, challenges and a shop, ready in one click.', downloads: 2100, updated_at: new Date().toISOString() },
    { id: 'p2', slug: 'smp', name: 'Friendly SMP', summary: 'Claims, homes and a spawn shop for a small group.', downloads: 980, updated_at: new Date().toISOString() },
    { id: 'p3', slug: 'mini', name: 'Minigames Hub', summary: 'Lobby with parkour, spleef and a leaderboard.', downloads: 450, updated_at: new Date().toISOString() },
  ].map((c, n) => ({ ...c, software: n === 1 ? 'purpur' : 'paper', version: '1.21.4', rating: { avg: [4.8, 4.4, 0][n] || null, count: [12, 5, 0][n] } })) }],
  // the creator page: follow state and reviews of their presets (`local` listings)
  [/^\/api\/client\/h0rizon\/market\/h0rizon\/authors\/[^/]+\/follow$/, { following: false, followers: 214 }],
  [/^\/api\/client\/h0rizon\/market\/local\/projects\/p1\/reviews/, { summary: { avg: 4.8, count: 2, dist: [0, 0, 0, 0, 2] }, reviews: [
    { id: 'cr1', user_name: 'alex', rating: 5, body: 'Set it up in two minutes and it just works. My players noticed straight away.', verified_install: true, created_at: new Date(Date.now() - 2 * 86_400_000).toISOString(), mine: false },
    { id: 'cr2', user_name: 'Kenji', rating: 4, body: 'The best thing I added this year. Docs are clear and the author answers on Discord.', verified_install: false, created_at: new Date(Date.now() - 11 * 86_400_000).toISOString(), mine: false }] }],
  [/^\/api\/client\/h0rizon\/market\/local\/projects\/p2\/reviews/, { summary: { avg: 4.4, count: 1, dist: [0, 0, 0, 1, 0] }, reviews: [
    { id: 'cr3', user_name: 'Ana', rating: 4, body: 'Claims work out of the box. I only changed the shop prices.', verified_install: true, created_at: new Date(Date.now() - 5 * 86_400_000).toISOString(), mine: false }] }],
  ...marketRoutes,
];
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('creator', creatorRoutes, '/market/creators/h0rizon/u1', theme, size, (p) => p.getByText('Minigames Hub').waitFor());
// Discover editor (D-046 phase 2): edit mode, then the New section dialog with a picked project and a note
const mRoutesEdit = [[/^\/api\/client\/h0rizon\/market\/home$/, { sections: [{ id: 'featured', title: 'Popular for Paper 1.21.4', items: mHits }, { id: 'trending', title: 'Trending', items: [...mHits].slice(1), moves: { since: '2026-11-23', places: { [mHits[1].project_id]: 3, [mHits[2].project_id]: -1 } } }, { id: 'new', title: 'New this week', items: [...mHits].reverse() }] }], ...marketRoutes];
for (const size of SIZES) {
  await check('marketedit', mRoutesEdit, '/market', 'dark', size, async (p) => {
    await p.getByRole('button', { name: /Edit Discover/ }).click();
    await p.getByRole('region', { name: 'Editing Discover' }).waitFor();
  });
  await check('marketsec', mRoutesEdit, '/market', 'dark', size, async (p) => {
    await p.getByRole('button', { name: /Edit Discover/ }).click();
    await p.getByRole('button', { name: 'Add a section here' }).last().click();
    const d = p.getByRole('dialog', { name: 'New section' });
    await d.getByLabel('Title', { exact: true }).fill('Top Plugins for Prison servers');
    await d.getByRole('button', { name: /^Add / }).first().click();
    await p.waitForTimeout(400);
  });
}
// Moderation (D-046 phase 3): reports, then held reviews, submissions with a scan, and the rules
const modQueue = {
  presets: [{ preset: { id: 'p9', slug: 'free-op', name: 'Free OP kit', summary: 'Everyone gets OP on join.', tags: [], kind: 'preset', software: 'paper', version: '', publisher: { uuid: 'u9', name: 'xX_dev', verified: false }, downloads: 0, rating: { avg: null, count: 0 }, health: null, verified_build: false, cover_url: null, updated_at: new Date().toISOString() }, version: '1.0.0', changelog: '', manifest: { schema: 'h0preset/1', name: 'Free OP kit', version: '1.0.0', game: 'minecraft-java', software: { id: 'paper', version: '1.21.4' }, components: [{ id: 'a', category: 'plugin', provider: 'modrinth', project: 'freeranks', version: 'v', required: true, title: 'FreeRanks Pro' }, { id: 'b', category: 'plugin', provider: 'modrinth', project: 'lp', version: 'v', required: true, title: 'LuckPerms' }] }, submitted_at: new Date(Date.now() - 3 * 36e5).toISOString() }],
  reports: [
    { id: 'r1', target_kind: 'review', target_ref: 'rv1', reason: 'spam', body: '', reporter_name: 'Noa', created_at: new Date(Date.now() - 12 * 6e4).toISOString(), review: { provider: 'modrinth', project_id: mHits[0].project_id, rating: 5, body: 'join play.cheapmc.net for FREE ranks!!! best server', user_name: 'xx_pvp', hidden: false } },
    { id: 'r2', target_kind: 'listing', target_ref: `modrinth/${mHits[1].project_id}`, reason: 'broken', body: 'Asks for a license key on every start since 9.7.7.', reporter_name: 'alex', created_at: new Date(Date.now() - 2 * 36e5).toISOString() },
    { id: 'r3', target_kind: 'publisher', target_ref: 'u9', reason: 'other', body: 'Uses the GeyserMC logo and says it is official.', reporter_name: 'Mia', created_at: new Date(Date.now() - 864e5).toISOString() },
  ],
};
const modState = {
  held: [
    { id: 'h1', provider: 'modrinth', project_id: mHits[0].project_id, user_name: 'Kenji', rating: 1, body: 'Use my fork instead, link in bio: github.com/kenji/perms', reason: 'Contains a link', verified_install: false, held_at: new Date(Date.now() - 20 * 6e4).toISOString() },
    { id: 'h2', provider: 'modrinth', project_id: mHits[1].project_id, user_name: 'Ana', rating: 2, body: 'This update is trash, it wiped every home on my server.', reason: 'Word filter: “trash”', verified_install: true, held_at: new Date(Date.now() - 36e5).toISOString() },
  ],
  bans: [{ user_uuid: 'u7', user_name: 'spambot42', reason: 'Spam or advertising', created_at: new Date(Date.now() - 3 * 864e5).toISOString() }],
  blocked: [{ provider: 'modrinth', project_id: 'freeranks', title: 'FreeRanks Pro', reason: 'Backdoor: gives OP to its author', by: 'steve', created_at: new Date(Date.now() - 864e5).toISOString() }],
  rules: { hold_links: true, word_filter: true, words: ['trash', 'free op'], installed_only: false, import_spigot: true },
};
const modRoutes = [
  [/^\/api\/admin\/h0rizon\/market\/queue$/, modQueue],
  [/^\/api\/admin\/h0rizon\/market\/moderation$/, modState],
  [/^\/api\/admin\/h0rizon\/market\/audit$/, { entries: [
    { id: 3, at: new Date(Date.now() - 864e5).toISOString(), who: 'steve', action: 'block', detail: { title: 'FreeRanks Pro', reason: 'Backdoor: gives OP to its author' } },
    { id: 2, at: new Date(Date.now() - 3 * 864e5).toISOString(), who: 'Mia', action: 'approve', detail: { slug: 'minigame-lobby' } },
    { id: 1, at: new Date(Date.now() - 7 * 864e5).toISOString(), who: 'steve', action: 'publish', detail: { shelves: 8, custom: ['Top plugins for Prison servers'] } },
  ] }],
  [/^\/api\/client\/h0rizon\/market\/flags\/check$/, { flags: [{ provider: 'modrinth', project_id: 'freeranks', level: 'malicious', note: 'Backdoor' }] }],
  ...marketRoutes,
];
for (const theme of ['dark', 'light', 'charcoal'])
  for (const size of SIZES)
    await check('marketmod', modRoutes, '/market/moderation', theme, size, (p) => p.getByText(/join play\.cheapmc/).waitFor());
await check('marketmod-held', modRoutes, '/market/moderation', 'dark', SIZES[0], async (p) => {
  await p.getByRole('tab', { name: /Held reviews/ }).click();
  await p.getByText(/Use my fork/).waitFor();
});
await check('marketmod-subs', modRoutes, '/market/moderation', 'dark', SIZES[0], async (p) => {
  await p.getByRole('tab', { name: /Submissions/ }).click();
  await p.getByText(/^Flagged/).waitFor();
});
await check('marketmod-blocked', modRoutes, '/market/moderation', 'light', SIZES[0], async (p) => {
  await p.getByRole('tab', { name: /Blocked/ }).click();
  await p.getByText('spambot42').waitFor();
});
await check('marketmod-audit', modRoutes, '/market/moderation', 'dark', SIZES[0], async (p) => {
  await p.getByRole('tab', { name: 'Audit log' }).click();
  await p.getByText(/Blocked FreeRanks Pro/).waitFor();
});
await check('marketmod-rules', modRoutes, '/market/moderation', 'dark', SIZES[0], async (p) => {
  await p.getByRole('tab', { name: 'Rules' }).click();
  await p.getByText('Reviews from source sites').waitFor();
});
await check('marketmod-ask', modRoutes, '/market/moderation', 'dark', SIZES[0], async (p) => {
  await p.getByRole('button', { name: 'Remove and stop xx_pvp reviewing' }).click();
  await p.getByRole('dialog').getByRole('radio', { name: 'Spam or advertising' }).click();
});
// item page with the admin panel (moderation state) and the version picker
const itemRoutes = [[/^\/api\/admin\/h0rizon\/market\/moderation$/, modState], ...marketRoutes];
await check('marketitem', itemRoutes, '/market/modrinth/warpmaster?category=plugin', 'dark', SIZES[0], (p) => p.getByText('Restart the server after installing.').waitFor());
await check('marketitem-versions', marketRoutes, '/market/modrinth/warpmaster?category=plugin', 'dark', SIZES[0], async (p) => {
  await p.getByRole('tab', { name: /Changelog/ }).click();
  await p.locator('.mf-tl').getByText('2.4.1').first().waitFor();
});
await check('marketitem-deps', marketRoutes, '/market/modrinth/warpmaster?category=plugin', 'dark', SIZES[0], async (p) => {
  await p.getByRole('tab', { name: /Dependencies/ }).click();
  await p.getByText('Required', { exact: true }).waitFor();
});
// no server picked: every card and row shows the long "Pick a server to check" chip (owner's 1920 photos, 2026-11-30)
const noTarget = [[/^\/api\/client\/servers(\?.*)?$/, { servers: { total: 0, per_page: 100, page: 1, data: [] } }], ...marketRoutes];
await check('marketnt', noTarget, '/market', 'dark', SIZES[0], revealMarketplaceShelves);
await check('marketbrowsent', noTarget, '/market?category=plugin', 'dark', SIZES[0], (p) => p.getByRole('checkbox', { name: 'SpigotMC' }).waitFor());
await check('marketbrowse', marketRoutes, '/market?category=plugin', 'dark', SIZES[0], (p) => p.getByRole('checkbox', { name: 'SpigotMC' }).waitFor());
// Browse console states (fused.html browse): expanded row + bulk bar, compare drawer, Add filter, cards, light theme
await check('marketbrowse-sel', marketRoutes, '/market?category=plugin', 'dark', SIZES[0], async (p) => {
  await p.getByRole('button', { name: 'Details for Chunky' }).click();
  await p.getByRole('checkbox', { name: 'Select Warp Master' }).check();
  await p.getByRole('checkbox', { name: 'Select Chunky' }).check();
  await p.getByRole('region', { name: 'Selection' }).getByText('selected').waitFor();
  await p.waitForTimeout(400);
});
await check('marketbrowse-cmp', marketRoutes, '/market?category=plugin', 'dark', SIZES[0], async (p) => {
  await p.getByRole('checkbox', { name: 'Select Warp Master' }).check();
  await p.getByRole('checkbox', { name: 'Select LuckPerms' }).check();
  await p.getByRole('region', { name: 'Selection' }).getByRole('button', { name: 'Compare' }).click();
  await p.getByRole('heading', { name: 'Compare 2' }).waitFor();
  await p.waitForTimeout(500);
});
await check('marketbrowse-filter', marketRoutes, '/market?category=plugin', 'dark', SIZES[0], async (p) => {
  await p.getByRole('button', { name: 'Add filter' }).click();
  await p.getByRole('textbox', { name: 'Value' }).fill('1000000');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByRole('button', { name: 'Add filter' }).click();
  await p.getByRole('textbox', { name: 'Value' }).waitFor();
});
await check('marketbrowse-cards', marketRoutes, '/market?category=plugin', 'light', SIZES[0], async (p) => {
  await p.getByRole('button', { name: 'Cards' }).click();
  await p.locator('.mf-sc').first().waitFor();
});
// Presets browse, the jar deck (hover a "Runs on" stack) and My library (D-046 phase 4)
await check('marketpresets', marketRoutes, '/market?category=preset', 'dark', SIZES[0], (p) => p.getByText('Cozy Survival').first().waitFor());
await check('marketjars', marketRoutes, '/market?category=plugin', 'dark', SIZES[0], async (p) => {
  await p.locator('[aria-label^="Runs on"]').first().hover();
  await p.locator('.mf-jpop').waitFor();
  await p.waitForTimeout(400);
});
const libItem = (o) => ({ category: 'plugin', provider: 'modrinth', version_id: 'v', path: 'plugins/x.jar', update: false, flag: null, server: '10000000-0000-0000-0000-000000000000', server_name: 'survival-smp', instance: null, icon_url: null, ...o });
const libRoutes = [
  [/^\/api\/client\/h0rizon\/market\/library$/, { items: [
    libItem({ project_id: 'luckperms', title: 'LuckPerms', version_number: '5.4.141', latest_version_number: '5.4.145', update: true }),
    libItem({ project_id: 'luckperms', title: 'LuckPerms', version_number: '5.4.141', server: '20000000-0000-0000-0000-000000000000', server_name: 'creative-plots' }),
    libItem({ project_id: 'warpmaster', title: 'Warp Master', version_number: '2.4.1' }),
    libItem({ project_id: 'chunky', title: 'Chunky', version_number: '1.4.16', instance: 'skyblock' }),
    libItem({ project_id: 'freeranks', title: 'FreeRanks Pro', version_number: '0.9.2', flag: { level: 'warn', note: 'Adds a remote-code loader' } }),
    libItem({ project_id: 'better-biomes', title: 'Better Biomes', category: 'datapack', version_number: '3.1.0', server: '20000000-0000-0000-0000-000000000000', server_name: 'creative-plots' }),
  ] }],
  [/^\/api\/client\/h0rizon\/market\/library\/history/, { events: [
    { id: 3, at: new Date(Date.now() - 2 * 36e5).toISOString(), server_uuid: '10000000-0000-0000-0000-000000000000', action: 'install', subject: { kind: 'install', items: [{ title: 'Chunky' }] }, outcome: 'ok' },
    { id: 2, at: new Date(Date.now() - 26 * 36e5).toISOString(), server_uuid: '10000000-0000-0000-0000-000000000000', action: 'update', subject: { kind: 'update', items: [{ title: 'Warp Master' }] }, outcome: 'ok' },
    { id: 1, at: new Date(Date.now() - 5 * 864e5).toISOString(), server_uuid: '20000000-0000-0000-0000-000000000000', action: 'preset', subject: { kind: 'preset', items: [{ title: 'Cozy Survival' }] }, outcome: 'ok' },
  ] }],
  ...marketRoutes,
];
await check('marketlib', libRoutes, '/market/library', 'dark', SIZES[0], (p) => p.getByText('FreeRanks Pro').first().waitFor());
// Social (D-046): the Collections and Watching tabs, a collection, the item page's Save popover
for (const size of SIZES) {
  await check('marketcoll', marketRoutes, '/market/collections', 'dark', size, (p) => p.getByRole('heading', { name: 'Staff picks' }).waitFor());
  await check('marketwatch', marketRoutes, '/market/watching', 'dark', size, (p) => p.getByText('5.4.141', { exact: false }).waitFor());
}
await check('marketcollpage', marketRoutes, '/market/collections/c3', 'dark', SIZES[0], (p) => p.getByText('“Set warps before the opening.”').waitFor());
await check('marketcoll-light', marketRoutes, '/market/collections', 'light', SIZES[0], (p) => p.getByRole('heading', { name: 'Staff picks' }).waitFor());
await check('marketitem-save', marketRoutes, '/market/modrinth/warpmaster?category=plugin', 'dark', SIZES[0], async (p) => {
  await p.getByRole('complementary', { name: 'Install' }).getByRole('button', { name: 'Save' }).click();
  await p.getByRole('button', { name: /Survival basics/ }).waitFor();
});
await check('marketinstall', marketRoutes, '/market/modrinth/warpmaster?category=plugin', 'dark', SIZES[0], async (p) => {
  await p.getByText('Restart the server after installing.').waitFor();
  await p.getByRole('button', { name: 'Install 2.4.1', exact: true }).click();
  await p.getByText('Needs 1 dependency').waitFor();
});
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('schedules', serverRoutes, '/servers/10000000/schedules', theme, size, (p) => p.getByText('Restart with warning').first().waitFor());
await check('schedEditor', serverRoutes, '/servers/10000000/schedules', 'dark', SIZES[0], async (p) => {
  await p.getByRole('button', { name: 'Edit Automatic backups' }).waitFor();
  await p.getByRole('button', { name: 'Edit Automatic backups' }).click();
  await p.getByRole('dialog', { name: 'Edit Automatic backups' }).waitFor();
});
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('activity', serverRoutes, '/servers/10000000/activity', theme, size, (p) => p.getByText('Power: start').first().waitFor());
// Account (/me) and account activity (/activity)
const acctRoutes = [
  [/^\/api\/client\/account$/, { user: { ...user, totp_enabled: true, totp_last_used: new Date(Date.now() - 86_400_000).toISOString(), email_two_factor_enabled: false, two_factor_methods: ['totp', 'security_key'], has_password: true, avatar: null, name_last: 'Miller', created: '2025-03-02T00:00:00Z', role: { name: 'Administrator' } } }],
  [/^\/api\/client\/account\/sessions$/, { sessions: { total: 3, per_page: 100, page: 1, data: [
    { uuid: 's1', ip: '203.0.113.7', user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0 Safari/537.36', is_using: true, last_used: new Date().toISOString(), created: '2026-11-01T00:00:00Z' },
    { uuid: 's2', ip: '198.51.100.4', user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', is_using: false, last_used: new Date(Date.now() - 7_200_000).toISOString(), created: '2026-11-01T00:00:00Z' },
    { uuid: 's3', ip: '192.0.2.9', user_agent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Firefox/131.0', is_using: false, last_used: new Date(Date.now() - 400_000_000).toISOString(), created: '2026-10-01T00:00:00Z' }] } }],
  [/^\/api\/client\/account\/ssh-keys$/, { ssh_keys: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'k1', name: 'Work laptop', fingerprint: 'SHA256:3fV9q0WcR1x8kTzv2u5LmQpa7bE', created: '2026-09-12T00:00:00Z' }] } }],
  [/^\/api\/client\/account\/api-keys$/, { api_keys: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'a1', name: 'Discord bot', key_start: 'h0_k8Fz', allowed_ips: ['203.0.113.0/24'], enabled: true, user_permissions: [], admin_permissions: [], server_permissions: ['control.read-console', 'files.read'], last_used: new Date(Date.now() - 600_000).toISOString(), created: '2026-08-01T00:00:00Z' },
    { uuid: 'a2', name: 'Old backup script', key_start: 'h0_Q2mx', allowed_ips: [], enabled: false, user_permissions: [], admin_permissions: [], server_permissions: ['backups.create', 'backups.read'], last_used: null, created: '2026-02-01T00:00:00Z' }] } }],
  [/^\/api\/client\/account\/security-keys$/, { security_keys: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'p1', name: 'MacBook Touch ID', credential_id: 'x', last_used: new Date(Date.now() - 172_800_000).toISOString(), created: '2026-06-01T00:00:00Z' }] } }],
  [/^\/api\/client\/account\/oauth-links$/, { oauth_links: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'o1', oauth_provider: { uuid: 'pg', name: 'GitHub', link_viewable: true, user_manageable: true }, identifier: 'steve-builds', last_used: null, created: '2026-05-01T00:00:00Z' }] } }],
  [/^\/api\/client\/account\/oauth-links\/providers$/, { oauth_providers: [{ uuid: 'pg', name: 'GitHub', link_viewable: true, user_manageable: true }, { uuid: 'pd', name: 'Discord', link_viewable: true, user_manageable: true }] }],
  [/^\/api\/client\/account\/two-factor$/, { otp_url: 'otpauth://totp/H0rizon:steve?secret=JBSWY3DPEHPK3PXP&issuer=H0rizon', secret: 'JBSWY3DPEHPK3PXP' }],
  [/^\/api\/client\/account\/activity$/, { activities: { total: 5, per_page: 25, page: 1, data: [
    { event: 'user:auth.login', data: {}, is_api: false, ip: '203.0.113.7', created: new Date(Date.now() - 1_800_000).toISOString() },
    { event: 'user:api-key.create', data: { name: 'Discord bot' }, is_api: false, ip: '203.0.113.7', created: new Date(Date.now() - 9_000_000).toISOString() },
    { event: 'user:ssh-key.create', data: { name: 'Work laptop' }, is_api: false, ip: '203.0.113.7', created: new Date(Date.now() - 90_000_000).toISOString() },
    { event: 'user:two-factor.enable', data: {}, is_api: false, ip: '198.51.100.4', created: new Date(Date.now() - 190_000_000).toISOString() },
    { event: 'user:email.update', data: { email: 's@example.com' }, is_api: true, ip: '192.0.2.9', created: new Date(Date.now() - 400_000_000).toISOString() }] } }],
  ...serverRoutes,
];
for (const theme of ['dark', 'light'])
  for (const size of SIZES) {
    await check('account', acctRoutes, '/me', theme, size, (p) => p.getByText('Work laptop').first().waitFor());
    await check('acctactivity', acctRoutes, '/activity', theme, size, (p) => p.getByText('API key created').first().waitFor());
  }
await check('accttotp', acctRoutes, '/me', 'dark', SIZES[0], async (p) => {
  await p.getByText('Work laptop').first().waitFor();
  await p.getByRole('button', { name: 'Set up' }).first().waitFor().catch(() => {});
  await p.getByRole('button', { name: 'Create key' }).click();
  await p.getByRole('dialog', { name: 'Create an API key' }).waitFor();
});
// Settings › Users › Change access › Custom: the PermissionMatrix
const permRoutes = [
  [/^\/api\/client\/permissions$/, { user_permissions: {}, admin_permissions: {}, server_permissions: {
    control: { description: '', permissions: { 'read-console': 'See the console and its history', console: 'Send console commands', start: 'Start the server', stop: 'Stop the server', restart: 'Restart the server' } },
    files: { description: '', permissions: { read: 'List files and folders', 'read-content': 'Open and download files', create: 'Upload and create files', update: 'Edit and rename files', delete: 'Delete files' } },
    backups: { description: '', permissions: { read: 'See backups', create: 'Make backups', restore: 'Restore backups', delete: 'Delete backups' } },
    schedules: { description: '', permissions: { read: 'See schedules', create: 'Create schedules', update: 'Edit schedules', delete: 'Delete schedules' } } } }],
  ...serverRoutes,
];
await check('permmatrix', permRoutes, '/servers/10000000/settings#users', 'dark', SIZES[0], async (p) => {
  await p.getByRole('button', { name: 'Actions for Mia' }).click();
  await p.getByRole('menuitem', { name: 'Change access…' }).click();
  const d = p.getByRole('dialog', { name: 'Access for Mia' });
  await d.getByRole('radio', { name: 'Custom' }).click();
  await d.getByRole('button', { name: 'Expand all' }).click();
  await d.getByText('files.delete').waitFor();
});
// Admin area (/manage): overview, servers, a server, users
const loc1 = { uuid: 'l1', name: 'Frankfurt', backup_configuration: null, created: '2026-01-01T00:00:00Z' };
const aNode = (n, name, extra = {}) => ({ uuid: `n${n}`, name, location: { ...loc1, ...(n === 3 ? { uuid: 'loc-hel' } : {}), name: n === 3 ? 'Helsinki' : 'Frankfurt' }, backup_configuration: n === 3 ? null : { uuid: 'b', name: 'Daily S3' }, deployment_enabled: true, maintenance_enabled: false, url: `https://node${n}.example.com`, sftp_port: 2022, memory: 65536, disk: 1048576, created: '2026-01-01T00:00:00Z', ...extra });
const aOwner = (u) => ({ uuid: `u-${u}`, username: u, email: `${u}@example.com`, admin: u === 'steve', totp_enabled: u === 'steve', role: null, created: '2026-01-02T00:00:00Z' });
const aSrv = (i, name, node, owner, egg, extra = {}) => ({ uuid: `${i}a000000-0000-0000-0000-00000000000${i}`, uuid_short: `${i}a000000`, name, node: aNode(node, `node${node}`), owner: aOwner(owner), egg: { uuid: 'e', name: egg }, nest: { uuid: 'ns', name: 'Minecraft' }, allocation: { ip: `10.0.${node}.4`, ip_alias: null, port: 25565 + i }, status: null, is_suspended: false, is_transferring: false, limits: { cpu: 200, memory: 6144, swap: 0, disk: 40960, memory_overhead: 0 }, feature_limits: { allocations: 2, databases: 2, backups: 5, schedules: 10 }, startup: 'java -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}}', image: 'ghcr.io/pterodactyl/yolks:java_21', created: '2026-03-03T00:00:00Z', external_id: null, backup_configuration: null, timezone: null, ...extra });
const aServers = [
  aSrv(1, 'survival-smp', 1, 'steve', 'H0rizon multi-instance'),
  aSrv(2, 'skyblock', 1, 'alex', 'Purpur'),
  aSrv(3, 'lobby-2', 2, 'steve', 'Paper', { status: 'install_failed' }),
  aSrv(4, 'griefer-mc', 2, 'xx_pvp', 'Vanilla', { is_suspended: true }),
  aSrv(5, 'modded-fabric', 3, 'alex', 'Fabric', { is_transferring: true }),
  aSrv(6, 'creative', 1, 'mia', 'Paper'),
];
const admRes = (state, mem) => ({ state, memory_bytes: mem, memory_limit_bytes: 6442450944, disk_bytes: 18e9, cpu_absolute: 34, cpu_limit_absolute: 200, uptime: 187_000_000, network: { rx_bytes: 4e9, tx_bytes: 9e9 } });
const nstats = (mu, du) => ({ stats: { cpu: { used: 34, threads: 8, model: 'x' }, memory: { used: mu, used_process: 0, total: 68719476736 }, disk: { used: du, total: 1099511627776, read: 0, reading_rate: 0, written: 0, writing_rate: 0 }, network: {} } });
const mqCard = (id, name, version, pub = 'steve', extra = {}) => ({ id, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, summary: 'One island, a tree and a chest. Challenges and a shop included.', tags: [], kind: 'preset', software: 'paper', version, publisher: { uuid: `p-${pub}`, name: pub, verified: pub === 'NovaDev' }, downloads: 12400, rating: { avg: 4.8, count: 210 }, health: null, verified_build: false, cover_url: null, updated_at: '', ...extra });
const mqManifest = (comps, world = false) => ({ schema: 'h0preset/1', name: 'x', version: '1', game: 'minecraft', software: { id: 'paper', version: '1.21.4' }, components: comps.map((c) => { const [t, v] = c.split('@'); return { id: t, category: 'plugin', provider: 'modrinth', project: t.toLowerCase(), version: v, required: true, title: t }; }), world: world ? { provider: 'local', project: 'w', version: '1', mode: 'new-only' } : null });
const mqAgo = (h) => new Date(Date.now() - h * 3_600_000).toISOString();
const mqItems = [
  { preset: mqCard('q1', 'Skyblock Classic', '1.1.4'), version: '1.2.0', changelog: 'Fixes the shop crash on 1.21.4.', manifest: mqManifest(['EssentialsX@2.21', 'Vault@1.7', 'Shops@2.1.0']), submitted_at: mqAgo(2) },
  { preset: mqCard('q2', 'Warp Master', '', 'NovaDev'), version: '2.4.1', changelog: '', manifest: mqManifest(['Warps@2.4.1']), submitted_at: mqAgo(5) },
  { preset: mqCard('q3', 'Cozy Farms Pack', '', 'lena_mc', { kind: 'bundle' }), version: '1.0.0', changelog: '', manifest: mqManifest(['Farms@1.0', 'Seasons@3.2'], true), submitted_at: mqAgo(9) },
  { preset: mqCard('q4', 'PvP Arena Kit', '', 'arenaguy'), version: '3.0.0', changelog: '', manifest: mqManifest(['Arena@3.0', 'Kits@1.1']), submitted_at: mqAgo(26) },
  { preset: mqCard('q5', 'Shop GUI+', '', 'brainsynder'), version: '5.2.0', changelog: '', manifest: mqManifest(['ShopGUI@5.2.0']), submitted_at: mqAgo(30) },
];
const mqReports = [
  { id: 'r1', target_kind: 'preset', target_ref: 'q1', reason: 'broken', body: 'Shop plugin crashes on 1.21.4.', reporter_name: 'mia', created_at: mqAgo(40) },
  { id: 'r2', target_kind: 'review', target_ref: 'rv9', reason: 'spam', body: 'Cheap coins at …', reporter_name: 'alex', created_at: mqAgo(3) },
];
const adminRoutes = [
  [/^\/api\/client\/account$/, { user: { ...user, admin: true, role: null } }],
  [/^\/api\/admin\/stats\/general$/, { stats: { users: 248, servers: 6, locations: 2, nodes: 3, nest_eggs: 34, database_hosts: 1, backup_configurations: 2, roles: 3 } }],
  [/^\/api\/admin\/stats\/backups$/, { all_time: { total: 900, successful: 880, failed: 20 }, today: { total: 30, successful: 29, failed: 1 }, week: { total: 210, successful: 206, failed: 4 }, month: { total: 418, successful: 412, failed: 6 } }],
  [/^\/api\/admin\/servers$/, { servers: { total: aServers.length, per_page: 100, page: 1, data: aServers } }],
  [/^\/api\/admin\/servers\/1a000000/, { server: aServers[0] }],
  [/^\/api\/admin\/nodes$/, { nodes: { total: 3, per_page: 100, page: 1, data: [aNode(1, 'node1'), aNode(2, 'node2'), aNode(3, 'node3')] } }],
  [/^\/api\/admin\/nodes\/n1\/system\/stats$/, nstats(48e9, 520e9)],
  [/^\/api\/admin\/nodes\/n2\/system\/stats$/, nstats(60e9, 400e9)],
  [/^\/api\/admin\/nodes\/n3\/system\/stats$/, { status: 502, body: { errors: ['unreachable'] } }],
  [/^\/api\/admin\/nodes\/n1\/servers\/resources$/, { resources: { [aServers[0].uuid]: admRes("running", 4.4e9), [aServers[1].uuid]: admRes("running", 3.1e9), [aServers[5].uuid]: admRes("offline", 0) } }],
  [/^\/api\/admin\/nodes\/n2\/servers\/resources$/, { resources: {} }],
  [/^\/api\/admin\/nodes\/n3\/servers\/power$/, { status: 502, body: { errors: ['node3 isn’t answering'] } }],
  [/^\/api\/admin\/nodes\/n\d\/servers\/power$/, {}],
  [/^\/api\/admin\/nodes\/n\d\/system\/overview$/, { version: '1.11.2', architecture: 'x86_64', kernel_version: '6.8', container_type: 'official', local_time: '', cpu: { name: 'AMD EPYC 7763', brand: '', vendor_id: '', frequency_mhz: 2450, cpu_count: 8 }, memory: {}, servers: {} }],
  [/^\/api\/admin\/nodes\/n\d\/servers$/, { servers: { total: 3, per_page: 100, page: 1, data: [aServers[0], aServers[1], aServers[5]] } }],
  [/^\/api\/admin\/nodes\/n\d\/allocations$/, { allocations: { total: 5, per_page: 100, page: 1, data: [25566, 25567, 25571, 25572, 25573].map((port, i) => ({ uuid: `al${port}`, ip: '10.0.1.4', ip_alias: i < 3 ? 'play.example.com' : null, port, server: i === 0 ? aServers[0] : i === 1 ? aServers[1] : i === 2 ? aServers[5] : null, created: '' })) } }],
  [/^\/api\/admin\/extensions$/, { extensions: [{ package_name: 'com.ofekassiag.h0rizon', description: 'Marketplace, instances, self-serve and player history', authors: ['ofekassiag'], version: '0.9.4', metadata_toml: { package_name: 'com.ofekassiag.h0rizon', name: 'H0rizon', panel_version: '1.2.9' } }], disabled: [], pending_disabled: [], failed: {}, management_disabled: false }],
  [/^\/api\/admin\/system\/overview$/, { version: '1.2.9' }],
  [/^\/api\/admin\/system\/updates$/, { update_information: { panel_version: '1.2.9', latest_panel_version: '1.2.9', latest_wings_version: '1.11.3', latest_db_agent_version: '1', extensions: {} } }],
  [/^\/api\/admin\/system\/updates\/nodes$/, { outdated_nodes: { total: 1, per_page: 100, page: 1, data: [{ node: aNode(3, 'node3'), current_version: '1.11.2', latest_version: '1.11.3', update_available: true, upgradable: true, source: 'x' }] }, failed_nodes: 0 }],
  [/^\/api\/admin\/settings$/, { settings: { storage_driver: { type: 's3', public_url: 'https://cdn.example.com', access_key: 'AKIAEXAMPLE', secret_key: 'hidden', bucket: 'h0-assets', region: 'eu-central-1', endpoint: 'https://fsn1.your-objectstorage.com', path_style: false },
    mail_mode: { type: 'smtp', host: 'smtp.postmarkapp.com', port: 587, tls_mode: 'start_tls', username: 'pm-token', password: 'x-secret', from_address: 'no-reply@ofekassiag.com', from_name: 'H0rizon', skip_cert_validation: false },
    captcha_provider: { type: 'none' },
    ratelimits: { auth_login: { hits: 5, window_seconds: 60 }, auth_login_checkpoint: { hits: 10, window_seconds: 300 }, auth_register: { hits: 3, window_seconds: 3600 }, auth_password_forgot: { hits: 2, window_seconds: 600 }, client: { hits: 600, window_seconds: 60 }, client_servers_backups_create: { hits: 2, window_seconds: 300 }, client_servers_files_pull: { hits: 5, window_seconds: 60 } },
    server: { allow_viewing_installation_logs: true, allow_acknowledging_installation_failure: true, allow_viewing_transfer_progress: false, allow_overwriting_custom_docker_image: false, max_subuser_count: 10, max_schedule_step_count: 20, max_firewall_rule_count: 50, max_backup_group_count: 5, max_file_manager_view_size: 10485760, max_file_manager_search_results: 200 },
    app: { name: 'H0rizon', url: 'https://panel.ofekassiag.com', language: 'en', registration_enabled: true, email_verification_required: true, password_login_enabled: true, two_factor_requirement: 'admins', email_two_factor_enabled: true, session_duration_seconds: 2592000 },
  } }],
  [/^\/api\/admin\/nests$/, { nests: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'ns', name: 'Minecraft' }] } }],
  [/^\/api\/admin\/nests\/ns\/eggs\/e2$/, { egg: { uuid: 'e2', name: 'H0rizon multi-instance', startup_commands: { Default: 'java -Xms128M -jar server.jar' }, docker_images: { 'Java 21': 'ghcr.io/pterodactyl/yolks:java_21' } } }],
  [/^\/api\/admin\/nests\/ns\/eggs\/e2\/variables$/, { variables: [{ env_variable: 'VERSION', name: 'Version', default_value: 'latest', is_secret: false }] }],
  [/^\/api\/admin\/nodes\/n\d\/allocations\/available$/, { allocations: { total: 3, per_page: 100, page: 1, data: [25567, 25568, 25569].map((port) => ({ uuid: `al${port}`, ip: '10.0.1.4', ip_alias: null, port, created: '' })) } }],
  [/^\/api\/admin\/nests\/ns\/eggs$/, { eggs: { total: 3, per_page: 100, page: 1, data: [{ uuid: 'e1', name: 'Paper' }, { uuid: 'e2', name: 'H0rizon multi-instance' }, { uuid: 'e3', name: 'Fabric' }] } }],
  [/^\/api\/admin\/h0rizon\/market\/queue$/, { presets: mqItems, reports: mqReports }],
  [/^\/api\/client\/h0rizon\/market\/presets\/skyblock-classic$/, { preset: { ...mqCard('q1', 'Skyblock Classic', '1.1.4'), current_version: '1.1.4', status: 'published', gallery: [], manifest: mqManifest(['EssentialsX@2.20', 'WorldEdit@7.3', 'Vault@1.7']) } }],
  [/^\/api\/client\/h0rizon\/market\/presets\//, { status: 404, body: { errors: ['not found'] } }],
  [/^\/api\/client\/h0rizon\/market\/publishers\//, { publisher: { uuid: 'p-steve', name: 'steve', verified: false, joined: '2025-03-02T00:00:00Z' }, presets: [{}, {}, {}] }],
  [/^\/api\/admin\/activity$/, { activities: { total: 3, per_page: 5, page: 1, data: [
    { event: 'server:suspend', user: { uuid: 'u-steve', username: 'steve' }, is_api: false, ip: '10.0.0.4', data: { name: 'griefer-mc' }, created: new Date(Date.now() - 240_000).toISOString() },
    { event: 'user:create', user: { uuid: 'u-alex', username: 'alex' }, is_api: false, impersonator: { username: 'steve' }, data: { username: 'noa' }, created: new Date(Date.now() - 3_600_000).toISOString() },
    { event: 'egg-repository:sync', user: null, is_api: true, data: {}, created: new Date(Date.now() - 30_000_000).toISOString() }] } }],
  [/^\/api\/admin\/users$/, { users: { total: 4, per_page: 100, page: 1, data: ['steve', 'alex', 'mia', 'xx_pvp'].map((u) => ({ ...aOwner(u), name_first: u === 'steve' ? 'Steve' : null, email_verified: true, suspended: u === 'xx_pvp', two_factor_methods: u === 'steve' ? ['totp'] : [], language: 'en', has_password: true })) } }],
  [/^\/api\/client\/servers\/[^/]+\/resources\/history$/, { history: { points: [] } }],
  ...serverRoutes,
];
for (const theme of ['dark', 'light'])
  for (const size of SIZES)
    await check('admin', adminRoutes, '/manage', theme, size, (p) => p.getByText('Node health').first().waitFor());
await check('adminservers', adminRoutes, '/manage/servers', 'dark', SIZES[0], (p) => p.getByText('griefer-mc').first().waitFor());
// the Inset shell (owner, 2026-11-27): icons only (Ctrl B) on desktop, the sidebar as a sheet on phones
await check('adminmini', adminRoutes, '/manage/servers', 'dark', SIZES[0], async (p) => {
  await p.getByText('griefer-mc').first().waitFor();
  await p.getByRole('button', { name: 'Toggle sidebar' }).click();
  await p.waitForTimeout(400);
});
await check('adminsheet', adminRoutes, '/manage/servers', 'dark', SIZES[1], async (p) => {
  await p.getByText('griefer-mc').first().waitFor();
  await p.getByRole('button', { name: 'Toggle sidebar' }).click();
  await p.getByRole('dialog', { name: 'Admin' }).waitFor();
  await p.waitForTimeout(500);
});
await check('adminserver', adminRoutes, `/manage/servers/${aServers[0].uuid}`, 'dark', SIZES[0], (p) => p.getByText('Danger zone').first().waitFor());
await check('adminusers', adminRoutes, '/manage/users', 'dark', SIZES[0], (p) => p.getByText('xx_pvp').first().waitFor());
for (const size of SIZES)
  await check('adminsettings', adminRoutes, '/manage/settings/email', 'dark', size, (p) => p.getByText('Host and port').first().waitFor());
await check('adminsettings-servers', adminRoutes, '/manage/settings/servers', 'dark', SIZES[0], (p) => p.getByText('What owners may do').waitFor());
await check('adminsettings-rates', adminRoutes, '/manage/settings/ratelimits', 'dark', SIZES[0], (p) => p.getByText('Using the panel').waitFor());
for (const size of SIZES) await check('adminsettings-storage', adminRoutes, '/manage/settings/storage', 'dark', size, (p) => p.getByText('Path-style addresses').waitFor());
await check('adminsettings-acct', adminRoutes, '/manage/settings/accounts', 'light', SIZES[0], (p) => p.getByText('Two-step sign-in').first().waitFor());
for (const size of SIZES)
  await check('adminmod', adminRoutes, '/manage/market', 'dark', size, (p) => p.getByText('Cozy Farms Pack').first().waitFor());
await check('adminmod-review', adminRoutes, '/manage/market', 'dark', SIZES[0], async (p) => {
  await p.getByRole('button', { name: 'Start reviewing' }).click();
  await p.getByText('Shops 2.1.0').waitFor();
});
for (const size of SIZES)
  await check('admincreate', adminRoutes, '/manage/servers', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'Create server' }).click();
    const d = p.getByRole('dialog');
    await d.getByLabel('Name').fill('survival');
    await d.getByRole('radio', { name: /H0rizon multi-instance/ }).click();
    await d.getByRole('button', { name: 'Continue' }).click();
    await d.getByRole('radio', { name: /steve/ }).click();
    await d.getByRole('button', { name: 'Continue' }).click();
    await d.getByRole('radio', { name: /node1/ }).click();
    await d.getByText('Primary allocation').waitFor();
  });
// the 7-step Create server wizard, every step after the first (design-system previews, D-047, D-048)
for (const n of [2, 3, 4, 5, 6, 7])
  await check(`admincreate-s${n}`, adminRoutes, '/manage/servers', 'dark', SIZES[0], async (p) => {
    await p.getByRole('button', { name: 'Create server' }).click();
    const d = p.getByRole('dialog');
    await d.getByRole('textbox').first().fill('survival');
    // what each step needs picked before Continue (kind, owner, node); allocation and resources have defaults
    const pick = { 2: /H0rizon multi-instance/, 3: /steve/, 4: /node1/ };
    for (let i = 1; i < n; i++) {
      if (pick[i]) await d.getByRole('radio', { name: pick[i] }).click();
      await d.getByRole('button', { name: 'Continue' }).click();
      await p.waitForTimeout(400);
    }
  });
await check('adminsearch', adminRoutes, '/manage', 'dark', SIZES[0], async (p) => {
  await p.getByText('Node health').first().waitFor();
  await p.keyboard.press('Control+k');
  await p.getByRole('combobox', { name: 'Search everything' }).fill('10.0');
  await p.getByRole('option').first().waitFor();
});
for (const size of SIZES)
  await check('adminbell', adminRoutes, '/manage', 'dark', size, async (p) => {
    await p.getByText('Node health').first().waitFor();
    await p.getByRole('button', { name: /^Alerts, / }).click();
    await p.getByRole('dialog', { name: 'Alerts' }).waitFor();
    await p.waitForTimeout(400);
  });
for (const size of SIZES)
  await check('admintray', adminRoutes, '/manage/servers', 'dark', size, async (p) => {
    for (const n of ['survival-smp', 'skyblock', 'lobby-2', 'griefer-mc']) await p.getByRole('checkbox', { name: `Select ${n}` }).click();
    await p.getByRole('button', { name: 'Power' }).click();
    await p.getByRole('menuitem', { name: 'Restart' }).click();
    await p.getByText(/4 of 4/).waitFor();
  });
await check('adminselbar', adminRoutes, '/manage/servers', 'dark', SIZES[0], async (p) => {
  for (const n of ['survival-smp', 'skyblock']) await p.getByRole('checkbox', { name: `Select ${n}` }).click();
  await p.getByRole('toolbar', { name: '2 selected' }).waitFor();
});
const xferRoutes = [
  [/^\/api\/admin\/nodes\/n\d\/servers\/transfer$/, { affected: 4 }],
  [/^\/api\/admin\/nodes\/n\d\/transfers$/, { transfers: { [aServers[1].uuid]: { network_bytes_processed: 62, archive_bytes_processed: 70, bytes_total: 100, files_processed: 9 } } }],
  [/^\/api\/admin\/servers\/1a000000/, { server: { ...aServers[0], node: aNode(2, 'node2') } }],
  ...adminRoutes,
];
await check('admintransfer', xferRoutes, '/manage/servers', 'dark', SIZES[0], async (p) => {
  for (const n of ['survival-smp', 'skyblock', 'lobby-2']) await p.getByRole('checkbox', { name: `Select ${n}` }).click();
  await p.getByRole('button', { name: 'Transfer' }).click();
  await p.getByRole('radio', { name: /node2/ }).click();
  await p.waitForTimeout(300);
});
await check('admintransfertray', xferRoutes, '/manage/servers', 'dark', SIZES[0], async (p) => {
  for (const n of ['survival-smp', 'skyblock', 'lobby-2']) await p.getByRole('checkbox', { name: `Select ${n}` }).click();
  await p.getByRole('button', { name: 'Transfer' }).click();
  await p.getByRole('radio', { name: /node2/ }).click();
  await p.getByRole('button', { name: 'Transfer to node2' }).click();
  await p.getByText('62 %').waitFor({ timeout: 10000 });
});
const srvTabRoutes = [
  [/^\/api\/admin\/servers\/[^/]+\/allocations(\?.*)?$/, { allocations: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'sa1', ip: '10.0.1.4', ip_alias: 'play.example.com', port: 25566, notes: null, is_primary: true, created: '' },
    { uuid: 'sa2', ip: '10.0.1.4', ip_alias: null, port: 24454, notes: 'Simple Voice Chat', is_primary: false, created: '' }] } }],
  [/^\/api\/admin\/servers\/[^/]+\/databases(\?.*)?$/, { databases: { total: 1, per_page: 100, page: 1, data: [
    { uuid: 'db1', name: 's1_luckperms', type: 'mysql', host: 'db.example.com', port: 3306, username: 'u1_lp', password: 'hidden', is_locked: false, created: new Date(Date.now() - 40 * 86400e3).toISOString() }] } }],
  [/^\/api\/admin\/servers\/[^/]+\/backups(\?.*)?$/, { failed: 1, failed_deletions: 0, backups: { total: 3, per_page: 100, page: 1, data: [
    { uuid: 'bk1', name: 'Nightly', bytes: 2254857830, is_successful: true, is_locked: true, completed: new Date().toISOString(), created: new Date(Date.now() - 8 * 3600e3).toISOString() },
    { uuid: 'bk2', name: 'Before 1.21.4', bytes: 2104857830, is_successful: true, is_locked: false, completed: new Date().toISOString(), created: new Date(Date.now() - 6 * 86400e3).toISOString() },
    { uuid: 'bk3', name: 'Nightly', bytes: 0, is_successful: false, is_locked: false, completed: new Date().toISOString(), created: new Date(Date.now() - 2 * 86400e3).toISOString() }] } }],
  [/^\/api\/admin\/servers\/[^/]+\/mounts(\?.*)?$/, { mounts: { total: 1, per_page: 100, page: 1, data: [{ mount: { uuid: 'm1', name: 'Shared maps', source: '/srv/shared/maps', target: '/home/container/maps', read_only: true }, created: '' }] } }],
  [/^\/api\/admin\/servers\/[^/]+\/devices(\?.*)?$/, { devices: { total: 0, per_page: 100, page: 1, data: [] } }],
  [/^\/api\/admin\/servers\/[^/]+\/variables$/, { variables: [
    { name: 'Server jar', description: 'The jar to run.', env_variable: 'SERVER_JARFILE', value: 'server.jar', default_value: 'server.jar', is_editable: true, is_secret: false, rules: [] },
    { name: 'Active instance', description: null, env_variable: 'H0_INSTANCE', value: 'main', default_value: 'main', is_editable: false, is_secret: false, rules: [] },
    { name: 'RCON password', description: null, env_variable: 'RCON_PASS', value: 'x', default_value: '', is_editable: false, is_secret: true, rules: [] }] }],
  [/^\/api\/client\/servers\/[^/]+\/h0rizon\/market\/installed/, { items: [
    { category: 'plugin', provider: 'modrinth', project_id: 'lp', version_id: 'v', version_number: '5.4.141', path: 'plugins/LuckPerms.jar', size: 1400000, origin: 'market', installed_at: '', title: 'LuckPerms', update: true, latest_version_number: '5.4.145' },
    { category: 'plugin', provider: 'hangar', project_id: 'ess', version_id: 'v', version_number: '2.21.0', path: 'plugins/EssentialsX.jar', size: 3100000, origin: 'market', installed_at: '', title: 'EssentialsX' }], unknown: [] }],
  [/^\/api\/client\/servers\/[^/]+\/h0rizon\/market\/presets\/applied/, { applied: { preset_id: 'p', preset_slug: 'cozy', preset_name: 'Cozy Survival', version: '2.0.1', latest_version: '2.1.0', update: true, applied_at: new Date(Date.now() - 5 * 86400e3).toISOString(), drift: [
    { path: 'server.properties', state: 'edited' }, { path: 'bukkit.yml', state: 'unchanged' }, { path: 'plugins/Essentials/config.yml', state: 'edited' }, { path: 'plugins/Cozy/motd.txt', state: 'missing' }] } }],
  [/^\/api\/client\/servers\/[^/]+\/activity/, { activities: { total: 2, per_page: 25, page: 1, data: [
    { event: 'server:power.start', user: { uuid: 'u1', username: 'steve' }, is_api: false, ip: '1.2.3.4', data: {}, created: new Date(Date.now() - 3600e3).toISOString() },
    { event: 'server:file.write', user: { uuid: 'u2', username: 'alex' }, is_api: false, ip: '1.2.3.5', data: { file: '/server.properties' }, created: new Date(Date.now() - 7200e3).toISOString() }] } }],
  ...adminRoutes,
];
const MORE = ['Databases', 'Egg', 'Mounts & devices', 'Players', 'Install log', 'Activity'];
for (const t of ['Network', 'Backups', 'Content', 'Preset', 'Databases', 'Egg', 'Mounts & devices', 'Activity'])
  await check(`adminsrv-${t.toLowerCase().replace(/\W+/g, '-')}`, srvTabRoutes, `/manage/servers/${aServers[0].uuid}`, 'dark', SIZES[0], async (p) => {
    if (MORE.includes(t)) {
      await p.getByRole('tab', { name: 'More tabs' }).click();
      await p.getByRole('menuitem', { name: t }).click();
    } else await p.getByRole('tab', { name: t }).click();
    await p.waitForTimeout(600);
  });
await check('adminowner', adminRoutes, `/manage/servers/${aServers[0].uuid}`, 'dark', SIZES[0], async (p) => {
  await p.getByRole('button', { name: 'Change owner' }).click();
  await p.getByRole('textbox', { name: 'Search users' }).fill('a');
  await p.getByRole('radio', { name: /alex/ }).click();
});
for (const size of SIZES)
  await check('adminnodes', adminRoutes, '/manage/nodes', 'dark', size, (p) => p.getByText('Unreachable').first().waitFor());
await check('adminnode', adminRoutes, '/manage/nodes/n1', 'dark', SIZES[0], (p) => p.getByText('Wings 1.11.2').waitFor());
const enrollRoutes = [[/^\/api\/admin\/nodes\/n1\/enrollment$/, { code: 'enr_4fQ9xT2mV7kL1pR8', expires: new Date(Date.now() + 30 * 60e3).toISOString() }], ...adminRoutes];
const upRoutes = [[/^\/api\/admin\/nodes\/n1\/tunnel$/, { status: 200, body: { tunnel: { host: 'node1.example.com', port: 51820, cert_sha256: '9f:2c:41:aa:07:e3:5b:c8:16:4d:90:3e:b2:71:fe:58:0a:6c:d3:29:84:17:e5:4b:c2:36:9d:70:af:12:58:e4', created: '' }, status: { supported: true, connected: true, epoch: 42 } } }], [/^\/api\/admin\/nodes\/n1\/upgrade$/, { current_version: '1.11.2', latest_version: '1.12.0', update_available: true, upgradable: true, source: { type: 'github' } }], [/^\/api\/admin\/locations(\?.*)?$/, { locations: { total: 2, per_page: 100, page: 1, data: [{ uuid: 'l1', name: 'Frankfurt', created: '' }, { uuid: 'l2', name: 'Helsinki', created: '' }] } }], ...adminRoutes];
for (const size of SIZES) await check('adminnodesettings', upRoutes, '/manage/nodes/n1', 'dark', size, async (p) => { await p.getByRole('tab', { name: 'Settings' }).click(); await p.getByText('1.12.0 is out.').waitFor(); });
const cfgRoutes = [[/^\/api\/admin\/nodes\/n1\/config$/, { config: { uuid: 'n1', token_id: 'tid', token: 'never-shown', debug: false, app_name: 'Wings', api: { host: '0.0.0.0', port: 8080, upload_limit: 100, send_offline_server_logs: false }, system: { root_directory: '/var/lib/pterodactyl', timezone: 'Europe/Berlin', sftp: { bind_address: '0.0.0.0', bind_port: 2022, read_only: false }, crash_detection: { enabled: true, detect_clean_exit_as_crash: true, timeout: 60 } }, docker: { network: { name: 'pterodactyl_nw', mtu: 1500 }, registries: { 'ghcr.io': { username: 'bot', password: 'never-shown' } } }, allowed_origins: [] }, locked_paths: ['uuid', 'token', 'token_id', 'remote', 'api.host', 'api.port', 'system.root_directory'] }], ...upRoutes];
const nbRoutes = [
  [/^\/api\/admin\/nodes\/n1\/backups(\?.*)?$/, { backups: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'k1', name: 'Nightly', kind: 'server', server: { uuid: 's1', name: 'survival-smp' }, is_successful: true, is_locked: false, is_browsable: true, bytes: 2.2e9, files: 9100, completed: new Date().toISOString(), created: new Date(Date.now() - 5 * 3600e3).toISOString() },
    { uuid: 'k2', name: 'Old world', kind: 'server', server: null, is_successful: true, is_locked: true, is_browsable: true, bytes: 8.1e9, files: 22000, completed: new Date().toISOString(), created: new Date(Date.now() - 20 * 86400e3).toISOString() }] }, failed: 0, failed_deletions: 0 }],
  [/^\/api\/admin\/nodes\/n1\/system\/logs$/, { log_files: [{ name: 'wings.log', size: 182000, last_modified: new Date().toISOString(), compression_type: 'none' }, { name: 'wings.log.1.gz', size: 40000, last_modified: new Date().toISOString(), compression_type: 'gz' }] }],
  [/^\/api\/admin\/nodes\/n1\/system\/logs\/wings\.log/, { raw: 'INFO  [wings] loading configuration\nINFO  [wings] 6 servers loaded\nWARN  [sftp] failed login for steve from 203.0.113.7\nINFO  [docker] container survival-smp started' }],
  [/^\/api\/admin\/nodes\/n1\/database-hosts(\?.*)?$/, { database_hosts: { total: 1, per_page: 100, page: 1, data: [{ database_host: { uuid: 'd1', name: 'mysql-fsn', type: 'mysql' }, created: '' }] } }],
  [/^\/api\/admin\/database-hosts(\?.*)?$/, { database_hosts: { total: 2, per_page: 100, page: 1, data: [{ uuid: 'd1', name: 'mysql-fsn' }, { uuid: 'd2', name: 'postgres-fsn' }] } }],
  ...adminRoutes,
];
await check('adminnode-backups', nbRoutes, '/manage/nodes/n1', 'dark', SIZES[0], async (p) => { await p.getByRole('tab', { name: 'Backups' }).click(); await p.getByText('Old world').waitFor(); });
await check('adminnode-logs', nbRoutes, '/manage/nodes/n1', 'dark', SIZES[0], async (p) => { await p.getByRole('tab', { name: 'Logs' }).click(); await p.getByText('6 servers loaded').waitFor(); });
await check('adminnode-dbs', nbRoutes, '/manage/nodes/n1', 'dark', SIZES[0], async (p) => { await p.getByRole('tab', { name: 'Databases' }).click(); await p.getByText('mysql-fsn').first().waitFor(); });
for (const size of SIZES) await check('adminnodeconfig', cfgRoutes, '/manage/nodes/n1', 'dark', size, async (p) => { await p.getByRole('tab', { name: 'Configuration' }).click(); await p.getByRole('textbox', { name: 'Wings config.yml' }).waitFor(); if (await p.content().then((h) => h.includes('never-shown'))) throw new Error('secret rendered'); });
await check('adminnodetoken', cfgRoutes.concat([[/^\/api\/admin\/nodes\/n1\/reset-token$/, { token_id: 'tid2', token: 'mock-token-7Hq2pX9cLmV4tR8zK1dN6bF3' }]]), '/manage/nodes/n1', 'dark', SIZES[0], async (p) => { await p.getByRole('tab', { name: 'Configuration' }).click(); await p.getByRole('button', { name: 'Make a new token…' }).click(); await p.getByRole('textbox', { name: /to confirm/ }).fill('node1'); await p.getByRole('button', { name: 'Make a new token', exact: true }).click(); await p.getByText('Shown once').waitFor(); });
await check('adminusernew', adminRoutes, '/manage/users', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Create user' }).click(); await p.getByRole('dialog').waitFor(); await p.getByLabel('Username').fill('st'); await p.waitForTimeout(300); });
await check('adminnodeadd', [[/^\/api\/admin\/locations(\?.*)?$/, { locations: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'l1', name: 'Frankfurt', created: '' }] } }], ...adminRoutes], '/manage/nodes', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Add node' }).click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(300); });
await check('adminnodeconnect', enrollRoutes, '/manage/nodes/n1', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Connect Wings' }).click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(300); });
await check('adminnodeenroll', enrollRoutes, '/manage/nodes/n1', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Connect Wings' }).click(); await p.getByRole('button', { name: 'Make command' }).click(); await p.getByText('Shown once').waitFor(); await p.waitForTimeout(300); });
await check('adminnode-alloc', adminRoutes, '/manage/nodes/n1', 'light', SIZES[0], async (p) => {
  await p.getByRole('tab', { name: 'Allocations' }).click();
  await p.getByText('creative').first().waitFor();
});
const aRole = (uuid, name, description, admin, server, tfa = false) => ({ uuid, name, description, require_two_factor: tfa, admin_permissions: admin, server_permissions: server, created: '2026-01-02T00:00:00Z' });
const aRoles = [
  aRole('r1', 'Support', 'Helps with tickets and stuck servers', ['servers.read', 'servers.update', 'users.read', 'activity.read'], ['control.console', 'control.start', 'control.restart', 'files.read'], true),
  aRole('r2', 'Moderator', 'Marketplace queue', ['settings.read', 'settings.update'], []),
];
const roleRoutes = [
  [/^\/api\/admin\/roles$/, { roles: { total: 2, per_page: 100, page: 1, data: aRoles } }],
  [/^\/api\/admin\/roles\/r1$/, { role: aRoles[0] }],
  [/^\/api\/client\/permissions$/, { user_permissions: {}, admin_permissions: {
    servers: { description: '', permissions: { create: 'Create servers', read: 'View servers', update: 'Edit servers', delete: 'Delete servers' } },
    users: { description: '', permissions: { create: 'Create users', read: 'View users', update: 'Edit users', delete: 'Delete users' } },
    settings: { description: '', permissions: { read: 'View settings', update: 'Change settings' } },
    activity: { description: '', permissions: { read: 'View admin activity' } } }, server_permissions: permRoutes[0][1].server_permissions }],
  ...adminRoutes,
];
for (const size of SIZES)
  await check('adminroles', roleRoutes, '/manage/roles', 'dark', size, (p) => p.getByText('Moderator').first().waitFor());
await check('adminrole', roleRoutes, '/manage/roles/r1', 'dark', SIZES[0], (p) => p.getByText('Admin permissions').first().waitFor());
const aAnn = (uuid, type, title, content, extra = {}) => ({ uuid, type, enabled: true, enabled_start: null, enabled_end: null, dismissible: true, dismissible_end: null, title, title_translations: {}, content, content_translations: {}, locations: [], nodes: [], backup_configurations: [], eggs: [], created: '2026-11-01T00:00:00Z', ...extra });
const anns = [
  aAnn('an1', 'warning', 'Maintenance tonight at 23:00', 'Servers restart for **Wings 1.11.3**. Back within 10 minutes.', { enabled_start: '2026-11-16T20:00:00Z', enabled_end: '2026-11-17T00:00:00Z' }),
  aAnn('an2', 'info', 'New: marketplace presets', 'Share your setup with one click.', { nodes: [{}, {}] }),
  aAnn('an3', 'error', 'Old Paper builds are unsafe', 'Update before Friday.', { enabled: false }),
];
const annRoutes = [
  [/^\/api\/admin\/announcements$/, { announcements: { total: 3, per_page: 100, page: 1, data: anns } }],
  [/^\/api\/admin\/announcements\/an1$/, { announcement: anns[0] }],
  ...adminRoutes,
];
await check('adminanns', annRoutes, '/manage/announcements', 'dark', SIZES[0], (p) => p.getByText('Old Paper builds are unsafe').waitFor());
for (const size of SIZES)
  await check('adminann', annRoutes, '/manage/announcements/an1', 'dark', size, (p) => p.getByText('Preview').first().waitFor());
const locRoutes = [
  [/^\/api\/admin\/locations$/, { locations: { total: 2, per_page: 100, page: 1, data: [{ uuid: 'l1', name: 'Frankfurt', description: 'Hetzner FSN1', backup_configuration: { uuid: 'b', name: 'Daily S3' }, created: '' }, { uuid: 'loc-hel', name: 'Helsinki', description: null, backup_configuration: null, created: '' }] } }],
  [/^\/api\/admin\/locations\/counts$/, { locations: { l1: { location_nodes: 2, location_servers: 5 }, 'loc-hel': { location_nodes: 1, location_servers: 1 } } }],
  ...adminRoutes,
];
await check('adminlocs', locRoutes, '/manage/locations', 'dark', SIZES[0], (p) => p.getByText('Hetzner FSN1').waitFor());
const ssRoutes = [
  [/^\/api\/admin\/h0rizon\/selfserve$/, { config: { enabled: true, node_uuid: 'n1', egg_uuid: 'e2', memory_mb: 4096, disk_mb: 20480, cpu_percent: 200, port_start: 25600, port_end: 25699, backups: 3, schedules: 5 } }],
  [/^\/api\/admin\/h0rizon\/quotas$/, { quotas: [{ user_uuid: 'u-alex', username: 'alex', max_servers: 2, used: 1 }, { user_uuid: 'u-mia', username: 'mia', max_servers: 1, used: 0 }] }],
  [/^\/api\/admin\/h0rizon\/player-history$/, { enabled: true }],
  ...adminRoutes,
];
for (const size of SIZES)
  await check('adminselfserve', ssRoutes, '/manage/selfserve', 'dark', size, (p) => p.getByText('Quotas').waitFor());
await check('adminplayers', ssRoutes, '/manage/settings/players', 'dark', SIZES[0], (p) => p.getByText('Record player counts').first().waitFor());
const curRoutes = [
  [/^\/api\/admin\/h0rizon\/market\/featured$/, { items: [
    { id: 'f1', section: 'featured', provider: 'modrinth', project_id: 'essentialsx', position: 0, note: 'The basics' },
    { id: 'f2', section: 'featured', provider: 'hangar', project_id: 'ViaVersion', position: 1, note: null },
    { id: 'f3', section: 'plugin', provider: 'modrinth', project_id: 'luckperms', position: 0, note: null }] }],
  [/^\/api\/admin\/h0rizon\/market\/flags$/, { items: [
    { id: 'g1', provider: 'modrinth', project_id: 'freeop-plugin', version_id: null, level: 'malicious', note: 'Gives the author op on every server' },
    { id: 'g2', provider: 'curseforge', project_id: '238222', version_id: '4021200', level: 'vulnerable', note: 'Log4Shell; update to 1.18.1' },
    { id: 'g3', provider: 'hangar', project_id: 'OldEconomy', version_id: null, level: 'deprecated', note: 'Abandoned; use Vault' }] }],
  [/^\/api\/admin\/h0rizon\/market\/curseforge$/, { configured: true }],
  [/^\/api\/client\/h0rizon\/market\/categories$/, { categories: [{ id: 'plugin', label: 'Plugins' }, { id: 'mod', label: 'Mods' }] }],
  ...adminRoutes,
];
await check('adminfeatured', curRoutes, '/manage/market/featured', 'dark', SIZES[0], (p) => p.getByText('luckperms').waitFor());
for (const size of SIZES)
  await check('adminflags', curRoutes, '/manage/market/flags', 'dark', size, (p) => p.getByText('freeop-plugin').waitFor());
await check('adminsources', curRoutes, '/manage/market/sources', 'dark', SIZES[0], (p) => p.getByText('Replace').waitFor());
const eggFull = (uuid, name, author, imgs, extra = {}) => ({ uuid, name, author, description: null, docker_images: imgs, startup_commands: { Default: 'java -Xms128M -XX:MaxRAMPercentage=95.0 -jar {{SERVER_JARFILE}}' }, features: ['eula', 'java_version'], egg_repository_egg: null, created: '2026-01-02T00:00:00Z', ...extra });
const eggRoutes = [
  [/^\/api\/admin\/nests\/ns\/eggs$/, { eggs: { total: 3, per_page: 100, page: 1, data: [
    eggFull('e1', 'Paper', 'parker@pterodactyl.io', { 'Java 21': 'ghcr.io/pterodactyl/yolks:java_21', 'Java 17': 'ghcr.io/pterodactyl/yolks:java_17' }, { description: 'High performance Spigot fork.' }),
    eggFull('e2', 'H0rizon multi-instance', 'ofek', { 'Java 21': 'ghcr.io/pterodactyl/yolks:java_21' }, { description: 'Several worlds on one server.' }),
    eggFull('e3', 'Fabric', 'support@pterodactyl.io', { 'Java 21': 'ghcr.io/pterodactyl/yolks:java_21' })] } }],
  [/^\/api\/admin\/nests\/ns\/eggs\/e2$/, { egg: eggFull('e2', 'H0rizon multi-instance', 'ofek', { 'Java 21': 'ghcr.io/pterodactyl/yolks:java_21', 'Java 17': 'ghcr.io/pterodactyl/yolks:java_17' }, { description: 'Several worlds on one server.' }) }],
  [/^\/api\/admin\/nests\/ns\/eggs\/e2\/variables$/, { variables: [
    { name: 'Server jar', env_variable: 'SERVER_JARFILE', default_value: 'server.jar', user_viewable: true, user_editable: true, is_secret: false, rules: ['required', 'string', 'max:64'] },
    { name: 'Active instance', env_variable: 'H0_INSTANCE', default_value: 'main', user_viewable: true, user_editable: false, is_secret: false, rules: ['required'] }] }],
  [/^\/api\/admin\/nests\/ns\/eggs\/e2\/servers$/, { servers: { total: 1, per_page: 100, page: 1, data: [aServers[0]] } }],
  ...adminRoutes,
];
for (const size of SIZES)
  await check('admineggs', eggRoutes, '/manage/eggs', 'dark', size, (p) => p.getByText('Fabric').first().waitFor());
const eggFile = { name: 'egg-paper.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ name: 'Paper', author: 'parker@pterodactyl.io', docker_images: { a: 1, b: 2, c: 3, d: 4 }, variables: [1, 2, 3, 4, 5, 6] }) + ' '.repeat(12000)) };
await check('admineggimport', eggRoutes, '/manage/eggs', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Import egg' }).click(); await p.getByRole('dialog').waitFor(); await p.getByLabel('Egg file').setInputFiles(eggFile); await p.getByText('1 conflict').waitFor(); await p.waitForTimeout(300); });
await check('adminegg', eggRoutes, '/manage/eggs/ns/e2', 'dark', SIZES[0], (p) => p.getByText('Startup commands').waitFor());
await check('adminegg-settings', eggRoutes, '/manage/eggs/ns/e2', 'dark', SIZES[0], async (p) => { await p.getByRole('tab', { name: 'Settings' }).click(); await p.getByRole('textbox', { name: 'Image 2' }).fill('ghcr.io/pterodactyl/yolks:java_17'); await p.waitForTimeout(400); });
await check('adminegg-var', eggRoutes, '/manage/eggs/ns/e2', 'dark', SIZES[0], async (p) => { await p.getByRole('tab', { name: /Variables/ }).click(); await p.getByRole('button', { name: 'Add variable' }).click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(300); });
await check('admineggs-bulk', eggRoutes, '/manage/eggs', 'dark', SIZES[0], async (p) => { await p.getByRole('checkbox', { name: 'Select Fabric' }).first().click(); await p.getByRole('toolbar', { name: '1 selected' }).waitFor(); });
await check('adminegg-new', eggRoutes, '/manage/eggs', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'New egg' }).click(); await p.getByRole('dialog', { name: 'New egg' }).waitFor(); });
await check('adminegg-files', eggRoutes, '/manage/eggs/ns/e2', 'dark', SIZES[0], async (p) => { await p.getByRole('tab', { name: 'Settings' }).click(); await p.getByText('config files (JSON)').scrollIntoViewIfNeeded(); });
const bkStats = (t, s, f, b) => ({ all_time: { total: t * 6, successful: s * 6, successful_bytes: b, failed: f, deleted: 0, deleted_bytes: 0 }, today: {}, week: {}, month: { total: t, successful: s, successful_bytes: b / 6, failed: f, deleted: 0, deleted_bytes: 0 } });
const bkRoutes = [
  [/^\/api\/admin\/backup-configurations$/, { backup_configurations: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'b', name: 'Daily S3', description: 'Hetzner object storage', maintenance_enabled: false, shared: true, backup_disk: 's3', backup_configs: {}, created: '' },
    { uuid: 'b2', name: 'Local snapshots', description: null, maintenance_enabled: true, shared: false, backup_disk: 'local', backup_configs: {}, created: '' }] } }],
  [/^\/api\/admin\/backup-configurations\/b\/stats$/, bkStats(418, 412, 6, 820e9)],
  [/^\/api\/admin\/backup-configurations\/b2\/stats$/, bkStats(0, 0, 0, 12e9)],
  ...adminRoutes,
];
await check('adminbackups', bkRoutes, '/manage/backups', 'dark', SIZES[0], (p) => p.getByText('412 of 418').waitFor());
const bkOne = { uuid: 'b', name: 'Daily S3', maintenance_enabled: false, shared: true, backup_disk: 's3', backup_configs: { s3: { access_key: 'AKIAEXAMPLE', secret_key: 'never-shown', bucket: 'h0-backups', region: 'eu-central', endpoint: 'https://fsn1.your-objectstorage.com', path_style: false, part_size: 0, compression_type: 'zstd' } }, created: '' };
const bkDetail = [
  [/^\/api\/admin\/backup-configurations\/b$/, { backup_configuration: bkOne }],
  [/^\/api\/admin\/backup-configurations\/b\/backups(\?.*)?$/, { backups: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'k1', name: 'Nightly', bytes: 2.2e9, is_successful: true, completed: new Date().toISOString(), created: new Date(Date.now() - 8 * 3600e3).toISOString(), node: { name: 'node1' }, server: { name: 'survival-smp', uuid: 's1' } },
    { uuid: 'k2', name: 'Before update', bytes: 0, is_successful: false, completed: new Date().toISOString(), created: new Date(Date.now() - 2 * 86400e3).toISOString(), node: { name: 'node1' }, server: null }] }, failed: 1, failed_deletions: 0 }],
  ...bkRoutes,
];
await check('adminbackup-detail', bkDetail, '/manage/backups/b', 'dark', SIZES[0], (p) => p.getByText('Before update').waitFor());
for (const size of SIZES) await check('adminbackup-edit', bkDetail, '/manage/backups/b', 'dark', size, async (p) => { await p.getByRole('button', { name: 'Edit', exact: true }).first().click(); await p.getByRole('dialog', { name: 'Edit Daily S3' }).waitFor(); if ((await p.content()).includes('never-shown')) throw new Error('secret rendered'); });
await check('adminsettings-brand', adminRoutes, '/manage/settings/branding', 'dark', SIZES[0], (p) => p.getByText('Link previews').waitFor());
const tplRoutes = [
  [/^\/api\/admin\/system\/email\/templates$/, { email_templates: [{ identifier: 'password_reset', available_variables: ['reset_link'] }, { identifier: 'account_created', available_variables: [] }] }],
  [/^\/api\/admin\/system\/email\/templates\/password_reset$/, { email_template: { available_variables: ['reset_link'], default_enabled: true, enabled: true, default_subject: 'Reset your password', subject: null, content: null, default_content: '<!doctype html><html><body style="font-family:sans-serif;background:#f4f5f7;padding:24px"><div style="max-width:560px;margin:auto;background:#fff;border-radius:8px;padding:24px"><h1>{{ settings.app.name }}</h1><p>{{ vars.greeting }}</p><p><a href="{{ reset_link }}">{{ vars.button }}</a></p></div></body></html>' } }],
  [/^\/api\/admin\/system\/email\/templates\/password_reset\/variables$/, { email_variables: [{ name: 'greeting', system: true, default_value: 'Someone asked to reset your password.', value: null, default_translations: {}, value_translations: {} }, { name: 'button', system: true, default_value: 'Choose a new password', value: null, default_translations: {}, value_translations: {} }] }],
  [/^\/api\/admin\/system\/email\/variables$/, { email_variables: [{ name: 'footer', system: false, default_value: null, value: 'Sent by H0rizon', default_translations: {}, value_translations: {} }] }],
  ...adminRoutes,
];
for (const size of SIZES) await check('adminsettings-email-tpl', tplRoutes, '/manage/settings/email-templates', 'dark', size, (p) => p.getByText('Words in this email').waitFor());
const opOne = { uuid: 'op1', name: 'Discord', icon: null, enabled: true, login_viewable: true, login_only: false, login_bypass_two_factor: false, link_viewable: true, api_linkable: false, user_manageable: true, basic_auth: false, pkce: true, client_id: '1180044563423', client_secret: 'never-shown', auth_url: 'https://discord.com/oauth2/authorize', token_url: 'https://discord.com/api/oauth2/token', info_url: 'https://discord.com/api/users/@me', info_urls: { guilds: 'https://discord.com/api/users/@me/guilds' }, scopes: ['identify', 'email', 'guilds'], identifier_path: '$.id', email_path: '$.email', username_path: '$.username', name_first_path: null, name_last_path: null, avatar_url_template: 'https://cdn.discordapp.com/avatars/{$.id}/{$.avatar}.png', avatar_overwrite: false, created: '' };
const opRoutes = [
  [/^\/api\/admin\/oauth-providers\/op1$/, { oauth_provider: opOne }],
  [/^\/api\/admin\/oauth-providers\/op1\/mappings/, { oauth_mappings: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'm1', matcher: { type: 'field_contains', path: '$[*].id', contains: '1093245', source: 'guilds' }, mapping: { type: 'role', role_uuid: 'r1', revoke_unmatched: true }, created: '' }] } }],
  [/^\/api\/admin\/roles(\?.*)?$/, { roles: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'r1', name: 'Moderators', admin_permissions: [], server_permissions: [] }] } }],
  ...adminRoutes,
];
for (const size of SIZES) await check('adminoauth-detail', opRoutes, '/manage/sign-in-providers/op1', 'dark', size, async (p) => { await p.getByText('Redirect address').waitFor(); if ((await p.content()).includes('never-shown')) throw new Error('secret rendered'); });
await check('adminoauth-mapping', opRoutes, '/manage/sign-in-providers/op1', 'dark', SIZES[0], async (p) => { await p.getByRole('tab', { name: 'Role mappings' }).click(); await p.getByRole('button', { name: 'Actions for the mapping to Role Moderators' }).click(); await p.getByRole('menuitem', { name: 'Edit…' }).click(); await p.getByRole('dialog', { name: 'Edit mapping' }).waitFor(); });
await check('adminoauth-new', adminRoutes, '/manage/sign-in-providers', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'New provider' }).click(); await p.getByRole('dialog', { name: 'New sign-in provider' }).waitFor(); });
const extRoutes = [
  [/^\/api\/admin\/extensions$/, { extensions: [
    { package_name: 'com.ofekassiag.h0rizon', description: 'Marketplace, instances, self-serve and player history', authors: ['ofekassiag'], version: '0.9.4', metadata_toml: { package_name: 'com.ofekassiag.h0rizon', name: 'H0rizon', panel_version: '1.2.9' } },
    { package_name: 'dev.example.discord', description: 'Posts server events to Discord', authors: ['example'], version: '1.3.0', metadata_toml: { package_name: 'dev.example.discord', name: 'Discord webhooks', panel_version: '1.2.8' } }],
    disabled: ['dev.example.discord'], pending_disabled: [], failed: {}, management_disabled: false }],
  ...adminRoutes,
];
await check('adminexts', extRoutes, '/manage/extensions', 'dark', SIZES[0], (p) => p.getByText('Discord webhooks').waitFor());
const oauthRoutes = [
  [/^\/api\/admin\/oauth-providers$/, { oauth_providers: { total: 2, per_page: 100, page: 1, data: [
    { uuid: 'o1', name: 'Discord', description: 'Most players use this', enabled: true, login_viewable: true, login_only: false, login_bypass_two_factor: false, user_manageable: true, auth_url: 'https://discord.com/oauth2/authorize' },
    { uuid: 'o2', name: 'Company SSO', description: null, enabled: false, login_viewable: false, login_only: true, login_bypass_two_factor: true, user_manageable: false, auth_url: 'https://sso.example.com/authorize' }] } }],
  ...adminRoutes,
];
await check('adminoauth', oauthRoutes, '/manage/sign-in-providers', 'dark', SIZES[0], (p) => p.getByText('Company SSO').waitFor());
const mountRoutes = [
  [/^\/api\/admin\/mounts$/, { mounts: { total: 2, per_page: 100, page: 1, data: [{ uuid: 'm1', name: 'Shared maps', description: 'Event maps for every lobby', source: '/srv/shared/maps', target: '/home/container/maps', read_only: true, user_mountable: true, created: '' }, { uuid: 'm2', name: 'Mod cache', description: null, source: '/srv/cache/mods', target: '/home/container/.cache', read_only: false, user_mountable: false, created: '' }] } }],
  [/^\/api\/admin\/database-hosts$/, { database_hosts: { total: 2, per_page: 100, page: 1, data: [{ uuid: 'd1', name: 'db-fsn-1', type: 'mysql', deployment_enabled: true, maintenance_enabled: false, public_host: 'db.example.com', public_port: 3306, credentials: { host: '10.0.0.5', password: 'x' }, created: '' }, { uuid: 'd2', name: 'pg-hel-1', type: 'postgres', deployment_enabled: false, maintenance_enabled: true, public_host: null, public_port: null, credentials: {}, created: '' }] } }],
  ...adminRoutes,
];
for (const size of SIZES) await check('adminmounts', mountRoutes, '/manage/mounts', 'dark', size, (p) => p.getByText('Shared maps').first().waitFor());
await check('adminmountnew', mountRoutes, '/manage/mounts', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'New mount' }).click(); await p.getByRole('dialog').waitFor(); await p.getByLabel('Folder on the node').fill('srv/x'); await p.waitForTimeout(300); });
for (const size of SIZES) await check('admindbs', mountRoutes, '/manage/databases', 'dark', size, (p) => p.getByText('db-fsn-1').waitFor());
await check('admindbnew', mountRoutes, '/manage/databases', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Add database host' }).click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(300); });
const allowRoutes = [
  [/^\/api\/admin\/mounts\/m1\/nodes(\?.*)?$/, { node_mounts: { total: 1, per_page: 100, page: 1, data: [{ node: { uuid: 'n1' }, created: '' }] } }],
  [/^\/api\/admin\/mounts\/m1\/nest-eggs(\?.*)?$/, { nest_egg_mounts: { total: 1, per_page: 100, page: 1, data: [{ nest: { uuid: 'ns' }, nest_egg: { uuid: 'e1' }, created: '' }] } }],
  [/^\/api\/admin\/nests(\?.*)?$/, { nests: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'ns', name: 'Minecraft' }] } }],
  [/^\/api\/admin\/nests\/ns\/eggs(\?.*)?$/, { eggs: { total: 3, per_page: 100, page: 1, data: [{ uuid: 'e1', name: 'Paper' }, { uuid: 'e2', name: 'H0rizon multi-instance' }, { uuid: 'e3', name: 'Fabric' }] } }],
  ...mountRoutes,
];
await check('adminallow', allowRoutes, '/manage/mounts', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Actions for Shared maps' }).click(); await p.getByRole('menuitem', { name: 'Nodes and eggs…' }).click(); await p.getByRole('checkbox', { name: 'Allow for egg Fabric' }).waitFor(); await p.waitForTimeout(300); });
const devRoutes = [
  [/^\/api\/admin\/devices$/, { devices: { total: 2, per_page: 100, page: 1, data: [{ uuid: 'dv1', name: 'GPU 0', description: 'Intel Arc for video encoding', source: '/dev/dri/renderD128', target: '/dev/dri/renderD128', permissions: 'rwm', user_attachable: false, created: '' }, { uuid: 'dv2', name: 'Serial', description: null, source: '/dev/ttyUSB0', target: '/dev/ttyUSB0', permissions: 'rw', user_attachable: true, created: '' }] } }],
  [/^\/api\/admin\/egg-repositories\/counts$/, { egg_repositories: { g1: { egg_repository_eggs: 48 }, g2: { egg_repository_eggs: 6 } } }],
  [/^\/api\/admin\/egg-repositories$/, { egg_repositories: { total: 2, per_page: 100, page: 1, data: [{ uuid: 'g1', name: 'Pelican Minecraft', description: null, git_repository: 'https://github.com/pelican-eggs/minecraft.git', credentials: { type: 'none' }, default_nest: { uuid: 'ns', name: 'Minecraft' }, auto_sync: true, last_synced: new Date(Date.now() - 3 * 3600e3).toISOString(), created: '' }, { uuid: 'g2', name: 'Studio eggs', description: 'Our own', git_repository: 'git@github.com:studio/eggs.git', credentials: { type: 'ssh', username: 'git', private_key: 'x' }, default_nest: null, auto_sync: false, last_synced: null, created: '' }] } }],
  ...adminRoutes,
];
for (const size of SIZES) await check('admindevices', devRoutes, '/manage/devices', 'dark', size, (p) => p.getByText('GPU 0').first().waitFor());
await check('admindevnew', devRoutes, '/manage/devices', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'New device' }).click(); await p.getByRole('dialog').waitFor(); await p.waitForTimeout(300); });
for (const size of SIZES) await check('admineggrepos', devRoutes, '/manage/egg-repositories', 'dark', size, (p) => p.getByText('Pelican Minecraft').first().waitFor());
await check('admineggreponew', devRoutes, '/manage/egg-repositories', 'light', SIZES[0], async (p) => { await p.getByRole('button', { name: 'New repository' }).click(); await p.getByRole('dialog').waitFor(); await p.getByRole('radio', { name: 'SSH key' }).click(); await p.waitForTimeout(300); });
const repoEggRoutes = [
  [/^\/api\/admin\/egg-repositories\/g1\/eggs(\?.*)?$/, { egg_repository_eggs: { total: 4, per_page: 100, page: 1, data: [
    { uuid: 're1', path: 'java/paper/egg-paper.json', exported_egg: { name: 'Paper', author: 'parker@pterodactyl.io' } },
    { uuid: 're2', path: 'java/purpur/egg-purpur.json', exported_egg: { name: 'Purpur', author: 'purpur@purpurmc.org' } },
    { uuid: 're3', path: 'java/fabric/egg-fabric.json', exported_egg: { name: 'Fabric', author: 'support@pterodactyl.io' } },
    { uuid: 're4', path: 'bedrock/egg-bedrock.json', exported_egg: { name: 'Bedrock Dedicated', author: 'support@pterodactyl.io' } }] } }],
  [/^\/api\/admin\/nests(\?.*)?$/, { nests: { total: 2, per_page: 100, page: 1, data: [{ uuid: 'ns', name: 'Minecraft' }, { uuid: 'ns2', name: 'Bedrock' }] } }],
  ...devRoutes,
];
await check('adminrepoeggs', repoEggRoutes, '/manage/egg-repositories', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Actions for Pelican Minecraft' }).click(); await p.getByRole('menuitem', { name: 'Eggs and install…' }).click(); await p.getByRole('checkbox', { name: 'Install Purpur' }).click(); await p.waitForTimeout(300); });
const png = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><rect width="28" height="28" fill="#f97316"/></svg>');
const assetRoutes = [
  [/^\/api\/admin\/assets(\?.*)?$/, { assets: { total: 4, per_page: 100, page: 1, data: [
    { name: 'emails', url: '/assets/emails', size: 0, is_directory: true, created: '1970-01-01T00:00:00Z' },
    { name: 'images', url: '/assets/images', size: 0, is_directory: true, created: '1970-01-01T00:00:00Z' },
    { name: 'logo.svg', url: png, size: 3481, is_directory: false, created: new Date(Date.now() - 2 * 86400e3).toISOString() },
    { name: 'terms-2026.pdf', url: '/assets/terms-2026.pdf', size: 184320, is_directory: false, created: new Date(Date.now() - 9 * 86400e3).toISOString() },
  ] } }],
  ...adminRoutes,
];
for (const size of SIZES) await check('adminassets', assetRoutes, '/manage/assets', 'dark', size, (p) => p.getByText('terms-2026.pdf').first().waitFor());
const ecRoutes = [
  [/^\/api\/admin\/egg-configurations(\?.*)?$/, { egg_configurations: { total: 3, per_page: 100, page: 1, data: [
    { uuid: 'c1', name: 'Defaults', description: 'Everyone gets a firewall', order: 0, matcher: { type: 'all' }, config_features: { firewall: true, private_network: null }, created: '' },
    { uuid: 'c2', name: 'Modded packs', description: null, order: 10, matcher: { type: 'or', matchers: [{ type: 'eggs', eggs: ['a', 'b', 'c'] }, { type: 'nests', nests: ['x'] }] }, config_startup: { allow_custom_startup_command: true }, config_allocations: { }, created: '' },
    { uuid: 'c3', name: 'Helsinki lockdown', description: 'No private network outside Frankfurt', order: 20, matcher: { type: 'and', matchers: [{ type: 'nodes', nodes: ['n1'] }, { type: 'not', matcher: { type: 'locations', locations: ['l1'] } }] }, config_features: { firewall: null, private_network: false }, config_routes: { order: [] }, created: '' },
  ] } }],
  ...adminRoutes,
];
for (const size of SIZES) await check('admineggcfg', ecRoutes, '/manage/egg-configurations', 'dark', size, (p) => p.getByText('Modded packs').first().waitFor());
await check('admineggcfgedit', [[/^\/api\/admin\/nests(\?.*)?$/, { nests: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'ns', name: 'Minecraft' }] } }], [/^\/api\/admin\/nests\/ns\/eggs(\?.*)?$/, { eggs: { total: 3, per_page: 100, page: 1, data: [{ uuid: 'a', name: 'Fabric' }, { uuid: 'b', name: 'Forge' }, { uuid: 'c', name: 'NeoForge' }] } }], ...ecRoutes], '/manage/egg-configurations', 'dark', SIZES[0], async (p) => { await p.getByRole('button', { name: 'Actions for Defaults' }).click(); await p.getByRole('menuitem', { name: 'Edit…' }).click(); await p.getByRole('dialog').waitFor(); await p.getByRole('radio', { name: 'Eggs' }).click(); await p.getByRole('checkbox', { name: 'Forge', exact: true }).click(); await p.getByRole('switch', { name: 'Owners pick their own ports' }).click(); await p.waitForTimeout(300); });
// wide screens: pages stop at 1440px and sit in the middle (owner, 2026-11-16)
const WIDE = [2560, 1440, 'wide'];
await check('wide-home', serverRoutes, '/', 'dark', WIDE, (p) => p.getByText('Your servers').waitFor());
await check('wide-server', serverRoutes, '/servers/10000000', 'dark', WIDE, (p) => p.getByText('Recent events').first().waitFor());
await check('wide-admin', adminRoutes, '/manage', 'dark', WIDE, (p) => p.getByText('Node health').first().waitFor());
await check('trash', serverRoutes, '/servers/10000000/files?tab=trash', 'dark', SIZES[0], (p) => p.getByText('old-spawn').waitFor());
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
    await p.waitForTimeout(250);
    await p.getByRole('menu').waitFor();
  });
}
// ---- round 4: phone, desktop and 4K for every page touched ----
for (const size of SIZES3) {
  await check('r4-server', serverRoutes, '/servers/10000000', 'dark', size, (p) => p.getByText('Recent events').first().waitFor());
  await check('r4-health', serverRoutes, '/servers/10000000', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'Details' }).first().click();
    await p.getByRole('dialog').waitFor();
    await p.waitForTimeout(1200);
  });
  await check('r4-quicktype', serverRoutes, '/servers/10000000', 'dark', size, async (p) => {
    const box = p.getByRole('combobox', { name: 'Command' });
    await box.waitFor();
    await p.waitForFunction(() => !document.querySelector('.cmd input')?.disabled);
    await box.fill('/');
    await p.locator('.sug li').first().waitFor();
    await p.waitForTimeout(300);
  });
  await check('r4-activity', serverRoutes, '/servers/10000000/activity', 'dark', size, (p) => p.getByText('Today').first().waitFor());
  await check('r4-filesmenu', serverRoutes, '/servers/10000000/files', 'dark', size, async (p) => {
    const row = p.locator('.ftbl .tr:not(.h)').nth(2);
    await row.waitFor();
    await row.click({ button: 'right' });
    await p.getByRole('menu').waitFor();
    await p.waitForTimeout(300);
  });
  await check('r4-schedempty', [[/^\/api\/client\/servers\/10000000\/schedules(\?.*)?$/, { schedules: { total: 0, per_page: 100, page: 1, data: [] } }], ...serverRoutes], '/servers/10000000/schedules', 'dark', size, (p) => p.getByText('Put your server on autopilot').waitFor());
  await check('r4-marketbrowse', marketRoutes, '/market?category=plugin', 'dark', size, async (p) => {
    if (size[2] === 'phone') {
      await p.getByRole('link', { name: 'LuckPerms', exact: true }).first().waitFor();
      await p.getByRole('button', { name: /^Filters/ }).click();
      await p.getByRole('checkbox', { name: 'SpigotMC' }).waitFor();
      await p.getByRole('button', { name: /^Filters/ }).click();
    } else await p.getByRole('checkbox', { name: 'SpigotMC' }).waitFor();
  });
  await check('r4-marketitem', marketRoutes, '/market/modrinth/warpmaster?category=plugin', 'dark', size, (p) => p.getByText('Restart the server after installing.').waitFor());
  await check('r4-adminrole', roleRoutes, '/manage/roles/r1', 'dark', size, (p) => p.getByText('Admin permissions').first().waitFor());
  await check('r4-admin', adminRoutes, '/manage', 'dark', size, (p) => p.getByText('Setup checklist').first().waitFor());
  // Phase G: admin System, Extensions management, Database agents, Backup policies
  const gRoutes = [
    [/^\/api\/admin\/system\/health\/general$/, { local_time: '2026-11-18T08:00:00Z', ntp_offsets: { 'pool.ntp.org': { offset_micros: 1800 } }, migrations: { total: 41, applied: 41, extensions: { h0: { total: 6, applied: 6 } } } }],
    [/^\/api\/admin\/system\/health\/nodes$/, { desync_nodes: { total: 0, per_page: 50, page: 1, data: [] }, failed_nodes: 0 }],
    [/^\/api\/admin\/system\/updates\/nodes$/, { outdated_nodes: { total: 1, per_page: 50, page: 1, data: [{ current_version: '1.2.9', latest_version: '1.3.0', update_available: true, upgradable: true, source: 'daemon', node: { uuid: 'n1', name: 'node1' } }] }, failed_nodes: 0 }],
    [/^\/api\/admin\/system\/updates\/history$/, { version_history: { panel: [{ version: '1.2.9', timestamp: '2026-11-01T00:00:00Z' }, { version: '1.2.8', timestamp: '2026-10-12T00:00:00Z' }], extensions: { 'com.ofekassiag.h0rizon': [{ version: '1.0.0', timestamp: '2026-11-17T22:00:00Z' }] } } }],
    [/^\/api\/admin\/system\/updates$/, { update_information: { panel_version: '1.2.9', latest_panel_version: '1.3.0', latest_wings_version: '1.3.0', latest_db_agent_version: '0.4.0', extensions: { 'com.ofekassiag.h0rizon': { type: 'update_available', version: '1.0.0', latest_version: '1.1.0', changes: ['Poor health in the bell', 'Faster health refresh'] } } } }],
    [/^\/api\/admin\/system\/debug$/, { enabled: false, default: false }],
    [/^\/api\/admin\/system\/telemetry$/, { telemetry: { uuid: '0000', panel: { version: '1.2.9', architecture: 'aarch64' }, resources: { users: { total: 4 }, servers: { total: 3 } } } }],
    [/^\/api\/admin\/system\/overview$/, { container_type: 'official_heavy' }],
    [/^\/api\/admin\/extensions\/manage\/status$/, { is_building: true, running_panel_version: '1.2.9', supervisor: { state: { type: 'building' }, build_id: 4, log_len: 10 }, pending_extensions: [], removed_extensions: [] }],
    [/^\/api\/admin\/extensions\/manage\/logs$/, { offset: 120, data: '   Compiling com_ofekassiag_h0rizon v1.0.0\n   Compiling panel v1.2.9\n', eof: false }],
    [/^\/api\/admin\/extensions$/, { extensions: [{ package_name: 'com.ofekassiag.h0rizon', description: 'H0rizon backend', authors: ['ofek'], version: '1.0.0', metadata_toml: { package_name: 'com.ofekassiag.h0rizon', name: 'H0rizon', panel_version: '1.2.9' } }, { package_name: 'com.example.tickets', description: 'Support tickets', authors: ['someone'], version: '0.3.1', metadata_toml: { package_name: 'com.example.tickets', name: 'Tickets', panel_version: '1.2.9' } }], disabled: [], pending_disabled: [], failed: {}, management_disabled: false }],
    [/^\/api\/admin\/database-agent-hosts\/capacities$/, { allocated: { ag1: { instances: 3, cpu: 150, memory: 5900, disk: 12000 } } }],
    [/^\/api\/admin\/database-agent-hosts$/, { database_agent_hosts: { total: 1, per_page: 100, page: 1, data: [{ uuid: 'ag1', name: 'db-box', deployment_enabled: true, maintenance_enabled: false, url: 'https://db.example.com', memory: 8192, disk: 40960, types: { postgres: { enabled: true }, mariadb: { enabled: true }, redis: { enabled: true } }, created: '2026-11-01T00:00:00Z' }] } }],
    [/^\/api\/admin\/database-agent-hosts\/ag1\/system\/overview$/, { version: '0.4.0', local_time: '', container_type: 'official', cpu: { name: '', brand: 'Ampere', vendor_id: '', frequency_mhz: 0, cpu_count: 4 }, memory: { total_bytes: 8 * 1024 ** 3, free_bytes: 0, used_bytes: 3 * 1024 ** 3, used_bytes_process: 0 }, instances: { total: 3, online: 3, offline: 0 }, architecture: 'aarch64', kernel_version: '' }],
    [/^\/api\/admin\/database-agent-hosts\/ag1\/capacity$/, { limits: { memory: 8192, disk: 40960 }, allocated: { instances: 2, cpu: 100, memory: 1536, disk: 4096 }, instances: [{ uuid: 'i1', name: 'shop-db', server_uuid: 's1', server_name: 'survival-smp', cpu: 50, memory: 1024, disk: 2048 }, { uuid: 'i2', name: 'cache', server_uuid: 's2', server_name: 'creative-plots', cpu: 50, memory: 512, disk: 2048 }] }],
    [/^\/api\/admin\/database-agent-hosts\/ag1\/upgrade$/, { current_version: '0.4.0', latest_version: '0.4.1', update_available: true, upgradable: true, source: 'daemon' }],
    [/^\/api\/admin\/database-agent-templates$/, { database_agent_templates: { total: 0, per_page: 100, page: 1, data: [] } }],
    [/^\/api\/admin\/system-backup-policies\/latest-runs$/, { latest_runs: { bp1: { uuid: 'r1', manual: false, occurrence: '', total_targets: 12, pending_targets: 0, running_targets: 0, successful_targets: 10, failed_targets: 1, skipped_targets: 1, completed: '2026-11-18T03:12:00Z', created: '2026-11-18T03:00:00Z' }, bp2: { uuid: 'r2', manual: true, occurrence: '', total_targets: 6, pending_targets: 2, running_targets: 1, successful_targets: 3, failed_targets: 0, skipped_targets: 0, created: '2026-11-18T08:01:00Z' } } }],
    [/^\/api\/admin\/system-backup-policies$/, { system_backup_policies: { total: 2, per_page: 100, page: 1, data: [
      { uuid: 'bp1', backup_configuration: { uuid: 'bc1', name: 'S3 bucket' }, name: 'Nightly nodes', enabled: true, kind: 'server', cron: '0 0 3 * * *', retention: { count: 7, days: 0, daily: 0, weekly: 4, monthly: 2, yearly: 0 }, parallelism: 2, total_nodes: 2, total_database_agent_hosts: 0, total_locations: 0, total_servers: 0, total_backups: 84, created: '' },
      { uuid: 'bp2', backup_configuration: null, name: 'Databases every 6 h', enabled: true, kind: 'database_instance', cron: '0 0 */6 * * *', retention: { count: 12, days: 0, daily: 0, weekly: 0, monthly: 0, yearly: 0 }, parallelism: 1, total_nodes: 0, total_database_agent_hosts: 1, total_locations: 1, total_servers: 0, total_backups: 40, created: '' },
    ] } }],
    ...adminRoutes,
  ];
  await check('r4-system', gRoutes, '/manage/system', 'dark', size, (p) => p.getByText('Version history').waitFor());
  await check('r4-extensions', gRoutes, '/manage/extensions', 'dark', size, async (p) => {
    await p.getByText('Tickets').first().waitFor();
    await p.getByRole('button', { name: 'Build log' }).click();
    await p.waitForTimeout(600);
  });
  await check('r4-dbagents', gRoutes, '/manage/database-agents', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'Open db-box' }).click();
    await p.getByText('shop-db').waitFor();
    await p.waitForTimeout(300);
  });
  await check('r4-policies', gRoutes, '/manage/backup-policies', 'dark', size, async (p) => {
    await p.getByText('Databases every 6 h').waitFor();
  });
  // Phase G leftovers: an agent's Backups and Configuration, a policy run opened to its targets
  const g2Routes = [
    [/^\/api\/admin\/database-agent-hosts\/ag1\/backups/, { backups: { total: 14, per_page: 20, page: 1, data: [
      { uuid: 'b1', name: 'shop-db · nightly', is_successful: true, bytes: 48_234_496, created: '2026-11-18T03:00:00Z', completed: '2026-11-18T03:01:00Z' },
      { uuid: 'b2', name: 'cache · nightly', is_successful: false, bytes: 0, created: '2026-11-18T03:00:00Z', completed: '2026-11-18T03:00:20Z' },
      { uuid: 'b3', name: 'shop-db · nightly', is_successful: true, bytes: 47_900_000, created: '2026-11-17T03:00:00Z', completed: '2026-11-17T03:01:00Z' },
    ] }, failed: 1, failed_deletions: 0 }],
    [/^\/api\/admin\/database-agent-hosts\/ag1\/config$/, { config: { debug: false, api: { token: 'x', port: 8090, upload_limit: 1024 }, database: { url: 'x' }, docker: { network: { name: 'calagopus_db', interface: 'cg0' }, registries: {} }, limits: { max_instances: 20 }, socket_dir: '/run/db' }, locked_paths: ['socket_dir', 'api.token', 'api.bind'] }],
    [/^\/api\/admin\/system-backup-policies\/bp1\/runs$/, { runs: { total: 2, per_page: 10, page: 1, data: [
      { uuid: 'r1', manual: false, occurrence: '', total_targets: 12, pending_targets: 0, running_targets: 0, successful_targets: 10, failed_targets: 1, skipped_targets: 1, completed: '2026-11-18T03:12:00Z', created: '2026-11-18T03:00:00Z' },
      { uuid: 'r0', manual: false, occurrence: '', total_targets: 12, pending_targets: 0, running_targets: 0, successful_targets: 12, failed_targets: 0, skipped_targets: 0, completed: '2026-11-17T03:11:00Z', created: '2026-11-17T03:00:00Z' },
    ] } }],
    [/^\/api\/admin\/system-backup-policies\/bp1\/runs\/r1\/targets/, { targets: { total: 12, per_page: 100, page: 1, data: [
      { uuid: 't1', server: { uuid: 's1', name: 'survival-smp' }, status: 'failed', server_backup_successful: null, reason: 'server_busy', updated: '' },
      { uuid: 't2', server: { uuid: 's2', name: 'creative-plots' }, status: 'skipped', server_backup_successful: null, reason: 'node_maintenance', updated: '' },
      ...['lobby', 'skywars', 'bedwars', 'modded-test', 'halloween-event', 'build-team'].map((n, i) => ({ uuid: `t${i + 3}`, server: { uuid: `s${i + 3}`, name: n }, status: 'dispatched', server_backup_successful: true, reason: null, updated: '' })),
    ] } }],
    ...gRoutes,
  ];
  await check('r4-dbagentcfg', g2Routes, '/manage/database-agents', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'Open db-box' }).click();
    await p.getByRole('radio', { name: 'Backups' }).click();
    await p.getByText('cache · nightly').waitFor();
    await p.waitForTimeout(300);
  });
  await check('r4-dbagentcfg2', g2Routes, '/manage/database-agents', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'Open db-box' }).click();
    await p.getByRole('radio', { name: 'Configuration' }).click();
    await p.getByLabel('Database agent config').waitFor();
    await p.waitForTimeout(300);
  });
  await check('r4-policyrun', g2Routes, '/manage/backup-policies', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'Runs' }).first().click();
    await p.getByRole('button', { name: /10\/12 done/ }).click();
    await p.getByText('Failed: the server was busy').waitFor();
    await p.waitForTimeout(300);
  });
  // Phase F: marketplace badges and home layout (admin), and badges / Official on the marketplace itself
  const sBadges = [
    { slug: 'staff-pick', name: 'Staff pick', color: 'accent', icon: 'star', builtin: true, position: 0, items: [{ provider: 'modrinth', project_id: 'warpmaster' }, { provider: 'modrinth', project_id: 'coreprotect' }, { provider: 'preset', project_id: 'cozy-survival' }] },
    { slug: 'verified', name: 'Verified', color: 'ok', icon: 'check', builtin: true, position: 1, items: [{ provider: 'modrinth', project_id: 'luckperms' }] },
    { slug: 'new', name: 'New', color: 'teal', icon: 'spark', builtin: true, position: 2, items: [] },
    { slug: 'popular', name: 'Popular', color: 'warn', icon: 'bolt', builtin: true, position: 3, items: [{ provider: 'modrinth', project_id: 'chunky' }] },
    { slug: 'server-of-the-week', name: 'Server of the week', color: 'violet', icon: 'globe', builtin: false, position: 4, items: [] },
  ];
  const showRoutes = [
    [/^\/api\/admin\/h0rizon\/market\/badges$/, { badges: sBadges }],
    [/^\/api\/admin\/h0rizon\/market\/layout$/, { layout: { hero: { off: false }, shelves: [{ kind: 'featured', title: 'Our picks' }, { kind: 'presets' }, { kind: 'trending' }, { kind: 'popular', hidden: true }, { kind: 'new' }, { kind: 'updated', hidden: true }] } }],
    [/^\/api\/client\/h0rizon\/market\/modrinth\/projects\/(warpmaster|coreprotect)$/, { project_id: 'x', title: 'Warp Master' }],
    ...marketRoutes,
    ...adminRoutes,
  ];
  await check('r4-badges', showRoutes, '/manage/market/badges', 'dark', size, async (p) => {
    await p.getByLabel('Name').waitFor();
    await p.getByRole('radio', { name: 'Pink' }).click();
    await p.waitForTimeout(600);
  });
  await check('r4-homelayout', showRoutes, '/manage/market/layout', 'dark', size, async (p) => {
    await p.getByLabel('Title for Featured').waitFor();
    await p.getByRole('button', { name: 'Move Trending up' }).click();
    await p.waitForTimeout(700);
  });
  const mkRoutes = [
    [/^\/api\/client\/h0rizon\/market\/badges$/, { badges: sBadges.map(({ slug, name, color, icon }) => ({ slug, name, color, icon })), on: { 'modrinth:warpmaster': ['staff-pick'], 'modrinth:coreprotect': ['staff-pick', 'popular'], 'modrinth:luckperms': ['verified'], 'modrinth:chunky': ['popular'], 'preset:cozy-survival': ['staff-pick'] } }],
    [/^\/api\/client\/h0rizon\/market\/presets$/, { presets: [{ ...mPreset('skyblock-classic', 'Skyblock Classic', 'H0rizon team', '9 plugins · 1 world', 'paper', '1.21.4', 2100), official: true }, mPreset('cozy-survival', 'Cozy Survival', 'Alex', '14 plugins · land claims, economy', 'paper', '1.21.4', 1600), mPreset('minigame-lobby', 'Minigame Lobby', 'NovaDev', '11 plugins · 3 worlds · parkour', 'purpur', '1.21.4', 880)], total: 3 }],
    ...marketRoutes,
  ];
  const pmRoutes = [
    [/^\/api\/client\/h0rizon\/market\/modrinth\/search/, { hits: mHits, total_hits: mHits.length, offset: 0 }],
    [/^\/api\/client\/h0rizon\/market\/modrinth\/projects\/[^/]+\/versions/, { versions: [{ id: 'v1', name: '1', version_number: '1.0', version_type: 'release', game_versions: ['1.21.10', '1.21.4', '1.21.3', '1.21.1', '1.20.6'], loaders: ['paper'], date_published: '2026-11-01T00:00:00Z', files: [] }] }],
    ...mkRoutes,
    ...adminRoutes,
  ];
  await check('r4-officialpresets', pmRoutes, '/manage/market/presets', 'dark', size, async (p) => {
    await p.getByRole('radio', { name: /Start from scratch/ }).click();
    await p.getByLabel('Name').fill('Cozy Survival');
    await p.getByLabel('One line about it').fill('Land claims, an economy and a friendly spawn');
    await p.getByRole('button', { name: 'Add Warp Master' }).click();
    await p.getByRole('button', { name: 'Remove Warp Master' }).waitFor();
    await p.getByRole('button', { name: 'Add LuckPerms' }).click();
    await p.getByRole('button', { name: 'Remove LuckPerms' }).waitFor();
    await p.waitForTimeout(500);
  });
  await check('r4-marketbadges', mkRoutes, '/market', 'dark', size, async (p) => {
    await p.getByText('New this week').waitFor();
    await p.getByText('Staff pick').first().waitFor();
    await p.waitForTimeout(600);
  });
  // Phase E: one create-server wizard. Self-serve New server (a non-admin with a plan), Import in New instance,
  // and the admin stepper's Software step (the same shared step)
  const selfRoutes = [
    [/^\/api\/client\/account$/, { user: { ...user, admin: false, role: null } }],
    [/^\/api\/client\/h0rizon\/servers\/quota$/, { enabled: true, max_servers: 2, used: 1, plan: { memory_mb: 4096, disk_mb: 20480, cpu_percent: 200, backups: 3 } }],
    ...serverRoutes,
  ];
  await check('r4-newserver', selfRoutes, '/', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'New server' }).first().click();
    const d = p.getByRole('dialog', { name: 'New server' });
    await d.getByRole('option').first().waitFor();
    await p.waitForTimeout(1000);
  });
  await check('r4-newserver2', selfRoutes, '/', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'New server' }).first().click();
    const d = p.getByRole('dialog', { name: 'New server' });
    await d.getByRole('option').first().waitFor();
    await d.getByRole('button', { name: 'Continue' }).click();
    await d.getByLabel('Server name').fill('Skyblock with friends');
    await p.waitForTimeout(1000);
  });
  // Dialog motion (2026-11-25): the step body slides in from the side it came from (printed as MOTION lines)
  await check('motion-steps', selfRoutes, '/', 'dark', size, async (p) => {
    await p.getByRole('button', { name: 'New server' }).first().click();
    const d = p.getByRole('dialog', { name: 'New server' });
    await d.getByRole('option').first().waitFor();
    const body = () => d.evaluate((el) => { const b = el.querySelector('.h0-step'); return b && { cls: b.className, anim: getComputedStyle(b).animationName }; });
    const first = await body();
    await d.getByRole('button', { name: 'Continue' }).click();
    const fwd = await body();
    await d.getByLabel('Server name').fill('Skyblock with friends');
    await d.getByRole('button', { name: 'Back' }).click();
    const back = await body();
    console.log('MOTION', 'newserver-steps', JSON.stringify({ first, fwd, back }));
    await p.waitForTimeout(400);
  });
  await check('r4-instimport', instRoutes, '/servers/10000000/instances', 'dark', size, async (p) => {
    await p.getByText('Modded test').first().waitFor();
    await p.getByRole('button', { name: 'New instance' }).first().click();
    const d = p.getByRole('dialog', { name: 'New instance' });
    await d.getByRole('radio', { name: /Import/ }).click();
    await d.getByLabel('Zip to import').setInputFiles({ name: 'my-old-server.zip', mimeType: 'application/zip', buffer: Buffer.from('PK') });
    await p.waitForTimeout(1000);
  });
  // Search all (Ctrl K): servers + quick look, `/` deep file search with the first lines, `>` console mode
  const palRoutes = [
    [/^\/api\/client\/servers\/[^/]+\/files\/search$/, { entries: [
      { name: 'plugins/Skywars/config.yml', size: 2140, modified: '2026-11-17T10:00:00Z', directory: false },
      { name: 'plugins/Skywars', size: 0, modified: '2026-11-17T10:00:00Z', directory: true },
      { name: 'world_skyblock/level.dat', size: 18400, modified: '2026-11-16T10:00:00Z', directory: false },
    ] }],
    [/^\/api\/client\/servers\/[^/]+\/files\/contents/, { raw: '# Skywars arenas\narena:\n  name: sky-islands\n  players: 8\n  chests: refill-every-3m\nlobby:\n  world: lobby\n  x: 0\n  y: 64\n  z: 0\n' }],
    ...serverRoutes,
  ];
  const openPal = async (p, text) => {
    await p.getByRole('combobox', { name: 'Command' }).waitFor();
    await p.keyboard.press('Control+k');
    const box = p.getByRole('combobox', { name: 'Search all' });
    await box.waitFor();
    if (text) await box.pressSequentially(text, { delay: 20 });
  };
  await check('r4-palette', palRoutes, '/servers/10000000', 'dark', size, async (p) => {
    await openPal(p, '');
    await p.waitForTimeout(900);
  });
  await check('r4-palfiles', palRoutes, '/servers/10000000', 'dark', size, async (p) => {
    await openPal(p, '/sky');
    await p.locator('.h0-cp-peek').waitFor({ timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(500);
  });
  await check('r4-palconsole', palRoutes, '/servers/10000000', 'dark', size, async (p) => {
    await openPal(p, '>');
    await p.getByRole('combobox', { name: 'Command' }).last().pressSequentially('gam', { delay: 20 });
    await p.waitForTimeout(400);
  });
  // the frame stays: scroll the content (desktop) or the window (phone) to the bottom, chrome must still show
  await check('frame-market', marketRoutes, '/market', 'dark', size, async (p) => {
    await revealMarketplaceShelves(p);
    await p.evaluate(() => { document.getElementById('main')?.scrollTo(0, 99999); window.scrollTo(0, 99999); });
    await p.waitForTimeout(500);
  });
  await check('frame-admin', adminRoutes, '/manage', 'dark', size, async (p) => {
    await p.getByText('Setup checklist').first().waitFor();
    await p.evaluate(() => { document.getElementById('main')?.scrollTo(0, 99999); window.scrollTo(0, 99999); });
    await p.waitForTimeout(500);
  });
}

// Home › Servers (table) and Shared (access passes): two own servers and two shared ones.
{
  const fleet = [
    ...servers.map((x) => ({ ...x, location_name: 'Frankfurt' })),
    srv(4, 'friends-survival', { is_owner: false, location_name: 'Amsterdam', permissions: ['control.console', 'control.start', 'files.read', 'backups.read'] }),
    srv(5, 'build-team', { is_owner: false, location_name: 'Frankfurt', permissions: ['*'] }),
  ];
  const fleetRoutes = [[/^\/api\/client\/servers$/, { servers: { total: fleet.length, per_page: 100, page: 1, data: fleet } }], ...serverRoutes];
  for (const size of SIZES3) {
    await check('r4-servers', fleetRoutes, '/servers', 'dark', size, (p) => p.getByRole('main').getByText('friends-survival').waitFor());
    await check('r4-shared', fleetRoutes, '/shared', 'dark', size, (p) => p.getByText('Some access').waitFor());
  }
}

// ---- brief C (plan.md §3 Home and shell, Server overview): phone, desktop and 4K ----
{
  const lim = { feature_limits: { allocations: 3, databases: 3, backups: 3, schedules: 10 } };
  const cServers = [srv(1, 'survival-smp', lim), srv(2, 'creative-plots', lim), srv(3, 'modded-fabric', { ...lim, egg: { name: 'Fabric' } })];
  const cRoutes = [
    [/^\/api\/client\/servers$/, { servers: { total: 3, per_page: 100, page: 1, data: cServers } }],
    [/^\/api\/client\/servers\/30000000\/resources$/, res('starting', 4.1 * 1024 ** 3)],
    [/^\/api\/client\/servers\/30000000\/websocket$/, { token: 'test', url: 'wss://node.example/api/servers/4/ws' }],
    [/^\/api\/client\/servers\/20000000\/files\/contents$/, { raw: 'motd=Creative\nmax-players=20\n' }],
    [/^\/api\/client\/servers\/[0-9]+\/schedules\/s1\/steps$/, { schedule_steps: [{ uuid: 'b1', order: 1, created: '', error: null, action: { type: 'create_backup', name: 'nightly', foreground: false, ignore_failure: false } }] }],
    [/^\/api\/client\/servers\/10000000\/activity$/, { activities: { total: 1, per_page: 3, page: 1, data: [
      { event: 'h0rizon:market.install', data: { title: 'Warp Master', version: '2.4.1', kind: 'plugin', action: 'install' }, user: { username: 'Alex' }, impersonator: null, is_api: false, ip: null, created: new Date(Date.now() - 240_000).toISOString() }] } }],
  ];
  const homeC = [...cRoutes, ...marketRoutes, ...serverRoutes];
  for (const size of SIZES3) {
    await check('c-home', homeC, '/', 'dark', size, async (p) => {
      await p.getByText('Loading 112 mods…').waitFor();
      await p.getByText(/keeps 3/).first().waitFor();
      await p.getByText('Alex installed Warp Master 2.4.1').waitFor();
      await p.getByRole('region', { name: 'Picked for your servers' }).getByText('Skyblock Classic').waitFor();
    });
    await check('c-edit', homeC, '/servers/10000000', 'dark', size, async (p) => {
      await p.getByText('Usage and players').waitFor();
      if (size[2] === 'phone') return;
      await p.getByRole('button', { name: 'Edit' }).click();
      await p.getByRole('menuitem', { name: /Copy address/ }).waitFor();
    });
    await check('c-profiles', homeC, '/', 'dark', size, async (p) => {
      if (size[2] === 'phone') return p.getByText('Your servers').first().waitFor();
      await p.getByRole('button', { name: 'Profiles' }).click();
      await p.getByRole('menuitem', { name: 'Sign out' }).waitFor();
    });
    await check('c-palette', homeC, '/', 'dark', size, async (p) => {
      await p.getByText('Your servers').first().waitFor();
      await p.keyboard.press('Control+k');
      await p.getByRole('combobox', { name: 'Search all' }).fill('whitel');
      await p.getByRole('option', { name: /^whitelist/ }).first().waitFor();
    });
    await check('c-seewhen', homeC, '/servers/10000000', 'dark', size, async (p) => {
      await p.getByText('Usage and players').waitFor();
      await p.evaluate(() => window.dispatchEvent(new CustomEvent('h0:usage-jump', { detail: { key: 'mem' } })));
      await p.waitForTimeout(1200);
    });
  }
}

// Brief E (plan §3): item page Reviews / Alternatives / Report, the FEATURED PRESET hero, rich descriptions, the creator
// page's More menu and On your servers, Content's Versions and Recently changed, the schedule editor's new steps, and
// the notification settings and crash actions (a full-height sheet on phones). Phone, desktop and 4K.
{
  const ago = (m) => new Date(Date.now() - m * 60_000).toISOString();
  const reviews = [/\/market\/modrinth\/projects\/warpmaster\/reviews$/, { summary: { avg: 4.6, count: 3, dist: [0, 0, 1, 0, 2] }, reviews: [
    { id: 'r1', user_name: 'Alex', rating: 5, body: 'Set up in a minute, the warps menu is great.', verified_install: true, created_at: ago(600), mine: false },
    { id: 'r2', user_name: 'Mia', rating: 3, body: 'Works, but I wish homes had icons.', verified_install: false, created_at: ago(3000), mine: false }] }];
  const library = [/^\/api\/client\/h0rizon\/market\/library$/, { items: [{ provider: 'modrinth', project_id: 'warpmaster', category: 'plugin', server: '10000000', instance: null, version_id: 'v', version_number: '2.4.1', path: 'plugins/WarpMaster.jar', size: 1, origin: 'marketplace' }] }];
  const notifs = [/^\/api\/client\/h0rizon\/notifications$/, { items: [
    { id: 1, kind: 'crash', title: 'survival-smp crashed', body: 'It ran out of memory. Wings restarts it if crash detection is on.', link: '/servers/10000000', server_uuid: '10000000-0000-0000-0000-000000000000', created: ago(12), read: false },
    { id: 2, kind: 'setup_ready', title: 'creative-plots is ready', body: 'Paper 1.21.4 is installed.', link: '/servers/20000000', server_uuid: '20000000-0000-0000-0000-000000000000', created: ago(90), read: false },
    { id: 3, kind: 'backup', title: 'Backup finished', body: 'Nightly backup, 2.1 GB', link: null, server_uuid: null, created: ago(400), read: true },
    { id: 4, kind: 'maintenance', title: 'Node maintenance on Sunday', body: 'node1 restarts at 04:00 for updates.', link: null, server_uuid: null, created: ago(2000), read: true }], unread: 2, next: null }];
  const acct = [/^\/api\/client\/account\/settings$/, { settings: {} }];
  const eMarket = [reviews, library, notifs, acct, ...marketRoutes];
  const eCreator = [library, notifs, acct, ...creatorRoutes];
  const renames = [/^\/api\/client\/servers\/10000000\/activity$/, { activities: { total: 2, per_page: 50, page: 1, data: [
    { event: 'server:file.rename', user: { uuid: 'u2', username: 'Mia' }, is_api: false, is_schedule: false, created: ago(30), data: { directory: '/', files: [{ from: 'plugins/WorldEdit-7.3.6.jar', to: 'plugins/.disabled/WorldEdit-7.3.6.jar' }] } },
    { event: 'h0rizon:market.job.create', user: { uuid: 'u1', username: 'Alex' }, is_api: false, is_schedule: false, created: ago(60 * 24 * 3), data: { kind: 'install' } }] } }];
  const eServer = [renames, notifs, acct, ...serverRoutes];
  for (const size of SIZES3) {
    await check('e-hero', eMarket, '/market', 'dark', size, (p) => p.getByText('FEATURED PRESET').waitFor());
    await check('e-reviews', eMarket, '/market/modrinth/warpmaster?category=plugin', 'dark', size, async (p) => {
      await p.getByRole('tab', { name: /Reviews/ }).click();
      await p.getByText('Set up in a minute').waitFor();
    });
    await check('e-alternatives', eMarket, '/market/modrinth/warpmaster?category=plugin', 'dark', size, async (p) => {
      await p.getByRole('tab', { name: /Alternatives/ }).click();
      await p.locator('.acard.atb .r:not(.h)').first().waitFor();
    });
    await check('e-report', eMarket, '/market/modrinth/warpmaster?category=plugin', 'dark', size, async (p) => {
      await p.getByRole('button', { name: 'Report' }).click();
      await p.getByRole('dialog', { name: /Report Warp Master/ }).waitFor();
    });
    await check('e-creator', eCreator, '/market/creators/h0rizon/u1', 'dark', size, async (p) => {
      await p.getByText('What server owners say').waitFor();
      await p.getByRole('button', { name: 'Report creator' }).click();
      await p.getByRole('dialog', { name: /Report/ }).waitFor();
    });
    await check('e-content', [[/^\/api\/client\/servers\/10000000\/files\/list$/, (req) => files(req)], ...eServer], '/servers/10000000/content', 'dark', size, (p) => p.getByText('Mia turned off WorldEdit').waitFor());
    await check('e-schedsteps', eServer, '/servers/10000000/schedules', 'dark', size, async (p) => {
      await p.getByRole('button', { name: 'Edit Automatic backups' }).click();
      const d = p.getByRole('dialog', { name: 'Edit Automatic backups' });
      await d.getByRole('button', { name: 'Add step' }).click();
      await p.getByRole('menuitem', { name: 'Discord message' }).click();
      await d.getByRole('textbox', { name: 'Message' }).waitFor();
    });
    await check('e-notifs', eServer, '/servers/10000000', 'dark', size, async (p) => {
      await p.getByRole('button', { name: /^Notifications/ }).first().click();
      await p.getByRole('button', { name: 'View log' }).waitFor();
    });
    await check('e-notifset', eServer, '/servers/10000000', 'dark', size, async (p) => {
      await p.getByRole('button', { name: /^Notifications/ }).first().click();
      await p.getByRole('button', { name: 'Notification settings' }).click();
      await p.getByRole('switch', { name: 'Maintenance' }).waitFor();
    });
  }
}

// Brief D: Files quick access details, the Advanced editor's Backups and Server panels and Format, Worlds.
{
  const logEntry = { name: 'latest.log', directory: false, file: true, mode: '', mode_bits: '', size: 81_000, size_physical: 81_000,
    editable: true, inner_editable: false, symlink: false, virtual: false, mime: 'text/plain', created: '2026-11-01T00:00:00Z',
    modified: new Date(Date.now() - 120_000).toISOString() };
  const dRoutes = [
    [/^\/api\/client\/servers\/10000000\/files\/list$/, (req) => new URL(req.url()).searchParams.get('directory') === '/logs'
      ? { is_filesystem_primary: true, is_filesystem_writable: true, is_filesystem_fast: true, uploads: [], entries: { total: 1, per_page: 500, page: 1, data: [logEntry] } }
      : files(req)],
    ...serverRoutes,
  ];
  for (const size of SIZES3)
    await check('d-files', dRoutes, '/servers/10000000/files', 'dark', size, (p) => p.getByText(/^latest\.log · /).first().waitFor());
  for (const size of [SIZES3[0], SIZES3[2]]) {
    await check('d-advanced-backups', dRoutes, '/servers/10000000/files?path=%2Fplugins%2FEssentials&view=advanced', 'dark', size, async (p) => {
      await p.getByRole('navigation', { name: 'Side panel' }).getByRole('button', { name: 'Backups', exact: true }).click();
      await p.getByRole('complementary', { name: 'Backups' }).getByText('Spawn rebuild done').waitFor();
    });
    await check('d-advanced-server', dRoutes, '/servers/10000000/files?path=%2Fplugins%2FEssentials&view=advanced', 'light', size, async (p) => {
      await p.getByRole('button', { name: 'config.yml' }).click();
      await p.getByRole('textbox', { name: 'config.yml' }).waitFor();
      await p.getByRole('button', { name: 'Format' }).waitFor();
      await p.getByRole('navigation', { name: 'Side panel' }).getByRole('button', { name: 'Server', exact: true }).click();
      await p.getByRole('complementary', { name: 'Server' }).getByRole('group', { name: 'Power' }).waitFor();
    });
  }
  for (const size of SIZES3)
    await check('d-worlds', dRoutes, '/servers/10000000/worlds', 'dark', size, (p) => p.getByText('-4172140003311204111').waitFor());
}

// Brief G (plan §3 Settings and Instances): Databases "Connections from",
// extension v1.2 user activity and firewall rule notes; Instances named switch history, the memory estimate and the
// SFTP folder import. Phone, desktop and 4K.
{
  const ago = (ms) => new Date(Date.now() - ms).toISOString();
  const gSettings = [
    [/^\/api\/client\/servers\/10000000\/h0rizon\/subusers\/activity$/, { source: 'server activity', subusers: {
      u1: { last_active: ago(4 * 60_000), joined: true }, u2: { last_active: ago(26 * 3600_000), joined: true }, u3: { last_active: null, joined: false } } }],
    [/^\/api\/client\/servers\/10000000\/h0rizon\/firewall\/notes$/, { rules: [
      { index: 0, key: 'a', note: 'Players' }, { index: 1, key: 'b', note: 'Bot attack 9 Nov' }, { index: 2, key: 'c', note: 'Dynmap, local' }] }],
    ...serverRoutes,
  ];
  for (const size of SIZES3) {
    await check('g-settings-users', gSettings, '/servers/10000000/settings#users', 'dark', size, (p) => p.getByText('Invite sent · not joined yet').waitFor());
    await check('g-settings-fw', gSettings, '/servers/10000000/settings#network', 'light', size, (p) => p.getByText('Bot attack 9 Nov').waitFor({ state: 'attached' }));
  }
  for (const size of SIZES3)
    await check('g-settings-conn', gSettings, '/servers/10000000/settings#databases', 'dark', size, async (p) => {
      await p.getByRole('button', { name: 's12_luckperms', exact: true }).click();
      await p.getByText('Connections from').waitFor();
    });
  const gInst = [
    [/^\/api\/client\/servers\/10000000$/, { server: { ...instRoutes[0][1].server, sftp_host: 'node1.example.com', sftp_port: 2022 } }],
    [/^\/api\/client\/servers\/10000000\/files\/contents$/, (req) => {
      const f = new URL(req.url()).searchParams.get('file');
      const base = instRoutes.find(([re]) => re.test('/api/client/servers/10000000/files/contents'))[1];
      const m = /^\/instances\/([a-z0-9-]+)\/\.h0\/instance\.json$/.exec(f ?? '');
      if (m?.[1] === 'survival') return { raw: JSON.stringify({ ...instMeta.survival, switches: [
        { at: ago(2 * 86400_000), by: 'Alex', from: 'Skyblock 1.21' }, { at: ago(9 * 86400_000), by: 'steve', from: 'Modded test' }] }) };
      if (m?.[1] === 'skyblock') return { raw: JSON.stringify({ ...instMeta.skyblock, switches: [{ at: ago(5 * 86400_000), by: 'Mia', from: 'Survival' }] }) };
      return base(req);
    }],
    ...instRoutes,
  ];
  for (const size of SIZES3) {
    await check('g-instances', gInst, '/servers/10000000/instances', 'dark', size, (p) => p.getByText('by Alex · from Skyblock 1.21').waitFor());
    await check('g-inst-sftp', gInst, '/servers/10000000/instances', 'dark', size, async (p) => {
      await p.getByText('Modded test').first().waitFor();
      await p.getByRole('button', { name: 'New instance' }).first().click();
      const d = p.getByRole('dialog', { name: 'New instance' });
      await d.getByRole('radio', { name: /Import/ }).click();
      await d.getByRole('radio', { name: 'A folder over SFTP', exact: true }).click();
      await d.getByText('steve.10000000').waitFor();
    });
  }
}

// Brief H (plan §5): database servers + Browse tables, Private link, backup folders. Phone, desktop and 4K.
{
  const S = '/api/client/servers/10000000';
  const t = '2026-11-01T00:00:00Z';
  const inst = { uuid: 'i1', update_available: false, type: 'postgres', host: 'db.example.com', port: 5432, name: 'stats', is_locked: false, status: null, memory: 512, swap: 0, disk: 1024, cpu: 100, created: t };
  const cols = ['id', 'name', 'rank', 'joined'];
  const rows = { result: { columns: cols.map((name) => ({ name, type_name: 'text', binary: false })), truncated: false, rows_affected: 0,
    rows: [['1', 'Steve', 'admin', '2026-03-02'], ['2', 'Alex_02', 'builder', '2026-06-14'], ['3', 'Notch', null, '2026-11-14']].map((r) => r.map((v) => v === null ? { type: 'null' } : { type: 'text', value: v, truncated: false })) } };
  const schema = { truncated: false, tables: ['players', 'groups', 'permissions'].map((name, i) => ({ schema: null, name, view: false, row_estimate: [3, 4, 120][i], columns: [] })) };
  const hRoutes = [
    [/\/databases\/instances\/templates$/, { templates: [{ uuid: 'tp1', name: 'Small', description: 'Good for one plugin', type: 'postgres', docker_images: {}, memory: 512, swap: 0, disk: 1024, cpu: 100, version: 1, created: t }] }],
    [/\/databases\/instances$/, { instances: { total: 1, per_page: 100, page: 1, data: [inst] } }],
    [/\/databases\/instances\/i1\/databases$/, { databases: [{ uuid: 'db1', name: 'luckperms', created: t }, { uuid: 'db2', name: 'coreprotect', created: t }] }],
    [/\/databases\/instances\/i1\/users$/, { users: [{ uuid: 'u1', username: 'plugin', password: 'x', databases: [{ database_uuid: 'db1', permission: 'read_write', created: t }] }] }],
    [/\/explorer\/schema$/, schema],
    [/\/explorer\/rows$/, rows],
    [/\/databases\/instances\/i1$/, { instance: inst, live: { suspended: false, utilization: { memory_bytes: 1, memory_limit_bytes: 2, disk_bytes: 1, state: 'running', cpu_absolute: 1, uptime: 1 } } }],
    [/\/backups\/groups$/, { backup_groups: [
      { uuid: 'g1', name: 'Before updates', order: 0, retention: { count: 3, days: 0 }, total_backups: 1, usable_backups: 1, usable_unlocked_backups: 0, created: t },
      { uuid: 'g2', name: 'Events', order: 1, retention: { count: 0, days: 30 }, total_backups: 0, usable_backups: 0, usable_unlocked_backups: 0, created: t }] }],
    ...serverRoutes,
  ];
  const tunOn = [[/\/tunnel$/, { supported: true, tunnel: { name: 'survival', alias: 'survival.h0', address: '10.8.0.2', created: t },
    ports: [{ port: 25565, protocols: ['tcp'], created: t }, { port: 24454, protocols: ['udp'], created: t }], allocation_ports: [25565, 25566],
    outgoing: [{ server_uuid: 's2', server_name: 'creative-plots', name: 'creative', alias: 'creative.h0', address: '10.8.0.3', ports: [{ port: 25565, protocols: ['tcp'], created: t }], created: t }],
    incoming: [{ server_uuid: 's3', server_name: 'lobby', name: 'lobby', alias: 'lobby.h0', address: '10.8.0.4', ports: [], created: t }] }], ...hRoutes];
  const tunOff = [[/\/tunnel$/, { status: 417, body: { errors: ['tunnels are not supported'] } }], [/\/databases\/instances\/templates$/, { templates: [] }], [/\/databases\/instances$/, { instances: { total: 0, per_page: 100, page: 1, data: [] } }], ...serverRoutes];
  void S;
  for (const size of SIZES3) {
    await check('h-dbservers', hRoutes, '/servers/10000000/settings#dbinstances', 'dark', size, async (p) => {
      await p.getByRole('button', { name: 'Open' }).click();
      await p.getByText('luckperms', { exact: true }).waitFor();
    });
    await check('h-browse', hRoutes, '/servers/10000000/settings#dbinstances', 'dark', size, async (p) => {
      await p.getByRole('button', { name: 'Open' }).click();
      await p.getByRole('button', { name: 'Browse tables' }).first().click();
      await p.getByRole('dialog', { name: 'Browse luckperms' }).getByText('Alex_02').waitFor();
    });
    await check('h-dbservers-none', tunOff, '/servers/10000000/settings#dbinstances', 'light', size, (p) => p.getByText('Not available on this panel yet').waitFor());
    await check('h-tunnel', tunOn, '/servers/10000000/settings#tunnel', 'dark', size, (p) => p.getByText('10.8.0.2').waitFor());
    await check('h-tunnel-none', tunOff, '/servers/10000000/settings#tunnel', 'dark', size, (p) => p.getByText('Not available on this panel yet').waitFor());
    await check('h-bkfolders', hRoutes, '/servers/10000000/files?tab=backups', 'dark', size, (p) => p.getByRole('radio', { name: /^Before updates/ }).waitFor());
  }
}

await b.close();
process.exit(bad ? 1 : 0);
