# H0rizon Panel: feature inventory (new app)

What the **new app** does, page by page, with the routes and permissions it uses and its edge cases. Keep it updated
when behaviour changes (CLAUDE.md rule 11). Tags as in CLAUDE.md.

The full target list, mapped to the design system, is the parity inventory in
[REBUILD_PLAN.md §2](../REBUILD_PLAN.md#2-parity-inventory). The retired v1 had its own FEATURES file; it lives in
`/home/ubuntu/h0rizon-v1/docs/FEATURES.md` and is only a reference for behaviour to port.

## Built in the new app (live on panel.ofekassiag.com since 2026-11-15)
- **Design system site (D-047, 2026-11-30)**: `/design` is a public viewer of `design-system/`: every component's
  preview (with states) in Dark, Light and Charcoal at Fit, 1024 or phone width, its README, the colour tokens and
  icons. The Marketplace components are captures of the live app.
- **Foundations (M0, 2026-11-15)**: npm workspaces `packages/core`, `packages/ds`, `web/`.
  - `packages/core`: v1's tested pure logic (Minecraft parsers, console, startup rules, schedules, firewall,
    permissions `can()`, WebSocket client, marketplace helpers, typed client from the live spec) plus `status.ts`
    (`describeStatus`, `lockReason`), `chunks.ts` and `api/retry.ts` (rate-limit-aware query retries). 174 tests (2026-11-16).
  - `packages/ds`: tokens and the artifact's CSS generated from pinned copies (`npm run sync:ds`, sha256-checked),
    Open Sans self-hosted, and React components on the artifact's classes: Icon, Button, IconButton, Kbd, Spinner,
    Dot, Chip, Tile, Field, Input, Checkbox, CheckField, Switch, SwitchRow, Segmented, ToggleGroup, SearchPill, Alert,
    EmptyState, Skeleton, ProgressBar, Tooltip, Tabs, Toast/Toaster, RichDialog, ConfirmDialog (type-to-confirm),
    Menu, Select, ThemePicker (Dark, Light, Charcoal; stored as `h0:theme`, applied before paint by `theme.js`).
    Phone rules: dialogs become bottom sheets, 44px menu rows, 16px inputs.
  - `web/`: TanStack Router (code-based route tree), TanStack Query (retry rules from core), Zustand, a typed i18n
    layer (`useT`, English source, Hebrew catalog for M8, `h0:lang`, `dir="rtl"`), MSW for tests.
    Routes at M0: `/` placeholder (now Home), `/ds` design-system gallery, not-found and route-error
    pages (one reload on stale chunks). (The M0 hand-off table to the classic panel was removed in A10.) `routes.test.ts` reads the Caddy copy so no route collides with Calagopus or stock paths.
  - Checks at M0: Biome clean; 173 unit tests; `tools/visual/ds.mjs` runs the gallery in 3 themes at 1440 and 390 px plus a
    dialog in a real browser: axe with colour contrast 0 serious/critical, no horizontal scroll [Verified 2026-11-15].
  - Entry script 119 KB gzip (budget 150 KB, enforced by the deploy script).

- **Shell (M1)** (`web/src/shell/`): title strip (Horizon mark → Home, back/forward, File/View/Help menus, Ctrl K
  search, bell, help), NavBar for the place (Home: Overview, Activity), rail (Home, Activity, Admin for admins, a
  tile per server with its state dot), account menu (account settings, theme, admin area, log out),
  phone bottom nav (Home, Activity, More) and the design system's phone rules. Ctrl K "Search all" (design system
  CommandPalette, round 4): scope tabs with counts (All, Servers, Actions, Players, Files, Marketplace; Tab cycles),
  servers, verb-first actions (console, start, restart, stop, back up, files, players, settings, only what the user
  may do), players online (the extension's status ping of up to 8 servers), files (the current server searched by
  name through its whole tree with Calagopus `files/search`, up to 4 other servers by file name too), Modrinth
  plugins and mods, and pages; all words must match and matches are marked. The quick look (`.cp2-p`, desktop only)
  shows the highlighted result: a server's state, uptime, software, players, address, node, CPU and memory with
  Console/Files/Players/Settings; a file's folder, size, age and its first lines; a player's servers; a listing's
  description and downloads. Prefixes: `>` console mode (a server chip to switch servers, completions from the
  console's command list, Tab completes, Enter sends with POST `command` and opens the server), `@` players, `/`
  files. Ctrl K help says "Search all". `?` shows shortcuts. A live region announces the page after navigation.
- **Sign-in (M1)** (`web/src/features/auth/`): split page (brand panel + form). Passkey first (discoverable unless
  the panel turns it off; RP ID checked against the host), password, Create account tab (Calagopus rules: username
  3–15 `[A-Za-z0-9_]`, password 8–512), Forgot password (never says whether the account exists), Turnstile in the
  `.cft` slot (interaction-only on sign in; a fresh widget after every failed submit), or the provider's own widget
  for reCAPTCHA v2/v3, hCaptcha, Friendly Captcha and Cap (`captchaWidgets.tsx`); a blocked script shows "try again".
  Server invites send the captcha too. Two-step check: App, Email (send, 60 s resend), Recovery (10 chars);
  auto-submits at six digits. `next` is same-origin only (`safeNext`).
- **Account gates (M1)**: verify-your-email (resend, "I’ve verified it") and set-up-two-step screens replace the app
  while Calagopus blocks other routes. Signed-out visits go to `/login?next=<path>` (never nesting `/login`).
- **Public pages (2026-11-16)** (`web/src/pages/public/`): `/status`, `/terms`, `/privacy`, linked from the sign-in footer; no sign-in needed.
- **Announcements (M3, 2026-11-16)** (`web/src/shell/Announcements.tsx`): the admin's Calagopus announcements as DS Alerts at the top of Home and the server pages (panel-wide plus the server's own), in the type's tone, dismissible by the stock rules, Hebrew when translated, safe Markdown. `GET /api/announcements`, `GET /api/client/servers/{server}/announcements` [Verified: openapi 1.2.9].
- **Branding (M3, 2026-11-16)** (`web/src/api/branding.tsx`, `@h0/core/branding`): the panel name, a custom icon (title strip, sign-in, favicon; light variant on the light theme) and banner (sign-in brand panel) from the admin's settings; the Horizon mark when none is set.
- **Motion**: sliding highlights on segmented controls, tabs, range pickers and the NavBar; sign-in/create-account slide; page fade-in; all off under reduced motion.
- **Server overview (M2, 2026-11-16)** (`web/src/features/server/`): ServerOverview preview: header with power group, live tiles, console card (level tabs, filter, Share to mclo.gs, commands), Usage and players chart, Instance, Players, Uptime, When players are online, Recent events. See "Server pages" below.
- **Home (M1, rebuilt to the HomeOverview preview 2026-11-15; players, backups, chart, uptime, heatmap, Coming up added 2026-11-16; restyled "Coded" 2026-11-29, D-044: cards in the server page's metric colours, stat cards with a badge and a picture (server status blocks, players line, today's memory line, backup slots), coloured server meters, memory warning above Your servers, chart with Memory, CPU and Players)** (`web/src/features/home/`): memory alert above 90 %, side column (Needs attention, Recent activity, Shared with me), Cards/List; greeting, servers online, memory, disk and nodes tiles; All/Running/
  Stopped filter; cards with status (install, suspension and power combined), CPU/memory/disk meters (amber above
  90 %), copy address, Start (needs `control.start`) or Stop with a confirm (`control.stop`); hidden while locked.
  Admins can include other users' servers. Resources refresh every 10 s while the tab is visible. Not yet: updates, picks, groups and bulk power (later milestones).
- **Server pages (M2, 2026-11-16)** (`web/src/features/server/`): a layout per server with one socket, the lock banner
  and the setup dialog; the overview's console (level tabs, filter, Share, ⋯ text size / timestamps / save / copy /
  pop out / clear, 1 000-line view, Jump to latest, power markers, command echo, completions, rejected commands);
  EULA and Java prompts (the EULA one from the console or, after a reload, `eula.txt` saying anything but
  `eula=true`; `files.create`, `startup.docker-image`, honouring `allow_overwriting_custom_docker_image`);
  usage card with four ranges and Network/Disk strips (shared hover); tiles highlight a measure; pop-out console at
  `/popout/:id`. Game files go through the game root (`.h0/active`).
- **Files (M3, built 2026-11-16, not deployed yet)** (`web/src/features/files/`, `/servers/:id/files?path=&tab=`):
  the FileManager preview. Header (server, space used, SFTP state), tabs Browse · Backups (count; the tab below) · Trash (count). Browse: path strip (from "Game files" on instance servers) with copy path,
  filter, refresh; table with folders first, natural name sort by Name/Size/Modified, type badges, "By" from the
  activity log, ⋯ menu (Open/Edit, Browse tables for SQLite files (A9), Download, Rename, Move, Archive or Unpack
  here, Copy path, Delete); checkbox
  selection with the glass selection bar (Download as an uncompressed .tar, Move, Archive, Delete, Esc clears); double-click or Enter
  opens; drop zone and drag-and-drop upload. New folder / New file / Rename / Move dialogs check names
  (`@h0/core/files` `nameError`, duplicates). Text files up to 4 MiB open in an edit dialog (Ctrl+S, "Save changes?"
  on close). Delete confirms and moves to Calagopus' trash (`permanent: false`); the Trash tab restores, deletes
  forever or empties (type "empty"). Side column: Storage (one bar split Worlds / Plugins / Logs / Other from
  `files/directory-sizes`), Quick access, Recent changes (file events in words), SFTP (host, `username.uuidShort`,
  copy buttons, Connect over SFTP dialog with an `sftp://` link). Uploads are resumable (`@h0/core/upload`: HEAD
  offset, PATCH chunks of 8 MiB with `Upload-Offset`/`Upload-Length`/`Upload-Complete`, 409 resync, expired-URL
  refresh, retries with backoff), three files at a time, with a progress card and Cancel. Every button checks the
  route's permission (`files.read`, `files.read-content`, `files.create`, `files.update`, `files.delete`,
  `files.archive`, `files.sftp`, `backups.read`, `activity.read`). Phone: no Advanced switch, icon New buttons,
  Name and ⋯ only, selection bar above the bottom bar with icons only.
