/* Shared base for the Marketplace prototypes: icons, pixel art, mock data, verdicts, shell, toast, popovers. */
const P = {
  chevL: '<path d="m15 18-6-6 6-6"/>', chevR: '<path d="m9 18 6-6-6-6"/>', chevD: '<path d="m6 9 6 6 6-6"/>', chevU: '<path d="m18 15-6-6-6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-7h6v7"/>', box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  store: '<path d="M3 9 4.5 4h15L21 9"/><path d="M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z"/><path d="M5 13v8h14v-8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', check: '<path d="M20 6 9 17l-5-5"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  warn: '<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 18h.01"/>', lib: '<path d="m16 6 4 14M12 6v14M8 8v12M4 4v16"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>', layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 12 10 5 10-5"/><path d="m2 17 10 5 10-5"/>',
  dl: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>', arrowL: '<path d="M19 12H5M12 19l-7-7 7-7"/>', arrowR: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>', spin: '<path d="M21 12a9 9 0 1 1-6.2-8.6"/>', info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  ext: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>', bolt: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>', columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>', star: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"/>',
  compare: '<path d="M8 3v18M16 3v18"/><path d="m4 7 4-4 4 4M12 17l4 4 4-4"/>', eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  bookmark: '<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>', folder: '<path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>', copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  play: '<path d="M6 4l14 8-14 8z"/>', pause: '<path d="M7 4h3v16H7zM14 4h3v16h-3z"/>', heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>',
  thumb: '<path d="M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18.6 21H7"/>', grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>', calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  git: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 8v8M8 6h4a4 4 0 0 1 4 4v0"/>', code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>', share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>', more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>', save: '<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v6h8M7 21v-7h10v7"/>',
};
const ic = (n, s = 16, extra = '') => `<svg ${extra} width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
const hydrate = (root = document) => root.querySelectorAll('[data-ic]').forEach((el) => { el.outerHTML = ic(el.dataset.ic, +el.dataset.s || 16); });
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* pixel identicon and pixel cover */
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function px(name, hue, size = 36, r = 9) {
  let h = hash(name); const cells = [];
  for (let y = 0; y < 6; y++) for (let x = 0; x < 3; x++) { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; if (h % 100 < 52) cells.push([x, y], [5 - x, y]); }
  const fg = `hsl(${hue} 80% 66%)`, bg = `hsl(${hue} 45% 16%)`;
  return `<svg width="${size}" height="${size}" viewBox="-1 -1 8 8" shape-rendering="crispEdges" aria-hidden="true" style="border-radius:${r}px;background:${bg};flex:none"><rect x="-1" y="-1" width="8" height="8" fill="${bg}"/>${cells.map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="${fg}"/>`).join('')}</svg>`;
}
function cover(name, hue, w = 28, hgt = 8) {
  let h = hash(name + 'c'); let out = '';
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; const l = 10 + (h % 7) * 3 + (y > hgt * .7 ? -4 : 0) + (y < hgt * .25 ? 6 : 0); out += `<rect x="${x}" y="${y}" width="1" height="1" fill="hsl(${hue + (h % 30) - 15} 45% ${l}%)"/>`; }
  return `<svg viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="none" shape-rendering="crispEdges" width="100%" height="100%" aria-hidden="true" style="display:block">${out}</svg>`;
}
const fmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.0', '') + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
const mb = (n) => n >= 1024 ? (n / 1024).toFixed(1).replace('.0', '') + ' GiB' : n + ' MiB';
const stars = (r, s = 12) => '<span style="display:inline-flex;gap:1px;vertical-align:middle">' + Array.from({ length: 5 }, (_, i) => `<span style="color:${i < Math.round(r) ? 'var(--amber)' : '#3f3f46'}">${ic('star', s, i < Math.round(r) ? 'fill="currentColor"' : '')}</span>`).join('') + '</span>';

