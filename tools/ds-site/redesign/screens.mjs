// All 8 Screen components (AppShell, CreatorProfile, FileManagerAdvanced, HomeOverview, LoginPage, Mobile, TwoFactorStep, Worlds).
import { grass, head, ic, logo, mosaic, pxIcon, spark } from '../server/parts.mjs';

const wrap = (body, cls = '') => `<div class="ui ${cls}">${body}</div>`;

export const SCREENS = {
  AppShell: () => ({
    group: 'Screens',
    width: 1280,
    height: 620,
    summary: 'Full Inset application chrome combining the sidebar switcher, node health, top search bar, and content canvas.',
    main: wrap(`
      <div class="shell">
        <aside class="side">
          <div class="row sm" style="padding:2px 6px">${grass(26, 7)}<b>H0rizon</b><span class="chip ok mc" style="margin-left:auto">3 nodes</span></div>
          <div class="col sm" style="gap:2px">
            <div class="cap" style="padding:4px 10px">Workspace</div>
            <div class="nav-it on">${ic('home', 15)} Home</div>
            <div class="nav-it">${ic('layers', 15)} Servers <small>4</small></div>
            <div class="nav-it">${ic('plug', 15)} Marketplace</div>
            <div class="nav-it">${ic('star', 15)} Collections <small>6</small></div>
          </div>
          <div class="col sm" style="gap:2px">
            <div class="cap" style="padding:4px 10px">Your servers</div>
            <div class="nav-it"><span class="dot ok"></span> Halevi <small>14</small></div>
            <div class="nav-it"><span class="dot wn"></span> Cobblemon <small>0</small></div>
            <div class="nav-it"><span class="dot"></span> Velocity EU</div>
          </div>
          <div class="row sm" style="margin-top:auto;padding:8px 8px 2px;border-top:1px solid var(--r-sep)">
            ${head('Ofek', 26)}<div class="grow"><b style="font-size:12.5px;display:block">ofekassiag</b><span class="dim" style="font-size:11px">Admin</span></div>${ic('chev', 14)}
          </div>
        </aside>
        <div class="col" style="gap:0">
          <div class="topbar">
            <span class="dim" style="font-size:13px">Home</span>
            <div class="inp sm pill grow" style="max-width:340px;margin-left:auto">${ic('search', 14)}<span class="ph">Search servers, plugins, settings…</span><span class="end"><span class="kbd sm">Ctrl K</span></span></div>
            <button class="btn ico sm ghost">${ic('bell', 15)}</button>
            <button class="btn pri sm">${ic('plus', 14)} New server</button>
          </div>
          <div class="col" style="padding:22px 26px">
            <div class="row"><h2 class="serif" style="margin:0;font-size:26px">Good evening, Ofek</h2><span class="chip ok" style="margin-left:auto"><span class="dot ok pulse"></span> All systems operational</span></div>
            <div class="grid3">
              <div class="tile"><div class="glow" style="background:var(--ok)"></div><span class="cap">Online players</span><div class="val">14 <small>/ 60</small></div></div>
              <div class="tile"><div class="glow" style="background:var(--chart-1)"></div><span class="cap">Memory used</span><div class="val">9.7 <small>/ 24 GiB</small></div></div>
              <div class="tile"><div class="glow" style="background:var(--chart-2)"></div><span class="cap">Cluster CPU</span><div class="val">34%</div></div>
            </div>
            <div class="box pad row">
              ${grass(38, 10)}<div class="grow"><b>Halevi · Survival</b><div class="dim" style="font-size:12.5px">Paper 1.21.4 · 14 players · 19.9 TPS</div></div>
              <button class="btn sm">${ic('term', 14)} Console</button>
              <button class="btn pri sm">Manage</button>
            </div>
          </div>
        </div>
      </div>
    `),
  }),

  HomeOverview: () => ({
    group: 'Screens',
    width: 1280,
    height: 760,
    summary: 'Home dashboard (/) with status hero, 4 metric KPI tiles, server cards with 3-column meters, and Marketplace Spotlight.',
    main: wrap(`
      <div class="row">
        <div>
          <div class="cap">H0rizon Panel · Frankfurt Cluster</div>
          <h1 class="serif" style="margin:4px 0 0;font-size:32px">Welcome back, Ofek</h1>
        </div>
        <div class="row sm" style="margin-left:auto">
          <span class="chip ok lg"><span class="dot ok pulse"></span> 3 of 4 servers online</span>
          <button class="btn pri">${ic('plus', 15)} New server</button>
        </div>
      </div>
      <div class="grid4">
        <div class="tile"><div class="glow" style="background:var(--ok)"></div><span class="cap">Players online</span><div class="val">22 <small>/ 100</small></div>${spark('hm-p', 'var(--ok)', { w: 220, h: 32 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-1)"></div><span class="cap">Memory</span><div class="val">14.2 <small>/ 28 GiB</small></div>${spark('hm-m', 'var(--chart-1)', { w: 220, h: 32 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-2)"></div><span class="cap">CPU load</span><div class="val">38%</div>${spark('hm-c', 'var(--chart-2)', { w: 220, h: 32 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-4)"></div><span class="cap">Backups</span><div class="val">12 <small>verified</small></div><span class="dim" style="font-size:12px;margin-top:auto">Last 18m ago · 16.4 GiB</span></div>
      </div>
      <div class="two" style="grid-template-columns:minmax(0,1fr) 340px">
        <div class="col">
          <div class="sec"><h2>Your servers</h2><span>Sorted by live activity</span><a class="more" href="#">All servers ${ic('arr', 13)}</a></div>
          <div class="grid2">
            ${[
              ['Halevi · Survival', 'ok', 'Online', 'paper', 'Paper 1.21.4', '14 / 40', '57%', '6.8G', '32%'],
              ['Cobblemon SMP', 'ok', 'Online', 'fabric', 'Fabric 1.21.1', '8 / 20', '62%', '7.4G', '44%'],
            ]
              .map(
                ([name, tone, st, jar, soft, pl, mp, mv, cp]) => `
              <div class="box pad col">
                <div class="row">${grass(38, 10)}<div class="grow"><b>${name}</b><div class="row sm dim" style="font-size:12px">${logo(jar, 'logo')}<span class="mc">${soft}</span></div></div><span class="chip ${tone}"><span class="dot ${tone}"></span> ${st}</span></div>
                <div class="grid3" style="gap:8px">
                  <div class="col sm" style="gap:3px"><span class="dim" style="font-size:11px">RAM <b class="mc" style="color:var(--text)">${mv}</b></span><div class="bar in"><i style="width:${mp}"></i></div></div>
                  <div class="col sm" style="gap:3px"><span class="dim" style="font-size:11px">CPU <b class="mc" style="color:var(--text)">${cp}</b></span><div class="bar wn"><i style="width:${cp}"></i></div></div>
                  <div class="col sm" style="gap:3px"><span class="dim" style="font-size:11px">Players <b class="mc" style="color:var(--text)">${pl}</b></span><div class="bar ok"><i style="width:40%"></i></div></div>
                </div>
                <div class="row sm"><button class="btn sm grow">${ic('term', 13)} Console</button><button class="btn sm">${ic('folder', 13)} Files</button><button class="btn ico sm">${ic('restart', 13)}</button></div>
              </div>`,
              )
              .join('')}
          </div>
        </div>
        <div class="col">
          <div class="sec"><h3>Marketplace spotlight</h3><a class="more" href="#">Discover ${ic('arr', 13)}</a></div>
          <div class="mcard">
            <div class="cv">${mosaic('BlueMap', 32, 8)}<span class="tag">Featured</span></div>
            <div class="ic">${pxIcon('BlueMap', 42, 10)}</div>
            <div class="bd"><b>BlueMap 5.5</b><p class="dim" style="margin:0;font-size:12.5px">Live 3D browser map of your Minecraft worlds with Paper &amp; Fabric support.</p></div>
            <div class="ft">${logo('paper', 'logo')}${logo('fabric', 'logo')}<span class="mc" style="margin-left:auto">3.2M ↓</span><button class="btn pri sm">Install</button></div>
          </div>
        </div>
      </div>
    `),
    states: [
      [
        'Empty fleet',
        wrap(`
          <div class="row">
            <div><div class="cap">H0rizon Panel</div><h1 class="serif" style="margin:4px 0 0;font-size:32px">Welcome, Ofek</h1></div>
            <button class="btn pri" style="margin-left:auto">${ic('plus', 15)} Create first server</button>
          </div>
          <div class="empty" style="padding:56px 28px">
            <div class="ico-ring">${ic('layers', 22)}</div>
            <h3>No servers yet</h3>
            <p>Launch a Paper, Fabric, or Velocity server in under a minute — or pick a ready-made preset from the Marketplace.</p>
            <div class="row sm" style="margin-top:8px"><button class="btn pri">New server</button><button class="btn">Browse presets</button></div>
          </div>
        `),
      ],
    ],
  }),

  CreatorProfile: () => ({
    group: 'Screens',
    width: 1180,
    height: 600,
    summary: 'Marketplace Creator Studio & public profile with pixel-mosaic banner, KPI strip, and upload cards.',
    main: wrap(`
      <div class="mcard">
        <div class="cv" style="height:120px">${mosaic('OfekStudio', 48, 10)}<span class="tag">Verified Creator</span></div>
        <div class="row" style="padding:0 22px 18px;margin-top:-36px;position:relative;z-index:1;align-items:flex-end">
          <div style="border:4px solid var(--card);border-radius:16px;overflow:hidden">${head('Ofek', 68)}</div>
          <div class="grow" style="padding-bottom:2px"><h2 style="margin:0;font-size:24px">ofekassiag</h2><span class="dim" style="font-size:13px">Creator of SkyBlock Seasons &amp; 8 Paper optimization presets · Tel Aviv</span></div>
          <button class="btn sm">${ic('edit', 14)} Edit profile</button>
          <button class="btn pri sm">${ic('upload', 14)} Publish</button>
        </div>
      </div>
      <div class="grid4">
        <div class="tile"><span class="cap">Total installs</span><div class="val">14.8K</div></div>
        <div class="tile"><span class="cap">Upvotes</span><div class="val">1,290</div></div>
        <div class="tile"><span class="cap">Published</span><div class="val">9 <small>items</small></div></div>
        <div class="tile"><span class="cap">On your servers</span><div class="val">4 <small>active</small></div></div>
      </div>
      <div class="grid3">
        <div class="box pad col sm"><div class="row sm">${ic('layers', 16)}<b>Server Preset</b></div><span class="dim" style="font-size:12.5px">Capture plugins, configs, and startup profile from any server.</span><button class="btn sm" style="align-self:flex-start;margin-top:6px">Open wizard</button></div>
        <div class="box pad col sm"><div class="row sm">${ic('box', 16)}<b>Add-on Bundle</b></div><span class="dim" style="font-size:12.5px">Curate a version-locked pack of plugins or mods.</span><button class="btn sm" style="align-self:flex-start;margin-top:6px">Create bundle</button></div>
        <div class="box pad col sm"><div class="row sm">${ic('upload', 16)}<b>Direct Upload</b></div><span class="dim" style="font-size:12.5px">Upload a .jar, datapack, or world zip directly.</span><button class="btn sm" style="align-self:flex-start;margin-top:6px">Upload file</button></div>
      </div>
    `),
  }),

  FileManagerAdvanced: () => ({
    group: 'Screens',
    width: 1200,
    height: 580,
    summary: 'Split-pane server file browser with directory tree, bulk selection bar, and inline YAML editor.',
    main: wrap(`
      <div class="row">
        <div class="inp sm grow" style="max-width:460px">${ic('folder', 14)}<span class="mc">/home/container/<b>plugins</b></span></div>
        <button class="btn sm">${ic('upload', 14)} Upload</button>
        <button class="btn pri sm">${ic('plus', 14)} New file</button>
      </div>
      <div class="two l">
        <div class="box pad col sm">
          <div class="cap" style="padding:0 6px">Tree</div>
          <div class="nav-it">${ic('folder', 14)} /home/container</div>
          <div class="nav-it on" style="padding-left:20px">${ic('folder', 14)} plugins <small>28</small></div>
          <div class="nav-it" style="padding-left:20px">${ic('folder', 14)} world <small>4.1G</small></div>
          <div class="nav-it" style="padding-left:20px">${ic('file', 14)} server.properties</div>
        </div>
        <div class="col">
          <div class="tbl">
            <table>
              <thead><tr><th style="width:34px"><span class="cb on">${ic('check', 12)}</span></th><th>Name</th><th class="r">Size</th><th class="r">Modified</th></tr></thead>
              <tbody>
                <tr class="sel"><td><span class="cb on">${ic('check', 12)}</span></td><td class="row sm">${ic('folder', 15)}<b>Essentials</b></td><td class="r mc dim">—</td><td class="r mc dim">2m ago</td></tr>
                <tr class="sel"><td><span class="cb on">${ic('check', 12)}</span></td><td class="row sm">${ic('file', 15)}<b>EssentialsX-2.21.0.jar</b></td><td class="r mc">2.4 MiB</td><td class="r mc dim">2m ago</td></tr>
                <tr><td><span class="cb"></span></td><td class="row sm">${ic('file', 15)}<span>LuckPerms-5.4.145.jar</span></td><td class="r mc">1.8 MiB</td><td class="r mc dim">3d ago</td></tr>
              </tbody>
            </table>
          </div>
          <div class="selbar"><b>2 selected</b><button class="btn sm">${ic('archive', 13)} Archive</button><button class="btn sm">${ic('download', 13)} Download</button><button class="btn bad sm">${ic('trash', 13)} Delete</button></div>
        </div>
      </div>
    `),
  }),

  LoginPage: () => ({
    group: 'Screens',
    width: 960,
    height: 600,
    summary: 'Sign-in screen with pixel-mosaic brand header, live cluster status pill, password form, and OAuth.',
    main: wrap(`
      <div class="dlg sm" role="dialog" aria-label="Sign in">
        <div style="position:relative;height:92px;overflow:hidden;border-bottom:1px solid var(--r-sep)">
          ${mosaic('H0rizonLogin', 36, 8)}
          <div class="row" style="position:relative;z-index:1;padding:18px 22px;height:100%">
            ${grass(40, 10)}<div><b style="font-size:17px">H0rizon Panel</b><div class="dim" style="font-size:12px">panel.ofekassiag.com</div></div>
            <span class="chip ok mc" style="margin-left:auto"><span class="dot ok pulse"></span> 3 nodes online</span>
          </div>
        </div>
        <div class="bd">
          <div><h2 class="q" style="margin:0;font-size:24px">Sign in to your account</h2><p class="hint">Manage your Minecraft servers, backups, and Marketplace installs.</p></div>
          <div class="fld"><label>Username or email</label><div class="inp focus"><span>ofek@ofekassiag.com</span></div></div>
          <div class="fld"><label>Password <a href="#" class="dim" style="margin-left:auto;font-weight:400;font-size:12px">Forgot password?</a></label><div class="inp"><span>••••••••••••</span><span class="end">${ic('eye', 15)}</span></div></div>
          <button class="btn pri lg" style="width:100%">Sign in ${ic('arr', 15)}</button>
          <div class="row sm"><div class="hr grow"></div><span class="dim" style="font-size:11.5px">or continue with</span><div class="hr grow"></div></div>
          <div class="grid2"><button class="btn">Discord</button><button class="btn">GitHub</button></div>
        </div>
      </div>
    `, 'stage'),
    states: [
      [
        'Validation error',
        wrap(`
          <div class="dlg sm" role="dialog" aria-label="Sign in error">
            <div class="top"><div class="grow"><div class="cap">H0rizon Panel</div><h2 class="q">Sign in to your account</h2></div></div>
            <div class="bd">
              <div class="alert no">${ic('ban', 17)}<div class="grow"><b>Invalid email or password</b><p>Check your credentials or reset your password below.</p></div></div>
              <div class="fld"><label>Username or email</label><div class="inp err"><span>ofek@ofekassiag.com</span></div></div>
              <div class="fld"><label>Password</label><div class="inp err"><span>••••••••</span></div></div>
              <button class="btn pri lg" style="width:100%">Try again</button>
            </div>
          </div>
        `, 'stage'),
      ],
    ],
  }),

  TwoFactorStep: () => ({
    group: 'Screens',
    width: 820,
    height: 480,
    summary: 'Six-digit TOTP authenticator challenge step in the Fraunces dialog frame with recovery fallback.',
    main: wrap(`
      <div class="dlg sm" role="dialog" aria-label="Two-factor authentication">
        <div class="top">
          <div class="grow">
            <div class="cap">Account security · 2FA</div>
            <h2 class="q">Enter your 6-digit code</h2>
            <p class="hint">Open your authenticator app and enter the current verification code for <b>ofekassiag</b>.</p>
          </div>
        </div>
        <div class="bd">
          <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:8px">
            ${['4', '8', '2', '9', '', '']
              .map(
                (d, i) => `
              <div class="inp ${i === 4 ? 'focus' : ''}" style="height:52px;justify-content:center;font-family:Monocraft,monospace;font-size:22px">${d}</div>`,
              )
              .join('')}
          </div>
          <div class="row sm"><span class="cb on">${ic('check', 12)}</span><span style="font-size:13px">Trust this browser for 30 days</span></div>
        </div>
        <div class="ft"><a href="#" class="dim">Use a recovery code</a><span class="acts"><button class="btn">Back</button><button class="btn pri">Verify</button></span></div>
      </div>
    `, 'stage'),
  }),

  Mobile: () => ({
    group: 'Screens',
    width: 560,
    height: 700,
    summary: '360px phone layout with compact server cards, touch power controls, and 4-tab bottom navigation.',
    main: wrap(`
      <div class="phone">
        <div class="topbar" style="padding:0 14px">
          ${grass(24, 6)}<b style="font-size:14.5px">H0rizon</b>
          <span class="chip ok mc" style="margin-left:auto"><span class="dot ok"></span> 22 online</span>
          <button class="btn ico sm ghost">${ic('bell', 15)}</button>
        </div>
        <div class="col" style="padding:14px;gap:12px">
          <div class="inp sm pill">${ic('search', 14)}<span class="ph">Search servers or plugins…</span></div>
          <div class="box pad col sm">
            <div class="row">${grass(34, 9)}<div class="grow"><b>Halevi · Survival</b><div class="dim mc" style="font-size:11px">Paper 1.21.4 · 14/40</div></div><span class="chip ok">Online</span></div>
            <div class="row sm" style="margin-top:4px"><span class="dim" style="font-size:11.5px">RAM 57%</span><div class="bar in grow"><i style="width:57%"></i></div></div>
            <div class="row sm" style="margin-top:4px"><button class="btn pri sm grow">Console</button><button class="btn sm grow">Files</button><button class="btn ico sm">${ic('restart', 14)}</button></div>
          </div>
          <div class="box pad col sm">
            <div class="row">${grass(34, 9)}<div class="grow"><b>Cobblemon SMP</b><div class="dim mc" style="font-size:11px">Fabric 1.21.1 · 8/20</div></div><span class="chip ok">Online</span></div>
            <div class="row sm" style="margin-top:4px"><span class="dim" style="font-size:11.5px">RAM 62%</span><div class="bar in grow"><i style="width:62%"></i></div></div>
          </div>
        </div>
        <div class="bnav" style="margin-top:auto">
          <div class="on">${ic('home', 17)}<span>Home</span></div>
          <div>${ic('layers', 17)}<span>Servers</span></div>
          <div>${ic('plug', 17)}<span>Market</span></div>
          <div>${ic('users', 17)}<span>Account</span></div>
        </div>
      </div>
    `, 'stage'),
  }),

  Worlds: () => ({
    group: 'Screens',
    width: 1180,
    height: 540,
    summary: 'Server Worlds manager with pixel-mosaic dimension cards, seed copy, border/gamerule chips, and backup CTA.',
    main: wrap(`
      <div class="row">
        <div><h2 style="margin:0;font-size:22px">Worlds · Halevi</h2><span class="dim" style="font-size:13px">3 loaded dimensions · 4.18 GiB total on disk</span></div>
        <div class="row sm" style="margin-left:auto"><button class="btn sm">${ic('upload', 14)} Upload world</button><button class="btn pri sm">${ic('plus', 14)} New world</button></div>
      </div>
      <div class="grid3">
        ${[
          ['world', 'Overworld', 'Default', '2.84 GiB', '884120934112', 'ok', '14 players'],
          ['world_nether', 'The Nether', 'Dimension', '910 MiB', '884120934112', 'wn', '0 players'],
          ['world_the_end', 'The End', 'Dimension', '430 MiB', '884120934112', 'vio', '0 players'],
        ]
          .map(
            ([folder, name, tag, size, seed, tone, pl]) => `
          <div class="mcard">
            <div class="cv">${mosaic(folder, 32, 8)}<span class="tag">${tag}</span></div>
            <div class="ic">${pxIcon(name, 40, 10)}</div>
            <div class="bd">
              <div class="row sm"><b>${name}</b><span class="chip ${tone} mc" style="margin-left:auto">${pl}</span></div>
              <span class="mc dim" style="font-size:11.5px">/${folder} · ${size}</span>
              <span class="mc dim" style="font-size:11px">Seed: ${seed}</span>
            </div>
            <div class="ft">
              <button class="btn sm grow">${ic('archive', 13)} Backup</button>
              <button class="btn sm">${ic('download', 13)}</button>
              <button class="btn ico sm ghost">${ic('dots', 14)}</button>
            </div>
          </div>`,
          )
          .join('')}
      </div>
    `),
  }),
};