- **Files, Backups tab (M3, 2026-11-16)** (`web/src/features/files/BackupsTab.tsx`, `?tab=backups`): the Backups
  preview. Tiles: Slots (pips against the server's backup limit), Storage (`backups/usage`), Next automatic. Table:
  lock, name with time and short checksum, size, status chip (In progress with live `backup progress` frames and a
  5 s poll, Completed, Failed), Restore / Retry / Cancel, ⋯ (Download as tar.gz, Rename, Lock/Unlock, Delete).
  Create backup (header, disabled while one runs) with name and paths to leave out. Restore confirms with the backup's
  name and age, takes a safety backup first when a slot is free (waits for it to finish), then restores with
  `truncate_directory: false` (rule 7). Automatic backups card edits or creates a Calagopus schedule (cron trigger,
  save-all, create_backup with ignored files). Permissions: `backups.*`, `schedules.*`.
  **Folders (plan §5, 2026-11-19)** (`BackupGroups.tsx`, Calagopus backup groups): a segmented row (All · N, one per
  folder) filters the table; New folder and the folder's ⋯ (Rename and keep rules: newest N, remove after N days;
  Delete folder, its backups stay and can be locked); a backup's ⋯ Move to folder…; Create backup picks the open
  folder. Permissions `backup-groups.*`, moving needs `backups.update`.
- **Files, Advanced view (M3, 2026-11-16)** (`web/src/features/files/Advanced.tsx`, `?view=advanced`, remembered as
  `h0:fm:view`; desktop only; History has "Changes since", a line diff of the picked version against the editor,
  A9): FileManagerAdvanced, using the whole window width and height (2026-11-17, no 1440px
  cap). Activity bar (Explorer, Search in files via `files/search`,
  Backups, Unsaved files with a count badge, editor settings), explorer tree loading folders on open (unsaved files
  marked M), editor tabs with unsaved dot (× on hover; closing asks Save / Don't save / Cancel), breadcrumb with the
  YAML key path, editor with line numbers, current line, syntax colours (`@h0/core/highlight`: YAML, properties,
  JSON, TOML), find (Ctrl+F, Enter/Shift+Enter, "1 of 2"), replace (Ctrl+H), go to line (Ctrl+G), quick open by name
  (Ctrl+P), Tab indents with the file's unit, Ctrl+S saves (toast), minimap, status bar (Connected, N unsaved, Ln/Col,
  indentation, UTF-8, LF/CRLF, language, "Restart to apply" after saving while running, with a confirm). Big or
  binary files open read-only with a notice; images open in a viewer (signed download URL, checkerboard, pixelated).
  Drafts: unsaved edits are kept per file in this browser (`h0:draft:<server>:<path>`) and restored after a reload,
  with a warning when the file changed on the server since. Under 1100px the explorer is an overlay.