/* ───────── mock data ───────── */
const SERVERS = [
  { id: 'su', name: 'survival-smp', loader: 'Paper', mc: '1.21.4', hue: 45, state: 'Running', mem: 3.7, memMax: 4, players: 3, maxPlayers: 20,
    installed: { essentialsx: '2.20.1', luckperms: '5.4.141', worldedit: '7.3.6', vault: '1.7.3', geyser: '2.5.0', placeholderapi: '2.11.6', dynmap: '3.7', citizens: '2.0.35', tab: '4.1.2', viaversion: '5.1.1', discordsrv: '1.28.0', worldguard: '7.0.12', multiverse: '4.3.12', oldcombat: '2.1.0' },
    updates: { essentialsx: '2.21.0', luckperms: '5.4.145', worldedit: '7.3.8' }, broken: { oldcombat: 'Marked up to 1.20.6' } },
  { id: 'cr', name: 'creative-plots', loader: 'Paper', mc: '1.21.4', hue: 150, state: 'Offline', mem: 0, memMax: 4, players: 0, maxPlayers: 30,
    installed: { plotsquared: '7.4.0', worldedit: '7.3.8', luckperms: '5.4.145', voxelsniper: '8.2' }, updates: {}, broken: {} },
  { id: 'mo', name: 'modded-fabric', loader: 'Fabric', mc: '1.21.1', hue: 320, state: 'Running', mem: 4.2, memMax: 6, players: 5, maxPlayers: 10,
    installed: { fabricapi: '0.110', lithium: '0.13', ferritecore: '7.0' }, updates: { lithium: '0.14' }, broken: {} },
];
const PAPER = ['Paper', 'Purpur', 'Folia', 'Spigot'];
const MC = ['1.20.4', '1.20.6', '1.21', '1.21.1', '1.21.3', '1.21.4'];
const ALL_MC = ['1.18.2', '1.19.4', '1.20.1', '1.20.4', '1.20.6', '1.21', '1.21.1', '1.21.3', '1.21.4'];
const I = (id, name, by, kind, hue, dl, desc, o = {}) => ({ id, name, by, kind, hue, dl, desc, loaders: o.loaders || PAPER, mc: o.mc || MC, ver: o.ver || '1.0.0', src: o.src || 'Modrinth',
  size: o.size || 2, ram: o.ram ?? 20, deps: o.deps || [], upd: o.upd ?? 7, cats: o.cats || [], restart: o.restart ?? true, rating: o.rating ?? 4.5, reviews: o.reviews ?? 120,
  license: o.license || 'GPL-3.0', side: o.side || 'server', tick: o.tick ?? 0.2, conflicts: o.conflicts || [], followers: o.followers ?? Math.round(dl / 300), age: o.age ?? 4, paid: o.paid || false });
