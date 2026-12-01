// 8 real app components/screens that were missing from design-system/:
// AccountPage, ActivityLog, ServerDatabases, ServerNetworking, AllServers, FocusSheet, ForPicker, PublicPages.
import { grass, head, ic, logo, mosaic, pxIcon } from '../server/parts.mjs';

const wrap = (body, cls = '') => `<div class="ui ${cls}">${body}</div>`;

export const MISSING_APP = {
  AccountPage: () => ({
    group: 'Screens',
    width: 1180,
    height: 620,
    summary: 'User account hub: profile, Security & 2FA, API & SSH keys, command snippets, and account activity.',
    main: wrap(`
      <div class="row">
        ${head('Ofek', 46)}
        <div class="grow">
          <h1 class="serif" style="margin:0;font-size:28px">Account &amp; security</h1>
          <span class="dim" style="font-size:13px">ofekassiag · ofek@ofekassiag.com · Admin role</span>
        </div>
        <span class="chip ok lg">${ic('shield', 13)} 2FA active</span>
      </div>
      <div class="utabs">
        <button class="on">Profile</button>
        <button>Security &amp; 2FA</button>
        <button>API &amp; SSH keys <span class="mc dim" style="font-size:11px">3</span></button>
        <button>Snippets <span class="mc dim" style="font-size:11px">5</span></button>
        <button>Activity</button>
      </div>
      <div class="grid2">
        <div class="box pad col">
          <div class="fld"><label>Username</label><div class="inp"><span>ofekassiag</span></div></div>
          <div class="fld"><label>Email address</label><div class="inp"><span>ofek@ofekassiag.com</span><span class="end"><span class="chip ok mc">Verified</span></span></div></div>
          <div class="fld"><label>Interface language</label><div class="inp"><span>English (US)</span><span class="end">${ic('chev', 14)}</span></div></div>
          <div class="row sm"><button class="btn pri sm">Save changes</button></div>
        </div>
        <div class="box">
          <div class="hd"><h3>Active sessions</h3><button class="btn ghost sm" style="margin-left:auto">Sign out others</button></div>
          <div class="kv">
            <div><div class="col sm" style="gap:2px"><b>Chrome · Windows 11</b><span class="mc dim" style="font-size:11px">Tel Aviv · Current session</span></div><span class="chip ok">Now</span></div>
            <div><div class="col sm" style="gap:2px"><b>Safari · iPhone</b><span class="mc dim" style="font-size:11px">Tel Aviv · 2h ago</span></div><button class="btn ghost sm">Revoke</button></div>
          </div>
        </div>
      </div>
    `),
    states: [
      [
        'API & SSH keys',
        wrap(`
          <div class="row"><h2 class="serif" style="margin:0;font-size:26px">API &amp; SSH keys</h2><button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} New API key</button></div>
          <div class="utabs"><button>Profile</button><button>Security &amp; 2FA</button><button class="on">API &amp; SSH keys</button><button>Snippets</button><button>Activity</button></div>
          <div class="tbl"><table>
            <thead><tr><th>Name</th><th>Prefix</th><th>Last used</th><th class="r">Actions</th></tr></thead>
            <tbody>
              <tr><td><b>Deploy CI bot</b><div class="dim" style="font-size:12px">Read servers · Trigger backups</div></td><td class="mc">ptlc_9a8f…</td><td class="mc dim">14m ago</td><td class="r"><button class="btn bad sm">Revoke</button></td></tr>
              <tr><td><b>Workstation SSH (ed25519)</b><div class="dim" style="font-size:12px">SHA256:k8xR…2mP1</div></td><td class="mc">SSH-SFTP</td><td class="mc dim">Yesterday</td><td class="r"><button class="btn bad sm">Remove</button></td></tr>
            </tbody>
          </table></div>
        `),
      ],
    ],
  }),

  ActivityLog: () => ({
    group: 'Data',
    width: 1120,
    height: 460,
    summary: 'Filterable audit & activity log table recording power events, Marketplace installs, and file edits.',
    main: wrap(`
      <div class="row wrap">
        <div><h2 style="margin:0;font-size:20px">Activity log</h2><span class="dim" style="font-size:12.5px">All recorded user, Wings, and Marketplace actions</span></div>
        <div class="inp sm pill" style="margin-left:auto;width:260px">${ic('search', 14)}<span class="ph">Filter by actor or event…</span></div>
        <button class="btn sm">${ic('filter', 14)} Event type</button>
      </div>
      <div class="tbl"><table>
        <thead><tr><th>Actor</th><th>Event</th><th>Target</th><th>IP</th><th class="r">When</th></tr></thead>
        <tbody>
          <tr><td><div class="row sm">${head('Ofek', 22)}<b>ofekassiag</b></div></td><td><span class="chip ok mc">market.install</span></td><td>EssentialsX 2.21.0 → <b>Halevi</b></td><td class="mc dim">84.110.24.18</td><td class="r mc dim">2m ago</td></tr>
          <tr><td><div class="row sm">${head('Ofek', 22)}<b>ofekassiag</b></div></td><td><span class="chip in mc">file.write</span></td><td class="mc">paper-global.yml · 2 lines</td><td class="mc dim">84.110.24.18</td><td class="r mc dim">19m ago</td></tr>
          <tr><td><div class="row sm"><span class="chip solid mc">System</span></div></td><td><span class="chip vio mc">backup.complete</span></td><td>Daily snapshot (2.14 GiB)</td><td class="mc dim">eu-central-1</td><td class="r mc dim">4h ago</td></tr>
          <tr><td><div class="row sm">${head('Alex', 22)}<b>alex</b></div></td><td><span class="chip wn mc">power.restart</span></td><td><b>Cobblemon SMP</b></td><td class="mc dim">212.143.88.4</td><td class="r mc dim">6h ago</td></tr>
        </tbody>
      </table></div>
    `),
  }),

  ServerDatabases: () => ({
    group: 'Server',
    width: 1180,
    height: 540,
    summary: 'Server database instances (MySQL/MariaDB) with credentials copy, remote host rules, and inline SQL explorer.',
    main: wrap(`
      <div class="row">
        <div><h2 style="margin:0;font-size:22px">Databases · Halevi</h2><span class="dim" style="font-size:13px">2 of 5 databases allocated on db-eu-central-1</span></div>
        <button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} New database</button>
      </div>
      <div class="tbl"><table>
        <thead><tr><th>Database</th><th>Endpoint</th><th>Username</th><th>Connections from</th><th class="r">Actions</th></tr></thead>
        <tbody>
          <tr><td><b>s14_luckperms</b><div class="dim" style="font-size:12px">14 tables · 18.2 MiB</div></td><td class="mc">10.0.1.8:3306</td><td class="mc">u14_lp_admin</td><td class="mc dim">% (any)</td><td class="r"><div class="row sm" style="justify-content:flex-end"><button class="btn sm">Explore</button><button class="btn ico sm">${ic('copy', 13)}</button><button class="btn ico sm bad">${ic('trash', 13)}</button></div></td></tr>
          <tr><td><b>s14_economy</b><div class="dim" style="font-size:12px">6 tables · 4.6 MiB</div></td><td class="mc">10.0.1.8:3306</td><td class="mc">u14_eco_rw</td><td class="mc dim">10.0.1.0/24</td><td class="r"><div class="row sm" style="justify-content:flex-end"><button class="btn sm">Explore</button><button class="btn ico sm">${ic('copy', 13)}</button><button class="btn ico sm bad">${ic('trash', 13)}</button></div></td></tr>
        </tbody>
      </table></div>
    `),
    states: [
      [
        'SQL Explorer',
        wrap(`
          <div class="row"><button class="btn sm ghost">${ic('arrl', 14)} Databases</button><b>s14_luckperms</b><span class="chip mc">MariaDB 11.4</span><button class="btn pri sm" style="margin-left:auto">${ic('play', 13)} Run query</button></div>
          <div class="code"><pre><span style="color:#8fe08f">SELECT</span> uuid, username, primary_group <span style="color:#8fe08f">FROM</span> luckperms_players <span style="color:#8fe08f">LIMIT</span> 5;</pre></div>
          <div class="tbl"><table>
            <thead><tr><th>uuid</th><th>username</th><th>primary_group</th></tr></thead>
            <tbody>
              <tr><td class="mc dim">a4ed0a21-9b1c-4e2a</td><td class="mc">Ofek_MC</td><td><span class="chip solid">admin</span></td></tr>
              <tr><td class="mc dim">7c19f302-11a4-4f88</td><td class="mc">AlexBuild</td><td><span class="chip ok">builder</span></td></tr>
            </tbody>
          </table></div>
        `),
      ],
    ],
  }),

  ServerNetworking: () => ({
    group: 'Server',
    width: 1180,
    height: 520,
    summary: 'Server ports, primary allocation, SRV custom domain, and tunnel/proxy routing rules.',
    main: wrap(`
      <div class="row">
        <div><h2 style="margin:0;font-size:22px">Networking &amp; Tunnels · Halevi</h2><span class="dim" style="font-size:13px">3 of 5 port allocations · Custom domain verified</span></div>
        <button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} Add port</button>
      </div>
      <div class="box pad row">
        ${ic('globe', 20)}
        <div class="grow"><b>play.ofekassiag.com</b><div class="dim" style="font-size:12.5px">SRV record → <span class="mc">194.163.140.22:25565</span> · Low-latency EU route</div></div>
        <span class="chip ok">${ic('check', 12)} Active</span>
        <button class="btn sm">${ic('copy', 13)} Copy</button>
      </div>
      <div class="tbl"><table>
        <thead><tr><th>Address</th><th>Purpose / Note</th><th>Role</th><th class="r">Actions</th></tr></thead>
        <tbody>
          <tr><td class="mc"><b>194.163.140.22:25565</b></td><td>Minecraft Java game port</td><td><span class="chip ok">Primary</span></td><td class="r"><button class="btn sm">${ic('copy', 13)} Copy</button></td></tr>
          <tr><td class="mc">194.163.140.22:8100</td><td>BlueMap live 3D web map</td><td><span class="chip">Secondary</span></td><td class="r"><button class="btn sm ghost">Make primary</button></td></tr>
          <tr><td class="mc">194.163.140.22:24454</td><td>Simple Voice Chat (UDP)</td><td><span class="chip in">UDP</span></td><td class="r"><button class="btn sm bad">Remove</button></td></tr>
        </tbody>
      </table></div>
    `),
  }),

  AllServers: () => ({
    group: 'Screens',
    width: 1240,
    height: 600,
    summary: 'Consumer /servers fleet page matching /manage/servers: interactive sentence summary, thin hover segment bar, and dense table.',
    main: wrap(`
      <div class="col sm">
        <div class="row">
          <h1 class="serif" style="margin:0;font-size:30px">Servers</h1>
          <button class="btn pri sm" style="margin-left:auto">${ic('plus', 14)} New server</button>
        </div>
        <p class="sent">
          <button class="sent-btn">4 servers</button> across <button class="sent-btn">2 nodes</button>.
          <button class="sent-btn ok">2 are running</button>, <button class="sent-btn wn">1 is starting</button> and <button class="sent-btn no">1 is stopped</button>.
        </p>
        <div class="segbar thin" role="group" aria-label="Servers by state">
          <i style="flex:1;background:var(--ok)" title="Halevi — running"></i>
          <i style="flex:1;background:var(--ok)" title="Cobblemon — running"></i>
          <i style="flex:1;background:var(--warn)" title="SkyBlock — starting"></i>
          <i style="flex:1;background:var(--bad)" title="Creative — stopped"></i>
        </div>
      </div>
      <div class="row wrap sm">
        <div class="inp sm grow" style="max-width:340px">${ic('search', 14)}<span class="ph">Search name, software, or IP…</span></div>
        <button class="btn sm">${ic('filter', 14)} Filter</button>
        <button class="btn sm" style="margin-left:auto">Sort: Activity ${ic('chev', 13)}</button>
      </div>
      <div class="tbl"><table>
        <thead><tr><th>Server</th><th>Status</th><th>Software</th><th>Players</th><th>Address</th><th>Memory</th><th class="r">Actions</th></tr></thead>
        <tbody>
          <tr><td><div class="row sm">${grass(28, 7)}<div><b>Halevi · Survival</b><div class="mc dim" style="font-size:11px">a4ed0a21 · eu-central-1</div></div></div></td><td><span class="chip ok"><span class="dot ok pulse"></span> Running</span></td><td><span class="chip solid mc">${logo('paper', 'logo')} Paper</span></td><td class="mc num">14 / 40</td><td class="mc">play.ofekassiag.com</td><td><span class="minibar"><span class="tr"><i style="width:57%"></i></span><span class="mc dim" style="font-size:12px">6.8 / 12G</span></span></td><td class="r"><button class="btn sm">Open</button></td></tr>
          <tr><td><div class="row sm">${grass(28, 7)}<div><b>Cobblemon SMP</b><div class="mc dim" style="font-size:11px">7b12c90e · eu-central-1</div></div></div></td><td><span class="chip ok"><span class="dot ok pulse"></span> Running</span></td><td><span class="chip solid mc">${logo('fabric', 'logo')} Fabric</span></td><td class="mc num">8 / 20</td><td class="mc">10.0.1.4:25568</td><td><span class="minibar"><span class="tr"><i style="width:62%"></i></span><span class="mc dim" style="font-size:12px">7.4 / 12G</span></span></td><td class="r"><button class="btn sm">Open</button></td></tr>
          <tr><td><div class="row sm">${grass(28, 7)}<div><b>Creative Build</b><div class="mc dim" style="font-size:11px">6a000000 · eu-west-2</div></div></div></td><td><span class="chip"><span class="dot"></span> Offline</span></td><td><span class="chip solid mc">${logo('purpur', 'logo')} Purpur</span></td><td class="mc dim">—</td><td class="mc">10.0.2.4:25571</td><td><span class="minibar"><span class="tr"><i style="width:0%"></i></span><span class="mc dim" style="font-size:12px">— / 6G</span></span></td><td class="r"><button class="btn ok sm">Start</button></td></tr>
        </tbody>
      </table></div>
    `),
  }),

  FocusSheet: () => ({
    group: 'Overlays',
    width: 1180,
    height: 600,
    summary: 'Right-hand slide-over detail drawer used on /manage/servers and Admin › Marketplace › Moderation.',
    main: wrap(`
      <div class="drawer-stage">
        <div class="col" style="padding:22px;opacity:.48;pointer-events:none">
          <h2 class="serif" style="margin:0;font-size:26px">Servers</h2>
          <div class="segbar thin"><i style="flex:2;background:var(--ok)"></i><i style="flex:1;background:var(--warn)"></i><i style="flex:1;background:var(--bad)"></i></div>
          <div class="box pad" style="height:260px"></div>
        </div>
        <aside class="drawer" role="dialog" aria-label="Server focus sheet">
          <div class="top">
            ${grass(40, 10)}
            <div class="grow">
              <div class="row sm"><b style="font-size:16px">Halevi · Survival</b><span class="chip ok"><span class="dot ok pulse"></span> Running</span></div>
              <span class="mc dim" style="font-size:11.5px">a4ed0a21 · eu-central-1 · Paper 1.21.4</span>
            </div>
            <button class="btn ico sm ghost">${ic('x', 15)}</button>
          </div>
          <div class="bd">
            <div class="row sm">
              <button class="btn sm grow">${ic('restart', 14)} Restart</button>
              <button class="btn bad sm">${ic('stop', 14)} Stop</button>
              <button class="btn pri sm">${ic('term', 14)} Console</button>
            </div>
            <div class="grid2" style="gap:10px">
              <div class="tile" style="padding:11px 13px"><span class="cap">Memory</span><div class="val" style="font-size:20px">6.8 <small>GiB</small></div></div>
              <div class="tile" style="padding:11px 13px"><span class="cap">Players</span><div class="val" style="font-size:20px">14 <small>/ 40</small></div></div>
            </div>
            <div class="box"><div class="kv">
              <div><span>Owner</span><span class="row sm">${head('Ofek', 18)}<b>ofekassiag</b></span></div>
              <div><span>Address</span><span class="mc">play.ofekassiag.com</span></div>
              <div><span>Last backup</span><span class="mc dim">18m ago</span></div>
            </div></div>
          </div>
          <div class="ft">
            <button class="btn sm ghost">${ic('swap', 14)} Transfer</button>
            <button class="btn pri sm" style="margin-left:auto">Open full detail ${ic('arr', 13)}</button>
          </div>
        </aside>
      </div>
    `),
    states: [
      [
        'Moderation review',
        wrap(`
          <div class="drawer-stage">
            <div class="col" style="padding:22px;opacity:.45;pointer-events:none"><h2 class="serif" style="margin:0;font-size:26px">Moderation</h2><div class="box pad" style="height:280px"></div></div>
            <aside class="drawer" role="dialog" aria-label="Submission review">
              <div class="top">
                ${pxIcon('SkyBlock Seasons', 40, 10)}
                <div class="grow"><b>SkyBlock Seasons v3.2</b><div class="dim" style="font-size:12px">Submitted by ofekassiag · Preset</div></div>
                <button class="btn ico sm ghost">${ic('x', 15)}</button>
              </div>
              <div class="bd">
                <div class="alert ok">${ic('check', 16)}<div class="grow"><b>Automated scan clean</b><p>0 flagged jars · 18 Modrinth hashes verified · 0 leaked secrets.</p></div></div>
                <div class="box"><div class="kv">
                  <div><span>Software</span><span class="row sm">${logo('purpur', 'logo')}<b>Purpur 1.21.4</b></span></div>
                  <div><span>Plugins</span><span class="mc">18 locked</span></div>
                </div></div>
              </div>
              <div class="ft">
                <span class="kbd sm">J</span><span class="kbd sm">K</span><span class="kbd sm">A</span>
                <button class="btn bad sm" style="margin-left:auto">Reject</button>
                <button class="btn pri sm">Approve</button>
              </div>
            </aside>
          </div>
        `),
      ],
    ],
  }),

  ForPicker: () => ({
    group: 'Marketplace',
    width: 780,
    height: 440,
    summary: 'Marketplace top-bar & Install-on target server picker popover ("Check everything against").',
    main: wrap(`
      <div class="col sm" style="width:360px">
        <div class="inp focus" style="background:var(--card)">
          <span class="dim" style="font-size:12px">For</span>
          ${logo('paper', 'logo')}<b>Halevi · Survival</b>
          <span class="end"><span class="mc" style="font-size:11px">1.21.4</span>${ic('chev', 14)}</span>
        </div>
        <div class="pop" style="padding:8px">
          <div class="cap" style="padding:4px 10px 6px">Check everything against</div>
          <div class="mit on">${logo('paper', 'logo')}<span class="grow"><b>Halevi · Survival</b></span><span class="mc dim">Paper 1.21.4</span>${ic('check', 14)}</div>
          <div class="mit">${logo('fabric', 'logo')}<span class="grow">Cobblemon SMP</span><span class="mc dim">Fabric 1.21.1</span></div>
          <div class="mit">${logo('purpur', 'logo')}<span class="grow">Creative Build</span><span class="mc dim">Purpur 1.21.4</span></div>
          <div class="mit">${logo('velocity', 'logo')}<span class="grow">EU Proxy</span><span class="mc dim">Velocity 3.4</span></div>
          <div class="hr"></div>
          <div class="mit">${ic('upload', 14)}<span class="grow">Publish preset from Halevi…</span></div>
        </div>
      </div>
    `, 'stage'),
  }),

  PublicPages: () => ({
    group: 'Screens',
    width: 1120,
    height: 540,
    summary: 'Public cluster Status page (live node uptime & maintenance) and clean System 404 / Maintenance screens.',
    main: wrap(`
      <div class="box pad row">
        ${grass(36, 9)}
        <div class="grow"><b style="font-size:16px">H0rizon Cluster Status</b><div class="dim" style="font-size:12.5px">Live telemetry across Frankfurt &amp; Amsterdam Wings nodes</div></div>
        <span class="chip ok lg"><span class="dot ok pulse"></span> All systems operational</span>
      </div>
      <div class="col">
        ${[
          ['eu-central-1 · Frankfurt', '99.98%', '18 ms', 'ok'],
          ['eu-west-2 · Amsterdam', '99.94%', '14 ms', 'ok'],
          ['Marketplace & Modrinth Sync', '100.0%', '42 ms', 'ok'],
        ]
          .map(
            ([name, up, lat, tone]) => `
          <div class="box pad col sm">
            <div class="row"><span class="dot ${tone}"></span><b>${name}</b><span class="mc dim" style="margin-left:auto">${lat}</span><span class="chip ${tone} mc">${up}</span></div>
            <div class="uptime" style="height:20px">${Array.from({ length: 30 }, (_, i) => `<i class="${i === 19 && name.includes('Amsterdam') ? 'wn' : ''}"></i>`).join('')}</div>
          </div>`,
          )
          .join('')}
      </div>
    `),
    states: [
      [
        '404 Not Found',
        wrap(`
          <div class="empty" style="max-width:520px;width:100%;padding:48px 28px">
            <span class="chip mc">ERROR 404</span>
            <h2 class="serif" style="margin:6px 0 0;font-size:28px">This chunk hasn't generated</h2>
            <p>The page or server you requested does not exist or you don't have permission to view it.</p>
            <div class="row sm" style="margin-top:8px"><button class="btn">Go back</button><button class="btn pri">Back to Home</button></div>
          </div>
        `, 'stage'),
      ],
    ],
  }),
};
