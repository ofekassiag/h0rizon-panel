// The server pages in the Marketplace look (D-048): one function per design-system component, each returning its
// card size, main preview and states. Built by tools/ds-site/server-pages.mjs. Content (what each page shows and
// does) is the zip's, as each README describes; only the look changes.
import { dialog, grass, head, hueOf, ic, logo, mosaic, pxIcon, spark, usage } from './parts.mjs';

const SERVER = 'survival-smp';

// --- the shared software step ---------------------------------------------------------------------------------
const TYPES = [
  ['Plugins', 'plug', 4, 'Paper, Purpur, Folia, Spigot'],
  ['Modded', 'box', 4, 'Fabric, NeoForge, Forge, Quilt'],
  ['Vanilla', 'home', 1, "Mojang's own"],
  ['Proxy', 'layers', 3, 'Velocity, BungeeCord'],
];
const SOFT = {
  Plugins: [
    ['paper', 'Paper', 'Fast, runs Bukkit and Spigot plugins', 'Most plugins', 'ok'],
    ['purpur', 'Purpur', 'Paper plus extra gameplay settings', 'Paper plugins', ''],
    ['folia', 'Folia', 'Splits the world across CPU cores', 'Few plugins', 'wn'],
    ['spigot', 'Spigot', 'The original, slower than Paper', 'Bukkit plugins', ''],
  ],
  Modded: [
    ['fabric', 'Fabric', 'Light and quick to update', 'Fabric mods', 'ok'],
    ['neoforge', 'NeoForge', 'The modern Forge', 'NeoForge mods', ''],
    ['forge', 'Forge', 'The biggest mod library', 'Forge mods', ''],
    ['quilt', 'Quilt', 'Fabric-compatible fork', 'Fabric + Quilt mods', ''],
  ],
};

// The admin Create server wizard's step 5 (AdminCreateServer, D-047): Software / Modpack / Preset, the jars grouped by
// type with their logos, then the pick as a big title with its version.
const JARS = [
  ['Plugins', ['paper', 'purpur', 'folia', 'spigot']],
  ['Mods', ['fabric', 'neoforge', 'forge', 'quilt']],
  ['Vanilla', ['vanilla']],
  ['Proxy', ['velocity', 'bungeecord', 'waterfall']],
];
const NAMES = { paper: 'Paper', purpur: 'Purpur', folia: 'Folia', spigot: 'Spigot', fabric: 'Fabric', neoforge: 'NeoForge', forge: 'Forge', quilt: 'Quilt', vanilla: 'Vanilla', velocity: 'Velocity', bungeecord: 'BungeeCord', waterfall: 'Waterfall' };
const LINES = { paper: 'Fast, runs Bukkit and Spigot plugins', purpur: 'Paper plus extra gameplay settings', fabric: 'Light, quick to update, Fabric mods', velocity: 'Modern, fast and secure proxy' };
function jarPick(on = 'paper', { ver = '1.21.4', only } = {}) {
  const groups = only ? JARS.filter(([g]) => only.includes(g)) : JARS;
  return `<div class="row"><div class="seg"><button class="on">Software</button><button>Modpack</button><button>Preset</button></div><span class="grow"></span><button class="btn">${ic('upload', 14)}Upload zip</button></div>
<div class="jars grp">${groups.map(([g, ks]) => `<div class="jargrp" style="align-items:flex-start"><span>${g}</span><div class="jars">${ks.map((k) => `<button class="jar${k === on ? ' on' : ''}${k === 'waterfall' ? ' eol' : ''}" role="radio" aria-checked="${k === on}"><img src="assets/app/logos/${k === 'spigot' ? 'spigot' : k}.png" alt="">${NAMES[k]}</button>`).join('')}</div></div>`).join('')}</div>
<div class="bigv"><div class="grow"><h3>${NAMES[on]} <em>${ver}</em></h3><p>${LINES[on] ?? ''} · released 3 Dec 2024 · Java 21</p></div></div>`;
}
function versions({ name = 'Paper', snap = false, compact = false } = {}) {
  const rel = [
    ['1.21.4', '3 Dec 2024', '<span class="chip in">Latest</span>', true],
    ['1.21.3', 'Oct 2024', '', false],
    ['1.21.1', 'Aug 2024', '<span class="chip">Your worlds</span>', false],
    ['1.20.6', 'Apr 2024', '<span class="chip">Long support</span>', false],
    ['1.20.4', 'Dec 2023', '<span class="chip no"><span class="dot no"></span>Can’t open your worlds</span>', false, true],
  ];
  const sn = [
    ['25w46a', '2 days ago', '<span class="chip wn"><span class="dot wn"></span>Experimental</span>', true],
    ['1.21.5-pre2', '6 days ago', '<span class="chip wn"><span class="dot wn"></span>Experimental</span>', false],
    ['25w45a', '9 days ago', '', false],
  ];
  const rows = (snap ? sn : rel).slice(0, compact ? 4 : 5);
  return `<div class="box"><div class="hd"><h3>${name} versions</h3><span class="grow"></span><div class="inp" style="height:30px;width:190px;font-size:12.5px">${ic('search', 13)}<span class="ph">Find a version</span></div>
<div class="seg"><button class="${snap ? '' : 'on'}">Releases</button><button class="${snap ? 'on' : ''}">Snapshots</button></div></div>
<div style="padding:10px"><div class="vl">${rows.map(([v, d, chips, on, off]) => `<div class="vr${on ? ' on' : ''}${off ? ' off' : ''}"><span class="mc">${v}</span>${chips}<span class="when">${d}</span>${on ? ic('check', 15) : '<span style="width:15px"></span>'}</div>`).join('')}</div>
${snap ? `<div class="note wn" style="margin-top:10px">${ic('warn', 15)}<span><b>Snapshots can break worlds and plugins.</b> We back up first, and most plugins won’t load until their authors catch up.</span></div>` : ''}</div>
<div class="row" style="padding:10px 16px;border-top:1px solid var(--w1);font-size:13px"><span class="dim">Build</span><div class="inp" style="height:32px;font-size:12.5px"><span class="mc">#232</span> · stable · 2 days ago ${ic('chev', 14)}</div><span class="grow"></span><span class="dim" style="font-size:12px">Snapshots tab: experimental ${name} builds</span></div></div>`;
}
const runsHere = `<div class="sec" style="margin:0"><h3>What runs here</h3></div><div class="row" style="flex-wrap:wrap;gap:6px"><span class="chip ok">${ic('check', 12)}Plugins</span><span class="chip ok">${ic('check', 12)}Datapacks</span><span class="chip ok">${ic('check', 12)}Resource packs</span><span class="chip wn">${ic('info', 12)}Bedrock players, with Geyser</span><span class="chip no">${ic('x', 12)}Mods</span></div>`;

function pickCard(extra = '', k = 'paper', build = '232') {
  return `<div class="col t"><span class="dim" style="font-size:12.5px">Your pick</span><div class="pick"><div class="cv">${mosaic(`${k} 1.21.4`, 24, 4, 210)}</div><div class="ic">${logo(k, 'logo')}</div>
<div class="nm"><b>${NAMES[k]} <span class="mc" style="font-size:12px">1.21.4</span></b><small>Build ${build} · stable</small></div>
<div class="kv"><div><span>Type</span><span>Plugins</span></div><div><span>Java</span><span class="mc" style="font-size:11px">21</span></div>${extra}</div>
<div style="padding:8px 12px 12px"><button class="btn sm ghost" style="padding:0">${ic('chevl', 13)}Change software</button></div></div>
<div class="box pad" style="font-size:12.5px"><span class="dim">Runs here</span><div class="row" style="flex-wrap:wrap;gap:5px;margin-top:8px"><span class="chip ok">Plugins</span><span class="chip ok">Datapacks</span><span class="chip ok">Resource packs</span></div></div></div>`;
}
const page = (inner, cls = '') => `<div class="sv${cls ? ` ${cls}` : ''}">${inner}</div>`;