- **Players (M4, 2026-11-16)** (`web/src/features/players/`, `/servers/:id/players`): the Players preview. Header
  (online of max, whitelist on/off), Import list (whitelist JSON or names), Add to whitelist; tabs Online,
  Whitelist, Operators, Banned, Everyone with counts and a Name/UUID search; table with pixel heads, op chip, UUID,
  session (from the console's join lines), last seen (usercache) and who banned, play time (`<world>/stats/<uuid>.json`)
  sorted most played first; the side card (head, op level, status, first joined, played, last seen, ban reason) with
  Message, Teleport, Make operator / Remove op, Kick and Ban… (confirm with reason) / Unban. While the server runs the
  page sends namespaced console commands (`minecraft:whitelist add`, `op`, `ban`, `kick`, `tell`, `tp`); while it is
  stopped it edits whitelist.json, ops.json and banned-players.json (UUIDs from the extension's Mojang lookup). All
  files are read under the game root. The NavBar shows the online count; the overview's "Manage" opens this page.
- **Worlds (M4, 2026-11-16)** (`web/src/features/worlds/`, `/servers/:id/worlds`, NavBar More › Worlds): the Worlds
  preview. Worlds are game-root folders with a `region` folder (Paper's `_nether`/`_the_end` folders join their
  world); sizes from `files/directory-sizes` (depth 2). level.dat (gzipped NBT, `@h0/core/minecraft/nbt` +
  `world.ts`) gives seed, spawn, border, difficulty, game mode, hardcore, version, generator type and game rules.
  Default world card: Loaded chip, "Saved …" from level.dat's time, dimension tabs with sizes, a region map (one cell
  per region file, border, spawn, online players' positions from playerdata, zoom, coordinates under the pointer,
  full-map dialog), legend, facts, Download (.tar), Back up now, Reset <dimension>… (stopped server only, optional
  backup first, type the world name; region/entities/poi go to the Trash; same seed). Other worlds: Load (sets
  `level-name`, restarts when running). New world (name, type, seed → `level-name`, `level-type`, `level-seed`).
  Upload world (zip, resumable, unpacked into the game root). Game rules: four common ones with friendly names and
  "All N" (search), changed with `/gamerule` while the server runs.
- **Schedules (M5, 2026-11-16)** (`web/src/features/schedules/`, `/servers/:id/schedules`, NavBar Schedules): the
  Schedules preview. Timeline (24 hours or 7 days) with a coloured lane per schedule, run marks or ticks, past runs
  dimmed, the quiet window from 4 weeks of player history, Now, and Coming up. Filter tabs (All, Restarts, Backups,
  Commands, Paused) and Find; rows with the step chain, last result (and failing step), next run, an on/off switch
  and a menu (Edit, Run now, Duplicate, Delete). Best time to restart (players per hour), Recent runs with the
  latest failure. New schedule: templates (Nightly restart at the quietest hour, Regular backups, Announcement,
  Opening hours, Lag clean-up, Blank). Editor: name and colour, When (hourly, daily, weekly days, cron), Then in
  order (add, insert, edit, move, remove; command, power, backup, wait), Only if the server is running or any
  Calagopus condition (More checks: nested All / Any / Not, uptime, usage, files, variables; 2026-11-20, A4), Next runs,
  Run now, Delete, Ctrl S. Saves with core schedule and step routes (only changed steps are patched).
- **Admin area (M6 started, 2026-11-16)** (`web/src/features/admin/`, `/manage`; rail Admin and account menu ›
  Admin area): the "Inset" shell (owner 2026-11-27, D-041): the sidebar on the window with
  the area switcher (Admin / Panel / Marketplace), node health card, folding sections remembered per browser, arrow
  keys and the account row; the page in a raised card whose header has the sidebar toggle (Ctrl B: icons only,
  remembered), where you are, search, alerts and help; a sheet from the left on phones. Overview: Needs attention (unreachable or
  maintenance nodes, failed installs and restores, marketplace queue; Mark all read per browser), KPI tiles, servers
  by state (open the filtered list), Players online (extension history summed over up to 40 servers; 24 h / 30 days
  / 90 days), Backup runs (today, 7 and 30 days), Node health (CPU, memory, disk meters from each node's live stats),
  Recent admin activity, Setup checklist (SMTP, captcha, a backup configuration per node, the H0rizon egg, the
  extension) and Updates (panel and Wings, Recheck). Alerts page; Activity (shared activity table). Servers (T1):
  search, Status / Node / Egg filter chips, table with state first, owner, node, egg, address, memory meter, tags,
  row menu (Open, Open in panel, power, Suspend, Transfer, Delete with typed confirm), pager and the
  bulk bar (start, restart, stop, suspend, delete). A server (T2): header with power and Open in panel, live strip,
  Overview (usage chart, owner / node / egg cards, danger zone, facts), Build & limits (save bar; Swap Off / Up to … MiB / Unlimited, which sends -1, also on Create server, A6), Startup. Users (T1)
  and a user (T2: verify email, send password reset, turn off two-step, suspend; owned servers; activity).
  Settings (T3, `/manage/settings/$section`): General, Branding, Accounts & sign-up (with per-account caps), Passkeys,
  Servers (what owners may do, caps, file manager limits), Email (SMTP with Send test), Email templates (edit, preview
  with sample values, reset to default), Captcha (all six Calagopus providers, checked before save), Activity & privacy, Rate limits (tries per window, each
  sent whole), Storage, Updates, Player history; `.frow` rows, a save bar that counts changed fields, and PUT
  `/api/admin/settings` with only the changed fields [Verified: openapi 1.2.9, every field optional]. Secrets (SMTP
  password, captcha secret key) are write-only: "Set" / "Not set", Replace in a masked dialog, Remove; the stored
  value is sent back unchanged otherwise and never rendered. Read-only without `settings.update`.
  Admin search and alerts (AdminSearch): in the admin area Ctrl K searches Servers (name, short id, IP:port), Users
  (name, email), Nodes, Eggs and Pages (every admin page and Settings section), each row with its type tag; groups
  the admin may not read are left out. The bell opens the alerts popover (unread dots, Mark all read, each row opens
  its page; the same alerts as Overview › Needs attention).
  Extensions (`/manage/extensions`): each extension's status (on, off, off after restart, removed after restart,
  waiting for a build, failed with the reason), version and the panel version it was built for. The owner (root
  admin, management not switched off) can add an archive (licence shown first), turn one on or off, remove one
  (typed package name, optional table removal), build (pipeline staged → build → ready to restart, Stop build, the
  tailing build log) and restart the panel (typed "restart"). H0rizon's own extension can't be turned off or
  removed there. These controls only appear when the panel runs in the official heavy image; in the H0rizon fork
  image (extensions compiled in) the page lists what the panel was built with and says changes go through a deploy. Agents still never press these without the owner (CLAUDE.md rule 2). The sidebar header shows the
  H0rizon extension's version.
  Database agents (`/manage/database-agents`, round 4): Hosts (kinds, memory/disk meters, New databases and
  Maintenance switches, a row opens in place with Overview (the machine, its databases, Upgrade), Backups (clear
  failed, retry deletions) and Configuration (the agent's config as YAML, secrets blank); Add/Edit, Test, Show token,
  Make a new token shown once, Remove) and Templates (Offered switch, New/Edit with `key = value` images, environment
  and volumes, Duplicate, Update its databases, Delete).
  Backup policies (`/manage/backup-policies`, round 4): policy cards (schedule in words, covers, keeps, stored on,
  backups, last run bar), on/off, Run now / Stop, Runs in place (a run opens to each target and why it failed or was
  skipped), What it covers (nodes, locations, and single servers or database agents), New/Edit with
  schedule presets and retention, Delete with optional backups (typed).
  Health and updates (`/manage/system`, round 4): the check-up strip (panel version vs the newest, the worst NTP
  offset against 500 ms, migrations applied incl. extensions', node clocks and unreachable nodes), Updates (panel,
  Wings, database agent, extensions with change notes, nodes behind with links), Check for updates, Version
  history (timeline), Debug logging switch, Telemetry (the full report, folded).
  Backups (`/manage/backups`): backup targets with storage kind, last 30 days (successful of all, a dot for
  failures), data stored, paused; New target, Edit (disk, S3, restic and the rest; secrets write-only), Duplicate,
  Delete, and a target page (`/manage/backups/<id>`). Storage credentials are never shown.
  Nests & eggs (`/manage/eggs`): eggs grouped by nest with author, images and servers using them, search; New nest,
  New egg, Import, nest menu (edit, delete), row checkboxes with a bulk bar (export, move, delete); an egg page with
  startup commands, images, facts, Variables (default, rules, what owners may do; reorder, duplicate; secrets
  masked), Settings (including done patterns, features, deny list, config-file parsers) and the Servers using it;
  egg menu: export, duplicate, move, update from its link or repository, delete.
  Marketplace curation (sidebar Marketplace › Featured, Flags, Sources): Featured (projects per home section and
  category, reorder, remove, add), Flags (malicious / vulnerable / deprecated per project or version, with a note),
  Sources (Modrinth and Hangar on; the CurseForge key write-only: Set / Replace / Remove). Extension
  `/api/admin/h0rizon/market/{featured,flags,curseforge}` [Verified: extension src/routes/admin.rs].
  **Official presets** (`/manage/market/presets`, round 4, owner answer 3): two big cards pick how to make one.
  *Start from scratch* opens a builder on the page (name, version, one line; Paper, Purpur, Fabric or Vanilla and a
  Minecraft version from MCJars; plugins, mods or data packs found in the catalog, each pinned to its newest release
  for that version; game mode, difficulty, PvP, most players and the server-list message) with the card it will
  become beside it. *Copy a server* picks any server and the whole server or one instance, then opens the Publish
  wizard. Either way the preset is published, approved and marked Official at once. Below, every public preset with
  an Official switch. Manifest built by `@h0/core/presetMaker` [Verified: extension manifest.rs rules].
  **Badges** (`/manage/market/badges`, round 4, owner answer 4; needs the next extension install): a workbench with
  the badge list on the left (reorder; Staff pick, Verified, New and Popular are built in and can be renamed and
  recoloured, not removed) and the picked badge on the right: name, colour swatches, icon grid, a live card preview
  and "Wears it" (Modrinth, Hangar or CurseForge projects by id, shown by title, or server presets picked by name).
  **Home layout** (`/manage/market/layout`): the marketplace home drawn as ghost shelves: move, rename, hide, and
  turn the featured slideshow off. Both keep a draft with a save bar. Cards, browse rows and item pages wear the
  badges; presets marked Official show an Official tag. Extension `GET|PUT /api/admin/h0rizon/market/{badges,layout}`,
  `GET /api/client/h0rizon/market/{badges,layout}` [Verified: extension src/routes/showcase.rs].
  Self-serve (`/manage/selfserve`, sidebar H0rizon › Self-serve): on/off, node, egg, memory, disk, CPU, port range,
  backups and schedules for self-served servers (checked like the extension before saving), and quotas per person
  (change, remove, give someone one). Settings › Player history switches the extension's player-count recorder.
  `/api/admin/h0rizon/{selfserve,quotas,player-history}` [Verified: extension src/routes/admin.rs].
  Announcements (`/manage/announcements`, Settings › Announcements): list (showing / scheduled / off, kind, who sees
  it, window) and the editor (kind, title, Markdown text, show it, from/until in local time, dismissible) under a live
  preview that is the exact Alert people see; Publish or save only changed fields; Who sees it (locations, nodes,
  backup targets, eggs), translations, dismissible until; Duplicate; delete. `/api/admin/announcements*` [Verified: openapi 1.2.9].
  Mounts (`/manage/mounts`): list with New / Edit dialog (name, description, node folder → path in the server, read
  only, owners can add it; absolute paths only), Duplicate, Delete, and Nodes and eggs… for where it may be used.
  `GET/POST /api/admin/mounts`, `PATCH/DELETE /api/admin/mounts/{mount}` [Verified: openapi 1.2.9].
  Databases (`/manage/databases`): database hosts (kind, public address) with switches for taking new databases and
  maintenance (one field per PATCH); `credentials` is never rendered.
  `GET /api/admin/database-hosts`, `PATCH /api/admin/database-hosts/{database_host}` [Verified: openapi 1.2.9].
  Add database host / Test / Delete: `POST /api/admin/database-hosts` (credentials `{type: 'details', host, port,
  username, password}`), `POST …/{database_host}/test`, `DELETE …/{database_host}` {force: false} [Verified: openapi
  1.2.9; backend refuses deleting a host with databases unless forced].
  Nodes and eggs… (Mounts, Devices): `GET /api/admin/{mounts|devices}/{id}/nodes` and `/nest-eggs`; changes via
  `POST/DELETE /api/admin/nodes/{node}/{kind}` and `/api/admin/nests/{nest}/eggs/{egg}/{kind}` [Verified: openapi 1.2.9].
  Devices (`/manage/devices`): list with New / Edit dialog (device on the node → in the server, read / write / make
  device files, owners can add it), Duplicate, Delete, and Nodes and eggs… for where it may be used.
  `GET/POST /api/admin/devices`, `PATCH/DELETE /api/admin/devices/{device}` [Verified: openapi 1.2.9; `^[rwm]+$`
  from shared/src/models/device.rs].
  Egg repositories (`/manage/egg-repositories`): list (address without credentials, egg count, last synced,
  Auto-sync switch), Sync now, Edit (sign-in sent only when replaced), Delete, New repository (public, username and token, or SSH key: EggRepositoryCredentials),
  Eggs and install (`GET …/{egg_repository}/eggs`, `POST …/eggs/install {egg_uuids, nest_uuid}`). `GET/POST /api/admin/egg-repositories`, `GET …/counts`, `PATCH/DELETE …/{egg_repository}`,
  `POST …/{egg_repository}/sync` [Verified: openapi 1.2.9].
  Server page Preset tab: the extension's `GET /api/client/servers/{server}/h0rizon/market/presets/applied?target`
  (preset, version, latest version and update flag, applied time, each file's drift: unchanged, edited, missing); on
  multi-instance servers an inline Select picks the instance (the active one first).
  Server page tabs Instances / Content / Players / Egg / Activity: the panel's own sources (files API for instances,
  extension `market/installed` and `minecraft/status`), `GET/PUT /api/admin/servers/{server}/variables` [Verified:
  openapi 1.2.9] and `GET /api/client/servers/{server}/activity`.
  Server page tabs Mounts & devices / Install log: `GET/POST /api/admin/servers/{server}/{mounts|devices}`
  ({mount_uuid|device_uuid}), `…/available`, `DELETE …/{mount|device}`, `GET …/logs/install?lines` (text)
  [Verified: openapi 1.2.9].
  Server page tabs Network / Databases / Backups: `GET/POST /api/admin/servers/{server}/allocations`, `PATCH/DELETE
  …/allocations/{allocation}`, `GET /api/admin/nodes/{node}/allocations/available`, `GET …/servers/{server}/databases`
  (password never rendered), `GET …/servers/{server}/backups` [Verified: openapi 1.2.9].
  Server transfers (Servers): one `POST /api/admin/nodes/{source}/servers/transfer` per source node (servers by uuid,
  target, allocation_mode preserve_ports or random_all, backups, archive format, compression level and parallel
  streams, preselected to the stock tar_zstd / good_speed / 0), progress from `GET /api/admin/nodes/{node}/transfers` and the server's `is_transferring` and node
  [Verified: openapi 1.2.9; stock ServersTransferModal.tsx].
  Egg Settings and variables: `PATCH /api/admin/nests/{nest}/eggs/{egg}` (changed fields only), `POST …/variables`,
  `PATCH/DELETE …/variables/{variable}` [Verified: openapi 1.2.9].
  Import egg (Nests & eggs): JSON or YAML egg file, pasted text, or links (`POST …/eggs/import/url`); posted as parsed (`POST /api/admin/nests/{nest}/eggs/import`);
  a duplicate name updates that egg instead (`POST …/eggs/{egg}/update/import`) [Verified: openapi 1.2.9; backend
  nests/_nest_/eggs/import/mod.rs refuses duplicate names].
  Create user (Users): Dialog posting `POST /api/admin/users` {username, email, role_uuid, admin, password |
  send_email, language} [Verified: openapi 1.2.9; shared/src/models/user/mod.rs].
  Node private network: `GET/POST/PATCH/DELETE /api/admin/nodes/{node}/tunnel` {host, port} (AdminNodeTunnel,
  TundraStatus) [Verified: openapi 1.2.9].
  Node Settings tab (`/manage/nodes/<id>`): node fields saved as one PATCH of what changed; Wings version with
  Upgrade [Verified: openapi 1.2.9 PATCH /api/admin/nodes/{node}, GET/POST /nodes/{node}/upgrade (UpgradeStatus)].
  Node Configuration tab: Wings' config.yml read live from the node (`GET /api/admin/nodes/{node}/config` →
  {config, locked_paths}) and edited as YAML; secrets (token, registry and log-driver passwords, restic env) are
  blanked and locked paths taken out before anything renders, and Save sends a JSON merge patch of only what changed
  (`PATCH …/config` → {applied}; Wings merges it) [Verified: panel 1.2.9 config.rs, wings-api extra.rs, wings
  routes/api/update.rs]. Node token: "Make a new token…" (typed confirm) → `POST /nodes/{node}/reset-token` →
  {token_id, token} shown once (D6) as the two config.yml lines; the current token (GET /token) is never fetched.
  Node onboarding: Add node dialog (POST /api/admin/nodes) → the node page with Connect Wings: an enrollment command
  `calagopus-wings configure --panel-url <panel> --enroll <code>` shown once (POST /nodes/{node}/enrollment), or a
  pairing code from a waiting Wings (POST /nodes/{node}/pair) [Verified: openapi 1.2.9; stock NodePairingSection.tsx,
  lib/domain/node.ts].
  Settings › Storage (`/manage/settings/storage`): folder on the panel or S3, with the S3 secret key write-only;
  switching does not move files already uploaded [Verified: backend settings.rs]. `PUT /api/admin/settings`
  `storage_driver`.
  Egg configurations (`/manage/egg-configurations`): ordered list with "Applies to" and "Changes" in words, New /
  Edit dialog and Delete (`GET/POST /api/admin/egg-configurations`, `PATCH/DELETE …/{egg_configuration}` [Verified:
  openapi 1.2.9]); combined and/or/not rules, port deployment and page order edited as checked JSON; Duplicate.
  Assets (`/manage/assets`): the panel's public files by folder, with Upload (several at once, into the open folder),
  Copy link, Open and Delete; 100 per page with Previous / Next past that (A7). `GET /api/admin/assets`, `PUT /api/admin/assets`
  (multipart), `POST /api/admin/assets/delete` [Verified: openapi 1.2.9, backend routes/api/admin/assets].
  Sign-in providers (`/manage/sign-in-providers`): each OAuth provider with switches for on and shown on the sign-in
  page (one field per PATCH); the client secret is never rendered. New provider, and a provider page
  (`/manage/sign-in-providers/<id>`) with its settings (secret write-only), role mappings and the people linked.
  A mapping's When is a rule builder for every Calagopus matcher: Everyone, Nobody, All / Any / Not groups nested
  three deep, scopes granted, and field present / is / contains / starts with / ends with on a JSONPath, read from
  the user info or one of the provider's extra info addresses (2026-11-20, A5).
  Roles (`/manage/roles`): list (people, admin and server permission counts, two-step required), New role and
  Duplicate, and a role page (name, description, require two-step, the PermissionMatrix for admin permissions and for
  server permissions, save bar, delete with typed confirm). `/api/admin/roles*` [Verified: openapi 1.2.9].
  Locations (`/manage/locations`): list with nodes, servers and backup target per location; New / Edit in a dialog
  (name, description, backup target); Delete only when no node uses it. `/api/admin/locations*` [Verified].
  Nodes (T1/T2, `/manage/nodes`): list with state (online, maintenance, unreachable), location, address, servers, CPU
  and memory/disk meters, search, row menu (Open, Maintenance with confirm / End maintenance, Duplicate, classic
  admin), Wings settings… for several nodes at once; a node with live strip, Overview (its servers with state,
  bandwidth, what is given to servers, facts), Allocations (all/free, add ports and ranges, edit IP/alias in bulk,
  remove free ones), Backups, Databases, Logs, Settings (with the private network and its metrics) and
  Configuration (config.yml, new token).
  All servers (2026-11-23, D-039, the "Focus" page): a sentence says the fleet's state ("24 servers on 3 nodes. 18 are
  running, 4 are stopped and 2 need you."); each phrase filters (the nodes phrase picks nodes), counts roll when they
  change. A segmented bar has
  a segment per server (needs you amber, running green, stopped red, as the sentence colours them; buckets past 120); clicking one opens it. The toolbar has
  search (`/`), + Filter (status, node, egg) with chips, Views (your saved views, the ones admins share, Save or
  manage), Group by (status, node, location, egg, owner: folding group
  rows, select a whole group) and Sort (name, memory, status); filters live in the URL (`?view=`, old `?state=`
  links still work). Rows show the server logo (its favicon, else initials), status badge (with "Restarting…" etc.
  the moment a power action is sent), software (its bundled logo, vanilla's for a bare Minecraft version, the name in the Minecraft-style
  Monocraft font), Update and Instances badges (Update asks in a popover by the badge: the installed build, each newer stable build on a
  track and the newest, whether the server stops, Not now / Update, then a done state with Open console; then installs the newest stable build of the active
  instance's software and version, as the server's Software settings do, and starts it again if it was running),
  players, owner (hover card with their server count), address (click to copy: the icon turns into a check) and memory; right-click or ⋯ opens the row menu. Clicking a row opens the
  Focus sheet, a drawer that slides over the page from the right (26rem, full width on phones; Base UI's Drawer from
  shadcn.io): a sentence about the server, its one fix if it needs you, CPU and Memory tiles with live area graphs like the
  server Overview's (the last 10 minutes, filled from the panel's resource history at once), Disk and Players tiles (players
  over the last 24 hours), uptime over the last 7 days, an alerts bell (crash, memory over 80/90/95 %; extension 1.6),
  details (address copies on click), for a proxy the servers behind it, and power buttons; the name is in Fraunces
  and the first open slides in like every other; ↑↓ move, Enter opens the server, Esc, the backdrop or a swipe right close it. Create server sits in the header; Views › Save or
  manage opens Saved views, where the current filters are saved as a view (optionally shared with
  admins) and views are renamed, shared, deleted or copied. With no servers at all the page shows only the title and
  shadcn's Empty state with no surface of its own (server icon, No servers yet, Create server); a filter that
  matches nothing shows "No results for these filters" with Clear filters. The page uses the design system's Open Sans. The pill bar appears only while rows are
  selected, pinned to the bottom of the screen however short the list: it rises from the bottom and sinks away when the selection clears (a fade under reduced motion), with
  the bulk actions (Start, Restart, Stop, Update when any selected server has a newer build, Suspend, Transfer,
  Delete, Kill, Move to H0rizon, Clear) and a rolling
  count. Players, versions, icons and views need extension 1.4; without it they degrade quietly.
  A proxy (Velocity, BungeeCord, Waterfall) has the servers its config lists drawn right under it with a tree line
  (read from its velocity.toml or config.yml and matched by port and host). In the admin sidebar Servers is one item
  without sub-tabs.
  Bulk actions on the server list run in the progress tray (one row per server with its result; minimise, close when
  done). A server's Owner card has Change owner (user picker; `PATCH owner_uuid`).
  Create server (Servers › Create server; the owner's "Focus" wizard on shadcn + ReUI, D-038, 2026-11-22): one
  question per screen with a segmented progress bar: name; game (eggs, the H0rizon egg first and preselected);
  owner (search); node and address (location, nodes with free memory, maintenance/deployment-off/unreachable can't
  be picked, the first free address preselected); software; size (Small, Medium, Large or Custom sliders, backups,
  databases); review (each line jumps back; image picker when the egg has several). Picking moves on by itself,
  Enter continues, Back steps back. Software (H0rizon egg) is the **Ruler** step (owner,
  2026-11-25): start from a Software, a Modpack or a Preset. Software: pick it by its logo (Plugins, Mods, Vanilla,
  Proxy), then the version on a timeline that slides under a fixed pointer in the middle and fades out at both edges,
  with every MCJars version on it (drag, trackpad, tap a version, arrow keys, Home/End); a big readout shows the pick,
  its release date and Java; the build steps with ‹ ›; Snapshots switches the timeline to snapshots. Modpack: one
  search over Modrinth, CurseForge, FTB and ATLauncher together (no source switch; up to 6 per source, interleaved),
  each card labelled with its source and with "View in marketplace" (opens the pack's marketplace page in a new tab;
  2026-11-26). A source that fails is named under the list and the others still show. **Upload a modpack zip**
  (2026-11-27; since the same day a popover from **Upload zip** by the start switch, styled like the All servers
  Update popover: what a zip can be, Browse Technic / Choose zip, then a done state with Undo / Take me there; or drop
  the zip anywhere on the dialog on this step, with a drop overlay; icon-only on phones): for Technic packs (Technic's API answers this server with a Cloudflare challenge) or any
  pack's server files, downloaded in the owner's browser. The browser reads the zip's file names (never its contents)
  to preselect the loader (Forge, NeoForge, Fabric, Quilt) and Minecraft version; the owner can change both, and a
  version MCJars lacks is cleared and named. CurseForge and Modrinth exports are refused (they list their mods instead
  of holding them); a Technic client pack is allowed with a warning about client-only mods. After Create the zip is
  uploaded into the first instance and unpacked by Wings before the loader is downloaded over it (a progress row with
  the upload percentage). No checksum: the file is trusted because the owner picked it. The popover says many
  Technic packs are on Modrinth or CurseForge too, and links to technicpack.net. The newest version that runs on a loader the panel installs (Fabric, Quilt, Forge,
  NeoForge) picks the loader and Minecraft version, and after Create the pack's mods and configs install into the first instance (a progress row;
  ATLauncher packs also unpack their `extract` archives, then Configs.zip; a pack the panel can't install says why). The first
  instance is always named "Default" (folder `default`); the owner renames it on the Instances page. Preset:
  marketplace presets. The dialog's width and height ease between steps. The image follows the version's Java. Other eggs show their editable variables instead. A **proxy**
  (Velocity or BungeeCord) picks the owner's other servers in try order (first = lobby), outside addresses and
  modern/legacy forwarding; on Create, after the first instance installs, the panel writes the forwarding secret and
  `velocity.toml` / `config.yml`, turns forwarding on in each server (`paper-global.yml` or `spigot.yml`,
  `online-mode=false`) and restarts the running ones one by one, with a row per server. `POST /api/admin/servers`
  with `start_on_completion: false` [Verified: openapi 1.2.9].
  Marketplace moderation (`/manage/market`, sidebar H0rizon › Marketplace with the waiting count): the queue
  page (waiting, reports open, oldest and average wait; Queue and Reports tabs; Find) and the review dialog
  (card as it will look, gallery, checks, what changed since the published version, changelog, publisher card with
  verify / suspend, reports, Approve / Hide / Reject with a note and quick reasons, Skip, J / K / A keys).
  Reports: resolve with a note, optionally hiding a reported review. Extension routes `A/queue`,
  `A/presets/{id}/{approve|reject|remove}`, `A/reports/{id}/resolve`, `A/reviews/{id}/hide`,
  `A/publishers/{uuid}/{action}` [Verified: extension src/routes/presets.rs, community.rs].
  Every admin page is in the new app, with no links to the classic admin (A10).
- **Activity (M5, 2026-11-16)** (`web/src/features/activity/`): one activity table (design system Table: search,
  Type facet, Person facet, Export CSV of the page, rows per page, first/previous/next/last) shared by the server
  page `/servers/:id/activity` (NavBar More › Activity; the Overview's Recent events and Files' Recent changes link
  here) and the account page `/activity` (Home NavBar Activity, rail, phone nav, palette). Rows: a state dot, a
  readable label with the raw event key, who (user, Schedule or System; Web, API, "as" an impersonator), the detail
  from the event data, IP (account) and relative time. Search, page and person are sent to Calagopus (`search`,
  `page`, `per_page`, `user`); the Type facet narrows the loaded page.
- **Account (M5, 2026-11-16)** (`web/src/features/account/`, `/me`, account menu › Account settings, File menu,
  palette): composed like Settings (section index that follows the scroll). Profile (picture upload/remove,
  username, first and last name; Save appears when changed), Email & password (verified chip, resend verification,
  change email with password, change password with confirmation), Two-step sign-in (authenticator app with a QR
  code, the secret and recovery codes to copy or download; turn off with a code; email codes on/off), Passkeys
  (add with the browser's passkey prompt, rename, remove with password), Sessions (device from the user agent, IP,
  this device, sign out one or all others), Connected accounts (connect via the provider, disconnect), SSH keys
  (paste or import from GitHub, GitLab or Launchpad; rename, copy fingerprint, remove), API keys (create read-only
  or "everything I can do", allowed IPs; the key is shown once; on/off, new secret, delete). The required two-step
  gate now sets up an app, passkey or email codes in place instead of sending you to the classic panel.
- **Marketplace Worlds (2026-11-21, Phase B, live)**: the Worlds pill opens once a CurseForge API key is
  set (Admin › Marketplace › Sources); until then it stays "soon" as in the preview. The extension's `categories`
  only list CurseForge for `world` with a key, and that is what the pill reads (`MarketShell.tsx` `useWorldsOn`).
  Its count and the browse rows come from the CurseForge search; no Loader or Platform filters, Minecraft version and
  Only compatible still apply (a world has no loader, so only the version is compared). Installing a world asks
  **Add as a new world** (an optional folder name, checked like the extension's `valid_world_name`; empty = named
  after the download; the engine then says to set `level-name`) or **Replace the current world** (the engine takes a
  backup and keeps the old world in the restore point; the button stays off until the server's name is typed and
  while the server runs, checking again every 5 s).
- **Marketplace, 2026-11-17 round** (owner: "same layout as the design system", Spigot, merge cross-platform items):
  category pills with counts, shelf hints and See all, the Server presets shelf and a Presets page (View → New
  instance on the target server with that preset, `/servers/:id/instances?preset=`), Installed badges and Open on
  cards. Plugin browse asks Modrinth, Hangar (extension) and SpigotMC (Spiget, in the browser) at once and merges the
  same project into one row with the platforms it's on; a merged row installs through the engine from Modrinth or
  Hangar, a SpigotMC-only one downloads into `plugins/` with `files/pull` (`Spigot.tsx`), external or paid ones link
  to SpigotMC. `/market/spigot/:id` is a SpigotMC item page (text description, tested versions, Install, Open on
  SpigotMC). Item pages show cleaned descriptions (`marketText.ts`), whole screenshots, versions for the target's
  loaders, a Dependencies container and every platform the project is on; Browse has one search box and Loader /
  Platform / Minecraft version filters.
- **Marketplace "Console + Storefront" (2026-11-29, D-046, phase 1)**: Discover / Browse / My library tabs and a For
  <server> pill; Discover has a pixel hero, kind tiles, Recommended, the admin's shelves and Trending this week in the
  Minecraft face with kind chips; Browse has Views, Server software (REC for what fits), Platform, Category with
  include and exclude, all Minecraft releases plus snapshots, and a table (verdict, runs on, Minecraft range,
  downloads, updated, sources); item pages have a banner, the latest version in the title and an Install <version>
  card. Exclude filters the page the sources return (their searches can't exclude).
  **Phase 2 (2026-11-30, live):** admins press Edit Discover to edit the page in place (move, hide, rename,
  delete, Add a section here; Publish, Discard, Reset to default); custom sections hold hand-picked projects with
  notes or a rule; the hero can show picked slides; Trending is Automatic (download gains over a week or month with
  places moved), Hand-picked, or Pins + automatic.
  **Phase 3 (2026-11-30, live):** admins get a Moderation tab in the Marketplace bar (with a count): Reports
  (remove a review, stop its author reviewing, block an add-on, remove a preset, suspend a creator, or dismiss),
  Held reviews (Publish or Reject), Submissions (presets scanned against blocked add-ons; approve or reject), Blocked
  (add-ons nobody can install, people who can't review), the Audit log, and Rules (hold reviews with links, a word
  filter, only people who installed it can review, SpigotMC reviews on or off). A held review shows only to its
  author as "Waiting for a moderator". SpigotMC plugin pages show SpigotMC's reviews with the author's replies.
  **Phase 4 (2026-11-30):** every Marketplace page matches the prototype (CHANGELOG). Anyone signed in can vote on
  add-ons (pixel arrows on cards, rows and pages), Watch an add-on (a notification when a new version comes out,
  checked every 6 h; list in the Watching tab and Browse's Watchlist view), Save add-ons into collections (Collections
  tab and page), and see what is often installed together on their servers. Browse adds filters, columns, cards,
  compact rows, selection with Compare, and keyboard keys.
- **Marketplace reliability audit (2026-12-18):** Marketplace search covers all add-on categories and presets; Browse
  paginates the deduplicated, sorted loaded result window and can expand it as needed. Healthy providers remain
  usable when another provider fails. Installed and watched add-ons come from their records, with availability and
  retry feedback. The server selection is shared everywhere and compatibility is short-lived and target-specific.
  Server presets have details, filters and page navigation; the Installed tab shows installed content, updates
  and history across servers. Install jobs show live progress, restart requirements and recovery actions, and
  keep updating across navigation. Discover defers lower shelves. The mobile filter disclosure, mobile Install
  actions, contrast, image fallback, keyboard search/picker, and Hebrew/RTL primary navigation were improved.
- **Marketplace (M4, 2026-11-16)** (`web/src/features/market/`, `/market`, `/market/:provider/:id`, side rail
  Marketplace): MarketplaceHome with search (`/` focuses it), Install into (servers and their instances, from the
  engine's targets, remembered per browser), category pills, a featured hero (rotates every 7 s, pauses on hover and
  under reduced motion), shelves from the extension's home feed with a verdict per card (Works on …, Not marked for
  …, Fabric only, Installs as a new instance), and Browse (CATEGORY genres from the extension's `categories`
  (v1.3: any ticked one matches; a source that can't filter by a ticked genre is not asked, SpigotMC never while
  one is ticked), loader from the target, Minecraft version, Only compatible, inner search, sort, pages of 20). MarketItemPage: header, Overview (safe Markdown), Gallery, Versions,
  Dependencies (the provider's list, requirements from our own known list such as Vault for EssentialsX, and names the
  description mentions, marked as read from the text), Install card with the verdict, Details. InstallDialog: Install into, the engine's plan as the
  verdict (blocked, incompatible, conflicts, dependencies, warnings), required and optional dependencies, Install
  starts the job and follows it. Content's Browse marketplace opens it. Creator pages (2026-11-17,
  `/market/creators/<provider>/<id>`, CreatorProfile): banner, avatar, name with Verified, bio, Projects and Downloads,
  tabs per kind, cards; your own (account menu › Profile) edits name and bio in place (`PUT …/market/publishers/me`);
  item pages link author names to theirs (Modrinth, Hangar; not CurseForge).
- **Content (M4, 2026-11-16)** (`web/src/features/content/`, `/servers/:id/content`, NavBar Content): the Content
  preview. Tabs Plugins (Mods on modded software), Datapacks, Resource pack, Updates. Rows come from the extension's
  installed view (manifest items and unknown jars) plus jars in `plugins/.disabled` (or `mods/.disabled`). Each row:
  on/off switch (moves the jar in or out of `.disabled/`), name, version, source chip (Modrinth, Hangar, CurseForge,
  SpigotMC, Uploaded), status from the boot log, update button, menu (Open page, Configure in Files, Update,
  Remove). Filter, Status and Source facets, Update all (dialog with each version jump), pages of 25. Updates and
  removes run as marketplace plans and jobs (restore point first). Remove lists dependants. Upload jar, Check for
  updates. Side: restart Alert for changes since the last start, Health (loaded count, flagged items, errors,
  updates), Problems ("Check the log": known failures from the end of `logs/latest.log`, with "Find <name>" for a missing
  dependency), Dependencies (from `required_by`), Recently changed. Instance servers use the active instance.
- **Instances (M4, 2026-11-16)** (`web/src/features/instances/`, `/servers/:id/instances`, NavBar Instances with
  the count): the Instances preview for servers on the H0rizon egg (others get an explanation). Active instance card
  (software, build, Java, folder, worlds, plugins or mods, size, players now, active since, Files), other instances
  as cards with Switch to (disabled with the reason), storage split per instance, switch history from instance.json.
  Switch dialog (ServerDialogs): stops, starts, address, Back up first (an instance-only backup) → stop, backup,
  write `.h0/active`, Java image when needed, start. Menu: Rename, Duplicate (foreground `files/copy`), Back up this
  instance, Reinstall software, Delete (to the trash, type the name). New instance wizard (InstanceWizard): type
  rail plus "Or start from a preset", curated software tiles per type (anything MCJars has; Waterfall greyed as end
  of life), MCJars versions with dates, Java, find and Releases/Snapshots, a Build Select, what runs here; or a
  preset grid (its software and version, then its add-ons, settings and world as an engine job); name and folder,
  Copy from the active instance (worlds, plugins or mods when the kind matches, player lists, server.properties),
  keep or switch; review with what happens next. Create = install the MCJars build into the new folder with core
  file routes (no reinstall, rule 7; stops the server only when switching to it or copying worlds), then the preset
  if one was chosen (2026-11-17). Reinstall software = the newest MCJars build of the same version. Import (round
  4): drop or pick a .zip of a server folder plus the software it runs; it's uploaded into the new folder, unpacked
  (a single top folder is lifted out), and the chosen jar downloaded over it; nothing is copied from the active
  instance. The software step is shared (`instances/SoftwareStep.tsx`) with New server and the admin's Create
  server. Brief G (2026-11-19): Import can also be "A folder over SFTP" (Create makes the folder with the software;
  the person uploads into `/instances/<slug>/` with the shown host and `<user>.<server>` login; not started or
  switched to). Cards warn "Needs 6 GiB, plan has 4" from a rule-of-thumb estimate (`memoryNeedMiB`: software, mods
  or plugins), and the wizard's build hint gives it too. Switching writes who switched and from what into
  `instance.json` (`switches`, last 10); Switch history shows "by Alex · from Survival" and links to Activity.
  Modded offers "Or start from a modpack" (the marketplace's modpacks); a Vanilla snapshot offers "Start with a copy
  of the active world", on by default.
- **New server (self-serve, round 4)** (`features/home/NewServerDialog.tsx`; Home "New server", the rail's +, File ›
  New server… for non-admins whose plan has room): the design system NewServerDialog, the same wizard as New
  instance: 1 the shared software step (types, presets, MCJars versions and builds), 2 Name and place (3–64
  characters, location picked by the admin, From your plan, Start it when the install finishes), 3 Review with
  what happens next and a last-server note. Create calls the extension's quota-limited, idempotent
  `POST /api/client/h0rizon/servers` (one retry with the same key on a network failure) and opens the server; once
  its setup is ready, ServerLayout installs the chosen software as the first instance (and the preset), then starts
  it if asked (`instances/firstSetup.ts`, shared with the admin's Create server).
- **Server settings (M4/M5, 2026-11-16)** (`web/src/features/settings/`, `/servers/:id/settings`, NavBar Settings):
  the ServerSettings preview. The section index shows one section at a time (2026-11-17; `#section` in the address),
  with Startup command and Java & image under "For experts", and one save bar for every unsaved field in any section
  ("Unsaved changes · …", Discard, Save; warns before leaving). Fields wait for Save; list actions apply at once.
  General: name (`settings/rename`), server icon (64×64 PNG upload/remove as `server-icon.png`), MOTD with a live
  preview (server.properties), time zone (`settings/timezone`). Software: detected software and the SoftwarePicker
  on MCJars data (2026-11-17; H0rizon egg: any software and version with dates, snapshots and builds, installed into
  the active instance without a reinstall, Java switched when needed, a backup first for snapshots, a confirm when the
  kind changes; stock egg: its own software's releases and builds through the version and build variables and a
  non-wiping reinstall), plus "keep builds up to date" on
  stock eggs. Startup: the command
  with variables highlighted (click to edit), resolved line, variables table, Reset to default (the egg's command).
  Configuration: tabs for server.properties, bukkit.yml, spigot.yml and paper-global.yml (only files that exist),
  the common keys as controls; files are edited in place (other lines byte for byte; `@h0/core/serverConfig`
  yamlSet). Java & image: Java version from the egg's images, Docker image (`startup/docker-image`, locked when an
  admin set a custom image and the panel disallows overwriting), memory, Aikar's/Default flags and extra arguments
  (rewrite the command). Databases: list with size, details (password show/copy, JDBC/URI, rotate, lock, delete
  with type-to-confirm), create on a host; "Connections from %" in a MySQL database's details (2026-11-19). Network & firewall: ports (add, note, make primary, remove), firewall
  rules in order (add, edit, move, delete; `firewall.*`), with a note per rule once extension v1.2 is installed. Mounts and Devices: attach or detach what the node and egg allow users to attach (`GET/POST
  /api/client/servers/{server}/{mounts|devices}`, `DELETE …/{mount|device}`); listed only when there is something to
  attach. Automation: start with the node
  (`settings/auto-start`), kill if stuck stopping (`settings/auto-kill`), crash restarts explained (Wings does it).
  The Software entry in the section index gets the "Update available" dot when MCJars has a newer build. Storage & trash: retention days and early-empty threshold (`settings/trash`, Use default), SFTP address. Users:
  subusers with their preset (Viewer, Moderator, Developer, Co-owner or Custom), "Last active …" / "Invite sent · not
  joined yet" with extension v1.2, invite by email with a preset,
  change access, remove; Custom opens the PermissionMatrix (filter, groups with select-all, Expand all; only what you have yourself can be granted). Danger zone: Reinstall (wipe optional,
  never on multi-instance servers, rule 7), Move and Delete open the server's admin page for admins. Export settings
  downloads a JSON summary (no secret variables). Startup, Databases, Network and Users left the More menu.
- **Database servers, Browse tables, Private link (plan §5, 2026-11-19)** (`web/src/features/databases/`,
  `web/src/features/tunnel/`; Settings › For experts, loaded only when opened): Database servers lists Calagopus
  database instances (engine chip with live state, Start/Stop, ⋯ Copy address, Restart, Rename, Lock, Delete with typed
  name; Open shows its databases with Browse tables and delete, and users with Show/copy password, Rotate, Delete; New
  database, New user with per-database access). With no template and no instance it says "Not available on this panel
  yet" (no database agent here). Browse tables (`Explorer.tsx`) is a read-only viewer shared with classic databases
  (Databases row ⋯ › Browse tables): table list, 50-row pages, an SQL tab with `read_only: true` only for the raw-query
  permission. Private link is the Calagopus server tunnel: address with copy, shared ports (TCP/UDP/both, this server's
  ports offered), servers it reaches and that reach it with Unlink, Link a server, Rename, Turn off; `supported: false`
  or a 417 shows "Not available on this panel yet". Permissions: `database-instances.*`, `databases.query(-raw)`,
  `connections.*`.
- **NavBar More** shows the page it holds when you are on it (`.more.cur`) and opens app pages without a reload.
- **No hand-offs** (2026-11-21, A10): nothing in the app links to or falls back to the classic panel. Classic URLs
  (`/server/*`, `/account/*`, `/admin/*`, `/auth/*`) redirect to their H0rizon page; any address without one
  (including `/servers/<id>/<unknown>`) shows the 404 page. With password sign-in off, sign-in offers passkeys and
  sign-in providers only, as the stock panel does.
- Checks (2026-11-16): core 201, ds 6, web 37 tests (MSW-pinned API calls); `tools/visual/app.mjs` (sign-in, two-step, Home, palette,
  account menu in 3 themes × desktop/phone, axe 0 serious); `tools/visual/live.mjs` against the live site signed out
  (no CSP or script errors from the app, axe clean) [Verified 2026-11-15].

### Added 2026-11-28 (live as `d7c5e3f552f0`): Networking, port pools and the OCI firewall (D-043, extension 1.7)
- Admin › Infrastructure › Networking (`/manage/networking`, `nodes.read`; writes `nodes.allocations`, firewall
  settings `settings.update`): **Overview** (firewall state, last sync and error, other rules on the NSG, rules used
  of 100, free pool ports; settings: switch, NSG OCID, sign-in method, region, who may connect; **Test** signs in,
  reads the NSG and lists its rules without changing anything), **Pools** (table with ports in use and the TCP+UDP
  rule state, on/off switch, New pool dialog with the node's IP prefilled, Edit, Delete with the count of unused
  ports removed), **Exceptions** (Open a port: refuses pool ports, ports below 1024 (except mail ports 25, 465, 587, 993, TCP only) and the panel's ports; removal
  refused while a server uses it), **Firewall rules** (the panel's own rules: Open, Waiting for OCI, Failed) and
  **Activity** (newest first, Show older). Sync now in the header.
- Create server's Address preselects a random free pool port and says it's open for TCP and UDP; a node without
  pools keeps the first free address. Self-serve picks from the node's pools.
- Extension routes: `GET /api/admin/h0rizon/networking`, `PUT …/settings`, `POST …/test`, `POST …/sync`,
  `POST …/pools`, `PATCH|DELETE …/pools/{pool}`, `POST …/exceptions`, `DELETE …/exceptions/{exception}`,
  `GET …/activity?before=`, `GET …/nodes/{node}/pick`.

### Added 2026-11-28 (live as `d7c5e3f552f0`): the "Variant 9" consumer shell (D-042)
- Title strip: breadcrumb (H0rizon › place) and, on a server, its address with a copy button.
- Rail: Home, Marketplace, Activity, your servers ("+N" past 12, the open one always shown), New server with the self-serve quota bars, servers shared with you (with a badge). No Admin button.
- Tab bar: server pages start with a switcher (tile, name, software) that keeps you on the same tab; Marketplace pages show the marketplace's bar there (title, "for <server> ▾", search, My library ▾ with Publish preset, category pills).
- Status bar (desktop): your profile picture in a notch; on a server live state, uptime, players, CPU and memory meters and the node; elsewhere your server count, shared count and any installing or broken servers.
- Motion: sliding markers on the rail and category pills, press feedback, rotating chevrons, copy→check, easing meters, cross-fading status items; reduced motion keeps only the fades.
- Later the same day (deployed as `b7352612bb87`): no All servers button or fly-out; Home's tabs are Overview and Servers, with Shared as a filter on Servers (`/shared` redirects); account Activity is a section of Account settings (`/activity` redirects); the status bar ends with the node's state and round trip in ms; the Marketplace bar is one row; thin custom scrollbars.
- Then (deployed as `7da3a9202ae1`): a Servers button on the rail (and on the phone's bottom bar); Home has no tab bar, and the bar slides open on a server or the Marketplace and folds shut going back Home.
- Then (deployed as `4e604d144cd4`): a smoother bar (transform only); the switcher shows the state without the software and a skeleton until Wings answers; no rail show/hide button; the search box centred in the strip.
- Closer to the prototype (2026-11-28, live as `2cbcccf86880`): rail show/hide button; All servers button and servers fly-out (summary, filter, yours and shared with state, software, memory); status rings on rail tiles; power buttons at the end of a server's tab bar and New server on Home's; the switcher shows the live state; an underline under the current tab; the server Overview has no page header; status bar shows online count, memory warnings and the last backup.

### Added 2026-11-24 (not deployed yet): the dialog shell (D-040)
- Every dialog (RichDialog, ConfirmDialog, and the shadcn Create wizard and Saved views) has the owner's look: flat
  charcoal "Glow" surface (light: near-white), radius 12, title in Fraunces, description and meta under it, the ×
  on the right, no icon tile and no footer band; Cancel and one white (light: near-black) primary on the right,
  key hints or the step count on the left (hidden on phones). Phones keep the bottom sheet with stacked buttons.
  Opening scales in from 96 % (250 ms); reduced motion only fades.
- **No red in a dialog:** danger confirms keep the verb in the label, focus on Cancel and the typed name, but the
  button looks like the normal primary; red icons and edges inside a dialog turn amber; an error note's title is
  in the normal text colour.
- **The server's icon:** a dialog on a server's pages (and on Admin › Servers › a server) shows that server's
  Minecraft icon left of the title, or its coloured initials when there is none. Copy to other servers shows none.
  The icon comes from extension 1.5's `GET /api/client/servers/{server}/h0rizon/minecraft/icon` (cached icon or
  404; the status route fills the cache), so until 1.5 is deployed every dialog shows initials.
- Checks (2026-11-24): `tools/visual/ds.mjs` opens both gallery dialogs in Dark, Light and Charcoal at desktop and
  phone width (axe, Fraunces title, Esc closes); `app.mjs` with `THEME=` re-runs its dialog checks in light and
  charcoal; axe 0 serious/critical inside the dialogs [Verified: real Chromium, mocked API].

### Added 2026-11-18 (night, not deployed): Home, shell and Server overview (brief C)
- Title strip: **Edit** (Undo/Redo disabled, Copy address, Find in console, Rename server; items that don't apply
  are disabled) and **Profiles** (you, checked; Shared with me; Add account; Sign out). Ctrl K's search also lists
  console commands ("Commands"); picking one opens console mode with it.
- Home: starting servers' cards read their console for the boot step ("Loading 112 mods…"); stopped and starting
  cards show the slot count from server.properties; Coming up adds "· keeps N" to backup schedules; Recent activity
  words marketplace installs. (Picked for your servers was removed from Home on 2026-11-29, D-044: Home now matches
  the "Coded" prototype, which has no picks.) Since 2026-11-29 Home has a Marketplace shelf (add-ons for the
  marketplace's chosen server, Modpacks, Presets), a Suggestion card, and Customize: drag or move any section,
  Wide/Main/Side, Reset layout. Since D-045 (live 2026-11-30) Customize is admins only and saves one layout for
  everyone in the extension, with a Hide switch per section; the Suggestion card, the shelf's "For <server>" chip and
  the Marketplace's "Recommended for <server>" row come from the extension's recommendation engine (software and
  version, installed add-ons, memory, crashes, players, co-installs on this panel). Since 2026-11-29 a stopped card shows CPU, Memory and Disk; only a
  starting one reads its slots from server.properties.
- Server overview: Instance card with the active instance, Folder, All instances and "N more · Switch" on
  multi-instance servers, and "build N". HealthScoreDialog: "See when"/"See usage" open the usage chart's last 24 h
  at the dip; "View crash"/"Open in console" filter the console.
- With extension v1.2 (not installed yet; each falls back silently on 404): Needs attention lists plugin errors and
  the extension's health factors, Shared with me names the owner ("by Alex"), sign-in shows "· N nodes online".
### Added 2026-11-19 (brief E, not deployed yet): content, marketplace, schedules, notifications
- **Content**: row menu **Versions…** (pick any published version; the engine installs it with a restore point),
  one-line descriptions from each item's marketplace record, and **Recently changed** with names ("Alex installed
  LuckPerms 5.4", "Mia turned off WorldEdit", from the server activity log) plus an **Activity** link.
- **Marketplace item page**: **Alternatives** and **Reviews** tabs (average, star spread, write/edit/remove your
  review, report someone else's), **Add to collection** (pick one of yours or start one), **Report** (to Admin ›
  Moderation). Provider descriptions now show screenshots and tables (https images only, badges dropped, still no
  HTML). Modpacks get **Set up**: New instance opens with the pack's loader and Minecraft version and installs the
  pack into the new instance.
- **Marketplace home**: the hero leads with a **FEATURED PRESET** (Official first, else the most installed) and its
  install count.
- **Creator page**: More › **Report** (a publisher report), **On your servers** (their projects in your library),
  a compatibility line on each card and **Install** / **Set up** in place; installed ones wear Installed.
- **Schedules editor**: **Switch to <instance>** (stop, wait, point `.h0/active`, start), **Discord message**
  (webhook), **drag to reorder** (Move up/down stays), **Ran N times** in the header (extension run history).
- **Notifications**: the **gear** chooses which kinds you get (saved on your account, every device follows it);
  crashes offer **View log** and, for admins when memory ran out, **Raise memory**; on phones the panel is a
  **full-height sheet**. Icons ready for the extension v1.2 kinds setup_ready, setup_failed, schedule_ran, maintenance.
- Left out: Worlds pill (needs the CurseForge key), Run another schedule and Notify me steps (no core step; needs the
  extension). See DESIGN_GAPS.
- Checks: `market/Community.test.tsx` (5), Content (+1), Schedules (+1), NotificationCenter (+1), core
  `contentChanges`, `schedules/steps`, `marketText` rich, `extras`; visual `e-*` at phone, desktop and 4K (axe clean).

### Added 2026-11-18 (night, not deployed): every Minecraft server on the H0rizon egg
- **New servers** (admin Create server, self-serve config) start on the H0rizon egg; its software step is the MCJars
  picker. People never pick an egg.
- **Move to H0rizon** (Admin › Servers: the server page's egg card, the row menu and the bulk bar; progress in the
  tray, one server at a time): stops the server, makes a full backup and waits for it, moves every root file into
  the instance `main` (the jar becomes `server.jar`), writes the instance's description and launcher and makes it
  active, switches egg, startup command and Java image, then reinstalls once without deleting files. Skipped with a
  reason: Halevi, servers already moved, busy ones; refused in words when there's no jar, an `instances` folder
  already exists, or two jars clash. **Move back** (moved server's page) restores the old egg, startup and image and
  renames every file back.
- **Settings › Software** on a server not moved yet keeps its own software's versions and says how to unlock the
  rest: "Move to H0rizon to use any software" for admins, "Ask an admin to unlock other software" for others.
- Users never see "egg": the H0rizon egg reads "Minecraft" on Home, Servers, the command palette and the setup lock.
- Checks: `moveToH0rizon.test.ts`, `admin/move.test.ts`, `instances/softwareTypes.test.ts`, Settings and Admin tests.

### Added 2026-11-18 (evening): Home › Servers and Shared
- The Home NavBar reads Overview, **Servers**, **Shared**, Activity (the rail's Home stays lit on all of them).
- **Servers** (`/servers`): every server you can open as the design system's Table: search (name, node, place,
  address), All / Mine / Shared, Status and Place filter chips, sortable Status, Name, CPU, Memory and Disk headers,
  live meters, a row menu (Open, Files, Copy address); the whole row opens the server. Phones: name, status, ⋯.
- **Shared** (`/shared`): servers other people added you to, as "access passes" grouped Full access / Some access:
  the nine permission areas (Console, Files, Backups, Schedules, Startup, Databases, Network, Users, Settings) ticked
  or muted, "N of 9 areas", copy address and Start/Stop when allowed. Empty state explains how sharing works.
- Checks: `web/src/features/home/ServersPage.test.tsx` (6), visual `r4-servers`, `r4-shared` at phone, desktop, 4K
  (axe clean).

### Added 2026-11-18 (brief D: Files, Backups, Worlds; not deployed yet)
- **Advanced editor Format** (status bar, editor settings menu, Shift Alt F): JSON printed again with its indent,
  properties as `key=value`, TOML `key = value` and tidy headers, YAML indent tabs to spaces (checked with js-yaml);
  every format trims trailing spaces and extra blank lines and keeps comments and CRLF. Undo in the toast; not saved
  until Ctrl S (`@h0/core/formatConfig`).
- **Advanced editor side panels**: Backups (latest 8 with progress, Back up now, Open all) and Server (power state,
  files saved while it ran with Restart now, the power group).
- **Files Quick access**: "14 plugins · 412 MB", "3 mods", "latest.log · 2 minutes ago"; server.properties opens
  Settings › Game settings. The **By** column reads up to 300 file events (3 pages of 100, `search=server:file.`).
- **Worlds**: uploaded worlds get `<world>/.h0/world.json` and show "Imported from <archive> · size"; game rules
  can change while the server is stopped (written into level.dat, old file kept as level.dat_old); the area Chunky
  has done lights up on the map (a square from the chunk count); the terrain map reads LZ4 chunks (1.20.5+),
  pre-1.18 chunks (1.13–1.17 palettes and older numeric ids), and region files over 10 MiB through a Wings download
  (up to 96 MiB).
- Backups progress still can't name the folder: Wings' frames carry only bytes and files (blocked, DESIGN_GAPS).

### Added 2026-11-18 (classic parity, not deployed yet)
- Sign-in: "Continue with <provider>" for each OAuth provider; `/auth/reset-password` (new password from the email
  link), `/auth/verify-email`, `/auth/login/checkpoint` (two-step after OAuth) and OAuth error messages.
- Classic links (`/server/<id>/<section>`, `/account/*`, `/admin/*`) open the matching H0rizon page.
- Home: server groups (sections; New/Edit/Delete group), Marketplace button, Updates across servers, Picked for your
  servers.
- Schedules: live "Running · step N of M", Stop this run, Export (JSON) and Import.
- Files: Download from a link, Copy the selection to other servers, file History in the Advanced editor.
- Account (`/me`): Command snippets (per server type), Sign in with a password on/off.

## Backend features already live (extension v0.9)
These work today and the new app will use them. Routes are in the live `/openapi.json` [Verified 2026-11-15].
- **Minecraft status** (`GET /api/client/servers/{server}/h0rizon/minecraft/status`): MOTD, version, players, ping
  through the Wings tunnel. Needs `control.read-console`.
- **Server icon** (`GET /api/client/servers/{server}/h0rizon/minecraft/icon`, extension 1.5, not deployed yet): the
  cached Minecraft icon as PNG or 404; never pings; the server's access is enough (no extra permission).
- **Mojang profile lookup** (`GET /api/client/h0rizon/minecraft/profiles/{name}`): name → UUID, for whitelist/ops
  while a server is stopped. The probe `profiles/_` answers 400 when the extension is installed, 404 when not.
- **Self-serve servers** (`/api/client/h0rizon/servers*`, `/api/admin/h0rizon/selfserve`, quotas): off until an
  admin switches it on.
- **Setup gate** (setup state and retry for self-serve servers).
- **Player history** (`h0_player_samples`).
- **Marketplace**: providers (Modrinth, Hangar, CurseForge with a key), catalog, install engine (jobs, rollback,
  content index), presets and community (reviews, reports, publishers, moderation). API contract:
  [marketplace-api-presets-community.md](marketplace-api-presets-community.md) and `extension/README.md`.

## M7 extras (deployed 2026-11-17; extension v1.0 installed)
Every extra works with the extension v1.0 and shows a clear empty state without it (its routes answer 404 then).
Extension routes are [Verified: extension source `src/routes/extras.rs`, compiled and unit-tested inside a copy of the
Calagopus release-1.2.9 workspace]; they are in the live `/openapi.json` since v1.0 was installed (v1.1, round 4, installed 2026-11-18). The
SQL ran against the real database when the migrations applied on install [Verified 2026-11-18: panel log "applied extension migrations"].
- **NotificationCenter** (title-strip bell, `shell/NotificationCenter.tsx`): unread count on the bell, `.pop.ntf`
  with All / Unread tabs, Today / Yesterday / Earlier groups, a tone tile only for meaning, one line, the time, an
  unread dot. Opening the panel marks nothing read; opening an item marks it read and goes to its page; Mark all as
  read is one click; Shift N opens and closes it; See all activity opens `/activity`. Data:
  `GET /api/client/h0rizon/notifications?unread&before&limit` and `POST …/notifications/read {ids}|{all:true}`.
  Producers (extension task `h0_extras`, polling once a minute, because extensions get no core event hooks
  [Verified: shared/src/extensions/mod.rs]): crashes (`server:crash.detected` activity that Wings logs with
  `exit_code` and `oom_killed` [Verified: wings application/src/server/mod.rs]), finished and failed backups
  (`server_backups.completed`), content updates found by the install engine, failed schedule runs, new builds,
  stop-when-empty stops and new presets from followed H0rizon creators. Recipients: owner plus subusers with the
  permission that shows the source. 30 days, 200 per user. Without the extension: "No notifications yet … once the
  H0rizon extension v1.0 is installed".
- **Health score** (ServerOverview card + HealthScoreDialog `.rdlg-lg.hsd`, `server/HealthDialog.tsx`): with the
  extension, `GET /api/client/servers/{s}/h0rizon/health` (`control.read-console`) scores the design system's rules
  server-side every 5 minutes: plugin errors from the console log tail, crashes in 7 days, 24-hour memory and CPU
  averages (Wings utilization history), disk, waiting content updates, the last successful backup, Java of the active
  instance (or the image tag) against its Minecraft version; hourly samples give the 7-day sparkline and the trend
  since last week. TPS is never scored (no source) and the dialog says so. Without the extension the browser score
  (console errors, memory, CPU, disk, backups) is shown and the dialog says crashes, updates, Java and the trend need
  v1.0. Each fix row has one outline button to the fix (console, Add memory for admins, the crash in Activity,
  Content, Backups, Settings); one the person can't do is disabled with the reason, and the white primary is the
  biggest fix they can do. 90 or more: "Nothing to fix right now."
- **Creator Follow** (CreatorProfile): Follow / Following and the Followers stat from
  `GET|PUT|DELETE /api/client/h0rizon/market/{provider}/authors/{author}/follow` (providers modrinth, hangar,
  curseforge, spigot, h0rizon; 500 follows per user, 60 changes an hour). Followers of an H0rizon creator get a
  notification when one of their presets is published. Without the extension Follow and Followers are hidden.
- **Stop when empty** (Settings › Automation): N minutes (5–1440) with nobody online → the server stops.
  `GET|PUT /api/client/servers/{s}/h0rizon/automation` (PUT needs `control.stop`). The task checks once a minute by
  Server List Ping (the status cache the player-history task fills, else its own ping); a server that doesn't answer
  is never stopped; after a stop it waits 10 minutes before another. The stop runs **as the user who saved it**
  (their credential scope is stored; access and `control.stop` are re-checked before every stop, otherwise the row
  shows `last_error`) through Wings' power API like core's power route, logs `server:power.action` and notifies.
  Without the extension the switch is disabled with "Needs the H0rizon extension v1.0".
- **Software builds**: Settings › Software shows "Build N is out" (the newest stable MCJars build of the installed
  software and version, fetched in the browser, so it works without the extension) and an accent Update that installs
  it through the existing SoftwarePicker flow. The extension also checks H0rizon multi-instance servers every 6 hours
  (`h0_software_builds`) and sends a `build` notification.
- **Schedule insights**: with the extension each row shows its last 5 runs as check/x squares ("Last 5 ran fine")
  and Recent runs lists real runs, from `GET /api/client/servers/{s}/h0rizon/schedules/runs` (`schedules.read`): the
  task copies each new `last_run` (failed when core also set `last_failure` to it [Verified:
  backend/src/routes/api/remote/schedule.rs]) into `h0_schedule_runs` (90 days, 100 per schedule; runs closer than a
  minute apart are missed). Without it, core's last result as before. Best time to restart already uses player
  history (v0.3).
- **World map terrain** (Worlds, browser only, no extension): the regions nearest the spawn are read through
  `files/contents`, decoded in a Web Worker (`packages/core/src/minecraft/region.ts`: Anvil header, zlib chunks,
  1.18+ heightmap, surface block and biome → the design's map colours) and cached in IndexedDB by path and modified
  time; 9 at first, "Draw more" adds 9 (up to 64; files above 24 MiB are skipped). Older chunk formats stay flat.
- **Pre-generation** (Worlds `.wd-pg`, console only): offered when Chunky is in `plugins/` or `mods/`; otherwise
  "Find Chunky" opens its Marketplace page. Pre-generate… asks for a radius (the border by default) and sends
  `chunky world/center/radius/start`; Pause / Resume / Stop send `chunky pause/continue/cancel` + `confirm`;
  progress, chunks and time left are read from Chunky's console lines [Unverified: message format from Chunky
  1.3/1.4, not checked against a live server].

## Extension v1.2 backend (built 2026-11-18, not installed, no UI yet)
Backend only: the data behind the plan.md [ext] items. Routes, permissions and shapes are in `extension/README.md`
"What v1.2 adds"; which screen uses each one is in DESIGN_GAPS "Extension v1.2 data waiting for UI". Nothing here is
visible in the app until v1.2 is installed (owner approval) and the UI briefs use it.