const ITEMS = [
  I('spark', 'spark', 'lucko', 'plugin', 350, 9.3e6, 'A profiler that shows which plugin, chunk or entity is eating your memory and CPU.', { ver: '1.10.119', ram: 8, cats: ['Performance', 'Admin'], upd: 3, rating: 4.9, reviews: 812, tick: 0.05, license: 'GPL-3.0', loaders: [...PAPER, 'Fabric', 'NeoForge', 'Forge'] }),
  I('chunky', 'Chunky', 'pop4959', 'plugin', 80, 3.1e6, 'Pre-generates chunks so new areas load without lag spikes.', { ver: '1.4.28', cats: ['Performance', 'World'], loaders: [...PAPER, 'Fabric', 'NeoForge'], rating: 4.8, reviews: 402, tick: 0.1, license: 'GPL-3.0' }),
  I('coreprotect', 'CoreProtect', 'Intelli', 'plugin', 30, 6.2e6, 'Block logging and rollback, so grief can be undone in seconds.', { ver: '23.1', cats: ['Protection', 'Admin'], ram: 60, rating: 4.8, reviews: 655, tick: 0.4, license: 'Artistic-2.0' }),
  I('griefprevention', 'GriefPrevention', 'RoboMWM', 'plugin', 200, 2.9e6, 'Players claim land with a golden shovel. No staff needed.', { ver: '16.18.4', cats: ['Protection'], src: 'SpigotMC', rating: 4.6, reviews: 390, tick: 0.3, conflicts: ['worldguard'] }),
  I('geyser', 'Geyser', 'GeyserMC', 'plugin', 255, 6e6, 'Lets Bedrock players on phones and consoles join your Java server.', { ver: '2.5.0', cats: ['Cross-play'], ram: 180, deps: ['floodgate'], rating: 4.7, reviews: 1020, tick: 0.8, license: 'MIT' }),
  I('floodgate', 'Floodgate', 'GeyserMC', 'plugin', 230, 4.4e6, 'Bedrock players join without a Java account. Pairs with Geyser.', { ver: '2.2.3', cats: ['Cross-play'], rating: 4.6, reviews: 280, license: 'MIT' }),
  I('vault', 'Vault', 'MilkBowl', 'plugin', 120, 8.8e6, 'The economy and permissions bridge most shop plugins need.', { ver: '1.7.3', cats: ['Library', 'Economy'], src: 'SpigotMC', rating: 4.4, reviews: 210, upd: 420, license: 'LGPL-3.0' }),
  I('chestshop', 'ChestShop', 'Acrobot', 'plugin', 20, 1.4e6, 'Players sell items from chests with a sign. Simple player economy.', { ver: '3.12.2', cats: ['Economy'], deps: ['vault'], rating: 4.3, reviews: 140, tick: 0.15 }),
  I('essentialsx', 'EssentialsX', 'EssentialsX Team', 'plugin', 0, 12e6, 'Homes, warps, kits, /tpa, nicknames and a basic economy.', { ver: '2.21.0', cats: ['Essentials', 'Economy'], deps: ['vault'], rating: 4.7, reviews: 1500, tick: 0.5, conflicts: ['cmi'] }),
  I('cmi', 'CMI', 'Zrips', 'plugin', 40, 1.1e6, '300+ commands, holograms, kits, warps and a GUI editor. Paid.', { ver: '9.7.7', cats: ['Essentials'], src: 'SpigotMC', rating: 4.5, reviews: 860, tick: 0.9, conflicts: ['essentialsx'], paid: true, license: 'Proprietary' }),
  I('luckperms', 'LuckPerms', 'lucko', 'plugin', 190, 11e6, 'Ranks and permissions with a web editor.', { ver: '5.4.145', cats: ['Admin'], rating: 4.9, reviews: 1320, tick: 0.1, license: 'MIT', loaders: [...PAPER, 'Fabric', 'NeoForge', 'Velocity'] }),
  I('worldedit', 'WorldEdit', 'EngineHub', 'plugin', 10, 15e6, 'Build and reshape the world in bulk.', { ver: '7.3.8', cats: ['Building'], loaders: [...PAPER, 'Fabric', 'NeoForge'], rating: 4.8, reviews: 2100, ram: 90 }),
  I('worldguard', 'WorldGuard', 'EngineHub', 'plugin', 20, 9e6, 'Protect regions and set flags for PvP, mobs and building.', { ver: '7.0.12', cats: ['Protection'], deps: ['worldedit'], rating: 4.6, reviews: 980, tick: 0.35, conflicts: ['griefprevention'] }),
  I('squaremap', 'squaremap', 'jpenilla', 'plugin', 170, 1.1e6, 'A fast, minimal live web map of your worlds.', { ver: '1.3.3', cats: ['Map'], ram: 120, rating: 4.7, reviews: 96, tick: 0.6, license: 'MIT' }),
  I('oldcombat', 'OldCombatMechanics', 'kernitus', 'plugin', 0, 9e5, '1.8-style PvP: no attack cooldown, old knockback.', { ver: '2.1.0', cats: ['PvP'], mc: ['1.20.4', '1.20.6'], rating: 4.2, reviews: 77, upd: 190, license: 'MPL-2.0' }),
  I('axiom', 'Axiom', 'Moulberry', 'plugin', 280, 7e5, 'An in-game level editor with gizmos, brushes and undo history.', { ver: '4.3.0', cats: ['Building'], mc: ['1.21.1', '1.21.3'], rating: 4.9, reviews: 64, side: 'both', license: 'Proprietary' }),
  I('tab', 'TAB', 'NEZNAMY', 'plugin', 210, 3.4e6, 'Tablist, nametags and scoreboards with placeholders and animations.', { ver: '4.1.9', cats: ['Chat', 'Cosmetic'], rating: 4.6, reviews: 330, tick: 0.45, license: 'Apache-2.0' }),
  I('discordsrv', 'DiscordSRV', 'Scarsz', 'plugin', 235, 5.5e6, 'Bridges your server chat and a Discord channel both ways.', { ver: '1.28.0', cats: ['Chat'], rating: 4.5, reviews: 640, ram: 70, tick: 0.25 }),
  I('lithium', 'Lithium', 'CaffeineMC', 'mod', 140, 3e7, 'Optimises game physics, mob AI and chunk ticking. Nothing changes in play.', { ver: '0.14', loaders: ['Fabric', 'Quilt', 'NeoForge'], cats: ['Performance'], rating: 4.9, reviews: 2400, tick: -1.2, license: 'LGPL-3.0' }),
  I('c2me', 'C2ME', 'ishland', 'mod', 100, 6e6, 'Generates and loads chunks on all CPU cores.', { ver: '0.3.0', loaders: ['Fabric'], cats: ['Performance', 'World'], rating: 4.6, reviews: 410, tick: -0.6, license: 'MIT' }),
  I('distanthorizons', 'Distant Horizons', 'James Seibel', 'mod', 210, 8e6, 'Level-of-detail terrain so render distance can reach 512 chunks.', { ver: '2.3.0', loaders: ['Fabric', 'NeoForge', 'Forge'], cats: ['World'], rating: 4.7, reviews: 900, side: 'both', ram: 400, license: 'LGPL-3.0' }),
  I('create', 'Create', 'simibubi', 'mod', 30, 9.5e7, 'Gears, contraptions and factories built from rotating parts.', { ver: '6.0.4', loaders: ['NeoForge', 'Forge'], mc: ['1.20.1', '1.21.1'], cats: ['Technology'], rating: 4.9, reviews: 5200, side: 'both', ram: 600, license: 'MIT' }),
  I('atm10', 'All the Mods 10', 'ATM Team', 'modpack', 20, 4.8e6, 'Kitchen-sink pack with quests and 400+ mods.', { ver: '2.38', loaders: ['NeoForge'], mc: ['1.21.1'], ram: 6144, size: 900, src: 'CurseForge', cats: ['Kitchen sink'], rating: 4.6, reviews: 3100 }),
  I('cobblemon', 'Cobblemon Official', 'Cobblemon', 'modpack', 160, 2.2e6, 'Catch, train and battle creatures in a friendly survival world.', { ver: '1.6.1', loaders: ['Fabric'], mc: ['1.21.1'], ram: 4096, size: 380, cats: ['Adventure'], rating: 4.8, reviews: 1900 }),
  I('fabulously', 'Fabulously Optimized', 'robotkoer', 'modpack', 300, 1.6e7, 'A light performance pack that keeps the game vanilla.', { ver: '6.4', loaders: ['Fabric'], mc: ['1.21.4', '1.21.1'], ram: 2048, size: 60, cats: ['Performance'], rating: 4.9, reviews: 4800 }),
  I('stoneblock', 'FTB StoneBlock 3', 'FTB Team', 'modpack', 0, 2.4e6, 'Start in a world of stone and mine your way out.', { ver: '1.11', loaders: ['Forge'], mc: ['1.18.2'], ram: 6144, size: 600, src: 'FTB', cats: ['Skyblock'], rating: 4.5, reviews: 1200 }),
  I('terralith', 'Terralith', 'Stardust Labs', 'datapack', 110, 1.9e7, '95 new biomes using only vanilla blocks.', { ver: '2.5.8', loaders: ['Vanilla', ...PAPER, 'Fabric', 'NeoForge'], cats: ['World'], rating: 4.9, reviews: 2200, restart: true }),
  I('graves', 'Vanilla Tweaks: Graves', 'Xisumavoid', 'datapack', 270, 3e6, 'Drop a grave on death with all your items in it.', { ver: '1.21', loaders: ['Vanilla', ...PAPER, 'Fabric', 'NeoForge'], cats: ['Survival'], restart: false, rating: 4.7, reviews: 300 }),
  I('skyblockworld', 'Skyblock Classic', 'Noobcrew', 'world', 190, 4.1e6, 'The classic island with a tree, a chest and a lava pool.', { ver: '1.21', loaders: ['Vanilla', ...PAPER, 'Fabric'], cats: ['Skyblock'], size: 4, rating: 4.4, reviews: 150 }),
  I('smp-preset', 'Friendly SMP', 'steve', 'preset', 45, 980, 'Claims, homes, a spawn shop and ranks for a small group. 12 add-ons, configured.', { ver: 'Paper 1.21.4', cats: ['SMP'], src: 'This panel', size: 40, rating: 4.8, reviews: 12 }),
  I('mini-preset', 'Minigame lobby', 'Mia', 'preset', 260, 412, 'A lobby with a parkour, a compass menu and portals to your other servers.', { ver: 'Paper 1.21.4', cats: ['Lobby'], src: 'This panel', size: 25, rating: 4.5, reviews: 6 }),
];
const EXTRA = { placeholderapi: ['PlaceholderAPI', 40], dynmap: ['dynmap', 130], citizens: ['Citizens', 300], viaversion: ['ViaVersion', 0], multiverse: ['Multiverse-Core', 180], plotsquared: ['PlotSquared', 60], voxelsniper: ['VoxelSniper', 15], fabricapi: ['Fabric API', 40], ferritecore: ['FerriteCore', 25] };
const byId = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
const nameOf = (id) => byId[id]?.name || EXTRA[id]?.[0] || id;
const hueOf = (id) => byId[id]?.hue ?? EXTRA[id]?.[1] ?? 0;
const KIND = { plugin: 'Plugin', mod: 'Mod', modpack: 'Modpack', datapack: 'Datapack', world: 'World', preset: 'Preset' };

