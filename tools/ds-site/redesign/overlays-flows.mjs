// All 11 Overlays + 5 Flows (16 components) modeled after /manage/servers Create Server dialog & Marketplace popovers.
import { grass, head, ic, logo, mosaic, pxIcon } from '../server/parts.mjs';

const wrap = (body, cls = '') => `<div class="ui ${cls}">${body}</div>`;

const dlg = ({ step, of, kick, q, hint, body, left, back = 'Cancel', next = 'Continue', nextCls = 'pri', size = '' }) => {
  const prog = of
    ? `<div class="prog">${Array.from({ length: of }, (_, i) => `<i class="${i < step - 1 ? 'd' : i === step - 1 ? 'a' : ''}"></i>`).join('')}</div>`
    : '';
  return `<div class="dlg ${size}" role="dialog" aria-modal="true">
    ${prog}
    <div class="top">
      <div class="grow">
        ${kick ? `<div class="cap">${kick}</div>` : ''}
        <h2 class="q">${q}</h2>
        ${hint ? `<p class="hint">${hint}</p>` : ''}
      </div>
      ${of ? `<span class="mc dim" style="font-size:11px;padding-top:4px;white-space:nowrap">${step} of ${of}</span>` : ''}
      <span class="x">${ic('x', 16)}</span>
    </div>
    <div class="bd">${body}</div>
    <div class="ft">
      ${left ?? `<span class="kbd sm">↵</span> continue`}
      <span class="acts">
        ${back ? `<button class="btn">${back}</button>` : ''}
        ${next ? `<button class="btn ${nextCls}">${next}</button>` : ''}
      </span>
    </div>
  </div>`;
};