// --- NewServerDialog ---------------------------------------------------------------------------------------------
function NewServerDialog() {
  const kick = `${ic('box', 12)}New server · Starter plan · 1 of 2 servers used`;
  const s1 = dialog({ step: 1, of: 3, kick, q: 'What should it run?', hint: 'Pick the software. You name it on the next step.', back: false,
    body: `${jarPick()}${versions()}${runsHere}` });
  const locs = [['Frankfurt', '18 ms', 'closest to you', true], ['Amsterdam', '24 ms', '', false], ['New York', '', 'Full · try later', false, true]];
  const s2 = dialog({ step: 2, of: 3, kick, q: 'What should it be called, and where?', hint: 'Owners can rename it later. The place can’t change without a transfer.',
    body: `<div class="split2"><div class="col" style="gap:18px"><div class="fld"><label>Server name</label><div class="inp big">Skyblock with friends</div><small>3–64 characters.</small></div>
<div class="fld"><label>Location</label><div class="grid3">${locs.map(([n, p, w, on, off]) => `<div class="rc${on ? ' on' : ''}${off ? ' off' : ''}" role="radio" aria-checked="${!!on}" ${off ? 'aria-disabled="true"' : ''}><b>${n}</b><small><span class="dot ${off ? '' : 'ok'}"></span>${p ? `<span class="mc">${p}</span>` : ''}${p && w ? ' · ' : ''}${w}</small></div>`).join('')}</div></div>
<div class="fld"><label>From your plan</label><div class="box"><div class="kv"><div><span>Memory</span><span class="mc">4 GB</span></div><div><span>Disk</span><span class="mc">20 GB</span></div><div><span>CPU</span><span class="mc">200 %</span></div><div><span>Backups</span><span class="mc">3 slots</span></div></div></div></div>
<label class="row" style="gap:10px;align-items:flex-start"><span class="cb on">${ic('check', 11)}</span><span><b style="font-weight:600;font-size:13.5px">Start it when the install finishes</b><br><small class="dim">You get a notification with the address.</small></span></label></div>${pickCard('<div><span>Plan</span><span>Starter</span></div>')}</div>` });
  const s3 = dialog({ step: 3, of: 3, kick, q: 'Ready to create Skyblock with friends?', hint: 'Check it, then create. Uses 2 of 2 servers on your plan.', next: 'Create server', left: '<span class="kbd">↵</span> create',
    body: `<div class="split2"><div class="col t"><div class="box"><div class="kv">${[['Software', 'Paper <span class="mc">1.21.4</span> · build 232'], ['Name', 'Skyblock with friends'], ['Location', 'Frankfurt · node3'], ['Resources', '<span class="mc">4 GB · 20 GB · 200 %</span> · 3 backups']]
      .map(([k, v]) => `<div><span>${k}</span><span style="margin-left:0;text-align:left" class="grow">${v}</span><button class="btn sm ghost">Edit</button></div>`).join('')}<div><span>Address</span><span class="grow mc" style="margin-left:0;text-align:left;font-size:12px">skyblock-with-friends.example.com</span>${ic('copy', 14)}</div></div></div>
<div class="note in">${ic('info', 15)}<span><b>This is your last server on Starter.</b> Upgrade any time for more servers. Nothing is charged now.</span></div></div>${pickCard('<div><span>Plan</span><span>Starter</span></div>')}</div>` });
  return {
    group: 'Server', height: 2650, width: 1000,
    summary: 'New server: one software step (the jar logos, versions with Releases / Snapshots), then name and place, then review, in the Create server wizard\'s frame.',
    main: page(`<span class="cap">STEP 1 · SOFTWARE (THE SHARED STEP)</span>${s1}<span class="cap">STEP 2 · NAME AND PLACE</span>${s2}<span class="cap">STEP 3 · REVIEW</span>${s3}`, 'dlgpage'),
    states: [['Snapshots', page(dialog({ step: 1, of: 3, kick, q: 'What should it run?', hint: 'Pick the software. You name it on the next step.', back: false, body: `${jarPick('paper', { ver: '25w46a' })}${versions({ snap: true })}` }), 'dlgpage')],
      ['Modded', page(dialog({ step: 1, of: 3, kick, q: 'What should it run?', hint: 'Pick the software. You name it on the next step.', back: false, body: `${jarPick('fabric')}${versions({ name: 'Fabric' })}` }), 'dlgpage')]],
  };
}

// --- InstanceWizard ----------------------------------------------------------------------------------------------
function InstanceWizard() {
  const kick = `${ic('layers', 12)}New instance · ${SERVER} · 3 instances`;
  const s1 = dialog({ step: 1, of: 3, kick, q: 'What should the new instance run?', hint: 'Each instance has its own software, worlds and plugins. One runs at a time.', back: false,
    body: `${jarPick('purpur')}${versions({ name: 'Purpur' })}` });
  const copy = [['Worlds', '3 worlds · 2.1 GB', true], ['Plugins and their configs', '14 plugins', true], ['Player lists', 'whitelist, ops, bans', true], ['server.properties', '', false]];
  const s2 = dialog({ step: 2, of: 3, kick, q: 'Name it, and choose what to bring along.', hint: 'Copies come from the active instance, Survival.',
    body: `<div class="split2"><div class="col" style="gap:18px"><div class="grid2"><div class="fld"><label>Name</label><div class="inp big">Creative</div></div><div class="fld"><label>Folder</label><div class="inp big mono"><span class="dim">/instances/</span>creative</div><small>Letters, numbers and dashes.</small></div></div>
<div class="fld"><label>Copy from Survival</label><div class="box">${copy.map(([n, d, on]) => `<div class="frow"><div><b>${n}</b>${d ? `<small>${d}</small>` : ''}</div><span class="sw${on ? ' on' : ''}"></span></div>`).join('')}</div></div>
<div class="fld"><label>When it’s ready</label><div class="grid2"><div class="rc on"><b>Keep Survival running</b><small>Switch when you’re ready</small></div><div class="rc"><b>Switch to it</b><small>Stops Survival for about a minute</small></div></div></div></div>${pickCard('<div><span>Size</span><span class="mc">~2.4 GB</span></div>', 'purpur', '2340')}</div>` });
  const s3 = dialog({ step: 3, of: 3, kick, q: 'Ready to create Creative?', hint: 'Nothing on Survival stops or changes.', next: 'Create instance', left: '<span class="kbd">↵</span> create',
    body: `<div class="split2"><div class="col t"><div class="box"><div class="kv">${[['Software', 'Purpur <span class="mc">1.21.4</span> · build 2340'], ['Name', 'Creative · <span class="mc" style="font-size:11px">/instances/creative</span>'], ['Copies', 'Worlds, plugins, player lists'], ['When ready', 'Keep Survival running']]
      .map(([k, v]) => `<div><span>${k}</span><span class="grow" style="margin-left:0;text-align:left">${v}</span><button class="btn sm ghost">Edit</button></div>`).join('')}</div></div>
<div class="sec" style="margin:6px 0 0"><h3>What happens next</h3></div><div class="box"><div class="steps"><div><span>Make the folder<small>/instances/creative, 2.4 GB free after copying</small></span></div><div><span>Download Purpur 1.21.4 build 2340<small>About 40 MB</small></span></div><div><span>Copy worlds, plugins and player lists<small>From Survival, while it keeps running</small></span></div><div><span>Ready to switch<small>You get a notification</small></span></div></div></div></div>${pickCard('<div><span>Size</span><span class="mc">~2.4 GB</span></div>', 'purpur', '2340')}</div>` });
  return {
    group: 'Server', height: 2700, width: 1000,
    summary: 'New instance: the shared software step, then name, folder and what to copy, then review with the install queue, in the Create server wizard\'s frame.',
    main: page(`<span class="cap">STEP 1 · SOFTWARE</span>${s1}<span class="cap">STEP 2 · NAME AND FOLDER</span>${s2}<span class="cap">STEP 3 · REVIEW</span>${s3}`, 'dlgpage'),
    states: [['Proxy', page(dialog({ step: 1, of: 3, kick, q: 'What should the new instance run?', hint: 'A proxy connects your other servers into one network.', back: false,
      body: `${jarPick('velocity', { ver: '3.4.0' })}<div class="box"><div class="hd"><h3>Connect servers</h3><span>Your other servers, behind this proxy</span></div><div class="kv">${[['lobby-2', 'Paper 1.21.4', 'Lobby'], ['skyblock', 'Paper 1.21.4', ''], ['creative', 'Purpur 1.21.4', '']].map(([n, s, t], i) => `<div><span class="cb${i < 2 ? ' on' : ''}">${i < 2 ? ic('check', 11) : ''}</span><span class="row" style="width:auto">${pxIcon(n, 22, 6)}<b style="font-weight:600;color:var(--text)">${n}</b></span><span class="dim">${s}</span>${t ? '<span class="chip in">Lobby</span>' : '<span></span>'}</div>`).join('')}</div></div>` }), 'dlgpage')]],
  };
}