/* verdict of an item for a server */
function verdict(item, s) {
  if (s.installed[item.id]) return s.updates[item.id] ? { k: 'upd', t: `Update ${s.installed[item.id]} → ${s.updates[item.id]}`, short: 'Update' } : { k: 'in', t: 'Installed', short: 'Installed' };
  if (item.kind === 'modpack' || item.kind === 'preset') return { k: 'info', t: 'Installs as a new instance', short: 'New instance' };
  const conflict = item.conflicts.find((c) => s.installed[c]);
  const lo = item.loaders.includes(s.loader), v = item.mc.includes(s.mc);
  if (!lo) return { k: 'no', t: `${item.loaders.filter((l) => !PAPER.includes(l) || s.loader !== 'Fabric').slice(0, 2).join(' / ')} only`, short: `${item.loaders[0]} only` };
  if (conflict) return { k: 'warn', t: `Overlaps with ${nameOf(conflict)}`, short: 'Conflict', conflict };
  if (!v) return { k: 'warn', t: `Not marked for ${s.mc} (up to ${item.mc[item.mc.length - 1]})`, short: 'Not marked' };
  return { k: 'ok', t: `Works on ${s.loader} ${s.mc}`, short: 'Works' };
}
const vIcon = (k) => k === 'ok' || k === 'in' ? 'check' : k === 'warn' || k === 'upd' ? 'warn' : k === 'no' ? 'x' : 'layers';
const vCls = (k) => k === 'in' ? 'ok' : k === 'upd' ? 'warn' : k;
const vChip = (v) => `<span class="chip ${vCls(v.k)}" title="${esc(v.t)}">${ic(vIcon(v.k), 12)}${v.short}</span>`;

