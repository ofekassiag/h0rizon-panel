// All 11 Form components in the unified Marketplace / Home / Admin / Create-Server look.
import { ic, logo } from '../server/parts.mjs';

const wrap = (body, cls = '') => `<div class="ui ${cls}">${body}</div>`;

export const FORMS = {
  Captcha: () => ({
    group: 'Forms',
    width: 820,
    height: 360,
    summary: 'Turnstile / anti-bot verification widget container styled to match LoginPage and sign-up forms.',
    main: wrap(`
      <div class="sec"><h2>Captcha</h2><span>Embedded Cloudflare Turnstile verification states on auth forms</span></div>
      <div class="grid2">
        <div class="box pad row">
          <span class="cb on">${ic('check', 12)}</span>
          <div class="col sm grow" style="gap:1px"><b>Verified</b><span class="dim" style="font-size:12px">Protected by Cloudflare Turnstile</span></div>
          <span class="chip ok mc">PASS</span>
        </div>
        <div class="box pad row">
          <span class="spin sm"></span>
          <div class="col sm grow" style="gap:1px"><b>Checking browser…</b><span class="dim" style="font-size:12px">Usually completes in under a second</span></div>
          <span class="chip mc">WAIT</span>
        </div>
      </div>
    `),
  }),

  Checkbox: () => ({
    group: 'Forms',
    width: 860,
    height: 360,
    summary: 'Crisp 17px checkboxes with checked, indeterminate (table select-all), and labeled row states.',
    main: wrap(`
      <div class="sec"><h2>Checkbox</h2><span>High-contrast selection boxes used in MarketBrowse, AdminServerList, and PermissionMatrix</span></div>
      <div class="box pad col">
        <div class="row wrap lg">
          <div class="row sm"><span class="cb"></span><span>Unchecked</span></div>
          <div class="row sm"><span class="cb on">${ic('check', 12)}</span><span>Checked</span></div>
          <div class="row sm"><span class="cb ind"><span style="width:8px;height:2px;background:var(--bg);border-radius:1px"></span></span><span>Indeterminate (3 of 12)</span></div>
          <div class="row sm" style="opacity:.45"><span class="cb"></span><span>Disabled</span></div>
        </div>
        <div class="hr"></div>
        <div class="rc on row" style="flex-direction:row;align-items:flex-start;gap:12px">
          <span class="cb on" style="margin-top:2px">${ic('check', 12)}</span>
          <div class="col sm grow" style="gap:2px"><b>Auto-update compatible minor releases</b><small>Only installs builds verified for Paper 1.21.4 on Modrinth or Hangar.</small></div>
        </div>
      </div>
    `),
  }),

  CommandInput: () => ({
    group: 'Forms',
    width: 960,
    height: 320,
    summary: 'Monocraft console command bar with prompt glyph, slash-autocomplete hint, and send trigger.',
    main: wrap(`
      <div class="sec"><h2>CommandInput</h2><span>Live server console input with green prompt, history hints, and quick send</span></div>
      <div class="code">
        <div class="row" style="padding:10px 14px;gap:10px">
          <span class="mc" style="color:var(--r-green);font-size:13px">&gt;</span>
          <span class="mc" style="font-size:13px">whitelist add <span style="color:var(--mute)">Steve_99</span></span>
          <span class="chip mc" style="margin-left:auto">Tab · complete</span>
          <button class="btn pri ico sm">${ic('send', 14)}</button>
        </div>
      </div>
    `),
  }),

  Field: () => ({
    group: 'Forms',
    width: 980,
    height: 460,
    summary: 'Structured form fields with labels, helper copy, focus ring, validation errors, and suffix units.',
    main: wrap(`
      <div class="sec"><h2>Field</h2><span>Consistent input geometry across Create Server, ServerSettings, and AdminSettings</span></div>
      <div class="box pad grid2">
        <div class="fld">
          <label>Server name</label>
          <div class="inp focus"><span>Halevi · Survival</span><span class="end"><span class="chip ok mc">OK</span></span></div>
          <small>Shown in the sidebar, home cards, and MOTD fallback.</small>
        </div>
        <div class="fld">
          <label>Memory limit</label>
          <div class="inp"><span class="mc">12288</span><span class="end mc">MiB</span></div>
          <small>Recommended 8–16 GiB for 30+ plugins.</small>
        </div>
        <div class="fld">
          <label>Subdomain</label>
          <div class="inp err"><span class="mc">my server!</span><span class="end" style="color:var(--bad)">${ic('warn', 15)}</span></div>
          <small class="err">Use lowercase letters, numbers, and hyphens only.</small>
        </div>
        <div class="fld">
          <label>Node allocation <span class="chip mc">Read-only</span></label>
          <div class="inp dis"><span class="mc">eu-central-1 · 194.163.140.22:25565</span></div>
          <small>Managed by node administrator.</small>
        </div>
      </div>
    `),
  }),

  RangeControl: () => ({
    group: 'Forms',
    width: 960,
    height: 360,
    summary: 'Resource sliders for RAM, CPU cores, disk quota, and player slots with Monocraft value readouts.',
    main: wrap(`
      <div class="sec"><h2>RangeControl</h2><span>Stepped sliders used in AdminCreateServer Step 6 (Size) and ServerSettings</span></div>
      <div class="box pad col lg">
        <div class="col sm">
          <div class="row"><b>Memory allocation</b><span class="chip in mc" style="margin-left:auto">12 GiB</span></div>
          <div class="track-wrap"><div class="track"><div class="fill" style="width:62%;background:var(--chart-1)"></div><div class="thumb" style="left:62%"></div></div></div>
          <div class="row"><span class="mc dim" style="font-size:11px">2 GiB</span><span class="mc dim" style="font-size:11px;margin-left:auto">32 GiB</span></div>
        </div>
        <div class="col sm">
          <div class="row"><b>View distance</b><span class="chip mc" style="margin-left:auto">12 chunks</span></div>
          <div class="track-wrap"><div class="track"><div class="fill" style="width:45%"></div><div class="thumb" style="left:45%"></div></div></div>
          <div class="row"><span class="mc dim" style="font-size:11px">4</span><span class="mc dim" style="font-size:11px;margin-left:auto">32</span></div>
        </div>
      </div>
    `),
  }),

  SearchPill: () => ({
    group: 'Forms',
    width: 980,
    height: 400,
    summary: 'Rounded search input with live top-matches dropdown (Marketplace header & Admin toolbar).',
    main: wrap(`
      <div class="sec"><h2>SearchPill</h2><span>Marketplace live search bar with debounced top-matches popover and Ctrl K shortcut</span></div>
      <div class="col sm" style="max-width:480px">
        <div class="inp pill focus">
          ${ic('search', 15)}<span>essentials</span>
          <span class="end"><span class="kbd sm">↵</span>${ic('x', 14)}</span>
        </div>
        <div class="pop" style="padding:6px">
          <div class="mit on">${logo('paper', 'logo')}<div class="grow"><b>EssentialsX</b> <span class="dim" style="font-size:12px">· Plugin</span></div><span class="mc dim">18.4M ↓</span></div>
          <div class="mit">${logo('paper', 'logo')}<div class="grow"><b>EssentialsX Chat</b> <span class="dim" style="font-size:12px">· Plugin</span></div><span class="mc dim">6.1M ↓</span></div>
          <div class="mit">${logo('fabric', 'logo')}<div class="grow"><b>Essential Commands</b> <span class="dim" style="font-size:12px">· Mod</span></div><span class="mc dim">1.9M ↓</span></div>
          <div class="hr"></div>
          <div class="mit dim" style="font-size:12.5px">Press <span class="kbd sm">↵</span> to search all results in Browse</div>
        </div>
      </div>
    `),
  }),

  Segmented: () => ({
    group: 'Forms',
    width: 960,
    height: 320,
    summary: 'Compact high-contrast segmented switchers for view modes, time ranges, and tabs.',
    main: wrap(`
      <div class="sec"><h2>Segmented</h2><span>High-contrast active pill switchers from MarketBrowse, Collections, and Charts</span></div>
      <div class="box pad row wrap lg">
        <div class="seg"><button class="on">Table</button><button>Cards</button><button>Compare</button></div>
        <div class="seg"><button>1h</button><button class="on">24h</button><button>7d</button><button>30d</button></div>
        <div class="seg"><button class="on">Collections <span class="mc" style="font-size:10px;opacity:.7">4</span></button><button>Watching <span class="mc" style="font-size:10px">12</span></button></div>
      </div>
    `),
  }),

  Select: () => ({
    group: 'Forms',
    width: 960,
    height: 440,
    summary: 'Solid-surface dropdown picker modeled after the Marketplace "For" server selector.',
    main: wrap(`
      <div class="sec"><h2>Select</h2><span>Solid var(--card) popover picker with jar logos, Monocraft metadata, and active checkmark</span></div>
      <div class="col sm" style="max-width:340px">
        <div class="inp focus">${logo('paper', 'logo')}<span>Halevi · Survival</span><span class="end"><span class="mc" style="font-size:11px">1.21.4</span>${ic('chev', 15)}</span></div>
        <div class="pop" style="padding:6px">
          <div class="cap" style="padding:6px 10px 4px">Check everything against</div>
          <div class="mit on">${logo('paper', 'logo')}<span class="grow">Halevi · Survival</span><span class="mc dim">Paper 1.21.4</span>${ic('check', 14)}</div>
          <div class="mit">${logo('fabric', 'logo')}<span class="grow">Cobblemon SMP</span><span class="mc dim">Fabric 1.21.1</span></div>
          <div class="mit">${logo('velocity', 'logo')}<span class="grow">EU Proxy</span><span class="mc dim">Velocity 3.4</span></div>
          <div class="hr"></div>
          <div class="mit">${ic('globe', 15)}<span class="grow">Any server (no filter)</span></div>
        </div>
      </div>
    `),
  }),

  ThemePicker: () => ({
    group: 'Forms',
    width: 980,
    height: 360,
    summary: 'Three-theme visual selector (Dark, Light, Charcoal) using AdminCreateServer choice cards.',
    main: wrap(`
      <div class="sec"><h2>ThemePicker</h2><span>Live theme cards previewing Dark, Light, and Charcoal surfaces</span></div>
      <div class="grid3">
        <div class="rc on">
          <div style="height:56px;border-radius:8px;background:#0a0a0c;border:1px solid #26262b;padding:8px;display:flex;flex-direction:column;gap:5px">
            <div style="height:8px;width:45%;border-radius:3px;background:#e4e4e7"></div>
            <div style="height:6px;width:75%;border-radius:3px;background:#3f3f46"></div>
          </div>
          <div class="row sm" style="margin-top:4px"><b>Dark</b><span class="chip ok mc" style="margin-left:auto">Active</span></div>
          <small>Default deep obsidian canvas</small>
        </div>
        <div class="rc">
          <div style="height:56px;border-radius:8px;background:#f8f9fa;border:1px solid #d4d4d8;padding:8px;display:flex;flex-direction:column;gap:5px">
            <div style="height:8px;width:45%;border-radius:3px;background:#18181b"></div>
            <div style="height:6px;width:75%;border-radius:3px;background:#a1a1aa"></div>
          </div>
          <b style="margin-top:4px">Light</b>
          <small>Crisp daylight paper contrast</small>
        </div>
        <div class="rc">
          <div style="height:56px;border-radius:8px;background:#18191d;border:1px solid #2e3038;padding:8px;display:flex;flex-direction:column;gap:5px">
            <div style="height:8px;width:45%;border-radius:3px;background:#e4e4e7"></div>
            <div style="height:6px;width:75%;border-radius:3px;background:#52525b"></div>
          </div>
          <b style="margin-top:4px">Charcoal</b>
          <small>Soft matte slate surfaces</small>
        </div>
      </div>
    `),
  }),

  ToggleGroup: () => ({
    group: 'Forms',
    width: 960,
    height: 320,
    summary: 'Multi-select filter pills for server loaders, catalog sources, and log levels.',
    main: wrap(`
      <div class="sec"><h2>ToggleGroup</h2><span>Multi-select filter chips used in MarketBrowse and Console log filters</span></div>
      <div class="box pad col">
        <div class="cap">Catalog sources</div>
        <div class="kinds">
          <button class="kind on">${logo('modrinth', 'logo')} Modrinth</button>
          <button class="kind on">${logo('hangar', 'logo')} Hangar</button>
          <button class="kind">${logo('curseforge', 'logo')} CurseForge</button>
          <button class="kind">${logo('spigot', 'logo')} SpigotMC</button>
        </div>
      </div>
    `),
  }),

  Toggles: () => ({
    group: 'Forms',
    width: 960,
    height: 380,
    summary: 'Switch rows and radio options used in Admin › Sources, ServerSettings, and Schedules.',
    main: wrap(`
      <div class="sec"><h2>Toggles</h2><span>Accessible switches and radio rows with Monocraft status tags</span></div>
      <div class="box">
        <div class="kv">
          <div>
            <div class="col sm" style="gap:2px"><b>Modrinth catalog source</b><span class="dim" style="font-size:12px">Include Modrinth plugins, mods, datapacks, and resource packs in Browse</span></div>
            <span class="sw on"></span>
          </div>
          <div>
            <div class="col sm" style="gap:2px"><b>Whitelist enforcement</b><span class="dim" style="font-size:12px">Only allow listed UUIDs to connect to Halevi</span></div>
            <span class="sw on"></span>
          </div>
          <div>
            <div class="col sm" style="gap:2px"><b>Allow Nether dimension</b><span class="dim" style="font-size:12px">Disabled during seasonal spawn events</span></div>
            <span class="sw"></span>
          </div>
        </div>
      </div>
    `),
  }),
};
