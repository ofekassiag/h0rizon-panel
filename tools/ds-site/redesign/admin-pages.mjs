// All 18 remaining Admin components redesigned in the unified /manage/servers + Create-Server + Marketplace look.
// (AdminServerList, AdminCreateServer, and AdminSidebar remain exact live reference captures.)
import { grass, head, ic, logo, mosaic, pxIcon, spark } from '../server/parts.mjs';

const wrap = (body, cls = '') => `<div class="ui ${cls}">${body}</div>`;

const dlg = ({ kick, q, hint, body, back = 'Cancel', next = 'Save', size = 'sm' }) => `
  <div class="dlg ${size}" role="dialog" aria-modal="true">
    <div class="top">
      <div class="grow"><div class="cap">${kick}</div><h2 class="q">${q}</h2>${hint ? `<p class="hint">${hint}</p>` : ''}</div>
      <span class="x">${ic('x', 16)}</span>
    </div>
    <div class="bd">${body}</div>
    <div class="ft"><span class="kbd sm">↵</span> save<span class="acts"><button class="btn">${back}</button><button class="btn pri">${next}</button></span></div>
  </div>`;

export const ADMIN_PAGES = {
  AdminOverview: () => ({
    group: 'Admin',
    width: 1280,
    height: 760,
    summary: 'Admin › Overview: cluster status hero, 4 KPI tiles, fleet sentence & segment bar, node health, and attention queue.',
    main: wrap(`
      <div class="col sm">
        <div class="row">
          <div><div class="cap">Calagopus 1.2.9 · H0rizon Extension v1.2</div><h1 class="serif" style="margin:4px 0 0;font-size:30px">Admin overview</h1></div>
          <div class="row sm" style="margin-left:auto"><span class="chip wn"><span class="dot wn"></span> 1 node unreachable</span><button class="btn pri sm">${ic('plus', 14)} Create server</button></div>
        </div>
        <p class="sent">
          <button class="sent-btn">6 servers</button> across <button class="sent-btn">3 nodes</button>.
          <button class="sent-btn ok">3 running</button>, <button class="sent-btn wn">2 need attention</button>, <button class="sent-btn no">1 stopped</button>.
        </p>
        <div class="segbar thin"><i style="flex:3;background:var(--ok)"></i><i style="flex:2;background:var(--warn)"></i><i style="flex:1;background:var(--bad)"></i></div>
      </div>
      <div class="grid4">
        <div class="tile"><div class="glow" style="background:var(--ok)"></div><span class="cap">Players online</span><div class="val">41 <small>peak 82</small></div>${spark('ao-p', 'var(--ok)', { w: 200, h: 30 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-1)"></div><span class="cap">Users</span><div class="val">248 <small>3 roles</small></div><span class="dim" style="font-size:12px">189 with 2FA enabled</span></div>
        <div class="tile"><div class="glow" style="background:var(--chart-2)"></div><span class="cap">Cluster RAM</span><div class="val">100.6 <small>/ 192G</small></div><div class="bar wn" style="margin-top:auto"><i style="width:52%"></i></div></div>
        <div class="tile"><div class="glow" style="background:var(--chart-4)"></div><span class="cap">Backups (30d)</span><div class="val">412 <small>ok</small></div><span class="dim" style="font-size:12px">6 failed · S3 eu-central</span></div>
      </div>
      <div class="two" style="grid-template-columns:minmax(0,1fr) 360px">
        <div class="tbl"><table>
          <thead><tr><th>Node</th><th>Status</th><th>CPU</th><th>Memory</th><th class="r">Servers</th></tr></thead>
          <tbody>
            <tr><td><b>node1</b> <span class="dim">Frankfurt</span></td><td><span class="chip ok"><span class="dot ok pulse"></span> Online</span></td><td class="mc">34%</td><td><span class="minibar"><span class="tr"><i style="width:70%"></i></span><span class="mc dim" style="font-size:11.5px">44.7/64G</span></span></td><td class="r mc">3</td></tr>
            <tr><td><b>node2</b> <span class="dim">Frankfurt</span></td><td><span class="chip ok"><span class="dot ok pulse"></span> Online</span></td><td class="mc">38%</td><td><span class="minibar"><span class="tr"><i style="width:87%;background:var(--warn)"></i></span><span class="mc dim" style="font-size:11.5px">55.9/64G</span></span></td><td class="r mc">2</td></tr>
            <tr><td><b>node3</b> <span class="dim">Helsinki</span></td><td><span class="chip no"><span class="dot no"></span> Unreachable</span></td><td class="mc dim">—</td><td class="mc dim">—</td><td class="r mc">1</td></tr>
          </tbody>
        </table></div>
        <div class="box"><div class="hd"><h3>Needs attention</h3><span class="chip no mc" style="margin-left:auto">3</span></div><div class="kv">
          <div><span class="dot no"></span><div class="grow"><b>node3 unreachable</b><div class="dim" style="font-size:12px">1 server affected</div></div><button class="btn sm">Inspect</button></div>
          <div><span class="dot no"></span><div class="grow"><b>lobby-2 install failed</b><div class="dim" style="font-size:12px">Paper · node2</div></div><button class="btn sm">Logs</button></div>
          <div><span class="dot wn"></span><div class="grow"><b>7 market submissions</b><div class="dim" style="font-size:12px">5 presets · 2 reports</div></div><button class="btn pri sm">Review</button></div>
        </div></div>
      </div>
    `),
  }),

  AdminServerDetail: () => ({
    group: 'Admin',
    width: 1240,
    height: 620,
    summary: 'Admin › a server: header, power controls, Calagopus & H0rizon tabs on one page, and danger zone.',
    main: wrap(`
      <div class="row wrap">
        ${grass(46, 12)}
        <div class="grow">
          <div class="row sm"><h1 class="serif" style="margin:0;font-size:28px">Halevi · Survival</h1><span class="chip ok"><span class="dot ok pulse"></span> Running</span><span class="chip solid mc">${logo('paper', 'logo')} Paper 1.21.4</span></div>
          <span class="mc dim" style="font-size:12px">a4ed0a21 · eu-central-1 · play.ofekassiag.com:25565</span>
        </div>
        <div class="row sm"><button class="btn sm">${ic('restart', 14)} Restart</button><button class="btn bad sm">${ic('ban', 14)} Suspend</button><button class="btn pri sm">${ic('term', 14)} Open panel</button></div>
      </div>
      <div class="utabs">
        <button class="on">Overview</button><button>Network</button><button>Backups</button><button>Content</button><button>Databases</button><button>Egg</button><button>Activity</button>
      </div>
      <div class="two">
        <div class="box"><div class="hd"><h3>Limits &amp; ownership</h3><button class="btn sm" style="margin-left:auto">Change owner</button></div><div class="kv">
          <div><span>Owner</span><span class="row sm">${head('Ofek', 20)}<b>ofekassiag</b></span></div>
          <div><span>Memory / CPU</span><span class="mc">12 GiB · 400% CPU</span></div>
          <div><span>Disk / Backup quota</span><span class="mc">50 GiB NVMe · 20 GiB S3</span></div>
          <div><span>Multi-instance</span><span class="chip ok">Enabled (.h0/active)</span></div>
        </div></div>
        <div class="box pad col">
          <div class="cap" style="color:var(--bad)">Danger zone</div>
          <div class="alert no">${ic('warn', 17)}<div class="grow"><b>Reinstall or delete server</b><p>Multi-instance reinstalls always keep <code>truncate_directory: false</code>.</p></div></div>
          <div class="row sm"><button class="btn sm">Reinstall</button><button class="btn bad sm">Delete server</button></div>
        </div>
      </div>
    `),
  }),

  AdminUsers: () => ({
    group: 'Admin',
    width: 1200,
    height: 540,
    summary: 'Admin › Users: sentence summary, search/role/2FA toolbar, and dense user table.',
    main: wrap(`
      <div class="col sm">
        <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Users</h1><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} New user</button></div>
        <p class="sent"><button class="sent-btn">248 users</button> · <button class="sent-btn ok">189 with 2FA</button> · <button class="sent-btn">4 admins</button> · <button class="sent-btn wn">2 suspended</button>.</p>
      </div>
      <div class="row wrap sm">
        <div class="inp sm grow" style="max-width:340px">${ic('search', 14)}<span class="ph">Search username, email, or UUID…</span></div>
        <button class="btn sm">${ic('filter', 14)} Role</button><button class="btn sm">2FA status</button>
      </div>
      <div class="tbl"><table>
        <thead><tr><th>User</th><th>Role</th><th>2FA</th><th>Servers</th><th class="r">Last active</th></tr></thead>
        <tbody>
          <tr><td><div class="row sm">${head('Ofek', 26)}<div><b>ofekassiag</b><div class="dim" style="font-size:12px">ofek@ofekassiag.com</div></div></div></td><td><span class="chip solid">${ic('shield', 12)} Root Admin</span></td><td><span class="chip ok">Enabled</span></td><td class="mc">4</td><td class="r mc dim">Just now</td></tr>
          <tr><td><div class="row sm">${head('Alex', 26)}<div><b>alex</b><div class="dim" style="font-size:12px">alex@h0rizon.gg</div></div></div></td><td><span class="chip in">Moderator</span></td><td><span class="chip ok">Enabled</span></td><td class="mc">2</td><td class="r mc dim">12m ago</td></tr>
          <tr><td><div class="row sm">${head('Mia', 26)}<div><b>mia</b><div class="dim" style="font-size:12px">mia@example.com</div></div></div></td><td><span class="chip">Member</span></td><td><span class="chip wn">Off</span></td><td class="mc">1</td><td class="r mc dim">2d ago</td></tr>
        </tbody>
      </table></div>
    `),
  }),

  AdminRoles: () => ({
    group: 'Admin',
    width: 1120,
    height: 460,
    summary: 'Admin › Roles: role list with member counts, permission counts, and quick actions.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Roles</h1><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} New role</button></div>
      <div class="tbl"><table>
        <thead><tr><th>Role</th><th>Members</th><th>Permissions</th><th class="r">Actions</th></tr></thead>
        <tbody>
          <tr><td><b>Root Admin</b><div class="dim" style="font-size:12px">Full platform, infrastructure &amp; extension access</div></td><td class="mc">2</td><td><span class="chip solid mc">All (84)</span></td><td class="r"><button class="btn sm">Edit matrix</button></td></tr>
          <tr><td><b>Marketplace Moderator</b><div class="dim" style="font-size:12px">Review submissions, flags, and community reports</div></td><td class="mc">4</td><td><span class="chip in mc">14 perms</span></td><td class="r"><button class="btn sm">Edit matrix</button></td></tr>
          <tr><td><b>Server Creator</b><div class="dim" style="font-size:12px">Self-serve creation up to 2 servers / 12 GiB</div></td><td class="mc">184</td><td><span class="chip mc">9 perms</span></td><td class="r"><button class="btn sm">Edit matrix</button></td></tr>
        </tbody>
      </table></div>
    `),
  }),

  PermissionMatrix: () => ({
    group: 'Admin',
    width: 1140,
    height: 540,
    summary: 'Admin › Roles › a role: grouped admin & server permissions with per-group select-all checkboxes.',
    main: wrap(`
      <div class="row"><div><div class="cap">Role permissions</div><h1 class="serif" style="margin:2px 0 0;font-size:28px">Marketplace Moderator</h1></div><button class="btn pri sm" style="margin-left:auto">Save role</button></div>
      <div class="grid2">
        <div class="box"><div class="hd"><span class="cb on">${ic('check', 12)}</span><h3>Marketplace moderation</h3><span class="mc" style="margin-left:auto">4 / 4</span></div><div class="kv">
          <div><span class="row sm"><span class="cb on">${ic('check', 12)}</span><b>h0rizon.market.review</b></span><span class="dim" style="font-size:12px">Approve / reject</span></div>
          <div><span class="row sm"><span class="cb on">${ic('check', 12)}</span><b>h0rizon.market.flags</b></span><span class="dim" style="font-size:12px">Flag malicious jars</span></div>
          <div><span class="row sm"><span class="cb on">${ic('check', 12)}</span><b>h0rizon.market.sources</b></span><span class="dim" style="font-size:12px">Toggle catalogs</span></div>
        </div></div>
        <div class="box"><div class="hd"><span class="cb ind"><span style="width:8px;height:2px;background:var(--bg)"></span></span><h3>Servers (read-only)</h3><span class="mc" style="margin-left:auto">1 / 3</span></div><div class="kv">
          <div><span class="row sm"><span class="cb on">${ic('check', 12)}</span><b>servers.read</b></span><span class="dim" style="font-size:12px">Inspect fleet</span></div>
          <div><span class="row sm"><span class="cb"></span><b>servers.suspend</b></span><span class="dim" style="font-size:12px">Freeze server</span></div>
          <div><span class="row sm"><span class="cb"></span><b>servers.delete</b></span><span class="dim" style="font-size:12px">Permanent delete</span></div>
        </div></div>
      </div>
    `),
  }),

  AdminNodes: () => ({
    group: 'Admin',
    width: 1200,
    height: 540,
    summary: 'Admin › Infrastructure › Nodes: live Wings health, latency, memory/disk mini-bars, and node configuration.',
    main: wrap(`
      <div class="col sm">
        <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Nodes</h1><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} Connect Wings</button></div>
        <p class="sent"><button class="sent-btn">3 nodes</button> · <button class="sent-btn ok">2 online</button> · <button class="sent-btn no">1 unreachable</button> · 192 GiB total pool.</p>
        <div class="segbar thin"><i style="flex:2;background:var(--ok)"></i><i style="flex:1;background:var(--bad)"></i></div>
      </div>
      <div class="tbl"><table>
        <thead><tr><th>Node</th><th>Location</th><th>Status</th><th>Memory</th><th>Disk</th><th class="r">Wings</th></tr></thead>
        <tbody>
          <tr><td><b>node1</b><div class="mc dim" style="font-size:11px">eu1.ofekassiag.com</div></td><td>Frankfurt</td><td><span class="chip ok"><span class="dot ok pulse"></span> Online · 18ms</span></td><td><span class="minibar"><span class="tr"><i style="width:70%"></i></span><span class="mc dim" style="font-size:12px">44.7/64G</span></span></td><td><span class="minibar"><span class="tr"><i style="width:47%"></i></span><span class="mc dim" style="font-size:12px">484G/1T</span></span></td><td class="r mc">1.11.3</td></tr>
          <tr><td><b>node2</b><div class="mc dim" style="font-size:11px">eu2.ofekassiag.com</div></td><td>Frankfurt</td><td><span class="chip ok"><span class="dot ok pulse"></span> Online · 19ms</span></td><td><span class="minibar"><span class="tr"><i style="width:87%;background:var(--warn)"></i></span><span class="mc dim" style="font-size:12px">55.9/64G</span></span></td><td><span class="minibar"><span class="tr"><i style="width:36%"></i></span><span class="mc dim" style="font-size:12px">372G/1T</span></span></td><td class="r mc">1.11.3</td></tr>
          <tr><td><b>node3</b><div class="mc dim" style="font-size:11px">fi1.ofekassiag.com</div></td><td>Helsinki</td><td><span class="chip no"><span class="dot no"></span> Unreachable</span></td><td class="mc dim">—</td><td class="mc dim">—</td><td class="r"><span class="chip wn mc">1.11.2</span></td></tr>
        </tbody>
      </table></div>
    `),
  }),

  AdminLocations: () => ({
    group: 'Admin',
    width: 1080,
    height: 420,
    summary: 'Admin › Infrastructure › Locations: datacenter regions with node counts and active server allocation.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Locations</h1><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} New location</button></div>
      <div class="grid3">
        ${[
          ['eu-central-1', 'Frankfurt, DE', '2 nodes online', '5 servers', '18 ms', 'ok'],
          ['eu-west-2', 'Amsterdam, NL', '1 node online', '2 servers', '14 ms', 'ok'],
          ['eu-north-1', 'Helsinki, FI', '1 node offline', '1 server', '—', 'no'],
        ]
          .map(
            ([code, city, nodes, srvs, lat, tone]) => `
          <div class="box pad col sm">
            <div class="row sm"><span class="chip solid mc">${code}</span><span class="chip ${tone} mc" style="margin-left:auto">${lat}</span></div>
            <b style="font-size:16px;margin-top:4px">${city}</b>
            <span class="dim" style="font-size:12.5px">${nodes} · ${srvs}</span>
          </div>`,
          )
          .join('')}
      </div>
    `),
  }),

  AdminResources: () => ({
    group: 'Admin',
    width: 1160,
    height: 480,
    summary: 'Admin › Infrastructure: shared mounts, database hosts, passthrough devices, and brand assets.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Infrastructure resources</h1><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} Add mount</button></div>
      <div class="utabs"><button class="on">Mounts</button><button>Database hosts</button><button>Devices</button><button>Assets</button></div>
      <div class="tbl"><table>
        <thead><tr><th>Mount</th><th>Source path</th><th>Target path</th><th>Mode</th><th class="r">Servers</th></tr></thead>
        <tbody>
          <tr><td><b>Shared Resource Packs</b></td><td class="mc">/srv/h0/packs</td><td class="mc">/packs</td><td><span class="chip ok">Read-only</span></td><td class="r mc">4</td></tr>
          <tr><td><b>World Schematics</b></td><td class="mc">/srv/h0/schem</td><td class="mc">/plugins/WorldEdit/schematics</td><td><span class="chip in">Read/Write</span></td><td class="r mc">2</td></tr>
        </tbody>
      </table></div>
    `),
  }),

  AdminEggs: () => ({
    group: 'Admin',
    width: 1180,
    height: 520,
    summary: 'Admin › Software: nests & eggs with loader logos, bulk actions, repositories, and egg configs.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Nests &amp; eggs</h1><div class="row sm" style="margin-left:auto"><button class="btn sm">${ic('upload', 14)} Import JSON</button><button class="btn pri sm">${ic('plus', 14)} New egg</button></div></div>
      <div class="utabs"><button class="on">Eggs <span class="mc dim" style="font-size:11px">4</span></button><button>Repositories</button><button>Configurations</button></div>
      <div class="tbl"><table>
        <thead><tr><th>Egg</th><th>Nest</th><th>Docker image</th><th class="r">Servers</th></tr></thead>
        <tbody>
          <tr><td><div class="row sm">${logo('paper', 'logo')}<b>H0rizon Universal Minecraft</b></div></td><td>Minecraft</td><td class="mc dim">ghcr.io/pterodactyl/yolks:java_21</td><td class="r mc">4</td></tr>
          <tr><td><div class="row sm">${logo('fabric', 'logo')}<b>Fabric Modded</b></div></td><td>Minecraft</td><td class="mc dim">ghcr.io/pterodactyl/yolks:java_21</td><td class="r mc">1</td></tr>
          <tr><td><div class="row sm">${logo('velocity', 'logo')}<b>Velocity Proxy</b></div></td><td>Proxies</td><td class="mc dim">ghcr.io/pterodactyl/yolks:java_21</td><td class="r mc">1</td></tr>
        </tbody>
      </table></div>
    `),
  }),

  AdminBackups: () => ({
    group: 'Admin',
    width: 1140,
    height: 480,
    summary: 'Admin › Backups: S3 & local storage targets with quota bars and automated retention policies.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Backup storage</h1><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} Add target</button></div>
      <div class="utabs"><button class="on">Storage targets</button><button>Retention policies</button></div>
      <div class="grid2">
        <div class="box pad col">
          <div class="row sm"><b>S3 · eu-central-1</b><span class="chip ok mc" style="margin-left:auto">Default</span></div>
          <span class="mc dim" style="font-size:12px">s3://h0rizon-backups-eu · Backblaze B2</span>
          <div class="bar in"><i style="width:42%"></i></div>
          <div class="row"><span class="mc dim" style="font-size:11.5px">420 GiB / 1 TiB</span><span class="mc dim" style="margin-left:auto;font-size:11.5px">412 snapshots</span></div>
        </div>
        <div class="box pad col">
          <div class="row sm"><b>Local Wings NVMe</b><span class="chip mc" style="margin-left:auto">Fallback</span></div>
          <span class="mc dim" style="font-size:12px">/var/lib/wings/backups · node1, node2</span>
          <div class="bar"><i style="width:18%"></i></div>
          <div class="row"><span class="mc dim" style="font-size:11.5px">90 GiB / 500 GiB</span><span class="mc dim" style="margin-left:auto;font-size:11.5px">38 snapshots</span></div>
        </div>
      </div>
    `),
  }),

  AdminAnnouncements: () => ({
    group: 'Admin',
    width: 1120,
    height: 460,
    summary: 'Admin › Announcements: global panel banners with tone, schedule, and live preview.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Announcements</h1><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} New announcement</button></div>
      <div class="col">
        <div class="alert wn">${ic('warn', 18)}<div class="grow"><b>Planned maintenance on eu-central-1</b><p>Sunday 03:00 UTC · 10 min reboot window. Shown on Home &amp; Login.</p></div><span class="chip ok">Live</span><button class="btn sm">Edit</button></div>
        <div class="alert in">${ic('info', 18)}<div class="grow"><b>Minecraft 1.21.4 Paper &amp; Purpur builds available</b><p>Switch versions directly from Software settings with automatic pre-upgrade backup.</p></div><span class="chip">Scheduled</span><button class="btn sm">Edit</button></div>
      </div>
    `),
  }),

  AdminSignInProviders: () => ({
    group: 'Admin',
    width: 1120,
    height: 460,
    summary: 'Admin › Sign-in providers: OAuth / OIDC connections (Discord, GitHub) with role mapping switches.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Sign-in providers</h1><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} Add provider</button></div>
      <div class="box"><div class="kv">
        <div><div class="col sm" style="gap:2px"><div class="row sm"><b>Discord OAuth2</b><span class="chip ok">Active</span></div><span class="dim" style="font-size:12px">Auto-links guild roles → H0rizon roles · 142 linked accounts</span></div><span class="sw on"></span></div>
        <div><div class="col sm" style="gap:2px"><div class="row sm"><b>GitHub</b><span class="chip ok">Active</span></div><span class="dim" style="font-size:12px">Creator verification &amp; SSH key sync · 38 linked accounts</span></div><span class="sw on"></span></div>
        <div><div class="col sm" style="gap:2px"><div class="row sm"><b>Google OIDC</b><span class="chip">Disabled</span></div><span class="dim" style="font-size:12px">Client ID not configured</span></div><span class="sw"></span></div>
      </div></div>
    `),
  }),

  AdminSelfServe: () => ({
    group: 'Admin',
    width: 1120,
    height: 480,
    summary: 'Admin › Self-serve: per-user server creation quotas, resource caps, and allowed software loaders.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Self-serve limits</h1><span class="chip ok" style="margin-left:auto">Enabled for Members</span></div>
      <div class="grid3">
        <div class="tile"><span class="cap">Max servers / user</span><div class="val">2</div></div>
        <div class="tile"><span class="cap">Max RAM / server</span><div class="val">8 <small>GiB</small></div></div>
        <div class="tile"><span class="cap">Max disk / server</span><div class="val">30 <small>GiB</small></div></div>
      </div>
      <div class="box pad col sm">
        <div class="cap">Allowed loaders</div>
        <div class="kinds">
          <button class="kind on">${logo('paper', 'logo')} Paper</button>
          <button class="kind on">${logo('purpur', 'logo')} Purpur</button>
          <button class="kind on">${logo('fabric', 'logo')} Fabric</button>
          <button class="kind">${logo('velocity', 'logo')} Velocity</button>
        </div>
      </div>
    `),
  }),

  AdminSettings: () => ({
    group: 'Admin',
    width: 1160,
    height: 540,
    summary: 'Admin › Settings: tabbed platform configuration (General, Branding, Servers, Email, Rate limits) with save bar.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Platform settings</h1><span class="chip wn" style="margin-left:auto">Unsaved changes</span></div>
      <div class="utabs"><button class="on">General</button><button>Branding</button><button>Servers</button><button>Email</button><button>Rate limits</button><button>Storage</button></div>
      <div class="box pad grid2">
        <div class="fld"><label>Panel name</label><div class="inp focus"><span>H0rizon Panel</span></div></div>
        <div class="fld"><label>Public URL</label><div class="inp"><span class="mc">https://panel.ofekassiag.com</span></div></div>
        <div class="fld"><label>Default backup quota</label><div class="inp"><span class="mc">20</span><span class="end mc">GiB</span></div></div>
        <div class="fld"><label>Require 2FA for admins</label><div class="row" style="height:38px"><span class="sw on"></span><span class="dim" style="font-size:13px">Enforced on all admin routes</span></div></div>
      </div>
      <div class="selbar"><span>2 fields modified</span><button class="btn ghost sm">Discard</button><button class="btn pri sm">Save settings</button></div>
    `),
  }),

  AdminDialogs: () => ({
    group: 'Admin',
    width: 900,
    height: 500,
    summary: 'Admin create/edit dialogs (New user, Add database host, Connect Wings) in the Create Server Fraunces frame.',
    main: wrap(
      dlg({
        kick: 'Admin › Users',
        q: 'Create a new user',
        hint: 'An invite link will be emailed if you leave the password blank.',
        body: `
          <div class="fld"><label>Username</label><div class="inp focus"><span>noa_builds</span></div></div>
          <div class="fld"><label>Email</label><div class="inp"><span>noa@example.com</span></div></div>
          <div class="fld"><label>Role</label><div class="inp"><span>Member (Self-serve)</span><span class="end">${ic('chev', 14)}</span></div></div>`,
        next: 'Create user',
      }),
      'stage',
    ),
    states: [
      [
        'Connect Wings',
        wrap(
          dlg({
            size: 'md',
            kick: 'Admin › Infrastructure',
            q: 'Enroll Wings on node4',
            hint: 'Run this one-time enrollment command on your Linux host as root.',
            body: `<div class="code"><pre>sudo wings configure --panel-url https://panel.ofekassiag.com --token •••••••••••• --node 4</pre></div>`,
            next: 'Copy command',
          }),
          'stage',
        ),
      ],
    ],
  }),

  AdminSystem: () => ({
    group: 'Admin',
    width: 1140,
    height: 480,
    summary: 'Admin › System: Calagopus version, compiled H0rizon extension status, migrations, and database agents.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">System &amp; extensions</h1><span class="chip ok lg" style="margin-left:auto">${ic('check', 13)} Up to date</span></div>
      <div class="grid3">
        <div class="tile"><span class="cap">Calagopus Core</span><div class="val">1.2.9</div><span class="dim" style="font-size:12px">617 OpenAPI paths</span></div>
        <div class="tile"><span class="cap">H0rizon Extension</span><div class="val">v1.2</div><span class="dim" style="font-size:12px">50 h0_* tables migrated</span></div>
        <div class="tile"><span class="cap">Database Agents</span><div class="val">2 <small>healthy</small></div><span class="dim" style="font-size:12px">MariaDB 11.4 · Postgres 16</span></div>
      </div>
      <div class="box"><div class="kv">
        <div><span>Extension ID</span><span class="mc">com.ofekassiag.h0rizon</span></div>
        <div><span>Active Docker image</span><span class="mc">h0rizon/panel:8b6b38f7dd73</span></div>
      </div></div>
    `),
  }),

  AdminModeration: () => ({
    group: 'Marketplace',
    width: 1240,
    height: 600,
    summary: 'Admin › Marketplace › Moderation: status hero, 5 KPI tiles, FleetTable queue with J/K/A review, Flags & Sources.',
    main: wrap(`
      <div class="row">
        <div><div class="cap">Admin › Marketplace</div><h1 class="serif" style="margin:2px 0 0;font-size:30px">Moderation &amp; safety</h1></div>
        <span class="chip wn lg" style="margin-left:auto">7 items awaiting review</span>
      </div>
      <div class="utabs"><button class="on">Submissions <span class="mc dim" style="font-size:11px">5</span></button><button>Reports <span class="mc dim" style="font-size:11px">2</span></button><button>Flags</button><button>Audit log</button></div>
      <div class="grid4">
        <div class="tile"><div class="glow" style="background:var(--warn)"></div><span class="cap">Pending</span><div class="val">5</div></div>
        <div class="tile"><div class="glow" style="background:var(--bad)"></div><span class="cap">Flagged jars</span><div class="val">2</div></div>
        <div class="tile"><div class="glow" style="background:var(--ok)"></div><span class="cap">Approved (7d)</span><div class="val">18</div></div>
        <div class="tile"><div class="glow" style="background:var(--chart-1)"></div><span class="cap">Active sources</span><div class="val">6 <small>/ 6</small></div></div>
      </div>
      <div class="tbl"><table>
        <thead><tr><th>Submission</th><th>Creator</th><th>Scan</th><th>Software</th><th class="r">Actions</th></tr></thead>
        <tbody>
          <tr class="sel"><td><div class="row sm">${pxIcon('SkyBlock Seasons', 30, 8)}<div><b>SkyBlock Seasons v3.2</b><div class="dim" style="font-size:12px">Server Preset · 18 plugins</div></div></div></td><td><div class="row sm">${head('Ofek', 20)}<b>ofekassiag</b></div></td><td><span class="chip ok">${ic('check', 12)} Clean</span></td><td>${logo('purpur', 'logo')}</td><td class="r"><button class="btn pri sm">Review</button></td></tr>
          <tr><td><div class="row sm">${pxIcon('FastCraft', 30, 8)}<div><b>FastCraft 1.9.2</b><div class="dim" style="font-size:12px">Direct upload · .jar</div></div></div></td><td><div class="row sm">${head('Alex', 20)}<b>unknown_dev</b></div></td><td><span class="chip no">${ic('ban', 12)} Malicious</span></td><td>${logo('paper', 'logo')}</td><td class="r"><button class="btn bad sm">Block</button></td></tr>
        </tbody>
      </table></div>
    `),
  }),

  AdminMarketCuration: () => ({
    group: 'Marketplace',
    width: 1180,
    height: 540,
    summary: 'Admin › Marketplace curation: enable/disable switches for all 6 catalog sources, Official Presets, and security flags.',
    main: wrap(`
      <div class="row"><h1 class="serif" style="margin:0;font-size:30px">Catalog sources &amp; curation</h1><span class="chip ok mc" style="margin-left:auto">6 / 6 enabled</span></div>
      <div class="utabs"><button class="on">Sources</button><button>Official presets</button><button>Security flags</button></div>
      <div class="grid3">
        ${[
          ['Modrinth', 'modrinth', 'Plugins, Mods, Worlds, Packs', true],
          ['Hangar', 'hangar', 'PaperMC official plugin registry', true],
          ['CurseForge', 'curseforge', 'Mods, Modpacks & Worlds', true],
          ['SpigotMC', 'spigot', 'Spigot & BungeeCord resources', true],
          ['FTB', 'forge', 'Feed The Beast curated modpacks', true],
          ['ATLauncher', 'fabric', 'Community modpacks & instances', false],
        ]
          .map(
            ([name, ico, desc, on]) => `
          <div class="box pad col sm">
            <div class="row sm">${logo(ico, 'logo')}<b>${name}</b><span class="sw ${on ? 'on' : ''}" style="margin-left:auto"></span></div>
            <span class="dim" style="font-size:12px">${desc}</span>
          </div>`,
          )
          .join('')}
      </div>
    `),
  }),
};