// --- SoftwarePicker (compact) ------------------------------------------------------------------------------------
function SoftwarePicker() {
  const list = (type, on) => SOFT[type].map(([k, n, l]) => `<div class="fp-o opt${k === on ? ' on' : ''}" style="align-items:flex-start">${logo(k)}<span><b style="font-weight:600;color:var(--text);display:block">${n}</b><small class="dim" style="font-size:11.5px;font-family:var(--font-sans);margin-left:0">${l}</small></span></div>`).join('');
  const picker = (snap) => `<div class="pop" style="width:720px"><div style="display:grid;grid-template-columns:240px 1fr"><div class="fp" style="border:0;border-right:1px solid var(--w1);border-radius:0">
<div class="row" style="gap:4px;padding:0 4px 10px">${TYPES.map(([n, i], j) => `<button class="btn sm ico${j === 0 ? ' pri' : ' ghost'}" title="${n}">${ic(i, 14)}</button>`).join('')}<span class="dim" style="font-size:12px;margin-left:6px">Plugins</span></div>
${list('Plugins', 'paper')}</div><div style="padding:12px;display:flex;flex-direction:column;gap:10px">
<div class="row"><div class="inp" style="height:30px;font-size:12.5px;flex:1">${ic('search', 13)}<span class="ph">Find a version</span></div><div class="seg"><button class="${snap ? '' : 'on'}">Releases</button><button class="${snap ? 'on' : ''}">Snapshots</button></div></div>
<div class="vl">${(snap ? [['25w46a', '2d', '<span class="chip wn"><span class="dot wn"></span>Experimental</span>', true], ['1.21.5-pre2', '6d', '<span class="chip wn"><span class="dot wn"></span>Experimental</span>'], ['25w45a', '9d', '']] : [['1.21.4', '3 Dec', '<span class="chip in">Latest</span>', true], ['1.21.3', 'Oct', ''], ['1.21.1', 'Aug', '<span class="chip">Your worlds</span>'], ['1.20.4', 'Dec 23', '<span class="chip no"><span class="dot no"></span>Can’t open your worlds</span>', false, true]])
    .map(([v, d, c, on, off]) => `<div class="vr${on ? ' on' : ''}${off ? ' off' : ''}"><span class="mc">${v}</span>${c}<span class="when">${d}</span>${on ? ic('check', 14) : '<span style="width:14px"></span>'}</div>`).join('')}</div>
<div class="row" style="font-size:12.5px"><span class="dim">Build</span><div class="inp" style="height:30px;font-size:12.5px"><span class="mc">#233</span> · stable ${ic('chev', 13)}</div><span class="dim">You run #232</span></div></div></div>
<div class="row" style="padding:10px 12px;border-top:1px solid var(--w1);font-size:12.5px"><span class="dim">${snap ? `${ic('archive', 13)} We back up first. Plugins may not load.` : 'Paper 1.21.4 build 232 → build 233'}</span><span class="grow"></span><button class="btn">Cancel</button><button class="btn pri">${snap ? 'Try snapshot 25w46a' : 'Use build 233'}</button></div></div>`;
  const trig = `<div class="fld" style="width:320px"><label>Server jar</label><div class="inp mono">${logo('paper')}paper-1.21.4-232.jar<span class="end">${ic('chev', 14)}</span></div></div>`;
  return {
    group: 'Server', height: 760, width: 1100,
    summary: 'The compact software step as a popover: type icons, the software list with jar logos, versions with Releases / Snapshots, build, and a primary that names the result.',
    main: page(`${trig}${picker(false)}`),
    states: [['Snapshots', page(`${trig}${picker(true)}`)]],
  };
}

// --- Console -----------------------------------------------------------------------------------------------------
const LOG = [
  ['m', '[12:00:00 INFO]: Environment[sessionHost=https://sessionserver.mojang.com]'],
  ['', '[12:00:01 INFO]: Loading 14 plugins'],
  ['', '[12:00:02 INFO]: [LuckPerms] Loading LuckPerms v5.4.141'],
  ['w', '[12:00:03 WARN]: [EssentialsX] Version mismatch! Please update all EssentialsX jars.'],
  ['', '[12:00:05 INFO]: Preparing level "world"'],
  ['', '[12:00:08 INFO]: Done (8.123s)! For help, type "help"'],
  ['c', '[12:01:10 INFO]: Steve joined the game'],
  ['c', '[12:01:22 INFO]: <Steve> anyone up for the nether?'],
  ['w', '[12:02:00 WARN]: Can\'t keep up! Is the server overloaded? Running 2034ms or 40 ticks behind'],
  ['e', '[12:03:41 ERROR]: Could not pass event PlayerInteractEvent to Shops v2.1.0'],
  ['e', 'java.lang.NullPointerException: Cannot invoke "org.bukkit.Location.getWorld()" because "loc" is null'],
  ['c', '[12:04:02 INFO]: Alex_02 joined the game'],
  ['c', '[12:04:30 INFO]: <Alex_02> hi!'],
];
function consoleCard(h = 'auto') {
  const tabs = [['All', 16, ''], ['Errors', 3, 'no'], ['Warnings', 2, 'wn'], ['Info', 5, ''], ['Chat', 5, 'ok']];
  return `<div class="con" style="height:${h}"><div class="con-t">${tabs.map(([n, c, d], i) => `<button class="kind${i === 0 ? ' on' : ''}">${d ? `<span class="dot ${d}"></span>` : ''}${n}<small>${c}</small></button>`).join('')}
<div class="find">${ic('search', 13)}Filter output</div><button class="btn sm">${ic('share', 13)}Share</button><button class="btn sm ico ghost">${ic('dots', 15)}</button></div>
<div class="term">${LOG.map(([c, t]) => `<div${c ? ` class="${c}"` : ''}>${t.replace(/</g, '&lt;')}</div>`).join('')}</div>
<div class="cmd"><span class="pr">›</span><span class="grow">Type a command…</span><span class="kbd">↑</span><span class="kbd">↓</span><button class="send">${ic('send', 14)}</button></div></div>`;
}
function Console() {
  return { group: 'Server', height: 560, width: 1000,
    summary: 'The console in the Marketplace look: level pills with Monocraft counts, the log in Monocraft on a near-black panel, and the command line with a white send.',
    main: page(consoleCard()) };
}

