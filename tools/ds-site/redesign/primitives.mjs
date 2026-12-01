// Actions, Basics, Status, Feedback, Admin legacy, MarketCard, and Navigation (22 components).
import { grass, head, ic, logo, mosaic, pxIcon } from '../server/parts.mjs';

const wrap = (body, cls = '') => `<div class="ui ${cls}">${body}</div>`;

export const PRIMITIVES = {
  // ── Actions ──────────────────────────────────────────────────────────────────
  Button: () => ({
    group: 'Actions',
    width: 1040,
    height: 460,
    summary: 'Primary, secondary, ghost, semantic and sized buttons in the Home & Marketplace look.',
    main: wrap(`
      <div class="sec"><h2>Button</h2><span>High-contrast primary fill, hairline secondary, semantic tones, and icon slots</span></div>
      <div class="box pad col">
        <div class="cap">Variants</div>
        <div class="row wrap">
          <button class="btn pri">${ic('plus', 15)} New server</button>
          <button class="btn">${ic('download', 15)} Install</button>
          <button class="btn ghost">${ic('gear', 15)} Settings</button>
          <button class="btn ok">${ic('play', 15)} Start</button>
          <button class="btn bad">${ic('trash', 15)} Delete</button>
          <button class="btn bad-solid">${ic('ban', 15)} Kill server</button>
          <button class="btn acc">${ic('zap', 15)} Publish preset</button>
        </div>
        <div class="hr"></div>
        <div class="cap">Sizes &amp; States</div>
        <div class="row wrap">
          <button class="btn pri sm">Small</button>
          <button class="btn pri">Default</button>
          <button class="btn pri lg">Large action ${ic('arr', 15)}</button>
          <button class="btn pill">Pill button</button>
          <button class="btn pri dis"><span class="spin sm" style="border-color:color-mix(in srgb,var(--bg) 30%,transparent);border-top-color:var(--bg)"></span> Installing…</button>
          <button class="btn dis">Disabled</button>
        </div>
      </div>
    `),
  }),

  IconButton: () => ({
    group: 'Actions',
    width: 960,
    height: 360,
    summary: 'Square icon-only controls for toolbars, table rows, console headers, and power strips.',
    main: wrap(`
      <div class="sec"><h2>IconButton</h2><span>Compact square triggers with active, semantic, and toolbar groupings</span></div>
      <div class="box pad col">
        <div class="cap">Variants &amp; sizes</div>
        <div class="row wrap">
          <button class="btn ico sm" title="Refresh">${ic('refresh', 14)}</button>
          <button class="btn ico" title="Copy">${ic('copy', 15)}</button>
          <button class="btn ico lg" title="Settings">${ic('gear', 17)}</button>
          <button class="btn ico pri" title="Add">${ic('plus', 15)}</button>
          <button class="btn ico ghost" title="More">${ic('dots', 16)}</button>
          <button class="btn ico is-on" title="Filter active">${ic('filter', 15)}</button>
          <button class="btn ico ok" title="Start">${ic('play', 15)}</button>
          <button class="btn ico bad" title="Delete">${ic('trash', 15)}</button>
          <button class="btn ico dis" title="Locked">${ic('lock', 15)}</button>
        </div>
        <div class="hr"></div>
        <div class="cap">Grouped toolbar</div>
        <div class="row">
          <div class="seg">
            <button class="on">${ic('play', 14)}</button>
            <button>${ic('restart', 14)}</button>
            <button>${ic('stop', 14)}</button>
          </div>
          <div class="seg">
            <button class="on">${ic('layers', 14)}</button>
            <button>${ic('folder', 14)}</button>
          </div>
        </div>
      </div>
    `),
  }),

  // ── Basics ───────────────────────────────────────────────────────────────────
  Cover: () => ({
    group: 'Basics',
    width: 1120,
    height: 420,
    summary: 'H0rizon Design System cover banner showcasing the unified Marketplace, Home, Admin, and Create-Server visual language.',
    main: wrap(`
      <div class="mcard">
        <div class="cv" style="height:170px">
          ${mosaic('H0rizonDesignSystem', 56, 12)}
          <span class="tag">v2 · Unified</span>
        </div>
        <div class="row" style="padding:0 26px 24px;margin-top:-44px;position:relative;z-index:1;align-items:flex-end">
          <div style="border:4px solid var(--card);border-radius:18px;overflow:hidden">${grass(76, 14)}</div>
          <div class="grow" style="padding-bottom:2px">
            <div class="cap">H0rizon Panel · Design System</div>
            <h1 class="serif" style="margin:4px 0 0;font-size:34px">116 unified components</h1>
            <p class="dim" style="margin:4px 0 0;font-size:13.5px">Dark, Light &amp; Charcoal tokens · Monocraft + Fraunces · Marketplace, Home, Admin &amp; Wizard grammar</p>
          </div>
          <div class="row sm">
            <span class="chip ok mc">Market</span>
            <span class="chip in mc">Admin</span>
            <span class="chip vio mc">Server</span>
            <span class="chip solid mc">Core</span>
          </div>
        </div>
      </div>
    `),
  }),

  Kbd: () => ({
    group: 'Basics',
    width: 960,
    height: 340,
    summary: 'Monocraft keycaps for command palette shortcuts, dialog enter hints, and table navigation.',
    main: wrap(`
      <div class="sec"><h2>Kbd</h2><span>Monocraft keycaps used across Search (Ctrl K), Create Server (↵ continue), and Review (J/K/A)</span></div>
      <div class="box pad col">
        <div class="row wrap lg">
          <div class="row sm"><span class="kbd">Ctrl</span><span class="dim">+</span><span class="kbd">K</span><span class="dim">Command palette</span></div>
          <div class="row sm"><span class="kbd">Ctrl</span><span class="dim">+</span><span class="kbd">B</span><span class="dim">Toggle sidebar</span></div>
          <div class="row sm"><span class="kbd">↵</span><span class="dim">Continue step</span></div>
          <div class="row sm"><span class="kbd">Esc</span><span class="dim">Close dialog</span></div>
          <div class="row sm"><span class="kbd sm">J</span><span class="kbd sm">K</span><span class="kbd sm">A</span><span class="dim">Moderation review</span></div>
        </div>
      </div>
    `),
  }),

  Hebrew: () => ({
    group: 'Basics',
    width: 1080,
    height: 480,
    summary: 'RTL Hebrew layout and mixed LTR technical values (addresses, versions, Monocraft chips).',
    main: wrap(`
      <div class="sec"><h2>עברית · RTL Layout</h2><span>ממשק מלא מימין לשמאל עם ערכים טכניים משמאל לימין</span></div>
      <div class="box pad col">
        <div class="row">
          ${grass(44, 12)}
          <div class="col sm grow" style="gap:2px">
            <div class="row sm"><b>שרת הלוי · Survival</b><span class="chip ok"><span class="dot ok"></span> פעיל</span><span class="chip mc" dir="ltr">Paper 1.21.4</span></div>
            <span class="dim" style="font-size:12.5px">14 / 40 שחקנים מחוברים · כתובת <span class="mc" dir="ltr">play.ofekassiag.com:25565</span></span>
          </div>
          <button class="btn sm">${ic('restart', 14)} הפעלה מחדש</button>
          <button class="btn pri sm">${ic('term', 14)} מסוף</button>
        </div>
        <div class="grid3">
          <div class="tile"><span class="cap">זיכרון RAM</span><div class="val" dir="ltr">6.4 <small>/ 12 GiB</small></div><div class="bar in"><i style="width:54%"></i></div></div>
          <div class="tile"><span class="cap">מעבד CPU</span><div class="val" dir="ltr">32%</div><div class="bar wn"><i style="width:32%"></i></div></div>
          <div class="tile"><span class="cap">גיבוי אחרון</span><div class="val">לפני 18 דק׳</div><span class="dim" style="font-size:12px">אוטומטי · 2.1 GiB</span></div>
        </div>
      </div>
    `, 'rtl'),
  }),

  // ── Status ───────────────────────────────────────────────────────────────────
  ProgressBar: () => ({
    group: 'Status',
    width: 960,
    height: 440,
    summary: 'Single-track resource bars and Admin-style proportional multi-segment fleet bars.',
    main: wrap(`
      <div class="sec"><h2>ProgressBar</h2><span>Resource meters (Home) and proportional status bars (Admin › Servers)</span></div>
      <div class="grid2">
        <div class="box pad col">
          <div class="cap">Single meters</div>
          <div class="col sm">
            <div class="row"><span class="dim">Memory</span><span class="mc num grow" style="text-align:right">6.8 / 12 GiB</span></div>
            <div class="bar in"><i style="width:57%"></i></div>
          </div>
          <div class="col sm">
            <div class="row"><span class="dim">CPU load</span><span class="mc num grow" style="text-align:right">82%</span></div>
            <div class="bar wn"><i style="width:82%"></i></div>
          </div>
          <div class="col sm">
            <div class="row"><span class="dim">Disk quota</span><span class="mc num grow" style="text-align:right">94%</span></div>
            <div class="bar no"><i style="width:94%"></i></div>
          </div>
        </div>
        <div class="box pad col">
          <div class="cap">Segmented fleet &amp; storage bars</div>
          <div class="col sm">
            <div class="row"><span style="font-weight:600">12 servers</span><span class="dim">8 online · 2 starting · 1 offline · 1 crashed</span></div>
            <div class="segbar">
              <i style="flex:8;background:var(--ok)"></i>
              <i style="flex:2;background:var(--warn)"></i>
              <i style="flex:1;background:var(--mute)"></i>
              <i style="flex:1;background:var(--bad)"></i>
            </div>
          </div>
          <div class="col sm">
            <div class="row"><span style="font-weight:600">Wizard step progress</span><span class="mc dim" style="margin-left:auto">4 of 7</span></div>
            <div class="row sm">
              <i style="flex:1;height:4px;border-radius:2px;background:var(--text)"></i>
              <i style="flex:1;height:4px;border-radius:2px;background:var(--text)"></i>
              <i style="flex:1;height:4px;border-radius:2px;background:var(--text)"></i>
              <i style="flex:1;height:4px;border-radius:2px;background:color-mix(in srgb,var(--text) 55%,transparent)"></i>
              <i style="flex:1;height:4px;border-radius:2px;background:var(--r-bd2)"></i>
              <i style="flex:1;height:4px;border-radius:2px;background:var(--r-bd2)"></i>
              <i style="flex:1;height:4px;border-radius:2px;background:var(--r-bd2)"></i>
            </div>
          </div>
        </div>
      </div>
    `),
  }),

  StatusChip: () => ({
    group: 'Status',
    width: 980,
    height: 360,
    summary: 'Compact status, compatibility verdict, and software badges used across Home, Browse, and Admin.',
    main: wrap(`
      <div class="sec"><h2>StatusChip</h2><span>Live server states, Marketplace verdicts, and Monocraft metadata chips</span></div>
      <div class="box pad col">
        <div class="cap">Server &amp; node states</div>
        <div class="row wrap">
          <span class="chip ok"><span class="dot ok pulse"></span> Online</span>
          <span class="chip wn"><span class="dot wn"></span> Starting</span>
          <span class="chip no"><span class="dot no"></span> Crashed</span>
          <span class="chip"><span class="dot"></span> Offline</span>
          <span class="chip in"><span class="dot in"></span> Installing</span>
          <span class="chip vio"><span class="dot" style="background:var(--chart-4)"></span> Transferring</span>
        </div>
        <div class="hr"></div>
        <div class="cap">Marketplace verdicts &amp; tags</div>
        <div class="row wrap">
          <span class="chip ok">${ic('check', 12)} Compatible · 1.21.4</span>
          <span class="chip wn">${ic('warn', 12)} Needs dependency</span>
          <span class="chip no">${ic('ban', 12)} Blocked · security flag</span>
          <span class="chip mc">${logo('paper', 'logo')} Paper</span>
          <span class="chip mc">${logo('fabric', 'logo')} Fabric</span>
          <span class="chip solid">Official</span>
        </div>
      </div>
    `),
  }),

  Toast: () => ({
    group: 'Status',
    width: 980,
    height: 440,
    summary: 'Elevated floating notifications for server actions, installs, and undoable operations.',
    main: wrap(`
      <div class="sec"><h2>Toast</h2><span>Floating surface toasts with semantic icon, subtext, and optional action button</span></div>
      <div class="grid2">
        <div class="toast"><span style="color:var(--ok)">${ic('check', 18)}</span><div class="grow"><b>EssentialsX 2.21.0 installed</b><small>Added to Halevi · restart to load</small></div><button class="btn sm">Restart</button></div>
        <div class="toast"><span style="color:var(--r-blue)">${ic('info', 18)}</span><div class="grow"><b>Backup queued</b><small>Daily snapshot started on eu-central-1</small></div><button class="btn ghost sm">View</button></div>
        <div class="toast"><span style="color:var(--warn)">${ic('warn', 18)}</span><div class="grow"><b>Plugin needs Vault</b><small>Installed EconomyX — missing 1 dependency</small></div><button class="btn sm">Install</button></div>
        <div class="toast"><span style="color:var(--bad)">${ic('ban', 18)}</span><div class="grow"><b>Transfer failed</b><small>Target node eu-west-2 unreachable</small></div><button class="btn sm">Retry</button></div>
      </div>
    `),
  }),

  // ── Feedback ─────────────────────────────────────────────────────────────────
  Alert: () => ({
    group: 'Feedback',
    width: 980,
    height: 480,
    summary: 'Inline callout banners for EULA notices, maintenance warnings, security flags, and confirmations.',
    main: wrap(`
      <div class="sec"><h2>Alert</h2><span>Tinted 1px hairline callouts with structured title, detail copy, and inline action</span></div>
      <div class="col">
        <div class="alert in">${ic('info', 18)}<div class="grow"><b>Planned maintenance on eu-central-1</b><p>Kernel security reboot scheduled for Sunday 03:00 UTC. Active servers will save and restart automatically.</p></div><button class="btn sm">Details</button></div>
        <div class="alert ok">${ic('check', 18)}<div class="grow"><b>All 14 plugins are compatible with Paper 1.21.4</b><p>Checked 2 minutes ago against Modrinth and Hangar release metadata.</p></div></div>
        <div class="alert wn">${ic('warn', 18)}<div class="grow"><b>Minecraft EULA not accepted yet</b><p>This server cannot boot until you accept Mojang's End User License Agreement.</p></div><button class="btn pri sm">Accept EULA</button></div>
        <div class="alert no">${ic('ban', 18)}<div class="grow"><b>Flagged build blocked</b><p>FastCraft 1.9.2 has an active security advisory and cannot be installed on managed servers.</p></div></div>
      </div>
    `),
  }),

  EmptyState: () => ({
    group: 'Feedback',
    width: 980,
    height: 420,
    summary: 'Dashed-border zero-data panels with icon badge, concise guidance, and primary CTA.',
    main: wrap(`
      <div class="sec"><h2>EmptyState</h2><span>Clean dashed zero-states for filtered tables, empty collections, and fresh servers</span></div>
      <div class="grid2">
        <div class="empty">
          <div class="ico-ring">${ic('plug', 20)}</div>
          <h3>No plugins match "economy"</h3>
          <p>Try clearing the Paper 1.21.4 filter or searching across Modrinth and Hangar.</p>
          <div class="row sm" style="margin-top:6px"><button class="btn sm">Clear filters</button><button class="btn pri sm">Browse all plugins</button></div>
        </div>
        <div class="empty">
          <div class="ico-ring">${ic('archive', 20)}</div>
          <h3>No backups yet</h3>
          <p>Create your first snapshot before installing mods or upgrading Minecraft versions.</p>
          <button class="btn pri sm" style="margin-top:6px">${ic('plus', 14)} Create backup</button>
        </div>
      </div>
    `),
  }),

  Marker: () => ({
    group: 'Feedback',
    width: 900,
    height: 300,
    summary: 'Inline attention dots, notification counters, and step badges.',
    main: wrap(`
      <div class="sec"><h2>Marker</h2><span>Unobtrusive unread dots, Monocraft count pills, and pulse indicators</span></div>
      <div class="box pad row wrap lg">
        <div class="row sm"><span class="dot ok pulse"></span><span>Live stream connected</span></div>
        <div class="row sm"><span class="dot wn"></span><span>2 updates pending</span></div>
        <div class="row sm"><span class="dot no"></span><span>1 crash log</span></div>
        <button class="btn sm" style="position:relative">${ic('bell', 14)} Alerts <span class="chip no mc" style="height:18px;padding:0 5px">3</span></button>
        <button class="btn sm">Moderation <span class="chip solid mc" style="height:18px;padding:0 5px">12</span></button>
      </div>
    `),
  }),

  Skeleton: () => ({
    group: 'Feedback',
    width: 980,
    height: 380,
    summary: 'Low-contrast shimmer placeholders matching ServerCard, KPI tile, and table row geometry.',
    main: wrap(`
      <div class="sec"><h2>Skeleton</h2><span>Exact-geometry loading placeholders for cards and dense tables</span></div>
      <div class="grid2">
        <div class="box pad col">
          <div class="row"><div class="skel" style="width:42px;height:42px;border-radius:10px"></div><div class="col sm grow"><div class="skel" style="height:14px;width:55%"></div><div class="skel" style="height:11px;width:35%"></div></div></div>
          <div class="skel" style="height:36px;width:100%"></div>
          <div class="row"><div class="skel" style="height:24px;width:72px"></div><div class="skel" style="height:24px;width:88px"></div></div>
        </div>
        <div class="box pad col">
          <div class="skel" style="height:14px;width:40%"></div>
          <div class="skel" style="height:12px;width:100%"></div>
          <div class="skel" style="height:12px;width:92%"></div>
          <div class="skel" style="height:12px;width:78%"></div>
        </div>
      </div>
    `),
  }),

  Spinner: () => ({
    group: 'Feedback',
    width: 900,
    height: 280,
    summary: 'Crisp border-ring spinners for buttons, inline fetches, and full-card loading states.',
    main: wrap(`
      <div class="sec"><h2>Spinner</h2><span>Small, default, large, and accent-tinted activity indicators</span></div>
      <div class="box pad row wrap lg">
        <div class="row sm"><span class="spin sm"></span><span class="dim">Small (14px)</span></div>
        <div class="row sm"><span class="spin"></span><span class="dim">Default (18px)</span></div>
        <div class="row sm"><span class="spin lg"></span><span class="dim">Large (28px)</span></div>
        <div class="row sm"><span class="spin acc"></span><span class="dim">Accent</span></div>
        <button class="btn sm"><span class="spin sm"></span> Checking updates…</button>
      </div>
    `),
  }),

  // ── Admin legacy (2) ─────────────────────────────────────────────────────────
  AdminStates: () => ({
    group: 'Admin',
    width: 1080,
    height: 440,
    summary: 'Admin Inset page states: loading, empty fleet, node unreachable warning, and read-only lock.',
    main: wrap(`
      <div class="sec"><h2>AdminStates</h2><span>Consistent operational states across /manage/* pages</span></div>
      <div class="grid2">
        <div class="alert wn">${ic('warn', 18)}<div class="grow"><b>Wings daemon unreachable on eu-west-2</b><p>Last heartbeat 4m ago. Power actions and file writes are paused until reconnect.</p></div><button class="btn sm">Diagnostics</button></div>
        <div class="alert in">${ic('lock', 18)}<div class="grow"><b>Server is suspended</b><p>Owner access is frozen. Unsuspend to resume scheduled backups and console access.</p></div><button class="btn pri sm">Unsuspend</button></div>
        <div class="empty"><div class="ico-ring">${ic('layers', 20)}</div><h3>No matching servers</h3><p>Adjust your node, owner, or status filter to see more servers in the fleet.</p></div>
        <div class="box pad col" style="justify-content:center;align-items:center;min-height:150px"><span class="spin lg"></span><span class="dim">Syncing fleet telemetry from 3 nodes…</span></div>
      </div>
    `),
  }),

  AdminStatusBadges: () => ({
    group: 'Admin',
    width: 1040,
    height: 360,
    summary: 'Admin fleet badges for server lifecycle, node health, suspension, transfer, and role flags.',
    main: wrap(`
      <div class="sec"><h2>AdminStatusBadges</h2><span>Unified pill badges for AdminServerList, AdminNodes, and AdminUsers</span></div>
      <div class="box pad col">
        <div class="cap">Server &amp; node lifecycle</div>
        <div class="row wrap">
          <span class="chip ok"><span class="dot ok pulse"></span> Healthy · 18ms</span>
          <span class="chip ok"><span class="dot ok"></span> Online</span>
          <span class="chip wn"><span class="dot wn"></span> Maintenance</span>
          <span class="chip in"><span class="dot in"></span> Installing</span>
          <span class="chip vio"><span class="dot" style="background:var(--chart-4)"></span> Transferring 64%</span>
          <span class="chip no"><span class="dot no"></span> Suspended</span>
          <span class="chip no"><span class="dot no"></span> Unreachable</span>
        </div>
        <div class="hr"></div>
        <div class="cap">Access &amp; moderation flags</div>
        <div class="row wrap">
          <span class="chip solid">${ic('shield', 12)} Root Admin</span>
          <span class="chip ok">${ic('check', 12)} 2FA Enabled</span>
          <span class="chip wn">${ic('warn', 12)} Deprecated</span>
          <span class="chip no">${ic('ban', 12)} Malicious</span>
        </div>
      </div>
    `),
  }),

  // ── Marketplace legacy (1) ───────────────────────────────────────────────────
  MarketCard: () => ({
    group: 'Marketplace',
    width: 1120,
    height: 440,
    summary: 'Pixel-mosaic Marketplace card with identicon, loader logos, verdict chip, and Monocraft metrics.',
    main: wrap(`
      <div class="sec"><h2>MarketCard</h2><span>Discover shelf &amp; Browse grid cards with pixel mosaic cover, 6×6 identicon, and loader badges</span></div>
      <div class="grid3">
        ${[
          ['EssentialsX', 'Core commands, economy, kits, and spawn tools for modern Paper servers.', 'Plugin', 'paper', '18.4M', '2.21.0', 'ok', 'Compatible'],
          ['Lithium', 'General-purpose server optimization mod without changing vanilla mechanics.', 'Mod', 'fabric', '41.2M', '0.14.3', 'ok', 'Compatible'],
          ['SkyBlock Seasons', 'Pre-configured Paper + islands, quests, and balanced shop economy.', 'Preset', 'purpur', '4.8K', 'v3.2', 'in', 'Official'],
        ]
          .map(
            ([name, desc, kind, jar, dl, ver, tone, vLabel]) => `
          <div class="mcard">
            <div class="cv">${mosaic(name, 32, 8)}<span class="tag">${kind}</span></div>
            <div class="ic">${pxIcon(name, 42, 11)}</div>
            <div class="bd">
              <div class="row sm"><b style="font-size:15px">${name}</b><span class="chip ${tone}" style="margin-left:auto">${vLabel}</span></div>
              <p class="dim" style="margin:0;font-size:12.5px;line-height:1.45">${desc}</p>
            </div>
            <div class="ft">
              ${logo(jar, 'logo')}<span class="mc">${ver}</span>
              <span class="mc num" style="margin-left:auto">${dl} ↓</span>
            </div>
          </div>`,
          )
          .join('')}
      </div>
    `),
  }),

  // ── Navigation (7) ───────────────────────────────────────────────────────────
  AccountMenu: () => ({
    group: 'Navigation',
    width: 720,
    height: 440,
    summary: 'Sidebar account trigger and floating profile popover with theme switcher and panel jump.',
    main: wrap(`
      <div class="pop" style="width:280px;padding:8px">
        <div class="row" style="padding:8px 10px 10px">
          ${head('Ofek', 34)}
          <div class="col sm grow" style="gap:1px"><b>ofekassiag</b><span class="dim" style="font-size:12px">ofek@ofekassiag.com</span></div>
          <span class="chip solid mc">Admin</span>
        </div>
        <div class="hr"></div>
        <div class="mit on">${ic('users', 15)} Account &amp; security</div>
        <div class="mit">${ic('key', 15)} API keys &amp; SSH <span class="end mc">3</span></div>
        <div class="mit">${ic('star', 15)} Creator studio</div>
        <div class="mit">${ic('shield', 15)} Admin panel <span class="end"><span class="kbd sm">G</span><span class="kbd sm">A</span></span></div>
        <div class="hr"></div>
        <div class="row" style="padding:6px 10px">
          <span class="dim" style="font-size:12.5px">Theme</span>
          <div class="seg" style="margin-left:auto"><button class="on" style="height:24px;padding:0 8px;font-size:11.5px">Dark</button><button style="height:24px;padding:0 8px;font-size:11.5px">Light</button></div>
        </div>
        <div class="hr"></div>
        <div class="mit bad">${ic('ext', 15)} Sign out</div>
      </div>
    `, 'stage'),
  }),

  FileTree: () => ({
    group: 'Navigation',
    width: 820,
    height: 440,
    summary: 'Hierarchical server directory tree with Monocraft file counts and active folder indicator.',
    main: wrap(`
      <div class="sec"><h2>FileTree</h2><span>Compact server directory tree paired with FileManager and Editor views</span></div>
      <div class="box pad col sm" style="max-width:340px">
        <div class="nav-it on">${ic('folder', 15)} <b>/home/container</b> <small>14</small></div>
        <div class="nav-it" style="padding-left:26px">${ic('folder', 15)} plugins <small>28</small></div>
        <div class="nav-it" style="padding-left:44px">${ic('file', 14)} EssentialsX-2.21.jar <small>2.4M</small></div>
        <div class="nav-it" style="padding-left:44px">${ic('file', 14)} LuckPerms-5.4.jar <small>1.8M</small></div>
        <div class="nav-it" style="padding-left:26px">${ic('folder', 15)} world <small>4.1G</small></div>
        <div class="nav-it" style="padding-left:26px">${ic('file', 14)} server.properties <small>1.2K</small></div>
        <div class="nav-it" style="padding-left:26px">${ic('file', 14)} paper-global.yml <small>4.8K</small></div>
      </div>
    `),
  }),

  Menubar: () => ({
    group: 'Navigation',
    width: 980,
    height: 360,
    summary: 'Top horizontal action bar for editors, file managers, and console views.',
    main: wrap(`
      <div class="sec"><h2>Menubar</h2><span>Bordered command strip with active menu popover and keyboard shortcuts</span></div>
      <div class="col sm" style="align-items:flex-start">
        <div class="box row sm" style="padding:5px 8px">
          <button class="btn ghost sm is-on">File</button>
          <button class="btn ghost sm">Edit</button>
          <button class="btn ghost sm">View</button>
          <button class="btn ghost sm">Server</button>
          <button class="btn ghost sm">Tools</button>
        </div>
        <div class="pop" style="width:230px;padding:6px">
          <div class="mit on">New file <span class="end mc">Ctrl N</span></div>
          <div class="mit">Upload archive <span class="end mc">Ctrl U</span></div>
          <div class="mit">Save changes <span class="end mc">Ctrl S</span></div>
          <div class="hr"></div>
          <div class="mit bad">Delete selected <span class="end mc">Del</span></div>
        </div>
      </div>
    `),
  }),

  NavBar: () => ({
    group: 'Navigation',
    width: 1180,
    height: 300,
    summary: 'Top navigation chrome with brand mark, primary routes, search pill, alerts bell, and account avatar.',
    main: wrap(`
      <div class="sec"><h2>NavBar</h2><span>Clean 52px top bar matching Home &amp; Marketplace shells</span></div>
      <div class="box" style="overflow:hidden">
        <div class="topbar">
          <div class="row sm">${grass(26, 7)}<b style="font-size:15px">H0rizon</b></div>
          <div class="row sm" style="margin-left:14px">
            <button class="btn ghost sm">Home</button>
            <button class="btn sm is-on">Marketplace</button>
            <button class="btn ghost sm">Servers</button>
            <button class="btn ghost sm">Admin</button>
          </div>
          <div class="inp sm pill grow" style="max-width:300px;margin-left:auto">${ic('search', 14)}<span class="ph">Search plugins, servers…</span><span class="end"><span class="kbd sm">Ctrl K</span></span></div>
          <button class="btn ico sm ghost">${ic('bell', 15)}</button>
          ${head('Ofek', 28)}
        </div>
      </div>
    `),
  }),

  Pagination: () => ({
    group: 'Navigation',
    width: 980,
    height: 300,
    summary: 'Console-table footer pagination with Monocraft range readout and compact page buttons.',
    main: wrap(`
      <div class="sec"><h2>Pagination</h2><span>MarketBrowse and AdminServerList table footer navigation</span></div>
      <div class="box pad row">
        <span class="dim" style="font-size:13px">Showing <b style="color:var(--text)" class="mc">25–48</b> of <b style="color:var(--text)" class="mc">1,240</b> plugins</span>
        <div class="row sm" style="margin-left:auto">
          <button class="btn sm">${ic('chevl', 14)} Prev</button>
          <button class="btn sm ghost mc">1</button>
          <button class="btn sm pri mc">2</button>
          <button class="btn sm ghost mc">3</button>
          <span class="dim">…</span>
          <button class="btn sm ghost mc">52</button>
          <button class="btn sm">Next ${ic('chevr', 14)}</button>
        </div>
      </div>
    `),
  }),

  Steps: () => ({
    group: 'Navigation',
    width: 1040,
    height: 340,
    summary: 'Segmented wizard progress bar and numbered vertical checklist (Create Server & Setup flows).',
    main: wrap(`
      <div class="sec"><h2>Steps</h2><span>AdminCreateServer 7-segment progress bar and numbered onboarding steps</span></div>
      <div class="box pad col">
        <div class="row"><span class="cap">Create server · Step 5 of 7</span><span class="dim" style="margin-left:auto;font-size:12.5px">Software &amp; version</span></div>
        <div class="row sm">
          ${['Name', 'Kind', 'Owner', 'Node', 'Software', 'Size', 'Review']
            .map(
              (lbl, i) => `
            <div class="col sm grow" style="gap:5px">
              <div style="height:4px;border-radius:2px;background:${i < 4 ? 'var(--text)' : i === 4 ? 'color-mix(in srgb,var(--text) 60%,transparent)' : 'var(--r-bd2)'}"></div>
              <span style="font-size:11.5px;color:${i <= 4 ? 'var(--text)' : 'var(--mute)'};font-weight:${i === 4 ? 600 : 400}">${i + 1}. ${lbl}</span>
            </div>`,
            )
            .join('')}
        </div>
      </div>
    `),
  }),

  Tabs: () => ({
    group: 'Navigation',
    width: 1040,
    height: 400,
    summary: 'Underline page tabs (MarketItemPage / AdminServerDetail) and pill kind tabs (MarketBrowse).',
    main: wrap(`
      <div class="sec"><h2>Tabs</h2><span>Underline section tabs and Marketplace kind pills with Monocraft counts</span></div>
      <div class="box pad col lg">
        <div>
          <div class="cap" style="margin-bottom:10px">Underline tabs</div>
          <div class="utabs">
            <button class="on">Overview</button>
            <button>Versions <span class="mc dim" style="font-size:11px">42</span></button>
            <button>Dependencies <span class="mc dim" style="font-size:11px">2</span></button>
            <button>Activity</button>
            <button>Settings</button>
          </div>
        </div>
        <div>
          <div class="cap" style="margin-bottom:10px">Kind pills</div>
          <div class="kinds">
            <button class="kind on">${ic('plug', 15)} Plugins <small>14.2K</small></button>
            <button class="kind">${ic('box', 15)} Mods <small>38.9K</small></button>
            <button class="kind">${ic('globe', 15)} Worlds <small>1.8K</small></button>
            <button class="kind">${ic('layers', 15)} Presets <small>420</small></button>
          </div>
        </div>
      </div>
    `),
  }),
};