/* changelog, versions and reviews generated per item */
function versions(it) {
  const parts = it.ver.split('.'); const out = [];
  for (let i = 0; i < 8; i++) { const p = [...parts]; const last = p.length - 1; const n = parseInt(p[last], 10); p[last] = isNaN(n) ? p[last] : String(Math.max(0, n - i)); out.push({ v: p.join('.'), days: it.upd + i * 13, mc: it.mc.slice(-1 - Math.floor(i / 3))[0] || it.mc[0], dl: Math.round(it.dl / (8 + i * 6)), type: i === 2 ? 'beta' : 'release', notes: NOTES[(hash(it.id) + i) % NOTES.length] }); }
  return out;
}
const NOTES = [
  ['Fixed a memory leak when players change worlds quickly', 'Faster startup on large servers'],
  ['Added support for Minecraft 1.21.4', 'Config: new `async-save` option, off by default'],
  ['Breaking: permission nodes renamed from `old.*` to `new.*`', 'Fixed a crash with Folia'],
  ['Translations: Hebrew, Polish, Portuguese', 'Lower CPU use while idle'],
  ['Fixed duplicated items in rare cases', 'Commands now tab-complete player names'],
];
const REVIEWERS = ['Mia', 'Jonas', 'xx_pvp', 'Noa', 'alex', 'Kenji', 'Sara', 'BuilderBob', 'Lior', 'Ana'];
const REVIEW_TEXT = [
  [5, 'Set it up in two minutes and it just works. My players noticed straight away.'],
  [5, 'The best thing I added this year. Docs are clear and the author answers on Discord.'],
  [4, 'Great, but the default config is noisy. Turn off the join messages.'],
  [3, 'Works, though it took a restart after every config change.'],
  [4, 'Solid. Wish it had a web editor like LuckPerms.'],
  [2, 'Broke after the 1.21.3 update for a week. Fixed now.'],
  [5, 'Running it on 60 players with no measurable lag.'],
];
function reviews(it) {
  return REVIEW_TEXT.map(([r, t], i) => ({ id: it.id + i, who: REVIEWERS[(hash(it.id) + i) % REVIEWERS.length], r, t, days: 2 + i * 9, helpful: (hash(it.id + i) % 40), ver: versions(it)[Math.min(i, 7)].v, verified: i % 3 !== 2 }));
}
function histogram(it) {
  const r = it.rating; const five = Math.round(40 + (r - 4) * 50); const four = Math.round((100 - five) * .55); const three = Math.round((100 - five - four) * .5); const two = Math.round((100 - five - four - three) * .6);
  return [five, four, three, two, Math.max(0, 100 - five - four - three - two)];
}