// --- ServerOverview ----------------------------------------------------------------------------------------------
function serverHero(acts = true) {
  return `<div class="hero"><div class="ban">${mosaic(SERVER, 60, 8, 105)}</div><div class="id">${grass(104, 20)}<div class="grow" style="padding-bottom:4px"><h1>Survival <em class="mc" style="font-size:26px">1.21.4</em></h1>
<div class="meta"><span class="chip ok"><span class="dot ok"></span>Running</span><span class="row" style="gap:6px">${logo('paper')}Paper</span><span class="sep"></span><span>node1 · Frankfurt</span><span class="sep"></span><span>3 of 20 online</span><span class="sep"></span><span class="chip mc">survival-smp</span></div></div>
${acts ? `<div class="acts"><span class="addr">play.example.com:25565 ${ic('copy', 13)}</span><div class="power"><button disabled>${ic('play', 13)}Start</button><button>${ic('restart', 13)}Restart</button><button>${ic('stop', 13)}Stop</button><button class="k">Kill</button></div><button class="btn ico" style="height:36px;width:36px">${ic('dots', 16)}</button></div>` : ''}</div></div>`;
}
function ServerOverview() {
  const tiles = `<div class="tiles">
<div class="tile"><span class="glow" style="background:var(--chart-2)"></span><span class="lab">${ic('cpu', 14)}CPU<span class="chip mc ok">live</span></span><span class="val">37.5 %<small>of 400 %</small></span>${spark('cpu', 'var(--chart-2)')}</div>
<div class="tile"><span class="glow" style="background:var(--chart-1)"></span><span class="lab">${ic('mem', 14)}Memory<span class="chip mc ok">live</span></span><span class="val">1.8 GiB<small>of 4 GiB</small></span>${spark('mem', 'var(--chart-1)', { amp: 0.12, base: 0.45 })}</div>
<div class="tile"><span class="glow" style="background:var(--chart-3)"></span><span class="lab">${ic('disk', 14)}Disk<span class="chip mc">29 %</span></span><span class="val">2.9 GiB<small>of 10 GiB</small></span><span class="sub">Worlds 2.1 · Plugins 0.4 · Logs 0.2</span><div class="bar"><i style="width:29%"></i></div></div>
<div class="tile"><span class="glow" style="background:var(--ok)"></span><span class="lab">${ic('clock', 14)}Uptime<span class="chip mc">99.2 % today</span></span><span class="val">2h 0m<small>since 17:43</small></span><div class="pips">${'i'.repeat(24).split('').map((_, i) => `<i class="${i === 16 ? 'w' : ''}"></i>`).join('')}</div></div></div>`;
  const players = [['Steve', 'Online 1h 58m · op', 4], ['Alex_02', 'Online 25m', 3], ['Notch', 'Online 3m · first join', 4]];
  const heat = (() => {
    let s = '';
    for (let d = 0; d < 7; d++)
      for (let hr = 0; hr < 12; hr++) {
        const v = Math.max(0, Math.sin((hr - 3) / 3) * 0.9 + (d > 4 ? 0.25 : 0) + ((d * 7 + hr * 3) % 5) / 20);
        s += `<rect x="${hr * 21}" y="${d * 17}" width="19" height="15" rx="2" fill="${v < 0.1 ? 'color-mix(in srgb, var(--text) 5%, transparent)' : `color-mix(in srgb, #55ff55 ${Math.round(Math.min(1, v) * 70)}%, transparent)`}"/>`;
      }
    return `<svg viewBox="0 0 252 119" width="100%" aria-hidden="true">${s}</svg>`;
  })();
  const side = `<div class="col">
<div><div class="sec"><h2>Instance</h2><a class="more">All instances ${ic('arr', 12)}</a></div><div class="box"><div class="row" style="padding:12px 16px;gap:12px">${pxIcon('Survival', 36, 9, 110)}<div class="grow"><b style="font-weight:600">Survival</b><div class="dim" style="font-size:12.5px">Paper <span class="mc" style="font-size:11px">1.21.4</span> · build 232</div></div><span class="chip ok"><span class="dot ok"></span>Active</span></div>
<div class="kv" style="border-top:1px solid var(--w1)"><div><span>Folder</span><span class="mc" style="font-size:11px">/instances/survival</span></div><div><span>Java</span><span>Java 21</span></div><div><span>Content</span><span>14 plugins · 3 worlds</span></div><div><span>Others</span><span>2 more · <span class="u">Switch</span></span></div></div></div></div>
<div><div class="sec"><h2>Health</h2><span class="mc" style="color:var(--warn)">68 · Fair</span><a class="more">Details ${ic('arr', 12)}</a></div><div class="box"><div class="ev"><div><span class="dot no"></span><span class="grow">Shops errors<small>NullPointerException · 3 times</small></span><span class="chip mc">+12</span></div><div><span class="dot wn"></span><span class="grow">Memory near limit<small>Peaks at 3.6 of 4 GiB</small></span><span class="chip mc">+10</span></div><div><span class="dot ok"></span><span class="grow">CPU, TPS, backups fine</span></div></div></div></div>
<div><div class="sec"><h2>Players</h2><span class="mc">3 / 20</span><a class="more">Manage ${ic('arr', 12)}</a></div><div class="box"><div class="ev">${players.map(([n, d, p]) => `<div style="align-items:center">${head(n, 30)}<span class="grow"><b style="font-family:Monocraft,var(--font-mono);font-weight:400;font-size:13px">${n}</b><small>${d}</small></span><span class="ping p${p}"><i></i><i></i><i></i><i></i></span><span class="mc dim" style="font-size:10.5px">${p === 4 ? 24 : 61} ms</span></div>`).join('')}</div></div></div>
<div><div class="sec"><h2>When players are online</h2><span>This week</span></div><div class="box pad">${heat}<div class="row mc dim" style="justify-content:space-between;font-size:10px;margin-top:6px"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div></div></div>
<div><div class="sec"><h2>Recent events</h2><a class="more">Activity ${ic('arr', 12)}</a></div><div class="box"><div class="ev"><div><span class="dot no"></span><span class="grow">Plugin error in Shops<small>NullPointerException · 3 times</small></span><time>12:03</time></div><div><span class="dot ok"></span><span class="grow">Started by Steve<small>Done in 8.1 s</small></span><time>12:00</time></div><div>${pxIcon('LuckPerms', 18, 4)}<span class="grow">Installed LuckPerms 5.4.141<small>from the Marketplace</small></span><time>11:52</time></div></div></div></div></div>`;
  const usageBox = `<div><div class="sec"><h2>Usage and players</h2><span>Last 24 hours, as a share of this server’s limits</span><span class="more"><span class="seg"><button>Hour</button><button class="on">24 hours</button><button>7 days</button></span></span></div>
<div class="box pad"><div class="row" style="gap:36px;margin-bottom:14px">${[['Online', '97 %'], ['CPU average', '34 %'], ['Memory peak', '2.9 GiB'], ['Player peak', '15 / 20']].map(([k, v]) => `<div><small class="dim">${k}</small><div class="mc" style="font-size:19px;margin-top:3px">${v}</div></div>`).join('')}<span class="grow"></span><span class="chip"><span class="dot" style="background:var(--chart-1)"></span>Memory</span><span class="chip"><span class="dot" style="background:var(--chart-2)"></span>CPU</span><span class="chip"><span class="dot" style="background:#55ff55"></span>Players</span></div>
${usage()}<div class="row mc dim" style="justify-content:space-between;font-size:10px;margin-top:8px"><span>19:00</span><span>23:00</span><span>03:00</span><span>07:00</span><span>11:00</span><span>15:00</span><span>19:00</span></div></div></div>`;
  return { group: 'Server', height: 1560, width: 1440,
    summary: 'The server\'s main page in the Marketplace look: a mosaic banner with the server icon, the power group and address, kind-tile stats with Monocraft numbers, the console and usage chart, and a side column of instance, health, players, activity and events.',
    main: page(`${serverHero()}${tiles}<div class="two"><div class="col">${consoleCard('430px')}${usageBox}</div>${side}</div>`) };
}

// --- Backups -----------------------------------------------------------------------------------------------------
function filesHeader(tab, acts) {
  return `<div class="ph">${grass(52, 12)}<div><h1>Files</h1><div class="meta"><span>Survival</span><span>·</span><span class="mc">2.9 GiB of 10 GiB</span><span>·</span><span class="chip ok"><span class="dot ok"></span>SFTP on</span></div></div><div class="acts">${acts}</div></div>
<div class="utabs">${['Browse', 'Backups', 'Trash'].map((t) => `<button class="${t === tab ? 'on' : ''}">${t}${t === 'Backups' ? '<small>5</small>' : t === 'Trash' ? '<small>12</small>' : ''}</button>`).join('')}</div>`;
}
function Backups() {
  const rows = [
    ['running', 'Manual backup', 'now', '', '—', 62],
    [true, 'Before 1.21.4 update', '3 Dec · 14:02', 'a1f9…7c2e', '2.4 GB', 'ok'],
    [false, 'Automatic', 'Today · 12:00', 'c04d…9b11', '2.3 GB', 'ok'],
    [false, 'Automatic', 'Today · 06:00', '7e2a…01fd', '2.3 GB', 'ok'],
    [false, 'Automatic', 'Yesterday · 18:00', '—', '—', 'no'],
  ];
  const tr = rows.map(([lk, n, t, sum, size, st]) => lk === 'running'
    ? `<tr><td></td><td><div class="nm">${pxIcon('backup-run', 30, 7, 210)}<span class="grow"><b>${n}</b><span class="row" style="gap:8px;margin-top:5px"><span style="flex:1;height:5px;border-radius:3px;background:color-mix(in srgb,var(--text) 8%,transparent);overflow:hidden"><i style="display:block;height:100%;width:${size === '—' ? 62 : 0}%;background:var(--accent)"></i></span><span class="mc dim" style="font-size:10.5px">62 % · 1.4 GB · ~40 s</span></span></span></div></td><td class="mc dim" style="font-size:11px">—</td><td><span class="chip in"><span class="dot in"></span>In progress</span></td><td class="ac"><button class="btn sm">Cancel</button></td></tr>`
    : `<tr><td>${lk ? `<span title="Locked" style="color:var(--warn)">${ic('lock', 14)}</span>` : ''}</td><td><div class="nm">${pxIcon(n + t, 30, 7, 210)}<span class="grow"><b>${n}</b><small><span class="mc" style="font-size:10.5px">${t}</span>${sum !== '—' ? ` · <span class="mc" style="font-size:10.5px">${sum}</span>` : ' · Disk full on node1 at 18:00'}</small></span></div></td><td class="mc" style="font-size:12px">${size}</td>
<td>${st === 'ok' ? '<span class="chip ok"><span class="dot ok"></span>Completed</span>' : '<span class="chip no"><span class="dot no"></span>Failed</span>'}</td><td class="ac"><span class="row" style="justify-content:flex-end">${st === 'ok' ? '<button class="btn sm">Restore</button>' : '<button class="btn sm">Retry</button>'}<button class="btn sm ico ghost">${ic('dots', 14)}</button></span></td></tr>`).join('');
  const tiles = `<div class="tiles" style="grid-template-columns:repeat(3,minmax(0,1fr))">
<div class="tile"><span class="glow" style="background:var(--chart-1)"></span><span class="lab">${ic('archive', 14)}Slots</span><span class="val">4<small>of 5 used</small></span><div class="pips"><i></i><i></i><i></i><i></i><i class="e"></i></div></div>
<div class="tile"><span class="glow" style="background:var(--chart-3)"></span><span class="lab">${ic('disk', 14)}Storage</span><span class="val">9.4 GB<small>of 25 GB</small></span><span class="sub">Locked backups don’t rotate</span><div class="bar"><i style="width:38%"></i></div></div>
<div class="tile"><span class="glow" style="background:var(--ok)"></span><span class="lab">${ic('clock', 14)}Next automatic</span><span class="val">18:00<small>in 4 h 36 m</small></span><span class="sub">Every 6 hours · keeps the last 5</span></div></div>`;
  const settings = `<div class="col"><div><div class="sec"><h2>Automatic</h2></div><div class="box"><div class="frow"><div><b>Back up on a schedule</b><small>Oldest unlocked one goes first</small></div><span class="sw on"></span></div>
<div class="frow" style="flex-direction:column;align-items:stretch;gap:10px"><div><b>Every</b></div><div class="seg" style="align-self:flex-start"><button>1 h</button><button class="on">6 h</button><button>12 h</button><button>Day</button></div></div>
<div class="frow" style="flex-direction:column;align-items:stretch;gap:8px"><div><b>Leave out</b><small>Paths skipped in every backup</small></div><div class="row" style="flex-wrap:wrap;gap:5px"><span class="chip mc">logs/</span><span class="chip mc">cache/</span><span class="chip mc">plugins/dynmap/web/</span><button class="btn sm">${ic('plus', 12)}Add</button></div></div></div></div>
<div class="note in">${ic('info', 15)}<span><b>Restoring stops the server.</b> It replaces every file with the backup’s copy and starts again.</span></div></div>`;
  return { group: 'Server', height: 900, width: 1440,
    summary: 'Files › Backups in the Marketplace look: slot pips, storage and next run as kind tiles, the backup table with locks, a live progress row and Restore, and the automatic schedule.',
    main: page(`${filesHeader('Backups', `<button class="btn">${ic('upload', 14)}Upload backup</button><button class="btn pri" disabled>${ic('plus', 14)}Create backup</button>`)}${tiles}
<div class="two"><div><div class="sec"><h2>Backups</h2><span>One runs at a time</span></div><div class="tbl"><table><thead><tr><th style="width:36px"></th><th>Backup</th><th>Size</th><th>Status</th><th></th></tr></thead><tbody>${tr}</tbody></table><div class="foot">5 backups · 9.4 GB · newest first</div></div></div>${settings}</div>`) };
}

// --- FileManager -------------------------------------------------------------------------------------------------
function FileManager() {
  const files = [
    ['folder', 'plugins', '—', '12:04', 'Steve', true],
    ['folder', 'world', '—', '12:03', 'server', false],
    ['folder', 'world_nether', '—', '11:58', 'server', false],
    ['folder', 'logs', '—', '12:04', 'server', false],
    ['jar', 'paper-1.21.4-232.jar', '48.1 MB', '3 Dec', 'Alex_02', false],
    ['yml', 'bukkit.yml', '1.2 KB', '28 Nov', 'Steve', true],
    ['prop', 'server.properties', '1.6 KB', '11:52', 'Steve', true],
    ['json', 'ops.json', '214 B', '11:40', 'Steve', false],
  ];
  const tint = { jar: 30, yml: 200, prop: 280, json: 50 };
  const tr = files.map(([k, n, s, m, by, sel]) => `<tr class="${sel ? 'sel' : ''}"><td style="width:36px"><span class="cb${sel ? ' on' : ''}">${sel ? ic('check', 11) : ''}</span></td><td><div class="nm">${k === 'folder' ? `<span class="ft-ic" style="background:color-mix(in srgb,var(--text) 6%,transparent)">${ic('folder', 15)}</span>` : `<span class="ft-ic mc" style="background:hsl(${tint[k]} 45% 16%);color:hsl(${tint[k]} 80% 70%)">${k.toUpperCase()}</span>`}<b style="font-weight:${k === 'folder' ? 600 : 500}">${n}</b></div></td>
<td class="mc dim r" style="font-size:11px">${s}</td><td class="mc dim" style="font-size:11px">${m}</td><td><span class="row" style="gap:7px">${by === 'server' ? `<span class="ft-ic" style="width:20px;height:20px;border-radius:5px;background:color-mix(in srgb,var(--text) 6%,transparent)">${ic('box', 11)}</span>` : head(by, 20)}<span style="font-size:12.5px">${by}</span></span></td><td class="ac"><button class="btn sm ico ghost">${ic('dots', 14)}</button></td></tr>`).join('');
  const side = `<div class="col"><div><div class="sec"><h2>Storage</h2><span class="mc">2.9 of 10 GiB</span></div><div class="box pad"><div class="split"><i style="width:21%"></i><i style="width:4%"></i><i style="width:2%"></i><i style="width:2%"></i><i class="free"></i></div>
<div class="legend" style="margin-top:12px">${[['Worlds', '2.1 GiB', 'var(--text)'], ['Plugins', '0.4 GiB', 'color-mix(in srgb,var(--text) 62%,transparent)'], ['Logs', '0.2 GiB', 'color-mix(in srgb,var(--text) 36%,transparent)'], ['Other', '0.2 GiB', 'color-mix(in srgb,var(--text) 18%,transparent)']].map(([n, v, c]) => `<div><i style="background:${c}"></i><span>${n}</span><span>${v}</span></div>`).join('')}</div></div></div>
<div><div class="sec"><h2>Quick access</h2></div><div class="box"><div class="ev">${[['plug', 'plugins/', '14 plugins'], ['globe', 'world/', 'Overworld · 1.6 GiB'], ['term', 'logs/latest.log', 'Written 12:04'], ['gear', 'server.properties', 'Port, MOTD, difficulty']].map(([i, n, d]) => `<div style="align-items:center">${ic(i, 15)}<span class="grow"><span class="mc" style="font-size:12px">${n}</span><small>${d}</small></span>${ic('chevr', 14)}</div>`).join('')}</div></div></div>
<div><div class="sec"><h2>Recent changes</h2></div><div class="box"><div class="ev"><div>${head('Steve', 18)}<span class="grow">Steve edited <span class="mc" style="font-size:11.5px">server.properties</span></span><time>11:52</time></div><div>${head('Alex_02', 18)}<span class="grow">Alex_02 uploaded <span class="mc" style="font-size:11.5px">Shops-2.1.0.jar</span></span><time>11:30</time></div></div></div></div>
<div><div class="sec"><h2>SFTP</h2></div><div class="box"><div class="kv"><div><span style="width:80px">Host</span><span class="mc row" style="font-size:10.5px;gap:6px">node1.example.com:2022${ic('copy', 12)}</span></div><div><span style="width:80px">Username</span><span class="mc row" style="font-size:10.5px;gap:6px">steve.1a00${ic('copy', 12)}</span></div></div><div style="padding:10px 16px 14px"><button class="btn" style="width:100%">${ic('key', 14)}Connect over SFTP</button></div></div></div></div>`;
  return { group: 'Server', height: 1080, width: 1440,
    summary: 'Files › Browse in the Marketplace look: a Monocraft path strip, a Browse-style table with type badges and who changed what, a floating selection bar, and storage, quick access, changes and SFTP on the side.',
    main: page(`${filesHeader('Browse', `<div class="seg"><button class="on">Basic</button><button>Advanced</button></div><button class="btn">${ic('folder', 14)}New folder</button><button class="btn">${ic('file', 14)}New file</button><button class="btn pri">${ic('upload', 14)}Upload</button>`)}
<div class="two"><div class="col t"><div class="row"><div class="path"><span>/home/container</span><span>/</span><b>survival</b><span class="grow"></span>${ic('copy', 13)}</div><div class="inp" style="height:34px;width:220px;font-size:12.5px">${ic('search', 13)}<span class="ph">Filter this folder</span></div><button class="btn ico" style="height:34px;width:34px">${ic('refresh', 14)}</button></div>
<div class="tbl"><table><thead><tr><th></th><th>Name</th><th class="r">Size</th><th>Modified</th><th>By</th><th></th></tr></thead><tbody>${tr}</tbody></table><div class="foot">4 folders · 4 files · 3 selected<span class="grow"></span>Sort: name ${ic('chev', 12)}</div></div>
<div class="drop">${ic('upload', 16)} Drop files here to upload into <span class="mc" style="font-size:11.5px">survival/</span></div>
<div class="selbar"><b class="mc" style="font-weight:400;font-size:12px">3 selected</b><button class="btn sm">${ic('download', 13)}Download</button><button class="btn sm">${ic('archive', 13)}Compress</button><button class="btn sm">Move</button><button class="btn sm bad">${ic('trash', 13)}Delete</button><button class="btn sm ico ghost">${ic('x', 13)}</button></div></div>${side}</div>`) };
}

// --- Players -----------------------------------------------------------------------------------------------------
function Players() {
  const ps = [
    ['Steve', true, '1h 58m', 4, 24, 'world', '212 h', true],
    ['Alex_02', false, '25m', 3, 61, 'world_nether', '38 h'],
    ['Notch', false, '3m', 2, 142, 'world', 'first join'],
    ['Builder_Bee', false, '1h 02m', 1, 310, 'world', '96 h'],
  ];
  const uuid = (n) => `${(hueOf(n) * 7919).toString(16).padStart(8, '0').slice(0, 8)}-…`;
  const tr = ps.map(([n, op, s, p, ms, w, pt, sel]) => `<tr class="${sel ? 'sel' : ''}"><td><div class="nm">${head(n, 32)}<span class="grow"><b style="font-family:Monocraft,var(--font-mono);font-weight:400;font-size:13px">${n} ${op ? '<span class="chip mc in" style="height:18px">op</span>' : ''}</b><small class="mc" style="font-size:10px">${uuid(n)}</small></span></div></td>
<td class="mc" style="font-size:11.5px">${s}</td><td><span class="ping p${p}"><i></i><i></i><i></i><i></i></span><span class="mc" style="font-size:11px">${ms} ms</span></td><td class="mc dim" style="font-size:11px">${w}</td><td class="mc" style="font-size:11px">${pt}</td><td class="ac"><button class="btn sm ico ghost">${ic('dots', 14)}</button></td></tr>`).join('');
  const card = `<div class="box pcard"><div style="position:relative;height:70px;border-bottom:1px solid var(--w1);overflow:hidden;border-radius:12px 12px 0 0">${mosaic('Steve', 30, 5, 30)}</div><div class="hd2" style="margin-top:-36px;position:relative">${head('Steve', 64)}<div style="padding-top:30px"><b>Steve</b><span class="row" style="gap:6px;margin-top:4px"><span class="chip ok"><span class="dot ok"></span>Online</span><span class="chip in mc">op 4</span></span></div></div>
<div class="kv">${[['Session', '<span class="mc" style="font-size:11px">1h 58m</span>'], ['Ping', '<span class="ping p4"><i></i><i></i><i></i><i></i></span><span class="mc" style="font-size:11px">24 ms</span>'], ['World', 'world · <span class="mc" style="font-size:11px">-212 64 1048</span>'], ['Playtime', '<span class="mc" style="font-size:11px">212 h</span>'], ['First joined', '14 Mar 2024'], ['UUID', '<span class="mc" style="font-size:10px">069a79f4-44e9…</span>']].map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('')}</div>
<div class="grid2" style="padding:12px 16px 0"><button class="btn">${ic('swap', 13)}Teleport to</button><button class="btn">${ic('shield', 13)}Remove op</button><button class="btn">${ic('box', 13)}Inventory</button><button class="btn">${ic('term', 13)}Message</button></div>
<div class="row" style="padding:12px 16px 16px"><button class="btn grow">Kick</button><button class="btn bad grow">${ic('ban', 13)}Ban…</button></div></div>`;
  return { group: 'Server', height: 760, width: 1440,
    summary: 'Players in the Marketplace look: pixel heads, names in Monocraft, kind-pill tabs with counts, ping bars with the number, and a player card on a mosaic strip with quick actions.',
    main: page(`<div class="ph">${grass(52, 12)}<div><h1>Players</h1><div class="meta"><span class="mc">3 of 20</span> online now · 41 whitelisted · 2 banned</div></div><div class="acts"><button class="btn">${ic('upload', 14)}Import list</button><button class="btn pri">${ic('plus', 14)}Add to whitelist</button></div></div>
<div class="row"><div class="kinds">${[['Online', 4, 1], ['Whitelist', 41], ['Operators', 3], ['Banned', 2], ['Everyone', 128]].map(([n, c, on]) => `<button class="kind sm${on ? ' on' : ''}">${n}<small>${c}</small></button>`).join('')}</div><span class="grow"></span><div class="inp" style="height:32px;width:240px;font-size:12.5px">${ic('search', 13)}<span class="ph">Find a player</span></div></div>
<div class="two"><div class="col t"><div class="tbl"><table><thead><tr><th>Player</th><th>Session</th><th>Ping</th><th>World</th><th>Playtime</th><th></th></tr></thead><tbody>${tr}</tbody></table></div>
<div class="note in">${ic('info', 15)}<span>Whitelist is <b>on</b>: only the 41 players on it can join. Turn it off in Settings › Access.</span></div></div>${card}</div>`) };
}

// --- Schedules ---------------------------------------------------------------------------------------------------
function Schedules() {
  const lanes = [
    ['Daily restart', 'var(--chart-1)', [[4, 'run', '04:00 Restart']]],
    ['Hourly backup', 'var(--chart-2)', Array.from({ length: 24 }, (_, h) => [h, 'tick'])],
    ['Event warm-up', 'var(--chart-3)', [[19.5, 'run', '19:30 Warm-up']]],
    ['Map render', 'var(--chart-4)', [[5, 'bad', '05:00 Failed']]],
    ['Weekend event', 'var(--chart-5)', [], true],
  ];
  const now = 13.4;
  const pct = (h) => `${(h / 24) * 100}%`;
  const tl = `<div class="box tl" style="padding:26px 0 6px"><div style="position:relative"><div class="hours"><span></span><div>${[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => `<span>${String(h % 24).padStart(2, '0')}</span>`).join('')}</div></div>
${lanes.map(([n, c, runs, paused]) => `<div class="lane"><span><i style="background:${paused ? 'none' : c};${paused ? `border:1.5px solid ${c}` : ''}"></i>${n}</span><div class="track${paused ? ' paused' : ''}"><span class="past" style="width:${pct(now)}"></span>
${runs.map(([h, k, l]) => (k === 'tick' ? `<span class="tick" style="left:${pct(h)};background:${c};opacity:${h < now ? 0.35 : 0.9}"></span>` : `<span class="run" style="left:${pct(h)};background:${k === 'bad' ? 'var(--bad)' : c};opacity:${h < now ? 0.5 : 1}"></span><span class="lbl" style="left:${pct(h)};${k === 'bad' ? 'color:var(--bad)' : ''}">${l}</span>`)).join('')}</div></div>`).join('')}
<div style="position:absolute;left:170px;right:16px;top:30px;bottom:0;pointer-events:none"><span class="quiet" style="left:${pct(3)};width:${pct(3)}"></span><span class="now" style="left:${pct(now)}"><b>Now 13:24</b></span></div></div>
<div class="row" style="padding:12px 16px 6px;border-top:1px solid var(--w1);margin-top:6px;gap:8px"><span class="dim" style="font-size:12.5px">Coming up</span>${[['Hourly backup', 'in 36 m', 'var(--chart-2)'], ['Event warm-up', 'in 6 h 6 m', 'var(--chart-3)'], ['Daily restart', 'in 14 h 36 m', 'var(--chart-1)']].map(([n, w, c]) => `<span class="chip"><i style="width:8px;height:8px;border-radius:2px;background:${c}"></i>${n} <span class="mc" style="font-size:10.5px">${w}</span></span>`).join('')}<span class="grow"></span><span class="row dim" style="font-size:12px;gap:6px"><span style="width:16px;height:10px;background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--text) 14%,transparent) 0 3px,transparent 3px 6px);border-radius:2px"></span>Quiet · fewest players</span></div></div>`;
  const cards = [
    ['Daily restart', 'var(--chart-1)', 'restart', 'Every day at 04:00 · warns players first', ['say Restarting in 5 min', 'Wait 5 min', 'Restart'], '', 'in 14 h 36 m', '04:00 tomorrow', true],
    ['Hourly backup', 'var(--chart-2)', 'archive', 'Every hour at :00 · keeps the last 5', ['Back up, skip logs/'], '', 'in 36 m', '14:00', true],
    ['Event warm-up', 'var(--chart-3)', 'zap', 'Today only at 19:30 · then deletes itself', ['whitelist off', 'broadcast Event starts!'], 'new', 'in 6 h 6 m', '19:30', true],
    ['Map render', 'var(--chart-4)', 'globe', 'Every day at 05:00', ['bluemap render world', 'Wait 20 min'], 'bad', 'in 15 h 36 m', '05:00', true],
    ['Weekend event', 'var(--chart-5)', 'cal', 'Saturdays at 18:00 · paused', ['whitelist off', 'Restart'], 'paused', '—', '', false],
  ];
  const card = ([n, c, i, when, chain, st, next, at, on]) => `<div class="card" style="flex-direction:row;${st === 'paused' ? 'opacity:.6' : ''}"><span style="width:4px;background:${c};flex-shrink:0"></span><div style="display:flex;gap:14px;padding:14px 16px;flex:1;align-items:center;min-width:0">
<span class="ft-ic" style="width:40px;height:40px;border-radius:10px;background:color-mix(in srgb,${c} 16%,transparent);color:${c}">${ic(i, 18)}</span><div class="grow"><b style="font-weight:600">${n}</b><div class="dim" style="font-size:12.5px;margin:2px 0 8px">${when}</div><div class="chain">${chain.map((s) => `<span class="chip mc">${s}</span>`).join('<span class="ar">→</span>')}</div></div>
<div style="width:150px"><small class="dim" style="font-size:11.5px">Last 5 runs</small><div class="runs" style="margin-top:5px">${st === 'new' ? '<i class="e"></i><i class="e"></i><i class="e"></i><i class="e"></i><i class="e"></i>' : st === 'bad' ? '<i></i><i></i><i></i><i></i><i class="b"></i>' : '<i></i><i></i><i></i><i></i><i></i>'}</div><small style="font-size:11.5px;${st === 'bad' ? 'color:var(--bad)' : 'color:var(--mute)'}">${st === 'new' ? 'Hasn’t run yet' : st === 'bad' ? 'Failed at step 1 · 05:00' : 'All ran fine'}</small></div>
<div style="width:120px;text-align:right"><small class="dim" style="font-size:11.5px">Next</small><div class="mc" style="font-size:13px">${next}</div><small class="dim mc" style="font-size:10px">${at}</small></div><span class="sw${on ? ' on' : ''}"></span><button class="btn sm ico ghost">${ic('dots', 14)}</button></div></div>`;
  return { group: 'Server', height: 1180, width: 1440,
    summary: 'Schedules in the Marketplace look: a 24-hour timeline with a lane per schedule, the quiet window and a Minecraft-green Now line, then schedule cards with Monocraft step chains, last runs and next run.',
    main: page(`<div class="ph">${grass(52, 12)}<div><h1>Schedules</h1><div class="meta"><span class="mc">5</span> schedules · 4 on · Europe/Jerusalem · <span class="chip no"><span class="dot no"></span>1 failed today</span></div></div><div class="acts"><button class="btn">${ic('clock', 14)}Run history</button><button class="btn pri">${ic('plus', 14)}New schedule</button></div></div>
<div><div class="sec"><h2 class="mc">Next 24 hours</h2><span>Europe/Jerusalem</span><span class="more"><span class="seg"><button class="on">24 hours</button><button>7 days</button></span></span></div>${tl}</div>
<div><div class="row" style="margin-bottom:12px"><div class="kinds">${[['All', 5, 1], ['Restarts', 1], ['Backups', 1], ['Commands', 2], ['Paused', 1]].map(([n, c, on]) => `<button class="kind sm${on ? ' on' : ''}">${n}<small>${c}</small></button>`).join('')}</div><span class="grow"></span><div class="inp" style="height:32px;width:240px;font-size:12.5px">${ic('search', 13)}<span class="ph">Find a schedule</span></div></div>
<div class="col t">${cards.map(card).join('')}</div></div>`) };
}

// --- ServerSettings ----------------------------------------------------------------------------------------------
function ServerSettings() {
  const idx = [['Server', ['General', 'Software', 'Startup', 'Configuration']], ['Resources', ['Java & memory', 'Network']], ['Behaviour', ['Automation', 'Access']]];
  const nav = `<div class="fp" style="position:sticky;top:0">${idx.map(([g, items]) => `<div class="lbl">${g}</div>${items.map((n, i) => `<div class="opt${g === 'Server' && i === 0 ? ' on' : ''}">${n}</div>`).join('')}`).join('')}<div class="lbl" style="color:var(--bad)">Danger</div><div class="opt" style="color:color-mix(in srgb,var(--bad) 75%,var(--text))">Danger zone</div></div>`;
  const sec = (t, s, body) => `<div><div class="sec"><h2>${t}</h2><span>${s}</span></div><div class="box">${body}</div></div>`;
  const general = sec('General', 'What players see', `<div class="frow"><div><b>Name</b><small>Shown in the panel and to your team</small></div><div class="inp" style="width:320px">Survival</div></div>
<div class="frow"><div><b>Server icon</b><small>64×64, shown in the server list</small></div><div class="row">${grass(40, 8)}<button class="btn sm">Replace</button><button class="btn sm ghost">Remove</button></div></div>
<div class="frow" style="align-items:flex-start"><div><b>Message of the day</b><small>Colour codes with &amp;</small></div><div style="width:420px;display:flex;flex-direction:column;gap:8px;align-items:stretch"><div class="inp mono">&amp;aSurvival &amp;7· &amp;eEvent Saturday!</div><div class="motd"><span style="color:#55ff55">Survival</span> <span style="color:#aaa">·</span> <span style="color:#ffff55">Event Saturday!</span><br><span style="color:#aaa">3/20 · Paper 1.21.4</span></div></div></div>`);
  const software = sec('Software', 'What the server runs', `<div class="row" style="padding:14px 16px;gap:14px">${logo('paper', 'logo')}<div class="grow"><b style="font-weight:600">Paper <span class="mc" style="font-size:12px">1.21.4</span> · build 232</b><div class="dim" style="font-size:12.5px">Found in <span class="mc" style="font-size:11px">paper-1.21.4-232.jar</span></div></div><span class="chip wn"><span class="dot wn"></span>Build 233 is out</span><button class="btn pri sm">Update</button></div>
<div class="frow"><div><b>Server jar</b><small>Jars found in the folder</small></div><div class="inp mono" style="width:320px">${logo('paper')}paper-1.21.4-232.jar<span class="end">${ic('chev', 14)}</span></div></div>
<div class="frow"><div><b>Keep builds up to date</b><small>Installs new stable builds on restart</small></div><span class="sw on"></span></div>
<div class="frow"><div><b>Change software</b><small>Another version, or Purpur, Fabric…</small></div><button class="btn">Change software…</button></div>`);
  const startup = sec('Startup', 'How it starts', `<div style="padding:14px 16px;display:flex;flex-direction:column;gap:10px"><div class="con" style="padding:12px 14px"><div class="term" style="padding:0">java -Xms128M -Xmx<span style="color:#7ab8ff">{{SERVER_MEMORY}}</span>M -jar <span style="color:#7ab8ff">{{SERVER_JARFILE}}</span> nogui</div></div><span class="dim mc" style="font-size:10.5px">→ java -Xms128M -Xmx4096M -jar paper-1.21.4-232.jar nogui</span></div>
<div class="kv" style="border-top:1px solid var(--w1)">${[['SERVER_JARFILE', 'paper-1.21.4-232.jar', 'The jar to run'], ['SERVER_MEMORY', '4096', 'From your plan · read only']].map(([k, v, d]) => `<div><span class="mc" style="font-size:11px;width:170px">${k}</span><span class="inp mono" style="height:32px;width:260px;margin-left:0">${v}</span><span class="dim" style="font-size:12.5px">${d}</span></div>`).join('')}</div>
<div style="padding:10px 16px 14px"><button class="btn sm ghost">${ic('refresh', 13)}Reset to default</button></div>`);
  const danger = `<div><div class="sec"><h2 style="color:var(--bad)">Danger zone</h2></div><div class="box" style="border-color:color-mix(in srgb,var(--bad) 35%,transparent)"><div class="frow"><div><b>Reinstall</b><small>Runs the install again. Other instances stay as they are.</small></div><button class="btn bad">Reinstall…</button></div><div class="frow"><div><b>Delete server</b><small>Removes every instance, world and backup.</small></div><button class="btn bad">Delete…</button></div></div></div>`;
  return { group: 'Server', height: 1660, width: 1440,
    summary: 'Settings in the Marketplace look: a Browse-style sticky index, sections as boxes of label-and-control rows, the software with its jar logo and update chip, the startup command in Monocraft, and the danger zone.',
    main: page(`<div class="ph">${grass(52, 12)}<div><h1>Settings</h1><div class="meta">${logo('paper')}Paper <span class="mc">1.21.4</span> · node1 · <span class="mc">1a000000</span></div></div><div class="acts"><button class="btn">${ic('download', 14)}Export settings</button></div></div>
<div class="two l">${nav}<div class="col">${general}${software}${startup}${danger}</div></div>`) };
}

// --- Content -----------------------------------------------------------------------------------------------------
function Content() {
  const items = [
    ['LuckPerms', '5.4.141', 'Permissions with groups and a web editor', 'modrinth', 'ok', 'Loaded', '5.4.145', true],
    ['EssentialsX', '2.20.1', 'The essentials suite', 'hangar', 'wn', 'Version mismatch', 'fix', true],
    ['Shops', '2.1.0', 'Chest shops with signs', 'spigot', 'no', 'Errors since 12:03', '', true],
    ['CoreProtect', '22.4', 'Block logging and rollback', 'modrinth', 'ok', 'Loaded', '', true],
    ['Chunky', '1.4.28', 'Pre-generates chunks', 'hangar', 'in', 'Restart to load', '', true],
    ['Dynmap', '3.7', 'Live web map', 'upload', '', 'Disabled', '', false],
  ];
  const src = (s) => (s === 'upload' ? `<span class="chip">${ic('upload', 11)}Uploaded</span>` : `<span class="chip">${logo(s)}${{ modrinth: 'Modrinth', hangar: 'Hangar', spigot: 'SpigotMC' }[s]}</span>`);
  const tr = items.map(([n, v, d, s, tone, st, up, on]) => `<tr class="${on ? '' : 'off'}"><td style="width:46px"><span class="sw${on ? ' on' : ''}"></span></td><td><div class="nm">${pxIcon(n, 36, 9)}<span class="grow"><b>${n} <span class="mc dim" style="font-size:11px;font-weight:400">${v}</span></b><small>${d}</small></span></div></td><td>${src(s)}</td>
<td><span class="chip ${tone}">${tone ? `<span class="dot ${tone}"></span>` : ''}${st}</span></td><td>${up === 'fix' ? '<a class="u" style="font-size:12.5px">How to fix</a>' : up ? `<button class="btn sm">↑ <span class="mc" style="font-size:11px">${up}</span></button>` : '<span class="dim" style="font-size:12.5px">Up to date</span>'}</td><td class="ac"><button class="btn sm ico ghost">${ic('dots', 14)}</button></td></tr>`).join('');
  const side = `<div class="col"><div class="note wn">${ic('warn', 15)}<span><b>1 change waits for a restart.</b> Chunky loads when the server restarts.<br><button class="btn sm" style="margin-top:8px">${ic('restart', 12)}Restart now</button></span></div>
<div><div class="sec"><h2>Health</h2></div><div class="box"><div class="ev"><div><span class="dot ok"></span><span class="grow">12 compatible<small>With Paper 1.21.4</small></span></div><div><span class="dot wn"></span><span class="grow">1 mismatch<small>EssentialsX wants matching jars</small></span>${ic('chevr', 14)}</div><div><span class="dot no"></span><span class="grow">1 with errors<small>Shops · NullPointerException</small></span>${ic('chevr', 14)}</div></div></div></div>
<div><div class="sec"><h2>Dependencies</h2></div><div class="box pad" style="display:flex;flex-direction:column;gap:9px;font-size:12.5px">${[['Shops', 'Vault'], ['EssentialsX', 'Vault'], ['Dynmap', 'LuckPerms']].map(([a, b]) => `<div class="row" style="gap:6px"><span class="chip">${pxIcon(a, 14, 3)}${a}</span><span class="dim">needs</span><span class="chip ${b === 'Vault' ? 'no' : ''}">${b === 'Vault' ? `${ic('x', 11)}` : pxIcon(b, 14, 3)}${b}</span></div>`).join('')}</div></div>
<div><div class="sec"><h2>Recently changed</h2></div><div class="box"><div class="ev"><div>${pxIcon('Chunky', 18, 4)}<span class="grow">Installed Chunky 1.4.28</span><time>12:10</time></div><div>${pxIcon('LuckPerms', 18, 4)}<span class="grow">Updated LuckPerms</span><time>11:52</time></div></div></div></div></div>`;
  return { group: 'Server', height: 1000, width: 1440,
    summary: 'Content in the Marketplace look: kind pills for Plugins, Datapacks, Resource pack and Updates, a Browse-style table with pixel icons, sources with logos, status chips and updates, and health and dependencies on the side.',
    main: page(`<div class="ph">${grass(52, 12)}<div><h1>Content</h1><div class="meta">${logo('paper')}Paper <span class="mc">1.21.4</span> · 14 plugins · <span class="mc">412 MB</span></div></div><div class="acts"><button class="btn">${ic('upload', 14)}Upload jar</button><button class="btn">${ic('refresh', 14)}Check for updates</button><button class="btn pri">${ic('box', 14)}Browse marketplace</button></div></div>
<div class="kinds">${[['Plugins', 14, 'plug', 1], ['Datapacks', 3, 'file'], ['Resource pack', 1, 'star'], ['Updates', 2, 'refresh']].map(([n, c, i, on]) => `<button class="kind${on ? ' on' : ''}">${ic(i, 15)}${n}<small>${c}</small>${n === 'Updates' ? '<span class="dot wn"></span>' : ''}</button>`).join('')}</div>
<div class="two"><div class="col t"><div class="box flat" style="display:flex;align-items:center;gap:10px;padding:8px 12px"><span class="dim row" style="font-size:13px">${ic('filter', 14)}Add filter</span><span class="chip">Status: any ${ic('chev', 11)}</span><span class="chip">Source: any ${ic('chev', 11)}</span><span class="grow"></span><button class="btn sm">Update all <span class="mc" style="font-size:10.5px">2</span></button></div>
<div class="tbl"><table><thead><tr><th></th><th>Plugin</th><th>Source</th><th>Status</th><th>Update</th><th></th></tr></thead><tbody>${tr}</tbody></table></div></div>${side}</div>`) };
}

// --- Instances ---------------------------------------------------------------------------------------------------
function Instances() {
  const others = [
    ['Creative', 'purpur', 'Purpur 1.21.4 · copied from Survival', ['1 world', '9 plugins', '1.1 GB'], 'Last ran 2 days ago', true],
    ['Modded test', 'fabric', 'Fabric 1.21.1 · new', ['1 world', '42 mods', '3.8 GB'], 'Needs 6 GiB, plan has 4', false],
  ];
  const oc = ([n, s, line, f, foot, ok]) => `<div class="card"><div class="cv">${mosaic(n, 30, 5)}<span class="tag">${logo(s)}${s === 'purpur' ? 'Purpur' : 'Fabric'}</span></div><div class="ic">${pxIcon(n, 44, 11)}</div><div class="bd"><b>${n}</b><p>${line}</p><div class="row" style="gap:6px;margin-top:6px">${f.map((x) => `<span class="chip mc">${x}</span>`).join('')}</div></div>
<div class="ft"><span class="${ok ? '' : ''}" style="${ok ? '' : 'color:var(--warn)'}">${foot}</span><span class="grow"></span><button class="btn sm${ok ? ' pri' : ''}" ${ok ? '' : 'disabled'}>Switch to</button><button class="btn sm ico ghost">${ic('dots', 14)}</button></div></div>`;
  const active = `<div class="ins-hero box"><div class="cv">${mosaic('Survival', 60, 7, 105)}</div><div class="bd">${grass(88, 18)}<div class="grow"><div class="row" style="gap:10px"><h2>Survival</h2><span class="chip ok"><span class="dot ok"></span>Active · Running</span></div><div class="dim" style="font-size:13px;margin-top:4px" class="row">${logo('paper')} Paper <span class="mc" style="font-size:11px">1.21.4</span> · build 232 · Java 21 · <span class="mc" style="font-size:11px">/instances/survival</span></div></div><button class="btn">${ic('folder', 14)}Files</button><button class="btn">${ic('star', 14)}Export as preset</button><button class="btn ico">${ic('dots', 15)}</button></div>
<div class="figs">${[['3', 'worlds'], ['14', 'plugins'], ['2.4 GB', 'on disk'], ['3', 'players now'], ['12 d', 'active since']].map(([v, k]) => `<div><b>${v}</b><small>${k}</small></div>`).join('')}</div></div>`;
  const side = `<div class="col"><div><div class="sec"><h2>How switching works</h2></div><div class="box"><div class="steps"><div><span>Survival stops<small>Players see a restart message</small></span></div><div><span>Creative becomes active<small>Its own worlds, plugins and settings</small></span></div><div><span>The server starts<small>Same address and port, about a minute</small></span></div></div></div></div>
<div><div class="sec"><h2>Storage</h2><span class="mc">7.3 of 20 GB</span></div><div class="box pad"><div class="split"><i style="width:12%"></i><i style="width:5.5%"></i><i style="width:19%"></i><i class="free"></i></div><div class="legend" style="margin-top:12px">${[['Survival', '2.4 GB', 'var(--text)'], ['Creative', '1.1 GB', 'color-mix(in srgb,var(--text) 62%,transparent)'], ['Modded test', '3.8 GB', 'color-mix(in srgb,var(--text) 36%,transparent)']].map(([n, v, c]) => `<div><i style="background:${c}"></i><span>${n}</span><span>${v}</span></div>`).join('')}</div></div></div>
<div><div class="sec"><h2>Switch history</h2></div><div class="box"><div class="ev"><div>${head('Steve', 18)}<span class="grow">Steve switched to Survival<small>from Creative</small></span><time>12 d</time></div><div>${head('Steve', 18)}<span class="grow">Steve switched to Creative</span><time>14 d</time></div></div></div></div></div>`;
  return { group: 'Server', height: 940, width: 1440,
    summary: 'Instances in the Marketplace look: the active instance as a mosaic hero with Monocraft figures, other instances as shelf cards with jar tags and Switch to, and how switching works, storage and history on the side.',
    main: page(`<div class="ph">${grass(52, 12)}<div><h1>Instances</h1><div class="meta">${SERVER} · <span class="mc">3</span> instances · one runs at a time · <span class="mc">7.3 GB</span></div></div><div class="acts"><button class="btn">${ic('upload', 14)}Import</button><button class="btn pri">${ic('plus', 14)}New instance</button></div></div>
<div class="two"><div class="col">${active}<div><div class="sec"><h2>Other instances</h2><span>Switch any time; one runs at a time</span></div><div class="grid3">${others.map(oc).join('')}<div class="card add">${ic('plus', 20)}<b style="font-weight:600;color:var(--text)">New instance</b><small style="font-size:12.5px">Another software or a fresh world</small></div></div></div></div>${side}</div>`) };
}

export const PAGES = { NewServerDialog, InstanceWizard, SoftwarePicker, ServerOverview, Console, Backups, FileManager, Players, Schedules, ServerSettings, Content, Instances };