export const OVERLAYS_FLOWS = {
  // ── Overlays (12) ────────────────────────────────────────────────────────────
  AdminSearch: () => ({
    group: 'Admin',
    width: 960,
    height: 540,
    summary: 'Admin search (Ctrl K) across servers, users, nodes and settings, plus the top-bar Alerts popover.',
    main: wrap(`
      <div class="dlg" role="dialog" aria-modal="true" aria-label="Admin search" style="max-width:640px">
        <div class="row" style="padding:14px 18px;border-bottom:1px solid var(--r-sep)">
          ${ic('search', 16)}<span style="font-size:14.5px">10.0</span>
          <div class="row sm" style="margin-left:auto">
            <span class="chip solid mc">6 matches</span>
            <span class="kbd sm">Esc</span>
          </div>
        </div>
        <div class="col sm" style="padding:10px 12px">
          <div class="cap" style="padding:4px 10px">Servers · 3</div>
          <div class="mit on">
            ${grass(26, 6)}
            <div class="grow"><b>Halevi · Survival</b> <span class="mc dim" style="font-size:11.5px">10.0.1.4:25565 · eu-central-1</span></div>
            <span class="chip ok"><span class="dot ok pulse"></span> Running</span>
            <span class="chip solid mc">${logo('paper', 'logo')} Paper</span>
          </div>
          <div class="mit">
            ${grass(26, 6)}
            <div class="grow"><b>Cobblemon SMP</b> <span class="mc dim" style="font-size:11.5px">10.0.1.4:25568 · eu-central-1</span></div>
            <span class="chip ok"><span class="dot ok"></span> Running</span>
            <span class="chip solid mc">${logo('fabric', 'logo')} Fabric</span>
          </div>
          <div class="mit">
            ${grass(26, 6)}
            <div class="grow"><b>lobby-2</b> <span class="mc dim" style="font-size:11.5px">10.0.2.4:25568 · eu-west-2</span></div>
            <span class="chip no">Install failed</span>
            <span class="chip solid mc">${logo('paper', 'logo')} Paper</span>
          </div>
          <div class="cap" style="padding:8px 10px 4px">Nodes &amp; Users</div>
          <div class="mit">
            ${ic('layers', 15)}
            <div class="grow"><b>node1 · Frankfurt</b> <span class="mc dim" style="font-size:11.5px">10.0.1.4 · 44.7 / 64 GiB</span></div>
            <span class="chip ok mc">18 ms</span>
          </div>
          <div class="mit">
            ${head('Ofek', 24)}
            <div class="grow"><b>ofekassiag</b> <span class="dim" style="font-size:12px">ofek@ofekassiag.com</span></div>
            <span class="chip solid">Root Admin</span>
          </div>
        </div>
        <div class="ft">
          <span class="row sm"><span class="kbd sm">↑</span><span class="kbd sm">↓</span> move</span>
          <span class="row sm"><span class="kbd sm">↵</span> open</span>
          <span class="row sm" style="margin-left:auto"><span class="kbd sm">Ctrl</span><span class="kbd sm">K</span> toggle</span>
        </div>
      </div>
    `, 'stage'),
    states: [
      [
        'Alerts',
        wrap(`
          <div class="pop" style="width:430px">
            <div class="row" style="padding:13px 16px;border-bottom:1px solid var(--r-sep)">
              <b>Admin alerts</b>
              <span class="chip no mc">3 unread</span>
              <button class="btn ghost sm" style="margin-left:auto">Mark all read</button>
            </div>
            <div class="kv">
              <div style="align-items:flex-start">
                <span class="dot no" style="margin-top:6px"></span>
                <div class="grow"><b>node3 is unreachable</b><div class="dim" style="font-size:12px">Helsinki · 1 server affected · heartbeat missed 4m ago</div></div>
                <button class="btn sm">Inspect</button>
              </div>
              <div style="align-items:flex-start">
                <span class="dot no" style="margin-top:6px"></span>
                <div class="grow"><b>Install failed on lobby-2</b><div class="dim" style="font-size:12px">Paper 1.21.4 on node2 · exit code 1</div></div>
                <button class="btn sm">Logs</button>
              </div>
              <div style="align-items:flex-start">
                <span class="dot wn" style="margin-top:6px"></span>
                <div class="grow"><b>7 marketplace items waiting</b><div class="dim" style="font-size:12px">5 preset submissions · 2 community reports</div></div>
                <button class="btn pri sm">Review</button>
              </div>
            </div>
            <div class="row" style="padding:10px 16px;border-top:1px solid var(--r-sep);font-size:12.5px">
              <span class="dim">Auto-refreshes every 30s</span>
              <a href="#" style="margin-left:auto;font-weight:500">All alerts ${ic('arr', 12)}</a>
            </div>
          </div>
        `, 'stage'),
      ],
    ],
  }),

  CommandPalette: () => ({
    group: 'Overlays',
    width: 820,
    height: 480,
    summary: 'Global Ctrl K command palette jumping across servers, Marketplace plugins, and Admin pages.',
    main: wrap(`
      <div class="dlg" role="dialog" aria-modal="true" style="max-width:600px">
        <div class="row" style="padding:13px 16px;border-bottom:1px solid var(--r-sep)">
          ${ic('search', 16)}<span style="font-size:14.5px">halevi</span>
          <span class="kbd sm" style="margin-left:auto">Esc</span>
        </div>
        <div class="col sm" style="padding:10px">
          <div class="cap" style="padding:4px 10px">Servers</div>
          <div class="mit on">${grass(22, 5)}<span class="grow"><b>Halevi · Survival</b> <span class="dim">· Paper 1.21.4</span></span><span class="chip ok mc">Online</span></div>
          <div class="mit">${ic('term', 15)}<span class="grow">Open Halevi console</span><span class="end"><span class="kbd sm">G</span><span class="kbd sm">C</span></span></div>
          <div class="mit">${ic('archive', 15)}<span class="grow">Create backup on Halevi</span><span class="end mc">Action</span></div>
          <div class="cap" style="padding:8px 10px 4px">Quick jump</div>
          <div class="mit">${ic('plug', 15)}<span class="grow">Marketplace › Plugins for Paper 1.21.4</span><span class="end mc">/market</span></div>
          <div class="mit">${ic('shield', 15)}<span class="grow">Admin › All Servers</span><span class="end mc">/manage/servers</span></div>
        </div>
        <div class="ft"><span><span class="kbd sm">↑</span><span class="kbd sm">↓</span> navigate</span><span><span class="kbd sm">↵</span> open</span></div>
      </div>
    `, 'stage'),
  }),

  Dialog: () => ({
    group: 'Overlays',
    width: 820,
    height: 440,
    summary: 'Standard confirmation, destructive, and form dialogs in the Fraunces-heading / Enter-to-continue frame.',
    main: wrap(
      dlg({
        size: 'sm',
        kick: 'Confirm action',
        q: 'Restart Halevi now?',
        hint: '14 players are currently online. They will receive a 15-second warning in chat before the restart begins.',
        body: `<div class="alert wn">${ic('warn', 17)}<div class="grow"><b>Unsaved world chunks will be flushed first</b><p>Usually takes 6–10 seconds on Paper 1.21.4.</p></div></div>`,
        back: 'Cancel',
        next: 'Restart server',
      }),
      'stage',
    ),
    states: [
      [
        'Destructive',
        wrap(
          dlg({
            size: 'sm',
            kick: 'Danger zone · Permanent',
            q: 'Delete Creative Build?',
            hint: 'All worlds, plugins, and 3 local backups will be wiped from eu-west-2 immediately.',
            body: `<div class="fld"><label>Type <span class="mc">creative-build</span> to confirm</label><div class="inp err"><span>creative-build</span></div></div>`,
            back: 'Cancel',
            next: 'Delete forever',
            nextCls: 'bad-solid',
          }),
          'stage',
        ),
      ],
    ],
  }),

  DetailDialog: () => ({
    group: 'Overlays',
    width: 900,
    height: 520,
    summary: 'Structured inspection modal for backups, plugin builds, or audit log entries.',
    main: wrap(
      dlg({
        kick: 'Backup snapshot · a4ed0a21',
        q: 'Daily snapshot · Dec 1, 04:00',
        hint: 'Stored on S3 eu-central-1 · Verified SHA-256 checksum',
        body: `
          <div class="box"><div class="kv">
            <div><span>Size</span><span class="mc">2.14 GiB</span></div>
            <div><span>Server version</span><span class="row sm">${logo('paper', 'logo')}<b class="mc">Paper 1.21.4 #182</b></span></div>
            <div><span>Included</span><span>world, world_nether, plugins/ (28 files)</span></div>
            <div><span>Protection</span><span class="chip ok">${ic('lock', 12)} Locked from auto-prune</span></div>
          </div></div>`,
        left: `<button class="btn bad sm">${ic('trash', 13)} Delete</button>`,
        back: 'Download',
        next: 'Restore backup',
      }),
      'stage',
    ),
  }),

  HealthScoreDialog: () => ({
    group: 'Overlays',
    width: 900,
    height: 520,
    summary: 'Detailed server health diagnostics modal breaking down TPS, GC pauses, and plugin warnings.',
    main: wrap(
      dlg({
        kick: 'Diagnostics · Halevi',
        q: 'Health score: 94 / 100',
        hint: 'Measured over the last 60 minutes while 14 players were connected.',
        body: `
          <div class="grid3">
            <div class="tile"><span class="cap">Tick rate</span><div class="val" style="color:var(--ok)">19.9 <small>TPS</small></div></div>
            <div class="tile"><span class="cap">MSPT p95</span><div class="val">21.4 <small>ms</small></div></div>
            <div class="tile"><span class="cap">GC Pause</span><div class="val">12 <small>ms</small></div></div>
          </div>
          <div class="box"><div class="kv">
            <div><span class="row sm"><span class="dot ok"></span><b>Aikar's flags active</b></span><span class="chip ok">Optimal</span></div>
            <div><span class="row sm"><span class="dot ok"></span><b>Entity activation range tuned</b></span><span class="chip ok">Pass</span></div>
            <div><span class="row sm"><span class="dot wn"></span><b>Dynmap render queue high</b></span><span class="chip wn">-6 pts</span></div>
          </div></div>`,
        back: 'Close',
        next: 'Open profiler',
      }),
      'stage',
    ),
  }),

  Menu: () => ({
    group: 'Overlays',
    width: 720,
    height: 380,
    summary: 'Solid-surface context and row action menu with keyboard hints and destructive footer.',
    main: wrap(`
      <div class="pop" style="width:248px;padding:6px">
        <div class="mit on">${ic('term', 15)} Open console <span class="end mc">C</span></div>
        <div class="mit">${ic('restart', 15)} Restart server <span class="end mc">R</span></div>
        <div class="mit">${ic('copy', 15)} Copy address</div>
        <div class="mit">${ic('archive', 15)} Create backup</div>
        <div class="hr"></div>
        <div class="mit">${ic('swap', 15)} Transfer node…</div>
        <div class="mit bad">${ic('ban', 15)} Kill process</div>
      </div>
    `, 'stage'),
  }),

  NotificationCenter: () => ({
    group: 'Overlays',
    width: 820,
    height: 480,
    summary: 'Top-bar alerts popover listing setup completions, security flags, schedules, and maintenance.',
    main: wrap(`
      <div class="pop" style="width:400px">
        <div class="row" style="padding:12px 16px;border-bottom:1px solid var(--r-sep)">
          <b>Notifications</b><span class="chip no mc">2 unread</span>
          <button class="btn ghost sm" style="margin-left:auto">Mark all read</button>
        </div>
        <div class="kv">
          <div style="align-items:flex-start"><span class="dot ok" style="margin-top:6px"></span><div class="grow"><b>Setup complete: Cobblemon SMP</b><div class="dim" style="font-size:12px">Fabric 1.21.1 + 42 mods installed and ready.</div></div><span class="mc dim" style="font-size:10.5px">3m</span></div>
          <div style="align-items:flex-start"><span class="dot wn" style="margin-top:6px"></span><div class="grow"><b>Planned maintenance on eu-central-1</b><div class="dim" style="font-size:12px">Sunday 03:00 UTC · 10 min window.</div></div><span class="mc dim" style="font-size:10.5px">1h</span></div>
          <div style="align-items:flex-start;opacity:.7"><span class="dot" style="margin-top:6px"></span><div class="grow"><b>Schedule ran: Nightly backup</b><div class="dim" style="font-size:12px">Halevi · 2.14 GiB uploaded to S3.</div></div><span class="mc dim" style="font-size:10.5px">6h</span></div>
        </div>
      </div>
    `, 'stage'),
  }),

  Popover: () => ({
    group: 'Overlays',
    width: 820,
    height: 400,
    summary: 'Anchored solid var(--card) popover for filter builders, jar compatibility decks, and quick edits.',
    main: wrap(`
      <div class="pop" style="width:360px;padding:14px 16px">
        <div class="row sm" style="margin-bottom:10px"><b>Filter servers</b><button class="btn ghost sm" style="margin-left:auto">Reset</button></div>
        <div class="col sm">
          <div class="cap">Status</div>
          <div class="row wrap sm"><span class="chip ok">Online</span><span class="chip wn">Starting</span><span class="chip">Offline</span></div>
          <div class="cap" style="margin-top:6px">Node</div>
          <div class="inp sm"><span>eu-central-1 (Frankfurt)</span><span class="end">${ic('chev', 14)}</span></div>
          <div class="row sm" style="margin-top:8px"><button class="btn pri sm grow">Apply filters</button></div>
        </div>
      </div>
    `, 'stage'),
  }),

  RichDialog: () => ({
    group: 'Overlays',
    width: 960,
    height: 540,
    summary: 'Two-column dialog with mosaic hero preview card pinned on the right (Create Server / Preset style).',
    main: wrap(
      dlg({
        size: 'lg',
        kick: 'Marketplace › Quick preview',
        q: 'EssentialsX 2.21.0',
        hint: 'Verified compatible with Paper 1.21.4 on Halevi · Survival',
        body: `
          <div class="two" style="grid-template-columns:minmax(0,1fr) 230px">
            <div class="col sm">
              <div class="box"><div class="kv">
                <div><span>Source</span><span class="row sm">${logo('modrinth', 'logo')}<b>Modrinth</b></span></div>
                <div><span>Downloads</span><span class="mc">18,412,900</span></div>
                <div><span>Dependencies</span><span class="chip ok">None required</span></div>
              </div></div>
              <div class="alert ok">${ic('check', 16)}<div class="grow"><b>Clean hash verified</b><p>SHA-512 matches official release artifact.</p></div></div>
            </div>
            <div class="mcard">
              <div class="cv" style="height:64px">${mosaic('EssentialsX', 24, 6)}</div>
              <div class="ic">${pxIcon('EssentialsX', 38, 10)}</div>
              <div class="bd"><b>EssentialsX</b><span class="dim" style="font-size:12px">by EssentialsX Team</span></div>
            </div>
          </div>`,
        back: 'Open full page',
        next: 'Install to Halevi',
      }),
      'stage',
    ),
  }),

  ServerDialogs: () => ({
    group: 'Overlays',
    width: 980,
    height: 540,
    summary: 'Server lifecycle modals (Kill confirmation, Transfer node, Change owner) in the unified dialog frame.',
    main: wrap(
      dlg({
        kick: 'Admin › Transfer server',
        q: 'Move Halevi to another node',
        hint: 'Wings streams the compressed archive directly between nodes with minimal downtime.',
        body: `
          <div class="grid2">
            <div class="rc"><div class="row sm"><b>eu-central-1</b><span class="chip mc" style="margin-left:auto">Current</span></div><small>Frankfurt · 18 ms · 62% RAM used</small></div>
            <div class="rc on"><div class="row sm"><b>eu-west-2</b><span class="chip ok mc" style="margin-left:auto">Recommended</span></div><small>Amsterdam · 14 ms · 31% RAM used</small></div>
          </div>
          <div class="row sm"><span class="cb on">${ic('check', 12)}</span><span style="font-size:13px">Start server automatically once transfer verifies</span></div>`,
        back: 'Cancel',
        next: 'Start transfer',
      }),
      'stage',
    ),
  }),

  Tooltip: () => ({
    group: 'Overlays',
    width: 820,
    height: 300,
    summary: 'High-contrast inverted tooltips with optional Monocraft shortcut keycaps.',
    main: wrap(`
      <div class="sec"><h2>Tooltip</h2><span>Inverted surface hints for icon buttons, status badges, and truncated text</span></div>
      <div class="box pad row wrap lg" style="padding:36px 24px">
        <div class="col sm" style="align-items:center"><span class="tip">Restart server <span class="kbd sm" style="background:color-mix(in srgb,var(--bg) 18%,transparent);border-color:transparent;color:var(--bg)">R</span></span><button class="btn ico">${ic('restart', 15)}</button></div>
        <div class="col sm" style="align-items:center"><span class="tip">Copy server address</span><button class="btn sm mc">play.ofekassiag.com</button></div>
        <div class="col sm" style="align-items:center"><span class="tip">Compatible with Paper 1.21.4</span><span class="chip ok">Verified</span></div>
      </div>
    `),
  }),

  Wizard: () => ({
    group: 'Overlays',
    width: 960,
    height: 580,
    summary: 'Reusable multi-step wizard frame matching /manage/servers Create Server (segmented bar, Fraunces question, ↵ continue).',
    main: wrap(
      dlg({
        step: 2,
        of: 5,
        kick: 'Wizard · Step 2',
        q: 'Which server software do you want?',
        hint: 'You can switch loaders later from Software settings without losing your worlds.',
        body: `
          <div class="grid3">
            <div class="rc on"><div class="row sm">${logo('paper', 'logo')}<b>Paper</b><span class="chip ok mc" style="margin-left:auto">Popular</span></div><small>High-performance plugins &amp; Bukkit/Spigot API</small></div>
            <div class="rc"><div class="row sm">${logo('fabric', 'logo')}<b>Fabric</b></div><small>Lightweight modern modding &amp; fast updates</small></div>
            <div class="rc"><div class="row sm">${logo('velocity', 'logo')}<b>Velocity</b></div><small>Next-gen proxy linking multiple servers</small></div>
          </div>`,
        back: 'Back',
        next: 'Continue',
      }),
      'stage',
    ),
    states: [
      [
        'Step 6 · Size',
        wrap(
          dlg({
            step: 6,
            of: 7,
            kick: 'Create server · Size',
            q: 'How much memory and CPU?',
            hint: 'Paper 1.21.4 with 25–40 players runs smoothly on 8–12 GiB RAM.',
            body: `
              <div class="grid3">
                <div class="rc"><b>Starter</b><span class="mc" style="font-size:16px">4 GiB</span><small>2 vCPU · 20 GiB NVMe</small></div>
                <div class="rc on"><div class="row sm"><b>Standard</b><span class="chip ok mc" style="margin-left:auto">Best fit</span></div><span class="mc" style="font-size:16px">12 GiB</span><small>4 vCPU · 50 GiB NVMe</small></div>
                <div class="rc"><b>Heavy Modded</b><span class="mc" style="font-size:16px">24 GiB</span><small>6 vCPU · 100 GiB NVMe</small></div>
              </div>`,
            back: 'Back',
            next: 'Review',
          }),
          'stage',
        ),
      ],
      [
        'Step 7 · Review',
        wrap(
          dlg({
            step: 7,
            of: 7,
            kick: 'Create server · Final check',
            q: 'Ready to create Halevi?',
            hint: 'Wings will allocate port 25565 on eu-central-1 and download Paper 1.21.4 automatically.',
            body: `
              <div class="box"><div class="kv">
                <div><span>Name</span><b>Halevi · Survival</b></div>
                <div><span>Software</span><span class="row sm">${logo('paper', 'logo')}<b>Paper 1.21.4</b></span></div>
                <div><span>Node</span><span class="mc">eu-central-1 · Frankfurt</span></div>
                <div><span>Resources</span><span class="mc">12 GiB RAM · 4 vCPU · 50 GiB NVMe</span></div>
              </div></div>`,
            back: 'Back',
            next: 'Create server',
          }),
          'stage',
        ),
      ],
    ],
  }),

  // ── Flows (5) ────────────────────────────────────────────────────────────────
  InstallDialog: () => ({
    group: 'Flows',
    width: 920,
    height: 540,
    summary: 'Marketplace install modal picking target server, version build, and auto-resolved dependencies.',
    main: wrap(
      dlg({
        step: 1,
        of: 2,
        kick: 'Install plugin · Modrinth',
        q: 'Install WorldEdit to which server?',
        hint: 'Showing servers compatible with WorldEdit 7.3.9 (Paper / Purpur 1.21.4).',
        body: `
          <div class="col sm">
            <div class="rc on row" style="flex-direction:row;align-items:center;gap:12px">
              ${grass(34, 9)}<div class="grow"><b>Halevi · Survival</b><div class="dim" style="font-size:12px">Paper 1.21.4 · Online · 14 players</div></div>
              <span class="chip ok">${ic('check', 12)} Compatible</span>
            </div>
            <div class="rc row" style="flex-direction:row;align-items:center;gap:12px">
              ${grass(34, 9)}<div class="grow"><b>Creative Build</b><div class="dim" style="font-size:12px">Purpur 1.21.4 · Offline</div></div>
              <span class="chip ok">${ic('check', 12)} Compatible</span>
            </div>
          </div>
          <div class="row sm"><span class="cb on">${ic('check', 12)}</span><span style="font-size:13px">Also install 1 required dependency (<b class="mc">FastAsyncWorldEdit-Core</b>)</span></div>`,
        back: 'Cancel',
        next: 'Install now',
      }),
      'stage',
    ),
  }),

  PresetApplyDialog: () => ({
    group: 'Flows',
    width: 940,
    height: 560,
    summary: 'Apply a Marketplace preset to an existing server with safety backup and conflict preview.',
    main: wrap(
      dlg({
        step: 2,
        of: 3,
        kick: 'Apply preset · SkyBlock Seasons v3.2',
        q: 'Review what will change on Halevi',
        hint: 'A full backup is created automatically before any plugin or config is modified.',
        body: `
          <div class="box"><div class="kv">
            <div><span>Software</span><span class="row sm">${logo('purpur', 'logo')}<b>Purpur 1.21.4</b> <span class="chip ok">Matches</span></span></div>
            <div><span>Add-ons to install</span><span class="mc">18 plugins · 2 datapacks</span></div>
            <div><span>Config files</span><span class="mc">6 files merged safely</span></div>
            <div><span>Pre-apply backup</span><span class="chip ok">${ic('check', 12)} Automatic</span></div>
          </div></div>`,
        back: 'Back',
        next: 'Backup & apply',
      }),
      'stage',
    ),
  }),

  PresetPublishWizard: () => ({
    group: 'Flows',
    width: 960,
    height: 580,
    summary: 'Three-step wizard capturing a live server into a shareable Marketplace preset.',
    main: wrap(
      dlg({
        size: 'lg',
        step: 2,
        of: 3,
        kick: 'Creator studio · Publish preset',
        q: 'Choose what to include from Halevi',
        hint: 'Secrets, player data, and IPs are stripped automatically before publishing.',
        body: `
          <div class="grid2">
            <div class="rc on"><div class="row sm"><span class="cb on">${ic('check', 12)}</span><b>28 installed plugins</b></div><small>Resolved to Modrinth &amp; Hangar version locks</small></div>
            <div class="rc on"><div class="row sm"><span class="cb on">${ic('check', 12)}</span><b>Sanitized plugin configs</b></div><small>14 YAML files · 0 secrets detected</small></div>
            <div class="rc"><div class="row sm"><span class="cb"></span><b>Spawn schematic</b></div><small>Include world/spawn.schem (4.2 MiB)</small></div>
            <div class="rc on"><div class="row sm"><span class="cb on">${ic('check', 12)}</span><b>Startup &amp; JVM profile</b></div><small>Paper 1.21.4 · Aikar flags · 8 GiB min</small></div>
          </div>`,
        back: 'Back',
        next: 'Continue to cover',
      }),
      'stage',
    ),
  }),

  Questionnaire: () => ({
    group: 'Flows',
    width: 920,
    height: 540,
    summary: 'Guided recommendation flow picking the ideal Minecraft software and preset for a new server.',
    main: wrap(
      dlg({
        step: 1,
        of: 4,
        kick: 'Server recommender',
        q: 'What kind of server are you building?',
        hint: 'We will pick the best software, JVM flags, and starter plugins for your playstyle.',
        body: `
          <div class="grid2">
            <div class="rc on"><b>Vanilla+ Survival SMP</b><small>Paper or Purpur with quality-of-life plugins, claims, and voice chat.</small></div>
            <div class="rc"><b>Modded Adventure</b><small>Fabric or NeoForge with Create, Cobblemon, or custom modpacks.</small></div>
            <div class="rc"><b>Minigames &amp; Lobby</b><small>Velocity proxy linking multiple lightweight Paper instances.</small></div>
            <div class="rc"><b>Private Friends World</b><small>Pure vanilla feel with automatic backups and zero setup.</small></div>
          </div>`,
        back: 'Skip',
        next: 'Continue',
      }),
      'stage',
    ),
  }),

  SetupProgress: () => ({
    group: 'Flows',
    width: 880,
    height: 480,
    summary: 'Live provisioning tracker showing Wings download, jar verification, plugin install, and first boot.',
    main: wrap(
      dlg({
        step: 3,
        of: 4,
        kick: 'Provisioning · Cobblemon SMP',
        q: 'Setting up your server…',
        hint: 'Installing Fabric 1.21.1 and 42 mods on eu-central-1. You can safely close this window.',
        body: `
          <div class="bar in lg"><i style="width:74%"></i></div>
          <div class="box"><div class="kv">
            <div><span class="row sm"><span style="color:var(--ok)">${ic('check', 15)}</span><b>Container &amp; port allocated</b></span><span class="mc dim">2.1s</span></div>
            <div><span class="row sm"><span style="color:var(--ok)">${ic('check', 15)}</span><b>Fabric 1.21.1 loader verified</b></span><span class="mc dim">4.8s</span></div>
            <div><span class="row sm"><span class="spin sm acc"></span><b>Downloading 42 mods from Modrinth (31/42)</b></span><span class="chip in mc">Running</span></div>
            <div style="opacity:.5"><span class="row sm"><span class="dot"></span><b>First boot &amp; EULA check</b></span><span class="mc dim">Queued</span></div>
          </div></div>`,
        left: `<span class="row sm"><span class="sw on"></span><span>Notify me when ready</span></span>`,
        back: '',
        next: 'Run in background',
      }),
      'stage',
    ),
  }),
};
