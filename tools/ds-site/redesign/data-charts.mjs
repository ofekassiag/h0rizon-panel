// All 7 Data components + 8 Charts components (15 total) in the unified H0rizon look.
import { grass, head, ic, logo, mosaic, pxIcon, spark, usage } from '../server/parts.mjs';

const wrap = (body, cls = '') => `<div class="ui ${cls}">${body}</div>`;

export const DATA_CHARTS = {
  // ── Data (7) ─────────────────────────────────────────────────────────────────
  AreaChart: () => ({
    group: 'Data',
    width: 1040,
    height: 360,
    summary: 'Filled area chart for memory, CPU, or player history with gridlines and time range switcher.',
    main: wrap(`
      <div class="box">
        <div class="hd">
          <h3>Memory usage · Halevi</h3>
          <span class="mc">6.8 / 12 GiB avg</span>
          <div class="seg" style="margin-left:auto"><button>1h</button><button class="on">24h</button><button>7d</button></div>
        </div>
        <div class="bd">
          ${spark('area-mem', 'var(--chart-1)', { w: 920, h: 160, base: 0.54, amp: 0.22 })}
          <div class="row" style="margin-top:8px"><span class="mc dim" style="font-size:11px">00:00</span><span class="mc dim" style="font-size:11px;margin-left:auto">06:00</span><span class="mc dim" style="font-size:11px;margin-left:auto">12:00</span><span class="mc dim" style="font-size:11px;margin-left:auto">18:00</span><span class="mc dim" style="font-size:11px;margin-left:auto">Now</span></div>
        </div>
      </div>
    `),
  }),

  CodeBlock: () => ({
    group: 'Data',
    width: 980,
    height: 380,
    summary: 'Dark Monocraft code surface for YAML configs, startup flags, and Wings enrollment snippets.',
    main: wrap(`
      <div class="sec"><h2>CodeBlock</h2><span>Copyable configuration and CLI snippet surface with filename header</span></div>
      <div class="code">
        <div class="row" style="padding:9px 14px;border-bottom:1px solid var(--r-bd)">
          <span class="mc" style="font-size:12px">paper-global.yml</span>
          <span class="chip mc" style="margin-left:auto">YAML</span>
          <button class="btn sm">${ic('copy', 13)} Copy</button>
        </div>
        <pre><span style="color:var(--mute)"># Velocity modern forwarding</span>
proxies:
  velocity:
    enabled: <span style="color:#8fe08f">true</span>
    online-mode: <span style="color:#8fe08f">true</span>
    secret: <span style="color:#ffd35c">"••••••••••••••"</span></pre>
      </div>
    `),
  }),

  Item: () => ({
    group: 'Data',
    width: 980,
    height: 360,
    summary: 'Dense horizontal entity row with pixel identicon/avatar, title, subtitle, and trailing controls.',
    main: wrap(`
      <div class="sec"><h2>Item</h2><span>Reusable list/card row primitive for plugins, players, backups, and schedules</span></div>
      <div class="box">
        <div class="kv">
          <div>
            ${pxIcon('EssentialsX', 36, 9)}
            <div class="col sm grow" style="gap:2px"><div class="row sm"><b>EssentialsX</b><span class="chip ok mc">2.21.0</span></div><span class="dim" style="font-size:12.5px">Core commands &amp; economy · Modrinth</span></div>
            <button class="btn sm">Update</button>
          </div>
          <div>
            ${head('Ofek', 36)}
            <div class="col sm grow" style="gap:2px"><div class="row sm"><b class="mc">Ofek_MC</b><span class="chip solid">Operator</span></div><span class="dim" style="font-size:12.5px">Connected 42m · 14 ms · Overworld</span></div>
            <button class="btn sm ghost">${ic('dots', 15)}</button>
          </div>
        </div>
      </div>
    `),
  }),

  List: () => ({
    group: 'Data',
    width: 980,
    height: 400,
    summary: 'Hairline-separated key-value and activity list used in ServerOverview, AdminServerDetail, and Home.',
    main: wrap(`
      <div class="sec"><h2>List</h2><span>Structured key-value metadata and recent activity feeds</span></div>
      <div class="grid2">
        <div class="box">
          <div class="hd"><h3>Server facts</h3><span class="mc" style="margin-left:auto">a4ed0a21</span></div>
          <div class="kv">
            <div><span>Software</span><span class="row sm">${logo('paper', 'logo')}<b>Paper 1.21.4</b></span></div>
            <div><span>Node</span><span class="mc">eu-central-1</span></div>
            <div><span>Address</span><span class="mc">play.ofekassiag.com:25565</span></div>
            <div><span>Owner</span><span class="row sm">${head('Ofek', 20)}<b>ofekassiag</b></span></div>
          </div>
        </div>
        <div class="box">
          <div class="hd"><h3>Recent activity</h3><span style="margin-left:auto">Live</span></div>
          <div class="kv">
            <div><span class="dot ok"></span><span class="grow"><b>Ofek</b> installed <b>LuckPerms 5.4</b></span><span class="mc dim">2m</span></div>
            <div><span class="dot in"></span><span class="grow">Automatic backup completed (2.1 GiB)</span><span class="mc dim">18m</span></div>
            <div><span class="dot wn"></span><span class="grow">TPS dipped to 18.4 during chunk gen</span><span class="mc dim">1h</span></div>
            <div><span class="dot"></span><span class="grow">Server restarted cleanly</span><span class="mc dim">3h</span></div>
          </div>
        </div>
      </div>
    `),
  }),

  ServerCard: () => ({
    group: 'Data',
    width: 1120,
    height: 440,
    summary: 'Home page server card with pixel icon, live status badge, 3-column meters, and quick power triggers.',
    main: wrap(`
      <div class="sec"><h2>ServerCard</h2><span>Home dashboard server cards with status dot, loader logo, resource meters, and power controls</span></div>
      <div class="grid2">
        ${[
          ['Halevi · Survival', 'ok', 'Online', 'paper', 'Paper 1.21.4', '14 / 40', '57%', '6.8 GiB', '32%', '18 ms'],
          ['Cobblemon SMP', 'wn', 'Starting', 'fabric', 'Fabric 1.21.1', '0 / 20', '24%', '2.9 GiB', '78%', '—'],
        ]
          .map(
            ([name, tone, st, jar, soft, pl, memPct, memVal, cpuPct, ping]) => `
          <div class="box pad col">
            <div class="row">
              ${grass(42, 11)}
              <div class="col sm grow" style="gap:3px">
                <div class="row sm"><b style="font-size:15px">${name}</b><span class="chip ${tone}" style="margin-left:auto"><span class="dot ${tone}"></span> ${st}</span></div>
                <div class="row sm dim" style="font-size:12px">${logo(jar, 'logo')}<span class="mc">${soft}</span><span>·</span><span class="mc">${pl} players</span><span>·</span><span class="mc">${ping}</span></div>
              </div>
            </div>
            <div class="grid3" style="gap:10px">
              <div class="col sm" style="gap:4px"><span class="dim" style="font-size:11.5px">Memory · <b class="mc" style="color:var(--text)">${memVal}</b></span><div class="bar in"><i style="width:${memPct}"></i></div></div>
              <div class="col sm" style="gap:4px"><span class="dim" style="font-size:11.5px">CPU · <b class="mc" style="color:var(--text)">${cpuPct}</b></span><div class="bar wn"><i style="width:${cpuPct}"></i></div></div>
              <div class="col sm" style="gap:4px"><span class="dim" style="font-size:11.5px">Players · <b class="mc" style="color:var(--text)">${pl}</b></span><div class="bar ok"><i style="width:${tone === 'ok' ? '35%' : '0%'}"></i></div></div>
            </div>
            <div class="row sm">
              <button class="btn sm grow">${ic('term', 14)} Console</button>
              <button class="btn sm">${ic('folder', 14)} Files</button>
              <button class="btn ico sm">${ic('restart', 14)}</button>
            </div>
          </div>`,
          )
          .join('')}
      </div>
    `),
  }),

  StatCard: () => ({
    group: 'Data',
    width: 1080,
    height: 300,
    summary: 'Ambient-glow KPI card with Monocraft metric, delta chip, and mini sparkline.',
    main: wrap(`
      <div class="sec"><h2>StatCard</h2><span>Single-metric KPI cards used across Home, AdminOverview, and Moderation</span></div>
      <div class="grid4">
        <div class="tile"><div class="glow" style="background:var(--ok)"></div><div class="row sm"><span class="dim" style="font-size:12.5px">Online players</span><span class="chip ok mc" style="margin-left:auto">+6</span></div><div class="val">28 <small>/ 100</small></div>${spark('st-pl', 'var(--ok)', { w: 200, h: 32 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-1)"></div><div class="row sm"><span class="dim" style="font-size:12.5px">Memory pool</span><span class="chip in mc" style="margin-left:auto">58%</span></div><div class="val">18.6 <small>GiB</small></div>${spark('st-mem', 'var(--chart-1)', { w: 200, h: 32 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-2)"></div><div class="row sm"><span class="dim" style="font-size:12.5px">Cluster CPU</span><span class="chip wn mc" style="margin-left:auto">Peak</span></div><div class="val">41%</div>${spark('st-cpu', 'var(--chart-2)', { w: 200, h: 32 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-4)"></div><div class="row sm"><span class="dim" style="font-size:12.5px">Backups</span><span class="chip vio mc" style="margin-left:auto">Today</span></div><div class="val">14 <small>ok</small></div>${spark('st-bk', 'var(--chart-4)', { w: 200, h: 32 })}</div>
      </div>
    `),
  }),

  Table: () => ({
    group: 'Data',
    width: 1120,
    height: 440,
    summary: 'Dense console-grade data table modeled after MarketBrowse and AdminServerList FleetTable.',
    main: wrap(`
      <div class="sec"><h2>Table</h2><span>Selection checkboxes, software icons, Monocraft tabular metrics, and right-aligned actions</span></div>
      <div class="tbl">
        <table>
          <thead><tr><th style="width:36px"><span class="cb ind"><span style="width:8px;height:2px;background:var(--bg)"></span></span></th><th>Plugin</th><th>Runs on</th><th>Verdict</th><th class="r">Downloads</th><th class="r">Actions</th></tr></thead>
          <tbody>
            <tr class="sel"><td><span class="cb on">${ic('check', 12)}</span></td><td><div class="row">${pxIcon('EssentialsX', 30, 8)}<div><b>EssentialsX</b><div class="dim" style="font-size:12px">Core commands &amp; spawn · 2.21.0</div></div></div></td><td><div class="row sm">${logo('paper', 'logo')}${logo('purpur', 'logo')}${logo('spigot', 'logo')}</div></td><td><span class="chip ok">${ic('check', 12)} Compatible</span></td><td class="r mc num">18.4M</td><td class="r"><button class="btn pri sm">Install</button></td></tr>
            <tr><td><span class="cb"></span></td><td><div class="row">${pxIcon('LuckPerms', 30, 8)}<div><b>LuckPerms</b><div class="dim" style="font-size:12px">Permissions manager · 5.4.145</div></div></div></td><td><div class="row sm">${logo('paper', 'logo')}${logo('fabric', 'logo')}${logo('velocity', 'logo')}</div></td><td><span class="chip ok">${ic('check', 12)} Compatible</span></td><td class="r mc num">24.1M</td><td class="r"><button class="btn sm">Install</button></td></tr>
            <tr><td><span class="cb"></span></td><td><div class="row">${pxIcon('Vault', 30, 8)}<div><b>EconomyBridge</b><div class="dim" style="font-size:12px">Cross-server balances · 1.4.2</div></div></div></td><td><div class="row sm">${logo('paper', 'logo')}</div></td><td><span class="chip wn">${ic('warn', 12)} Needs Vault</span></td><td class="r mc num">412K</td><td class="r"><button class="btn sm">Details</button></td></tr>
          </tbody>
        </table>
        <div class="foot"><span>1 selected</span><span style="margin-left:auto" class="mc">3 of 1,240</span></div>
      </div>
    `),
    states: [
      [
        'Bulk selection bar',
        wrap(`
          <div class="tbl"><table>
            <thead><tr><th style="width:36px"><span class="cb on">${ic('check', 12)}</span></th><th>Plugin</th><th>Verdict</th><th class="r">Downloads</th></tr></thead>
            <tbody>
              <tr class="sel"><td><span class="cb on">${ic('check', 12)}</span></td><td><b>EssentialsX</b> <span class="mc dim">2.21.0</span></td><td><span class="chip ok">Compatible</span></td><td class="r mc">18.4M</td></tr>
              <tr class="sel"><td><span class="cb on">${ic('check', 12)}</span></td><td><b>LuckPerms</b> <span class="mc dim">5.4.145</span></td><td><span class="chip ok">Compatible</span></td><td class="r mc">24.1M</td></tr>
            </tbody>
          </table></div>
          <div class="selbar"><b>2 selected</b><button class="btn pri sm">${ic('download', 13)} Install both</button><button class="btn sm">Compare</button><button class="btn ghost sm">Clear</button></div>
        `),
      ],
    ],
  }),

  // ── Charts (8) ───────────────────────────────────────────────────────────────
  ActivityHeatmap: () => ({
    group: 'Charts',
    width: 980,
    height: 340,
    summary: 'Player and server activity contribution grid across 14 weeks with Monocraft legend.',
    main: wrap(`
      <div class="box pad col">
        <div class="row"><div><b>Player activity · Last 14 weeks</b><div class="dim" style="font-size:12.5px">Peak concurrency 38 players on Saturday evenings</div></div><div class="row sm" style="margin-left:auto"><span class="dim" style="font-size:11.5px">Less</span><span class="heat" style="grid-template-columns:repeat(5,12px);gap:3px"><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i></span><span class="dim" style="font-size:11.5px">More</span></div></div>
        <div class="heat">
          ${Array.from({ length: 70 }, (_, i) => {
            const v = (i * 17 + (i % 7) * 13) % 11;
            const cls = v < 2 ? '' : v < 5 ? 'l1' : v < 7 ? 'l2' : v < 9 ? 'l3' : 'l4';
            return `<i class="${cls}"></i>`;
          }).join('')}
        </div>
      </div>
    `),
  }),

  BarChart: () => ({
    group: 'Charts',
    width: 980,
    height: 360,
    summary: 'Vertical Monocraft-labeled bar chart for daily installs, backups, or player peaks.',
    main: wrap(`
      <div class="box pad col">
        <div class="row"><b>Daily peak players</b><span class="chip ok mc" style="margin-left:auto">Avg 24.6</span></div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:12px;align-items:end;height:160px;padding-top:16px">
          ${[
            ['Mon', 42, '18'],
            ['Tue', 56, '22'],
            ['Wed', 48, '19'],
            ['Thu', 68, '27'],
            ['Fri', 88, '35'],
            ['Sat', 100, '40'],
            ['Sun', 78, '31'],
          ]
            .map(
              ([d, pct, v]) => `
            <div class="col sm" style="align-items:center;height:100%;justify-content:flex-end;gap:6px">
              <span class="mc dim" style="font-size:10.5px">${v}</span>
              <div style="width:100%;max-width:44px;height:${pct}%;border-radius:7px 7px 3px 3px;background:${pct >= 88 ? 'var(--ok)' : 'var(--chart-1)'};opacity:${pct >= 88 ? 1 : 0.78}"></div>
              <span class="dim" style="font-size:12px">${d}</span>
            </div>`,
            )
            .join('')}
        </div>
      </div>
    `),
  }),

  HealthScore: () => ({
    group: 'Charts',
    width: 960,
    height: 340,
    summary: 'Composite server health score ring with TPS, GC pause, and plugin compatibility breakdown.',
    main: wrap(`
      <div class="box pad row lg">
        <svg width="112" height="112" viewBox="0 0 120 120" style="flex-shrink:0">
          <circle cx="60" cy="60" r="48" fill="none" stroke="var(--r-bd)" stroke-width="10"/>
          <circle cx="60" cy="60" r="48" fill="none" stroke="var(--ok)" stroke-width="10" stroke-linecap="round" stroke-dasharray="282 302" transform="rotate(-90 60 60)"/>
          <text x="60" y="64" text-anchor="middle" fill="var(--text)" style="font-family:Monocraft,monospace;font-size:26px">94</text>
        </svg>
        <div class="col sm grow">
          <div class="row sm"><h3 style="margin:0;font-size:17px">Server health: Excellent</h3><span class="chip ok">19.9 TPS</span></div>
          <p class="dim" style="margin:0;font-size:13px">Memory headroom is healthy, zero crash loops in 14 days, and all 14 plugins match Paper 1.21.4.</p>
          <div class="row wrap sm" style="margin-top:4px"><span class="chip ok">GC pause 12ms</span><span class="chip ok">Disk 48%</span><span class="chip wn">1 optional update</span></div>
        </div>
      </div>
    `),
  }),

  NetworkChart: () => ({
    group: 'Charts',
    width: 1020,
    height: 340,
    summary: 'Dual inbound/outbound network throughput chart with tabular Monocraft byte rates.',
    main: wrap(`
      <div class="box">
        <div class="hd">
          <h3>Network I/O</h3>
          <span class="chip in mc">↓ 4.2 MB/s</span>
          <span class="chip vio mc">↑ 11.8 MB/s</span>
        </div>
        <div class="bd col sm">
          ${spark('net-in', 'var(--chart-1)', { w: 920, h: 72, base: 0.38, amp: 0.28 })}
          ${spark('net-out', 'var(--chart-4)', { w: 920, h: 72, base: 0.62, amp: 0.25 })}
        </div>
      </div>
    `),
  }),

  RadialChart: () => ({
    group: 'Charts',
    width: 980,
    height: 340,
    summary: 'Compact donut gauges for RAM, CPU, and backup quota utilization.',
    main: wrap(`
      <div class="grid3">
        ${[
          ['Memory', '57%', '6.8 / 12 GiB', 172, 'var(--chart-1)'],
          ['CPU Load', '34%', '1.36 / 4 vCPU', 102, 'var(--chart-2)'],
          ['Backup Quota', '82%', '16.4 / 20 GiB', 246, 'var(--chart-4)'],
        ]
          .map(
            ([label, pct, sub, dash, col]) => `
          <div class="box pad col" style="align-items:center;text-align:center">
            <svg width="104" height="104" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="46" fill="none" stroke="var(--r-bd)" stroke-width="10"/>
              <circle cx="60" cy="60" r="46" fill="none" stroke="${col}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${dash} 300" transform="rotate(-90 60 60)"/>
              <text x="60" y="65" text-anchor="middle" fill="var(--text)" style="font-family:Monocraft,monospace;font-size:20px">${pct}</text>
            </svg>
            <b>${label}</b>
            <span class="mc dim" style="font-size:11.5px">${sub}</span>
          </div>`,
          )
          .join('')}
      </div>
    `),
  }),

  StatTiles: () => ({
    group: 'Charts',
    width: 1120,
    height: 300,
    summary: 'Four-up live telemetry strip from ServerOverview and Home with glow accents and sparklines.',
    main: wrap(`
      <div class="grid4">
        <div class="tile"><div class="glow" style="background:var(--chart-1)"></div><span class="cap">Memory</span><div class="val">6.8 <small>/ 12 GiB</small></div>${spark('tl-m', 'var(--chart-1)', { w: 220, h: 36 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-2)"></div><span class="cap">CPU</span><div class="val">34% <small>400%</small></div>${spark('tl-c', 'var(--chart-2)', { w: 220, h: 36 })}</div>
        <div class="tile"><div class="glow" style="background:var(--ok)"></div><span class="cap">Players</span><div class="val">14 <small>/ 40</small></div>${spark('tl-p', 'var(--ok)', { w: 220, h: 36 })}</div>
        <div class="tile"><div class="glow" style="background:var(--chart-4)"></div><span class="cap">Disk</span><div class="val">18.4 <small>GiB</small></div><div class="bar" style="margin-top:auto"><i style="width:46%;background:var(--chart-4)"></i></div></div>
      </div>
    `),
  }),

  UptimeBar: () => ({
    group: 'Charts',
    width: 980,
    height: 300,
    summary: '30-day block uptime ribbon for nodes and servers with incident highlights.',
    main: wrap(`
      <div class="box pad col">
        <div class="row">
          <div class="row sm"><span class="dot ok pulse"></span><b>eu-central-1 · Frankfurt</b><span class="chip ok mc">99.94%</span></div>
          <span class="dim" style="margin-left:auto;font-size:12px">Last 30 days</span>
        </div>
        <div class="uptime">
          ${Array.from({ length: 30 }, (_, i) => `<i class="${i === 12 ? 'wn' : i === 21 ? 'no' : ''}"></i>`).join('')}
        </div>
        <div class="row"><span class="mc dim" style="font-size:11px">30 days ago</span><span class="dim" style="font-size:12px;margin:0 auto">1 brief restart (4m) · 1 maintenance window</span><span class="mc dim" style="font-size:11px">Today</span></div>
      </div>
    `),
  }),

  UsageChart: () => ({
    group: 'Charts',
    width: 1080,
    height: 380,
    summary: 'Combined 24-hour Memory, CPU, and Players overlay chart with offline hatched gap.',
    main: wrap(`
      <div class="box">
        <div class="hd">
          <h3>24-hour resource usage</h3>
          <span class="chip in mc">Memory</span>
          <span class="chip wn mc">CPU</span>
          <span class="chip ok mc">Players (dashed)</span>
          <span class="dim" style="margin-left:auto;font-size:12px">Hatched = offline</span>
        </div>
        <div class="bd">${usage(960, 190)}</div>
      </div>
    `),
  }),
};