/* shell */
function mountShell({ page, server }) {
  document.body.insertAdjacentHTML('afterbegin', `
  <header class="top">
    <span aria-hidden="true" style="color:#f97316"><svg width="22" height="14" viewBox="0 0 22 14"><path d="M1 13a10 10 0 0 1 20 0" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M0 13h22" stroke="currentColor" stroke-width="2"/></svg></span>
    <span class="crumb">${ic('chevL')}${ic('chevR')}<span>H0rizon</span>${ic('chevR')}<b>Marketplace</b></span>
    <button class="gsearch" data-cmdk>${ic('search')}Search servers, players, files, commands…<kbd>Ctrl K</kbd></button>
    ${ic('bell')}${ic('help')}
  </header>
  <nav class="rail" aria-label="Main">
    <button class="ri" aria-label="Home">${ic('home')}</button>
    <button class="ri" aria-label="Servers">${ic('box')}</button>
    <button class="ri on" aria-label="Marketplace" aria-current="page">${ic('store')}</button>
    <hr><div id="railServers" style="display:flex;flex-direction:column;gap:10px"></div>
    <button class="ri" aria-label="New server">${ic('plus')}</button>
  </nav>`);
  document.body.insertAdjacentHTML('beforeend', `<footer class="status" id="statusBar"></footer><div class="toast" id="toast" role="status"></div><div class="pop" id="pop" role="menu"></div>`);
  shellServer(server);
  window.__page = page;
}
function shellServer(server) {
  $('#railServers').innerHTML = SERVERS.map((s) => `<button class="av" style="background:hsl(${s.hue} 40% 14%);border-color:hsl(${s.hue} 60% 45% / ${s === server ? 1 : .4});color:hsl(${s.hue} 70% 85%)" aria-label="${s.name}" data-server="${s.id}">${s.name.slice(0, 2).toUpperCase()}</button>`).join('');
}
function statusBar(left) {
  const links = [['console', 'A · Console'], ['storefront', 'B · Storefront'], ['workbench', 'C · Workbench']];
  $('#statusBar').innerHTML = `${left}<span class="proto">Prototype · mock data</span>${links.map(([f, t]) => `<a href="${f}.html" class="${window.__page === f ? 'on' : ''}">${t}</a>`).join('')}<span><i class="dot" style="background:var(--green)"></i>node1 12 ms</span>`;
}

/* toast */
let __toastT;
function toast(html, ms = 3600) { const t = $('#toast'); t.innerHTML = html; t.classList.add('on'); clearTimeout(__toastT); __toastT = setTimeout(() => t.classList.remove('on'), ms); }

/* popover menu anchored to an element; items: [{label, sub, icon, on, act, sep, lab}] */
let __popClose = null;
function popMenu(anchor, html, { align = 'left', width } = {}) {
  const pop = $('#pop'); pop.innerHTML = html; if (width) pop.style.width = width + 'px'; else pop.style.width = '';
  const r = anchor.getBoundingClientRect(); pop.classList.add('open');
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let x = align === 'right' ? r.right - pw : r.left; x = Math.max(8, Math.min(x, innerWidth - pw - 8));
  let y = r.bottom + 6; if (y + ph > innerHeight - 8) y = Math.max(8, r.top - ph - 6);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
  pop.style.transformOrigin = `${align === 'right' ? 'top right' : 'top left'}`;
  setTimeout(() => pop.querySelector('input, .mi')?.focus({ preventScroll: true }), 20);
  __popClose = () => { pop.classList.remove('open'); __popClose = null; anchor.focus?.({ preventScroll: true }); };
  return pop;
}
function closePop() { __popClose?.(); }
document.addEventListener('mousedown', (e) => { if (__popClose && !e.target.closest('#pop') && !e.target.closest('[data-popanchor]')) __popClose(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && __popClose) { e.stopImmediatePropagation(); __popClose(); } }, true);

/* generic modal helpers */
function openLayer(scrim, el) { scrim.classList.add('open'); el.classList.add('open'); el.inert = false; }
function closeLayer(scrim, el) { scrim.classList.remove('open'); el.classList.remove('open'); el.inert = true; }
