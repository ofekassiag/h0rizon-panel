# H0rizon Panel changelog

Everything is deployed to https://panel.ofekassiag.com with `deploy/deploy-frontend.sh`. Each completed task is committed and pushed to the private GitHub repo (CLAUDE.md rule 9).
"Live" means deployed and covered by tests. It has **not** been clicked through in a real browser unless stated.

## 2026-11-19: docs cleanup
- Removed docs no longer in use: `docs/AGENT_BRIEFS.md` (briefs A–H done and deployed), `docs/PLAN_ROUND4.md` (round 4
  finished; its history is in this file) and `docs/PROJECT_OVERVIEW.md` (nothing linked to it; CLAUDE.md and
  REBUILD_PLAN.md cover it). All three are in git history.
- Also removed: `research/calagopus-api.md`, `research/extension-system.md` and `research/infrastructure.md` (day-one
  notes, now covered by the live openapi, extension/README, the heavy-image runbook and SOURCE_OF_TRUTH §2), the
  one-off `tools/visual/resize-logos.mjs` and two committed screenshots in `tools/visual/out-live/` (now ignored).

## 2026-11-19: brief G (Settings and Instances)
- Branch `brief-g-settings-instances`, not deployed. Settings: "Update available" dot on Software in the section index;
  Databases "Connections from %" (MySQL; Browse tables came with brief H); Users "Last active" /
  "Invite sent · not joined yet" and firewall rule notes from extension v1.2 (hidden until it's installed). Mounts
  "source → target" marked blocked (no source in the client API). Instances: Import a folder over SFTP, "Needs 6 GiB,
  plan has 4" estimate on cards and in the wizard, Switch history with names (`switches` in instance.json) and an
  Activity link, "Or start from a modpack" and Vanilla snapshot "Start with a copy of the active world". Vitest + MSW
  tests and visual checks (`g-*` in tools/visual/app.mjs) at phone, desktop and 4K.
## 2026-11-18 (night, not deployed): Home, shell and Server overview gaps (brief C)
- Title strip **Edit** (Copy address, Find in console, Rename server; Undo/Redo disabled) and **Profiles** (signed-in
  account, Shared with me, Add account, Sign out) menus; Ctrl K finds console commands by name.
- Home: a starting server's card says what it loads ("Loading 112 mods…", from its console); stopped cards show
  "Players 0 / 20" from server.properties; Coming up says "keeps 3" on backup schedules; Recent activity words
  marketplace events ("Alex installed Warp Master 2.4.1", once the extension writes them, D-033); Picked for your
  servers shows an add-on with its compatibility line and Install right on Home, a preset and a modpack.
- Server overview: the Instance card on multi-instance servers shows the instance, its folder, All instances and
  "N more · Switch"; the subline says "build 232". Health "See when" points the usage chart at the dip; View crash and
  Open in console filter the console to the line.
- With extension v1.2 (built by brief F, not installed): Home Needs attention adds "Plugin error in Shops" and the
  extension's crash/update/backup factors, Shared with me says "by Alex", and sign-in says "· 3 nodes online".
- Checks: new Vitest/MSW tests (palette, title strip menus, Home x7, login, health dialog, logFacts, keeps, marketActivity,
  jump); visual `c-home`, `c-edit`, `c-profiles`, `c-palette`, `c-seewhen` at phone, desktop and 4K (axe clean).
## 2026-11-19: brief H (classic panel parity leftovers, plan §5)
- Branch `brief-h-classic-parity`, not deployed. Settings › For experts gained **Database servers** (Calagopus
  database instances: create from a template, start/stop/restart, rename, lock, delete; databases and users inside,
  passwords behind Show, rotate) and **Private link** (Calagopus server tunnel: turn on, address, shared ports,
  link/unlink servers). Both are built against the core API only and show "Not available on this panel yet": no
  database agent or node tunnel exists here, and no config was changed.
- **Browse tables**: a read-only table viewer (tables, 50 rows a page, SQL tab sending `read_only: true` only with the
  raw-query permission) for classic databases (Databases row ⋯) and for databases inside a database server.
- Files › Backups: **folders** (Calagopus backup groups): filter row, New folder with keep rules (newest N, days),
  rename, delete (backups stay, optionally locked), Move to folder…, Create backup into the open folder; Retry keeps
  the folder. Vitest + MSW tests and visual checks at phone, desktop and 4K.

## 2026-11-19: brief E (content, marketplace, schedules, notifications)
- Branch `brief-e-content-marketplace`, not deployed. Content: Versions…, marketplace descriptions, Recently changed
  with names and an Activity link. Marketplace: Reviews and Alternatives tabs, Add to collection, Report (listing,
  review, creator), rich descriptions (images, tables), modpack Set up through New instance, FEATURED PRESET hero.
  Creator page: On your servers, compatibility and Install on cards. Schedules: Switch instance and Discord steps,
  drag to reorder, Ran N times. Notifications: settings gear (account settings key `h0.notifications.muted`), View log
  and Raise memory on crashes, full-height sheet on phones, icons for the v1.2 kinds. Worlds pill stays blocked
  (CurseForge key). Tests and visual checks at three sizes.

## 2026-11-18 (night): every Minecraft server on the H0rizon egg (plan §1; not deployed)
- Admin › Create server and the self-serve config preselect the H0rizon egg; other Minecraft eggs say "Minecraft
  servers use the H0rizon egg instead", the rest "other games".
- Admin › Servers › **Move to H0rizon** (server page, row menu, bulk bar): stop, full backup, files into
  `instances/main/`, egg/startup/image switched, one reinstall with `truncate_directory: false`; **Move back** on a
  moved server undoes it exactly. Nothing is deleted; Halevi is never moved by the panel (D-033).
- Settings › Software on a server not moved yet: admins see "Move to H0rizon to use any software" (Open in Admin),
  everyone else "Ask an admin to unlock other software".
- No "egg" for users: Home, Servers, the command palette and the setup lock show "Minecraft" for the H0rizon egg
  (`serverTypeLabel`); Instances, Marketplace and Settings › Startup texts reworded.
- Tests: `packages/core/src/moveToH0rizon.test.ts`, `web/src/features/admin/move.test.ts` (files, order, rule 7,
  partial move, Move back), `web/src/features/instances/softwareTypes.test.ts` (12 MCJars types on the egg),
  Settings and Admin tests. Not tried on Wings: the egg isn't imported yet (plan 1.1).

## 2026-11-18 (gaps cleanup, docs only, not deployed)
- `DESIGN_GAPS.md` checked against the code. Now **built**: Stop when empty, Export as preset, Browse marketplace, Players "first join" (side card), the Folia/Spigot/NeoForge/Forge/Quilt/Velocity/BungeeCord/Waterfall row (MCJars), version dates and the build picker. **Partly built, reason corrected**: server NavBar (Properties page missing), Marketplace Worlds pill (no catalog), Long support chip (no data), Home software-build row (no Home lookup), "· first join" on the session line. **Still blocked**: the Browse genre facet (v0.6 `category` is the content type, which the pills already use).

## 2026-11-18 (night): extension v1.2 built (brief F, not installed)
- Extension **v1.2.0** (migration `20261121000000_h0_v12`, additive) adds the data for every plan.md §3/§4 [ext] item
  except plugins: Home "Needs attention" plugin errors, marketplace install activity (`h0rizon:market.install` /
  `.update` / `.remove`), a public nodes-online count, Content version mismatch + last checked, schedule Tell me /
  players at the run / step errors / Repeats once / only if fewer than N players, setup "Notify me", subuser last
  active and invite state, owner names for shared servers, backup storage quota and failure reason, lines changed
  per save, timed bans, firewall rule notes, maintenance notices, and more creator profile fields with "On your
  servers". Built and unit-tested in a scratch copy of the 1.2.9 workspace; **not installed** (needs the owner's OK)
  and its SQL has not run against a database. No UI yet: see DESIGN_GAPS "Extension v1.2 data waiting for UI".
- Not built: player names / unique players / first join (privacy, owner question) and backup archive upload (Wings
  1.2.9 has no import route).
## 2026-11-18 (brief D): Files, Backups and Worlds gaps
- Not deployed. Advanced editor Format (JSON, YAML, properties, TOML) and real Backups and Server side panels;
  Files Quick access counts, newest log time and server.properties → Game settings; the By column looks back 300
  file events. Worlds: "Imported from <archive>" via `<world>/.h0/world.json`, game rules while stopped (new NBT
  writer, level.dat_old kept), Chunky's done area lit on the map, terrain for LZ4 and pre-1.18 chunks and for region
  files over 10 MiB (signed Wings download, cap 96 MiB). Backups folder-name progress marked blocked (Wings sends no
  path). Tests: core formatConfig, nbt, regionLegacy, files, extras; web FilesPage, WorldsPage, levelDat, terrain.

## 2026-11-18 (evening): Home › Servers and Shared
- Deployed (release 20261118-134923). The Home NavBar gains **Servers** (`/servers`, a sortable, filterable table of every server you can open) and
  **Shared** (`/shared`, servers shared with you and what each one lets you do). Closes the last HomeOverview NavBar
  gap. Tests 6, visual checks at three sizes.

## 2026-11-18 (evening): round 4 live
- Owner approved: deployed main (release 20261118-133303) and installed extension **v1.1.0** (badges, home layout,
  Official presets, Poor-health bell notice). Backups first: `h0-backup` 20261118-133327 and the v1.0 zip. The panel
  restart took about two minutes (compile); migration `20261120000000_h0_round4` applied; the new routes answer 401
  signed out; panel., old. and `/api/settings` answer 200. Not yet clicked through signed in.

## 2026-11-18 (later): classic links answered by H0rizon
- Deployed main (release 20261118-065635), then, owner approved, removed Caddy's `@stock` redirect of `/auth/* /account/* /admin/* /server/*` to old. (backup `/etc/caddy/Caddyfile.bak-20261118-065922`). `/oobe` still goes to old. Calagopus' app URL is still old.; the owner sets it in classic admin.

## 2026-11-18
- **Round 4, Phase G (part 3): leftover admin gaps.** Backup policies: What it covers adds single servers (with a
  search) or database agents, and a run opens in place to list each target, failures first, with the reason in
  words. Database agents: an opened agent switches between Overview, Backups (clear failed, retry deletions) and
  Configuration (its config as YAML, the node editor made shared: `ConfigCard`, secrets blank, machine-only settings
  out); templates get "Update its databases…". The badges and layout pages use the design system's `.savebar`.
  Visual checks `r4-dbagentcfg`, `r4-dbagentcfg2`, `r4-policyrun` at three sizes.
- **Round 4, Phase F (part 3): admin preset maker** (owner answer 3): Admin › Marketplace › **Official presets**
  (`/manage/market/presets`). Start from scratch (an on-page builder: software, Minecraft version, catalog search
  with each project pinned to its newest fitting release, game settings, a live card) or Copy a server (any server
  or instance, through the Publish wizard, which gained an optional `onPublished`). New presets are approved and
  marked Official straight away; the list below has an Official switch per preset. Marking Official needs the round
  4 extension install. Visual check `r4-officialpresets` at three sizes.
- **Round 4, Phase F (part 2): marketplace badges and home layout** (owner answer 4; extension part built and tested,
  **not installed**, it needs the owner's OK). Admin › Marketplace › **Badges**: a workbench (list on the left,
  editor and live card preview on the right; colour swatches, icon grid, "Wears it" with projects by id and presets
  by name; Staff pick, Verified, New and Popular built in). **Home layout**: the home drawn as ghost shelves to move,
  rename and hide, plus the featured slideshow switch. The marketplace wears the badges on cards, browse rows and
  item pages, shows Official on admin presets and follows the layout; until the extension is installed the routes
  404 and everything looks as before. Extension `market::showcase` + `routes/showcase.rs` (4 unit tests, 131 pass).
  Visual checks `r4-badges`, `r4-homelayout`, `r4-marketbadges` at three sizes.
- **Round 4, Phase F (part 1): plugin commands in quick type** (owner answer 1): the first time quick type opens,
  each `plugins/*.jar` of the running instance is read through core's files/contents and its `plugin.yml`
  `commands:` (descriptions, usage, aliases) are added, labelled with the plugin's name. A small zip reader in
  `@h0/core/minecraft/pluginYml` takes just that one entry; results are remembered per jar (path, size, time) in this
  browser. Mods don't list commands, so modded servers show vanilla plus the loader's.
- **Round 4, Phase G (part 2)**: Admin › Infrastructure › **Database agents** (`/manage/database-agents`, tabs
  Hosts and Templates): agents with their kinds, memory and disk meters and the two switches; a row opens in place
  to show the machine, its databases and an Upgrade when one is out; Add/Edit, Test, Show token, Make a new token
  (typed name, shown once), Remove. Templates: list with Offered switch, New/Edit (images, environment and volumes
  as `key = value` lines), Duplicate, Delete. Admin › Backups › **Policies** (`/manage/backup-policies`; the Backups
  sidebar item is now Storage targets and Policies): one card per policy with the schedule in words, what it covers
  and keeps, where it stores, the last run as a segmented bar (done, failed, skipped, running, waiting), Run now /
  Stop, Runs in place, What it covers (nodes and locations, saved as you tick), New/Edit with schedule presets,
  Delete (optionally with its backups, then typed). Visual checks `r4-system`, `r4-extensions`, `r4-dbagents`,
  `r4-policies` at three sizes.
- **Round 4, Phase G (part 1)**: Admin › System › **Health and updates** (`/manage/system`): a check-up strip
  (version, clock offset, database migrations, node clocks), updates for the panel, Wings, the database agent,
  extensions (with change notes) and nodes behind, Check for updates, the version history as a timeline, the debug
  logging switch and the full telemetry report. **Extensions** management for the owner (root admin, when the panel
  allows it): Add extension (archive upload, licence accepted in a dialog), Turn on/off, Remove (typed package name,
  optional table removal), a build pipeline (staged → build → ready to restart) with Build, Stop build and the
  tailing build log, and Restart panel behind a typed "restart". H0rizon's own extension can't be turned off or
  removed there.
- **Round 4, Phase E: one create-server wizard** (owner answer 2): the software step is one component
  (`instances/SoftwareStep.tsx`) used by New instance, the new self-serve **New server** dialog (design system
  NewServerDialog: software → name and place → review, on the extension's quota route, software installed as the
  first instance once setup is ready) and the admin's Create server (its Software step is now the same type rail,
  tiles, versions and presets). New instance gets **Import** (a zip of a server folder). Tests for both dialogs and
  the import; visual checks `r4-newserver`, `r4-newserver2`, `r4-instimport` at three sizes.
- **Audit: bugs, unfinished work, Calagopus parity, design-system sweep** (branch `audit/bugs-gaps`; not deployed).
  - **Classic URLs answered by H0rizon** (so it can replace the stock UI, with Wings unchanged): `/auth/reset-password`
    (choose a new password from the emailed link), `/auth/verify-email`, `/auth/login/checkpoint?data=` (two-step
    after an OAuth sign-in), `/auth/login?error=` (OAuth errors explained), and `/server/*`, `/account/*`, `/admin/*`
    redirect to their H0rizon pages (`@h0/core/classicRoutes`, tested); pages we don't have yet still open the
    classic panel. They take effect when the owner points Calagopus' app URL at panel. and drops Caddy's `@stock`
    redirect (STATUS "Waiting on you"). OAuth providers now show on the sign-in page ("Continue with …").
  - **User-side parity** (core routes the classic UI uses and we didn't): schedules show "Running · step N of M" with
    **Stop this run**, **Export** and **Import**; **command snippets** on `/me` (per server type; `useEggSnippets` for the
    console); **password sign-in on/off**; **server groups** on Home (sections, New/Edit/Delete group); Files
    **History** in the Advanced editor (file revisions, use an old version), **Copy to…** other servers (selection
    bar) and **From link** (download a URL into the folder, with a size/name preview).
  - **Home**: header Marketplace button, **Updates** (waiting add-on updates across your servers, from the extension's
    installed view) and **Picked for your servers** (first marketplace shelf), as HomeOverview shows.
  - **Bugs fixed**: MarketPage test broke after the source logos (text split across spans); `routes.test.ts` checked
    nothing (route `fullPath`s are empty until a router is built) and now builds one; a flaky 1 s timeout in the Home
    announcement test; `sr-only` (not a DS class) left "(yes)/(no)" visible in the instance wizard (now `.sr`); icon-only
    buttons on phones (Import, New group) had no name (axe); three unused lint suppressions and an optional chain.
  - **Design**: admin Backup runs bars are now disjoint periods (8–30 days, 2–7 days, today) so heights compare.
  - Checks: typecheck clean, lint 0 errors, all tests pass (see the commit), visual check of 15 screens against
    their previews (`ref.mjs` vs `app.mjs`).
- **Round 4, Phase D: Search all** (Ctrl K, owner answer 5): scope tabs with counts, deep results (servers,
  actions, players online, files on the current server by name anywhere in its tree plus other servers' file names,
  Modrinth plugins and mods, pages), the quick-look pane, and the `>` console, `@` players and `/` files prefixes.
  Tests in `shell/CommandPalette.test.tsx`; visual checks `r4-palette`, `r4-palfiles`, `r4-palconsole` at phone,
  desktop and 4K.
- **Extension (not installed)**: a `health_poor` bell notification once a day when a server's health score falls
  below 40 (migration `20261120000000_h0_round4` widens the kind check). Needs owner approval to install.

## 2026-11-17
- **Round 4, Phase A** (the owner's list; the checklist file was removed 2026-11-19, see git history): charts draw missing data as 0 everywhere (no
  "Offline" band or "No history yet"); the usage card has Last hour / 24 h / 7 days / 30 days and no Table button
  (Home too); the overview's Instance card shows Server type instead of Folder, Jar and Egg; the health card fits
  (104px gauge, short "fine" line) and the health dialog centres its gauge, uses the big gauge style and always
  offers the biggest fix; role pages stop at 820px; marketplace Details values wrap; "Should work" is gone (no
  version data says "Not checked yet", and what an install check or a failed install found is remembered per browser
  and shown on cards); the admin Setup checklist has its bar on the title row; real software and source logos
  (MCJars icons, Modrinth, CurseForge, Hangar, Spigot) bundled under `web/public/logos`, used in Loader/Platform
  filters, result rows, the SoftwarePicker, the instance wizard and the overview. Visual checks now also run at 4K
  (`SIZES3`, `r4-*` checks).
- **Round 4, Phase B**: the frame stays on screen (desktop: the shell is one window tall and only the content area
  scrolls, so the title strip, NavBar, rail, profile button and admin sidebar never move; phones: the bottom bar is
  fixed and the top bars slide away while scrolling down, `useHideOnScroll`); nav and rail hover is one soft pill that
  glides between items (`useHoverGlide` in @h0/ds); the marketplace is a layout route (`MarketShell`) so its bar and
  category pills stay on item and creator pages; the hero dots are buttons and the active one fills like a 7 s timer
  (paused on hover) before the next slide fades in; the server overview shows the design system's Skeleton layout
  until the console connects or sends stats (at most 4 s).
- **M7 extras deployed (web 20261117-220602; extension v1.0 installed)**. Details: FEATURES.md "M7 extras".
  - **Extension v1.0** (`extension/com_ofekassiag_h0rizon`, version 1.0.0): module `src/extras/` (health, notify,
    follow, automation, schedruns, builds, task) and `src/routes/extras.rs`; migration `20261119000000_h0_extras`
    (7 new `h0_*` tables, additive); background task `h0_extras`. Routes: server `health`, `automation` (GET|PUT),
    `schedules/runs`; client `notifications`, `notifications/read`, `market/follows`,
    `market/{provider}/authors/{author}/follow`. `cargo test -p com_ofekassiag_h0rizon`: 126 passed, 1 ignored
    (29 new), 0 warnings, built in a scratch copy of the release-1.2.9 workspace. Zip:
    `extension/dist/com_ofekassiag_h0rizon-v1.0.c7s.zip` (not committed; `dist/` is ignored).
  - **Web**: NotificationCenter on the title-strip bell; HealthScoreDialog to the design (`.rdlg-lg.hsd`) with the
    extension's score, trend and 7-day sparkline, else the browser score; Follow / Followers on creator pages; Stop
    when empty in Settings › Automation; "Build N is out" + Update in Settings › Software (MCJars, works without the
    extension); last 5 runs and real Recent runs in Schedules; terrain tiles from region files on the Worlds map
    (Web Worker + IndexedDB); Chunky pre-generation card on Worlds. `RichDialog` gained a `className` prop.
  - Checks: typecheck clean; lint 0 errors (the 29 CSS warnings were there before); tests 285 core + 6 ds + 169
    web (12 new in `features/extras.test.tsx`, 3 in settings, 2 in schedules, 16 in core `extras` and `region`).
  - Correction: Wings does log crashes (`server:crash.detected` in the activity log); DESIGN_GAPS said there was no
    crash record.
- **Deployed** release 20261117-210004 (commit c2d0b01): the marketplace item page and Browse fixes below. Checks:
  270 core + 6 + 152 web unit tests, lint, 245 visual checks axe clean. Smoke test: /, /market, /market?category=plugin,
  /market/modrinth/… and old.ofekassiag.com return 200. Not clicked through signed in.
- **Marketplace item page and Browse fixes** (owner feedback with screenshots):
  - **Descriptions cleaned** (`packages/core/src/marketText.ts`): HTML becomes Markdown; badges, banners, images,
    YouTube embeds, comments, "Modrinth | CurseForge | Discord" link bars, link tables and Downloads / Links /
    Support / Donate / Discord / Credits / Icons sections are left out, as is a heading repeating the name. The
    Markdown renderer gained headings and numbered lists. SpigotMC descriptions go through the same cleaner.
  - **Versions tab fixed**: big projects (Simple Voice Chat) have a version list over the extension's 4 MB cap
    ("provider response too large" in the panel log). The page now always asks for the loaders that matter (the
    target's, else the project's for the category), e.g. Paper only: 4.8 MB → 180 KB. Errors and empty lists now
    say so instead of a blank tab.
  - A project that ships both mods and plugins opens as a **plugin** from Plugins or for a plugin server (it said
    "Paper can't load mods" before).
  - Screenshots are **never cropped** (16:9 frames, whole image); Gallery opens the full image.
  - **Dependencies** is a container like Details: icon, linked name (looked up on the platform), Required/Optional.
  - The header shows **every platform** the project is on (Modrinth · Hangar · SpigotMC), each linking to its page.
  - **Browse**: one search box (the top one searches as you type inside a category; the second bar is gone), Loader
    and Platform checkboxes (design-system `.fr` rows), Minecraft versions from MCJars. The Category filter needs
    an extension change (owner approval).
  - Filter checkboxes draw a real tick icon (the rotated-border tick looked like a white line), and tabs no longer
    show a clipped blue focus box after a mouse click: `main.tsx` marks pointer use on `<html data-pointer>`, and the
    tab ring (inset, rounded) shows for keyboard use only.
- **Deployed** release 20261117-182258 (commits 78fe961, f28d9f0): the round below. Checks: 263 core + 6 + 150 web
  unit tests, lint, 242 visual checks axe clean (MCJars and Spiget answered by fixtures). Smoke test: /, /market,
  /market/spigot/…, /servers/…/files, /manage and old.ofekassiag.com return 200; the CSP carries mcjars.app and
  api.spiget.org. Signed-in pages were not clicked through live.
- **Files fix and MCJars software** (owner feedback):
  - **Files** said "Couldn’t open this folder · per_page: greater than 100" and Advanced showed nothing: Calagopus
    caps a listing page at 100. Every folder listing now pages 100 at a time (Files, Overview counts, Content's
    disabled plugins, Worlds reset).
  - **Advanced** file editor uses the whole window (no 1440px cap, full height) on wide screens.
  - **Software from MCJars** (D-028; `https://mcjars.app` and `https://api.spiget.org` added to the CSP with the
    owner's approval): the SoftwarePicker, the New instance wizard and admin Create server list every server
    software with versions, dates, snapshots, Java and builds, and install the chosen build straight into the instance
    folder (pull, unpack, remove with core file routes), so Forge, NeoForge, Folia, Spigot, Velocity and the rest now
    work and no reinstall is needed. Reinstall software uses the newest build of the same version.
  - **Presets in the wizards**: New instance has "Start from a preset" (its software from MCJars, then its add-ons,
    settings and world as an engine job); admin Create server offers the SoftwarePicker or a preset, the image
    follows Java, and the raw image/startup/variables fold under Advanced.
  - **Marketplace like the design system**: pill counts, shelf hints and See all, the Server presets shelf and
    Presets page, Installed badges. **SpigotMC** plugins join Modrinth and Hangar in browse, and the **same project
    on several platforms is one row** ("Modrinth · Hangar · SpigotMC", downloads summed). SpigotMC-only plugins install
    by a direct download into `plugins/`; external or paid ones open on SpigotMC.
  - Fixed: switching instances compared image names (`yolks:java_21`), so eggs naming images differently would ask
    for a Java switch they didn't need.
- **Deployed** release 20261117-163656: everything below since release 20261117-075527. Admin pages now load on
  first visit (the entry script had grown to 154 KB gzip, over the 150 KB budget; it is 80 KB now). Checks: 245 + 6 +
  147 unit tests, lint, 242 visual checks axe clean. Smoke test: /, /market, /market/creators/…, /servers/…/settings,
  /manage, /manage/databases and old.ofekassiag.com return 200; `live.mjs` axe clean on desktop and phone (sign-in
  page; signed-in pages were not clicked through live).
- **Owner feedback round (friendlier, less intimidating):**
  - **Server Settings** shows one section at a time from the index instead of thirteen stacked sections; unsaved
    changes in other sections stay in the save bar. Startup command and Java & image moved to a "For experts" group;
    Configuration is "Game settings"; Mounts only shows when an admin added one.
  - **Software** uses the design system **SoftwarePicker** (type tabs, software, versions with Latest and Your
    worlds, build row, a footer that says what will change). On the H0rizon egg it installs the choice into the
    active instance without wiping (rule 7) and switches Java when the version needs it, matching Java by version
    rather than image name (an image-name mismatch would have refused every change); on a stock egg it sets the
    version variable and reinstalls without wiping. Versions older than the worlds are hidden behind one line.
  - **Profile**: the account menu has the DS AccountMenu's Profile row, opening the new **creator page**
    (CreatorProfile) with your presets and an in-place Edit profile; marketplace author names open their page.
  - **Top nav hover** lights only the hovered link (a FileTree `.tn:hover` rule matched the nav strip).
  - **Dialogs** have no blur behind them, just a plain dim.
  - **Console Share** keeps using api.mclo.gs but now ends in the dialog with the link, Copy link and Open log;
    before, the log page was opened after the upload, which browsers block as a popup.
  - Admin: database host page (version, databases with sizes, typed-confirm delete) and location page (nodes,
    linked database hosts and agents).
  Tests: 245 core + 6 + 147 web, 242 visual checks axe clean; new visual checks creator, consoleshare, settings-software, navhover.
- **Admin parity with the classic admin** (commits 30a83b8 … this one; not deployed until the release line above
  says so). Settings: every Calagopus setting, including Branding, Updates (release tokens write-only) and Email
  templates (edit, preview, reset). Backup targets: new, edit, test, duplicate, delete and a target page. Sign-in
  providers: new (with discovery), settings, role mappings, linked people, duplicate, delete. Nests and eggs: new,
  edit, delete, duplicate, move, export, update from link or repository, bulk actions, YAML and link import, every
  egg setting, variable order and duplicate. Duplicate on mounts, devices, locations, nodes, egg configurations and
  announcements; announcement audience, translations and dismissible until. Nodes: Backups, Logs and Databases tabs,
  tunnel metrics and key rotation, bandwidth, what is given to servers, Wings settings for several nodes, address
  check while pairing, bulk allocation edit. Servers: clear state, cancel transfer, failed-backup actions, transfer
  archive / compression / parallel streams, Import shown disabled (Calagopus has no import route; nor does the
  classic admin). Users: external id in search, sign-in links tab, delete (typed confirm). Egg repositories: edit
  (sign-in sent only when replaced). Egg configurations: combined rules, port deployment and page order as checked
  JSON. Search opens egg pages; File › New server, Home and the rail open the create stepper; the owner's Move and
  Delete open the server's admin page. Remaining classic-only: extension add/rebuild/restart (rule 2) and the
  items in docs/CLASSIC_PARITY.md. Tests: 245 core + 6 + 143 web, typecheck and lint clean.
- **Deployed** release 20261117-075527: the node Configuration tab (Wings' config.yml, new node token shown once)
  and the server Preset tab. The config editor and its YAML parser (js-yaml 4.3.2, patched) load only when the tab
  opens, keeping the entry script at 127 KB gzip. Checks: 383 unit tests, lint, 218 visual checks axe clean. Smoke
  test: /, /manage/nodes and old.ofekassiag.com return 200; `live.mjs` axe clean on desktop and phone.
- **Admin: node Configuration tab** (`/manage/nodes/<id>`): Wings' config.yml, read live from the node, edited as
  YAML in a DS CodeBlock with the save bar. The token and passwords are blanked and machine-only settings left out
  before anything renders; Save sends a merge patch of only the changed settings (a node set to ignore panel updates
  says so). "Make a new token…" (type the node's name) shows the new token once (D6) as the two config.yml lines.
  Tests: helpers (secrets never in the text or patch), the tab's PATCH body and the reveal-once gate; visual checks
  `adminnodeconfig` (desktop, phone) and `adminnodetoken` axe clean. Not deployed yet.
- **Admin: server Preset tab** (after Content, as in the preview): the preset the instance was set up from, its
  version and any update, and each of its files as unchanged, edited or missing; an instance picker on
  multi-instance servers. The earlier DESIGN_GAPS note that no record exists was wrong: the extension keeps one.
  Test and visual check `adminsrv-preset` axe clean. Not deployed yet.
- **Deployed** release 20261117-072312: everything below back to release 20261117-061330 (the server page's Instances,
  Content, Players, Egg and Activity tabs under More ▾, database hosts: add, edit, test; mount and device allow-lists,
  private egg repositories and installing their eggs, egg configuration editing, egg settings and variables, node
  private network). Lint fixes before the deploy: checkbox-row labels annotated like CheckField, a misplaced
  suppression moved, and the SSH-key placeholder (which tripped the deploy's secret scan) reworded. Smoke test: /,
  /manage, /manage/mounts, /manage/eggs and old.ofekassiag.com return 200; `live.mjs` axe clean on desktop and phone.
- **Admin: edit a database host** (row menu › Edit…): name and public address; connection details are replaced only
  when "Replace connection details" is on (the saved ones are never loaded), then tested. Test covers the PATCH body.
  Not deployed yet.
- **Node private network**: the node Settings tab has a Private network card (connected / disconnected / not
  supported, certificate fingerprint, host and UDP port): join the network, change the address, or leave it. Test
  covers joining; visual check `adminnodesettings` axe clean. Not deployed yet.
- **Admin eggs can be edited**: a Settings tab on each egg (name, author, description, startup commands and images
  as editable lists, stop command, separate port, force outgoing IP, install script) saving one PATCH of what changed,
  and variables can be added, edited (secret defaults stay write-only) and deleted. Config-file parsers, startup-done
  patterns, features and the file deny list stay in the classic admin. Tests cover the patch and variable bodies;
  visual checks `adminegg-settings`, `adminegg-var` axe clean. Not deployed yet.
- **Admin egg configurations can be created, edited and deleted**: name, order, description; applies to all
  servers or ticked eggs, nests, nodes or locations; custom startup (Inherit / Allow / Block), firewall and private
  network (Inherit / On / Off); owners pick their own ports from a range. Saving keeps what the form doesn't cover
  (combined rules, port deployment, page order). Tests cover the body (and what it keeps) and the edit flow; visual
  check `admineggcfgedit` axe clean. Not deployed yet.
- **Admin egg repositories: private ones and installing eggs.** New repository takes Public, Username and token, or
  SSH key (key and passphrase typed once, never shown). "Eggs and install…" lists a repository's eggs (search, tick
  several) and installs them into a nest (defaults to the repository's own). Tests cover the credentials body and the
  install call; visual checks `admineggreponew`, `adminrepoeggs` axe clean. Not deployed yet.
- **Admin: database hosts and where mounts and devices may be used.** Databases › Add database host (name, MySQL /
  Postgres / MongoDB, host, port, username, password typed once and never shown, optional public address), tested
  right after; each host has Test connection and Delete (refused while it still has databases). Mounts and Devices ›
  "Nodes and eggs…" ticks the nodes and eggs that allow one, saving only the changes. Tests cover the create body and
  that the password isn't rendered, and the allow-list diff; visual checks `admindbnew`, `adminallow` axe clean. Not
  deployed yet.
- **Admin server page follows the preview's tab bar**: Overview, Build & limits, Startup, Network, Backups,
  Instances (H0rizon egg only), Content, then **More ▾** with Databases, Egg, Mounts & devices, Players, Install log
  and Activity (new `Tabs more` in `@h0/ds`: a `.tline .more` tab that opens a menu; the open item's name shows on
  it). New tabs: Instances (each instance, active / next restart, software), Content (marketplace items, updates,
  size), Players (online now from the game's status), Egg (the server's variables; secret values write-only; saves
  only changed ones), Activity (the server's log). Each opens the panel's own page for more. Tests cover the Egg
  save and secrets; visual checks `adminsrv-*` axe clean. Not deployed yet.
- **Deployed** release 20261117-061330: everything below back to release 20261117-000006 (Settings › Storage, node
  onboarding and the node Settings tab, Create user, Import egg, server transfers and the new bulk bar, the server
  page's Network, Databases, Backups, Mounts & devices and Install log tabs; entries say "Not deployed yet" as
  written). Tests core 245, ds 6, web 118; full visual suite 205 checks axe clean; entry script 146 KB gzip (budget
  150). Smoke test: `/manage` pages 200; old.ofekassiag.com 200; `live.mjs` axe clean.
- **Admin server page: Mounts & devices and Install log tabs.** Attach a mount or device the server's node and egg
  allow, or detach one; the install log shows the script's last 300 lines. Test covers attach and the log; visual check
  `adminsrv-mounts-devices` axe clean. Not deployed yet.
- **Admin server page: Network, Databases and Backups tabs.** Network lists the server's addresses (primary first,
  notes), Make primary, Remove, and Add address from the node's free ports, up to the server's limit. Databases lists
  each database with where to connect and its user; passwords are never shown (test). Backups lists each backup's
  state, size and age, with the total stored and failures. Visual checks `adminsrv-network`, `adminsrv-databases`,
  `adminsrv-backups` axe clean. Not deployed yet.
- **Admin server transfers**: Transfer (row menu, server page, and the bulk bar) opens a dialog with the Create-server
  node picker, Keep port numbers / New ports, and Move backups too (and delete them from the old node). It starts one
  mass transfer per source node and follows each server in the progress tray (D8): % while moving (from the node's
  transfers), the size or "Moved" when it lands, the reason if it stops. The bulk selection bar now matches the
  AdminServerList preview: Power menu (Start, Restart, Stop, Kill), Suspend, Transfer, Delete, and Esc clears it.
  Tests cover batching per node and the tray follow-up; visual checks `adminselbar`, `admintransfer`,
  `admintransfertray` axe clean. Not deployed yet.
- **Admin Import egg** (Nests & eggs › Import egg): AdminDialogs D7, Upload (or drop) / Paste JSON, summary (egg and
  author, into nest, images and variables), and on a name already in the nest a warning that offers "Update
  <egg>" from the file instead (Calagopus refuses duplicate names). Lands on the egg. `Select inline` (`.strig.inl`)
  added to `@h0/ds`. The Overview "H0rizon egg imported" fix now opens Nests & eggs. Test covers parsing and the
  clash path; visual check `admineggimport` axe clean. Not deployed yet.
- **Admin Create user** dialog (Users › Create user): username (Calagopus' 3–15 letters, digits, underscores),
  email, role, admin, and either a setup email (the account-created email; offered when Email is on) or a password
  (8+ characters, the rule Calagopus uses for password changes). Lands on the new user. Overview's setup checklist
  now fixes Email, Captcha, a node's backups and the extension inside the app (egg import still opens the classic
  admin). Visual check `adminusernew` axe clean. Not deployed yet.
- **Node Settings tab**: name, description, location, backup target, takes new servers, Wings and public address,
  SFTP host and port, memory and disk (GiB); Save sends one PATCH with only what changed (test). Wings card shows
  the version and, when one is out, Upgrade (confirm; POST /nodes/{node}/upgrade). Wings' config.yml (holds the
  node token) and tunnels stay in the classic admin. Admin T2 header actions wrap on phones. Visual check
  `adminnodesettings` axe clean. Not deployed yet.
- **Admin Settings › Storage**: where assets are kept, on the panel (folder) or S3 (endpoint, bucket, region,
  public address, access key, write-only secret key, path-style). The saved secret goes back unchanged unless
  replaced and is never rendered (test). Visual check `adminsettings-storage` axe clean. Not deployed yet.
- **Node onboarding**: Nodes › Add node is a dialog (name, location, Wings address, SFTP port, memory and disk in
  GiB; POST /api/admin/nodes) that lands on the new node with Connect Wings open. Connect Wings (also a button on
  every node) makes a one-time enrollment command shown in the AdminDialogs D6 pattern (Shown once, Copy, "I've
  saved it" gates Done; the command wraps instead of scrolling), or pairs a waiting Wings with its pairing code. The
  node token is never fetched. New `@h0/ds DialogTabs` (`.rtabs`) for dialog mode switches, also used by Add an SSH
  key. Visual checks `adminnodeadd`, `adminnodeconnect`, `adminnodeenroll` axe clean. Not deployed yet.
- **Deployed** release 20261117-000006: Mounts, Databases, Devices, Egg repositories, Egg configurations and Assets
  (entries below, under 2026-11-16, said "Not deployed yet" when written). Tests core 245, ds 6, web 110; entry
  script 141 KB gzip (budget 150). Smoke test: the six new `/manage` pages 200; old.ofekassiag.com 200.

## 2026-11-16
- **Deployed** release 20261116-233618: everything below, back to the previous release, goes live (Create server, admin
  Ctrl K and alerts, progress tray and Change owner, Nodes, Roles, Announcements, Locations, Self-serve and Player
  history, marketplace Featured / Flags / Sources, Nests & eggs, Backups, Extensions, Sign-in providers, the
  Settings sections and the phone-padding fix from the last release). Tests core 245, ds 6, web 102; full visual
  suite 174 checks axe clean; entry script 135 KB gzip (budget 150). Smoke test: 19 pages including every new
  `/manage` page 200; old.ofekassiag.com 200; `live.mjs` axe clean.
- **Admin Egg configurations** (`/manage/egg-configurations`): read-only list in apply order, with which servers
  each rule applies to in words ("1 node and not 1 location") and what it changes (ports, custom startup, page
  order, firewall, private network). Later rules win [Verified: shared/src/models/egg_configuration.rs merge].
  Visual check `admineggcfg` axe clean. Not deployed yet.
- **Admin Assets** (`/manage/assets`): browse the panel's public files by folder (breadcrumb), image thumbnails,
  Upload (multipart PUT into the open folder), Copy link, Open and Delete. Test covers folder browsing, upload
  target and delete names; visual check `adminassets` axe clean. Not deployed yet.
- **Admin Devices and Egg repositories** (`/manage/devices`, `/manage/egg-repositories`): Devices is a T1 list with
  New / Edit (paths, read / write / make device files as the cgroup `rwm` string, owners can add it) and Delete.
  Egg repositories lists each Git repository (address shown without any `user:password@`), egg count, last sync and
  an Auto-sync switch, with Sync now ("N eggs found"), Delete (installed eggs stay: the FK is `ON DELETE set null`) and
  New repository for public ones; credentials are never rendered (test). Visual checks `admindevices`, `admindevnew`,
  `admineggrepos`, `admineggreponew` axe clean. Not deployed yet.
- **Admin Mounts and Databases** (`/manage/mounts`, `/manage/databases`): Mounts is a T1 list with New / Edit
  (name, description, node folder, where servers see it, read only, owners can add it; paths must be absolute with no
  `..`) and Delete; which nodes and eggs use a mount stays in the classic admin. Databases lists database hosts with
  switches for new databases and maintenance; host credentials are never rendered (test). Visual checks
  `adminmounts`, `adminmountnew`, `admindbs` axe clean. Not deployed yet.
- **Admin Sign-in providers**: on/off and sign-in page switches per provider; secret never shown (test). Visual check
  `adminoauth` axe clean.
- **Admin Settings follow the preview's list**: new Servers and Rate limits sections; per-account caps moved into
  Accounts & sign-up ("Limits" is gone). The admin sidebar scrolls instead of squeezing rows when a long section is
  open. Test (a rate limit is sent whole); visual checks `adminsettings-servers`, `adminsettings-rates` axe clean.
 
- **Admin Extensions (read-only)** and the sidebar's "H0rizon 0.9.4" version label. Test; visual check `adminexts`
  axe clean.
- **Admin Backups (read-only)**: `/manage/backups` with per-target 30-day results and stored size; credentials never
  rendered (test). Visual check `adminbackups` axe clean.
- **Admin Nests & eggs (read-only)**: `/manage/eggs` list and egg pages (startup, images, variables, servers). Test;
  visual checks `admineggs` (desktop, phone), `adminegg` axe clean.
- **Marketplace Featured, Flags and Sources (admin)**: the sidebar's Marketplace now opens Queue, Featured, Flags and
  Sources. Tests (flag added beside the existing ones, CurseForge key removed without being shown); visual checks
  `adminfeatured`, `adminflags` (desktop, phone), `adminsources` axe clean.
- **Admin Self-serve and Player history**: `/manage/selfserve` (config with the extension's validation, quotas) and
  Settings › Player history. Tests (validation blocks save, quota change, recorder switch, config checks); visual
  checks `adminselfserve` (desktop, phone), `adminplayers` axe clean.
- **Admin Locations**: `/manage/locations` with create, edit and delete. Test (create body); visual check
  `adminlocs` axe clean.
- **Admin Announcements**: `/manage/announcements` list and editor with a live preview (the same Alert people see).
  Tests (publish body, only changed fields on save); visual checks `adminanns`, `adminann` (desktop, phone) axe
  clean.
- **Admin Roles**: `/manage/roles` list, New role / Duplicate, and the role page with the PermissionMatrix for admin
  and server permissions. Ctrl K lists Roles and Nodes pages. Test (two-step switch and save body); visual checks
  `adminroles` (desktop, phone), `adminrole` axe clean.
- **Admin Nodes**: `/manage/nodes` list and node pages (live load, servers, facts, maintenance, allocations with port
  ranges). Sidebar Nodes, the node-health header, Overview › All nodes, alerts and Ctrl K now open them. Admin T2 tab
  panels start 16px under the tabs. Tests (maintenance request, add a range, port parsing); visual checks
  `adminnodes` (desktop, phone), `adminnode`, `adminnode-alloc` axe clean.
- **Progress tray and Change owner (AdminDialogs D8, D3)**: bulk server actions show per-server progress in the
  tray; Change owner picks a user. Bulk-bar buttons now have names on phones (they show icons only). Tests (tray
  rows and close, owner change request); visual checks `admintray` (desktop, phone), `adminowner` axe clean. Not
  deployed yet.
- **Admin search and alerts (AdminSearch)**: Ctrl K in the admin area searches servers, users, nodes, eggs and
  admin pages; the bell opens the alerts popover. Test (bell, mark all read, search by name and by page); visual
  checks `adminsearch`, `adminbell` (desktop, phone) axe clean.
- **Create server (AdminCreateServer)**: Servers › Create server opens the six-step stepper (start from, owner,
  placement, software, limits, review) and shows install progress after Create. Test walks every step and checks
  the request; visual checks `admincreate` (desktop, phone) axe clean.
- **Deployed** release 20261116-221111: admin Settings, marketplace moderation and the phone padding fix go live.
  Tests core 245, ds 6, web 80; full visual suite 140 checks axe clean; smoke test /, /me, /manage,
  /manage/settings/email, /manage/market, /manage/servers, /status, /terms, /privacy 200; old.ofekassiag.com 200;
  `live.mjs` axe clean.
- **Marketplace moderation (AdminModeration)**: `/manage/market` with the queue, reports and the keyboard-driven
  review dialog (approve, hide, reject with a note; publisher verify/suspend; resolve reports, hide a reported
  review). Sidebar H0rizon › Marketplace with the waiting count; the overview's "Open queue" now opens it. Tests:
  reject needs a note and posts it, resolving a report hides the review first. Visual checks `adminmod` (desktop,
  phone), `adminmod-review` axe clean.
- **Admin Settings (T3)**: `/manage/settings/$section` for General, Accounts & sign-up, Passkeys, Email (with Send
  test), Captcha, Activity & privacy and Limits, following the AdminSettings preview. Saves only the changed fields;
  secrets are write-only because Calagopus' GET returns them in clear (PITFALLS). Tests: only changed fields are
  sent; the SMTP password is never in the page and goes back unchanged. Visual checks `adminsettings` (desktop,
  phone), `adminsettings-acct` (light) axe clean.
- **Phone padding fix**: the wide-screen rule had removed the content area's side padding on phones; the design
  system's 12px/8px is back.
- **Deployed** release 20261116-212450: the admin area (`/manage`: Overview, Alerts, Activity, Servers, Users), solid
  menus, Schedules closer to its preview, the wide-screen cap and the PermissionMatrix go live. Full visual suite
  134 checks axe clean; smoke test: /, /me, /activity, /manage, /manage/servers, /manage/users, /market, a server's
  schedules and activity, /status, /terms, /privacy 200; old.ofekassiag.com 200; `live.mjs` axe clean.
- **Design system catalog** (`docs/DESIGN_SYSTEM_CATALOG.md`): all 89 components by group, what each is for, key
  classes, and the `@h0/ds` component or file that already implements it; CLAUDE.md routes to it.
- **Wide screens**: page content stops at 1440px and is centred (side padding on the shell's content area), so
  4K and ultrawide windows no longer stretch cards and charts. Visual checks `wide-home`, `wide-server`,
  `wide-admin` at 2560×1440, axe clean.
- **Schedules closer to its preview**: Run history (server Activity searched for "schedule"; the activity page
  takes `?q=`), next runs as "in 14 h 36 m" with "04:00 tomorrow", paused rows show Status · Paused, the edit hint
  under the list, "already runs in this window" on Best time, Recent runs › All, and the failure box as the
  preview's plain alert with View log.
- **Menus match the Menu preview**: solid surface (no see-through blur), account row, Theme radios, Admin area with
  its out icon, Log out in red last (panel rail, phone and admin sidebar share `shell/accountMenu.ts`); View › Theme
  uses radios; checkbox rows use the small Checkbox.
- **Admin area started (M6)**: `/manage` with the AdminSidebar shell, Overview, Alerts, Activity, Servers (list
  and detail with limits), Users (list and detail). `@h0/core/permissions` gained `canAdmin` / `hasAdmin` (role
  admin permissions; names checked against Calagopus `shared/src/permissions.rs`). Rail Admin and the account
  menu's Admin area open it. Tests (overview, filter and suspend, save limits, turn off a user's 2FA); visual checks
  `admin` (dark/light × desktop/phone), `adminservers`, `adminserver`, `adminusers` axe clean.
- **Deployed** release 20261116-170902: Activity (server and account), the account page `/me`, two-step set-up from
  the gate and the PermissionMatrix go live. Smoke test: /, /me, /activity, /market, a server's activity and
  settings, /status, /terms, /privacy 200; old.ofekassiag.com 200; `live.mjs` login axe clean (desktop, phone).
- **PermissionMatrix**: the design system's PermissionMatrix as a DS component (`@h0/ds` PermissionMatrix: filter,
  group select-all with a mixed state, Expand all, dangerous rows marked with an icon) on `GET /api/client/permissions`.
  Settings › Users › Change access has a Custom role that opens it; the classic "Fine-tune permissions" hand-off is
  gone. Test (edit through the matrix, PATCH body) and visual check `permmatrix` axe clean.
- **Activity and account pages (M5)**: server Activity `/servers/:id/activity` and account Activity `/activity` on
  one shared table (search, Type and Person facets, CSV export, paging); `@h0/core/activity` gained `eventGroup`,
  `eventTone`, `eventActor` with tests. Account page `/me` (profile, avatar, email, password, authenticator app with
  QR and recovery codes, email codes, passkeys, sessions, connected accounts, SSH keys, API keys) on core account
  routes; the required two-step gate sets it up in place. The account menu, File menu, palette, rail, phone nav,
  Home, Overview and Files links now open these pages instead of old.ofekassiag.com. New dependency
  `qrcode-generator` 2.0.4 (MIT) for the QR code. Tests: activity (list, facets, search), account (profile save,
  password match, read-only API key shown once, sessions, account activity, gate set-up keeps the recovery codes).
  Visual checks `activity`, `account`, `acctactivity` (dark/light × desktop/phone) and `accttotp` axe clean.
- **Deployed** release 20261116-163433: Instances, Content, Marketplace and Schedules go live. Smoke test: /, /market,
  a server's schedules, instances and content, /status, /terms, /privacy 200; old.ofekassiag.com 200; `live.mjs` login
  axe clean (desktop, phone).
- **Schedules page (M5)**: the Schedules design with timeline, list, side column, templates and the sentence-style
  editor on core schedule routes (see FEATURES). `@h0/core/schedules/page` (window runs, quiet window, colour,
  kind, last result) with tests; `nextCronRuns` takes an optional end so the timeline scans only its window. Page
  tests (list, switch, create from a template, edit a step). Visual checks `schedules` (dark/light ×
  desktop/phone) and `schedEditor` axe clean. NavBar Schedules opens it. Live in 20261116-163433.
- **Marketplace (M4)**: MarketplaceHome, MarketItemPage and InstallDialog on the existing M0 catalog and engine
  clients (`@h0/core/marketCatalog`, `marketEngine`); new `@h0/core/marketCompat` (quick card verdicts) with tests.
  Page tests (shelves and verdicts, install with a dependency via plan and job). Visual checks `market`
  (dark/light × desktop/phone), `marketitem`, `marketinstall` axe clean. Live in 20261116-163433.
- **Content page (M4)**: the Content design on the extension's installed view, update and remove plans and jobs,
  and core file renames for on/off (see FEATURES). `@h0/core/content` (rows, boot-log status, dependencies) with
  tests; page tests (list, turn off, update via a job, remove warns about dependants). Visual check `content`
  (dark/light × desktop/phone) axe clean, with two deliberate contrast fixes. Live in 20261116-163433.
- **Instances page and New instance wizard (M4)**: the Instances, InstanceWizard and Switch instance designs on core
  file/power/install routes (see FEATURES). `@h0/core/instances` ported from v1 with tests (plus `javaFor`,
  `patchMeta`, `activated`/`origin` in instance.json). Settings › Reinstall queues the active instance on instance
  servers. Visual checks `instances` (dark/light × desktop/phone), `instwizard`, `instswitch` axe clean; page tests
  for switch (backup first, order), create (rule 7, copy before queue) and non-instance servers. Live in 20261116-163433.
- **Deployed** release 20261116-125520 with `deploy/deploy-frontend.sh`: M3 Files (Basic, Advanced, Trash, Backups,
  uploads), announcements and branding, Players, Worlds and Settings go live. Smoke test: /, a server's settings,
  /status, /terms, /privacy 200; old.ofekassiag.com 200; `live.mjs` login axe clean (desktop, phone).
- **Server settings page**: the ServerSettings preview at `/servers/:id/settings` with all twelve sections, a sticky
  section index and one save bar (see FEATURES). NavBar Settings opens it; Startup, Databases, Network and Users left
  More. New `@h0/core/serverConfig` (line-preserving YAML get/set, startup resolution, Aikar flags, Java versions)
  and `@h0/core/presets` (ported from v1, guarded by the 1.2.9 permission list). Tests: page (save bar, invite,
  firewall, rule 7 reinstall) and core; visual checks `settings` (dark/light × desktop/phone) and `settings-dirty`
  axe clean. Fixed a typecheck error in the Worlds test.
- **Worlds page (M4)**: the Worlds preview: worlds from the files, level.dat facts (new NBT reader), region map with
  border, spawn and players, dimension sizes, download, back up, reset a dimension, load another world, new world,
  upload a world, game rules. DS icon set gains archive, bolt, grip, map (paths copied from the previews). Visual
  check `worlds` axe clean; tests.
- **Players page (M4)**: the Players preview with whitelist/ops/bans/everyone, play time from stats files, actions
  by console command (running) or file edit (stopped), Import list, NavBar online count. Visual check `players` axe
  clean; tests for listing, whitelist add and ban.
- **Files drafts and image viewer (M3)**: unsaved Advanced edits survive a reload; pictures open in a viewer. Backups left the server More menu (it is a Files tab now, as the design has it).
- **Files Backups tab (M3)**: the Backups preview in the app (tiles, table with live progress, create, restore with
  a safety backup and never truncating, download, rename, lock, delete, automatic backups via a schedule). Socket
  store now tracks `backup progress/completed/deleted`. Visual check `backups` (dark/light × desktop/phone) axe clean.
- **Files Advanced view (M3)**: the FileManagerAdvanced editor (tree, tabs, highlighting, find/replace, go to line,
  quick open, minimap, status bar, restart to apply). Visual check `advanced` (dark/light) axe clean.
- **Files page built (M3, not deployed)**: `/servers/:id/files` to the FileManager preview: browse, filter, sort,
  select, download (zip for several), new folder/file, rename, move, archive/unpack, delete to Calagopus' trash,
  Trash tab (restore, delete forever, empty), text edit dialog, resumable drag-and-drop uploads, Storage / Quick
  access / Recent changes / SFTP side column. NavBar Files now opens it; NavBar links match exactly (Overview no
  longer lights up on sub-pages). Tests: core helpers and a fake Wings node for uploads, page tests with MSW;
  `tools/visual/app.mjs` adds files (3 themes × desktop/phone) and trash, axe clean. Advanced view and the Backups
  tab are next (DESIGN_GAPS).
- **Announcements and branding** (ADMIN_CUSTOMISATION §3, M3 part): admin announcements show on Home and the server overview (dismiss rules as stock, Hebrew translations, safe Markdown); a custom panel icon and banner from Calagopus settings replace the Horizon mark, favicon and sign-in hero when set. Nothing changes until an admin sets them.
- **M3 start: platform adapter and storage helper** (DESKTOP_AND_NODES §2 rules 1, 2, 4, 10). `@h0/core/platform` (save file, windows, external links, copy, API base, auth headers) and `@h0/core/storage` (guarded `localStorage`). Console save and share, the pop-out, copy buttons, remember-me, language, redaction and player history moved onto them. No visible change.

### Admin customisation planned (D-031)
- New `docs/ADMIN_CUSTOMISATION.md`: every Calagopus customisation (from the live openapi) mapped to an Admin → Settings
  page and to where the app honours it, plus H0rizon sections; M3 shows announcements, M6 builds the settings.

### Relay decided (D-030)
- Hybrid: direct via UPnP first, relay as the fallback; relay limits editable by admins (global plus per user), built in M6.

### Desktop approvals and relay options (D-029)
- Owner approved the desktop/node plan except the relay. The desktop app must look exactly like the panel.
  DESKTOP_AND_NODES §1c compares relay, direct (UPnP), third-party tunnel and LAN-only, with bandwidth estimates and a
  recommended automatic hybrid with per-user limits.

### Desktop goals decided (D-028)
- Owner: Discord-level app, offline start (D2 from the start), local node a 14-year-old can set up. DESKTOP_AND_NODES
  gains §0 goals, §1a app features, §1b the "Host on this PC" wizard with a ≤ 15-minute, zero-command success measure,
  and rules 9–10 (render from cache, pluggable auth) for phase 1 code.

### Desktop and local-nodes readiness plan
- New `docs/DESKTOP_AND_NODES.md`: chosen direction (Tauri D1, WSL2 + Wings node), eight rules phase 1 code follows
  now (platform adapter, one API base, storage helper, route pop-outs, node-agnostic UI), an audit of today's code and
  readiness per milestone. M3 now includes the platform adapter. Routed from CLAUDE.md.

### Docs brought up to date
- CLAUDE.md, PROJECT_OVERVIEW, HOW_IT_WORKS, FEATURES and STATUS no longer say panel. redirects to old. or that the
  new app is unbuilt; they state M1 live, M2 built, M3 Files next, current test counts and the hand-off list.

### M2: console, lock and setup gates, prompts, history on the overview, pop-out
- One layout per server (`features/server/ServerLayout.tsx`): one Wings socket for all its pages, the lock banner
  (installing, moving, restoring; progress from WS `install/transfer/backup restore progress`; "Acknowledge and
  unlock" with `backups/unlock` or `settings/install/cancel` per Calagopus' own rules [Verified: source 1.2.9]) and
  the design system's SetupProgress as a locked dialog for self-serve first installs (extension v0.4 setup route).
- Console (`features/server/console/Console.tsx`), one design for overview and pop-out: ⋯ menu with text size,
  timestamps, Save log, Copy log, Pop out, Clear; at most 1 000 lines in view, older on scroll-up; Jump to latest;
  power changes as Marker separators; sent commands echoed as `> cmd`; completions with plain descriptions (as the
  CommandInput preview); vanilla commands missing an argument are rejected (`.cmd.bad`).
- EULA prompt (writes `eula=true` in the game folder, then starts) and wrong-Java prompt (pick an egg image).
- Usage card: Last 24 hours / 7 days / 30 days / 3 months, Network and Disk strips on the same time axis with one
  hover line and one tooltip, legend chips for every measure; the CPU, Memory and Disk tiles highlight their
  measure (owner: all graphs on the page, no dialog).
- Pop-out console at `/popout/:id` (window `h0-console-<id>`), from the console menu and the header's More menu.
- Server bar in the design's order with a More menu.
- Fix: plugins, worlds and `ops.json` are read from the active instance's folder on H0rizon-egg servers.

### Motion, public pages, centred passkey key (owner feedback)
- Motion: a sliding highlight on every segmented control, tab bar, range picker and the NavBar (`useSlider` in
  `packages/ds/src/motion.ts`; the NavBar uses the design system's own `.tnav .ind`). Sign in ↔ Create account slides
  the highlight and the form in from that side; pages fade up on arrival; the Cards/List switch and filters fade.
  All off under prefers-reduced-motion. A visual check fails if the highlight doesn't move.
- New public pages: `/status` (panel response time; your nodes when signed in), `/terms`, `/privacy` (written from
  what the panel really stores and which services it talks to; owner to review). Sign-in footer: Terms · Privacy ·
  Status · Old panel, as the preview.
- Passkey button: the key is centred in its tile. The preview's own CSS pushes it right (a rule meant for the chevron
  also matches the key); fixed in glue CSS and listed under "Deliberate fixes" in DESIGN_GAPS.md. A visual check
  measures it.
- CLAUDE.md working conventions now carry the owner's UI rules (one-to-one, common sense, motion, public pages).

### Every gap listed; most of them filled (owner: "add them in due time, document what you haven't")
- `docs/DESIGN_GAPS.md`: every part of LoginPage, HomeOverview and ServerOverview the app doesn't show yet, with the
  reason (blocked / later milestone / owner setting). CLAUDE.md points to it.
- `tools/visual/ref.mjs` now runs the previews' own scripts (owner approved; network blocked) and serves Open Sans
  locally, so references show charts, heads and the right font (they had fallen back to DejaVu).
- Sign-in: "Remember me" (unchecked = signed out when the browser closes; `features/auth/remember.ts`).
- Home: Players now peak, trend and sparkline; Servers online 24-hour strip; "Add memory" for admins; "Stopped 3 days
  ago"; Slow start in Needs attention; Coming up grouped across servers; Recent activity from your servers; shared
  servers show what you can do there; rail "Create server" for admins; Backups "last 03:00".
- Server overview: Health card and dialog (design system rules, from the facts we have), Content "14 plugins ·
  3 worlds", players' online time and op, plugin errors and the last boot in Recent events.

### Owner review: screens rebuilt one-to-one; Server overview live (start of M2)
- **Why the earlier screens missed parts:** the design-system previews draw their charts, sparklines, player heads
  and grass-block icons with `components/bundle.js` (`MinecraftPanel`). Our reference renders ran with JavaScript off,
  so those parts were blank there, and the app had left them out too. The helper is now ported to React in
  `packages/ds/src/components/charts.tsx` (Spark, TimeSeries, Bars, Ring, Heat, UptimeStrip, Head, Block: same
  geometry, markup and classes). Running the zip's own scripts in the reference tool was blocked by the session's
  safety classifier; `ref.mjs` still renders layout and colour only (owner decision pending, see STATUS).
- Sign-in: the brand card's sparkline, the three pixel heads, "All systems normal" (shown once the panel answers);
  the Cloudflare slot is now the design system's drawn `.cft` frame (Verifying… / Success! / Failed, CLOUDFLARE
  Privacy · Terms) with Cloudflare's own widget filling it only when it asks for a click.
- **Server overview** (`/servers/:id`, ServerOverview preview): header (grass-block icon, software · node · Live,
  status, address copy, Start · Restart · Stop · Kill with confirmations, More), CPU/Memory tiles with live sparklines,
  Disk bar, Uptime with today's 24-hour strip; console card (All/Errors/Warnings/Info/Chat with counts, filter,
  Share to mclo.gs after a confirmation, command line with ↑/↓ history); "Usage and players" chart (Memory, CPU,
  Players on a right axis, Offline bands, figures row, legend toggles, Table view, 1 h / 24 h / 7 d); side column:
  Instance (software, jar, Java, egg), Players with heads and slots bar, 30-day Uptime, When players are online
  (heatmap), Recent events. Data: Wings socket, resources/history, extension status + player history, activity log.
  The NavBar shows the server's pages (other pages still open on the classic panel).
- **Home:** players now (meta, tile, Players meter on running cards), Backups tile (count, size, last, OK/Failed),
  "Players and memory" across all servers, Uptime across servers with legend, When players are online, Coming up
  (next run of each enabled cron schedule, `packages/core/src/schedules/next.ts`).
- Still not built, no data source yet: Health score card (M7), per-player online time, TPS, Updates and Picked for
  your servers (marketplace, M4), "Unique players". Calagopus has no "Remember me" option (one server-wide session
  length, `app.session_duration_seconds` [Verified: user_session.rs]).
- Fixed: the catch-all server route (`/servers/$id/$`) also matched `/servers/$id`; it is now
  `/servers/$id/$section/$`.

## 2026-11-15

### Design system moved into the repo; Login and Home rebuilt to its previews
- The owner's design system zip is now `design-system/` (byte-exact; sha256 pinned in `VERSION.json`) and is the UI
  source of truth (D-026). `packages/ds/vendor/` is gone; `npm run sync:ds` reads `design-system/`. Its tokens and
  stylesheet are identical to the files used before, so colours and components did not change.
- Sign-in: brand panel shows the preview's floating cards; Turnstile runs invisibly as a "Checking you're human…"
  line and only grows to the full slot when Cloudflare asks for a click; Sign in waits for the token ("Checking…")
  instead of failing; "New here? Create an account" line; footer link "Old panel". Two-step: six code boxes, "Code
  changes in N s", "Sent to…" row for email codes, "Lost your phone? Use a recovery code".
- Home: alert when a server is above 90 % of its memory; meta shows nodes; Cards/List switch; server cards show uptime
  and a console button; side column with Needs attention (failed installs/restores, suspended, memory, node
  maintenance), Recent activity (your account's activity) and Shared with me. The admin-only "Other users' servers"
  switch is gone (the preview has none; admins see every server in the admin area).
- `tools/visual/ref.mjs` renders design-system previews for side-by-side comparison. Checks: 19 web tests, 22 visual
  checks with axe 0 serious in 3 themes × desktop/phone.

### New app live on panel.ofekassiag.com (milestone M1, owner approved "Yes, at M1")
- Shell, sign-in (passkey, password, two-step, create account, forgot password, Turnstile), account gates and Home
  are live. Other pages open on the classic panel.
- Caddy: the redirect to old. replaced by the static-site block (same CSP as v1); backup
  `/etc/caddy/Caddyfile.bak-20261115-211353`. Release `20261115-211306` was staged first, so the retired v1 was never
  served again. Smoke: `/`, `/login`, scripts 200; `/api` 200; old. 200; cross-site POST 403.
- Found by the checks and fixed before going live: a redirect loop that grew `?next=` until memory ran out, stopped
  server cards under 4.5:1 contrast (artifact fades the labels too), accessible names not matching visible text,
  modal menus hiding the page, entry script over budget (pages are now lazy chunks: 92 KB gzip).

### New app, milestone M0 (foundations; not deployed)
- npm workspaces: `packages/core` (v1's proven logic and 160 tests, regenerated API types), `packages/ds` (design
  system: token sync from pinned artifact files, React components on the artifact's classes, gallery), `web/`
  (Vite, TanStack Router and Query, Zustand, i18n, MSW), `tools/visual` (Chromium with unpacked libraries and fonts).
- Deploy script rewritten for `web/`: lint and a 150 KB entry budget added; it refuses to swap while panel. is in
  redirect mode, so nothing goes live before the M1 Caddy change.
- Real-browser gallery check: 3 themes × desktop/phone + dialog, axe 0 serious. It found dark `mute` under 4.5:1 on
  dialog key hints, so the recorded deviation `#969da7` stays (now explicit in `sync-ds.mjs`).
- The v1 archive's CLAUDE.md now says "retired, don't work here" (it was loaded automatically when a session entered
  that folder).

### v1 retired; repo starts from zero (owner decision)
- **panel.ofekassiag.com no longer serves v1.** Caddy redirects everything except the Calagopus paths to
  `https://old.ofekassiag.com/` (backup `/etc/caddy/Caddyfile.bak-20261115-202405`). `/api` keeps working, so Wings
  and the extension are unaffected [Verified: curl, 302 / 200].
- The v1 app, its tests and visual tools, and the old plans and design references (`plan.md`, `ADMIN_PLAN.md`,
  `MARKETPLACE_PLAN.md`, `design/`, old FEATURES, finished runbooks, `docs/archive/`) moved to
  `/home/ubuntu/h0rizon-v1/` (git clone with full history). They are reference only.
- Docs rewritten for the new state: CLAUDE.md, STATUS, PROJECT_OVERVIEW, FEATURES (new app, empty), HOW_IT_WORKS
  (Caddy, web app, marketplace installs, testing, where to change what), SOURCE_OF_TRUTH (D-023 updated, D-024),
  PITFALLS (note on v1 file names), Caddy README.

### Docs: rebuild plan and doc clean-up (no code or deploy)
- New [REBUILD_PLAN.md](../REBUILD_PLAN.md): one new frontend (web at `/`, current app at `/v1`), Tauri desktop app, remote and local nodes. Draft, awaiting the owner.
- The design system artifact is now the UI source (D-022); CLAUDE.md says where to read it and which docs are historical.
- Archived finished documents in `docs/archive/` (the original planning prompt, the preset creator dialog plan).
- Superseded notes on `plan.md`, `ADMIN_PLAN.md`, `research/design-tokens.md` and MARKETPLACE_PLAN §6.
- Fixed stale "not installed" lines in HOW_IT_WORKS, FEATURES and PROJECT_OVERVIEW: extension v0.9 is installed and includes v0.2–v0.8.

## 2026-11-13

### Built, not deployed: preset creator dialog redesign
- Save as preset is now a "preset creator" (plan `docs/archive/preset-creator-dialog-2026-11-13.md`, owner references): live
  preview on the left (gradient hero with the marketplace card as it will look, contents card after reading),
  numbered step rows on the right (instance → what goes in, with file chips and Read → describe it, locked until
  read), segmented controls for visibility and kind, tag chips, and a "Before you share" tips panel that turns into
  the secrets warning. `RichDialog` gained `icon`, `size: 'xl'`, `bodyClassName` and `footerStart`. 594 tests;
  local visual check clean (both themes, desktop and phone).

### Built, not deployed: one marketplace frame, Save as preset dialog
- `/market` and `/market/c/:category` share one frame (`MarketLayout`): title, "Install into", search, My library,
  Collections, **Save as preset** and the category chips stay put; switching Home / Plugins / Mods / Presets only
  swaps the container below. The search box is shared and types ahead; the tab pages no longer have their own
  headers or search.
- **Save as preset** is a dialog (Instance step, then Listing step) opened from the frame, and from
  `/market/publish?new=1` (the instance Content tab link). Editing a preset (listing and new version) is a dialog too.
- Design rule (owner, 2026-11-13): menu-like pick-and-do flows are dialogs, not pages, and dialogs look like the
  owner's references: new `RichDialog` (left-aligned title + close, muted description, full-width segmented tabs,
  labelled fields, divider footer with right-aligned Cancel / primary). Used by Save as preset, Edit preset, the
  install plan review and New instance (Blank / From a preset, no longer an inline card). The shared confirm /
  prompt / form dialogs (`.pbox.dlg`) got the same left-aligned layout and divider footer, so every dialog matches.
- Removed the "test-boot" option from the preset install form earlier; 590 frontend tests pass.

### Live 2026-11-13: extension v0.9 installed, SPA release 20261113-124324 deployed
- Backup `h0-backup.sh` (20261113-122254) and a copy of the v0.5 zip first. Zip v0.9 installed, `web` restarted; the
  heavy image compiled in the background (about 80 s) and the four migrations (featured, engine, presets, community)
  applied at 12:24 UTC. All new routes answer 401 signed out; panel and old both 200. Not yet run signed in: the real
  create/replace/rollback test in the runbook still needs a test server.
- Rollback: copy the v0.5 backup zip (or v0.7/v0.6 zip from `extension/dist/`) over the installed one and restart `web`;
  frontend `deploy/rollback-frontend.sh`.

### Built, not installed: extensions v0.8 (presets) and v0.9 (community)
- Zips `extension/dist/com_ofekassiag_h0rizon-v0.8.c7s.zip` and `-v0.9.c7s.zip`, runbook
  `docs/runbooks/extension-v0.9-presets-community.md`. Presets: browse, publish (any user, moderated), capture an
  instance with secret redaction, versions, remix, config suggestions, create-new / replace / 3-way update through
  the v0.7 job engine, health score and resource estimates. Community: reviews, reports, publisher profiles,
  collections with follow, admin queue and moderation actions. 97 extension tests; not run on the live panel.
- Not built: test-boot on a copy (the SPA option is removed), binary uploads (D-M6).

### Built, not installed: extension v0.7 (install engine)
- `extension/dist/com_ofekassiag_h0rizon-v0.7.c7s.zip`, runbook `docs/runbooks/extension-v0.7-engine.md`. Durable
  install jobs (plan → confirm → run, background task every 2 s), dependency resolver, mrpack modpacks, worlds,
  restore points (snapshot under `.h0/restore/<job>/` plus a core backup when replacing), rollback, per-instance
  manifest `.h0/content.json`, installed index, updates by hash, reconcile, diagnose, library and history.
  75 extension tests; not run on the live panel. SPA client adjusted to the as-built shapes (cancel returns the job,
  failed jobs say whether files were put back, typed confirmation uses the planned target name).

### Built, not deployed: Marketplace v2 SPA for Phases 3–7 (waits for extension v0.7–v0.9)
- Engine UI (v0.7 contract in MARKETPLACE_PLAN.md §5): **plan review** dialog (adds/replaces/removes, steps,
  restore point, warnings; destructive plans need "I understand" + the typed instance name; blocked plans can't
  start; "wait for the next restart" option), global **job tray** (polls, resumes after reload, cancel, roll back),
  item installs go through the engine when the server has it (worlds: "new folder" or "replace, backup first").
- Server **Content** tab (replaces Add-ons when the engine exists; falls back otherwise): installed items with
  updates, pins, update channel, remove, "Scan files" (adopts known files), "Check for problems" (log diagnosis with
  "Roll back the last install"), security-flag banners, links to compatible content, applied preset with drift and
  update, Save as preset.
- **My library** (`/market/library`): installed by server/instance, updates, history.
- **Presets** (v0.8 contract `docs/marketplace-api-presets-community.md`): catalog (presets + starter bundles,
  health score, verified build), preset page (contents, requirements, typical use, versions), install as **Create new
  instance** (server, name, version, optional components, test-boot) or **Replace current instance** (software check
  with "create a new instance instead", optional world replace) with a diff before the plan review; remix;
  **publish area** (save an instance as a preset with secret warnings, listing, visibility, submit, new versions);
  compare two presets.
- **Community** (v0.9 contract): reviews and ratings on items and presets, reports, publisher pages, collections
  (with "install all that fit"), admin **Marketplace moderation** (queue, featured editor, security flags editor).
- Dashboard **What's new** card; file editor shows how published presets configure the same plugin file.
- Checks: 588 frontend tests; real-browser check of preset, publish, library and compare pages (both themes, 1440/390
  px): 0 serious axe issues, no console errors, no horizontal scroll.

### Built, not installed or deployed: Marketplace v2 Phase 1–2 (MARKETPLACE_PLAN.md, owner-approved "implement it all")
- Plan: `MARKETPLACE_PLAN.md` (architecture, data model, API, install engine, presets, library, creators, the 17 extra
  features in §13, instance page "blank or preset").
- Extension **v0.6** (`extension/dist/com_ofekassiag_h0rizon-v0.6.c7s.zip`, runbook
  `docs/runbooks/extension-v0.6-catalog.md`): categories registry; search by category with sort and server-side
  filter; item details (body, gallery, authors, license, links); versions with changelogs; creator profiles; home
  rails (featured/trending/popular/new/updated); admin featured list and security flags (+ `flags/check`). Migration
  `20261115000000_h0_market_featured`. cargo check clean, 37 tests. Not run against a live panel yet.
- SPA: new `/market` home (rails follow the selected server's software), `/market/c/:category` (provider, sort,
  version and loader filters; "only what works on <target>"), `/market/p/:provider/:project` item page (overview,
  gallery lightbox, versions + changelogs, dependencies, alternatives, install card with compatibility and fix-it
  actions, admin security flags), `/market/creators/...`. Provider descriptions render through `SafeMarkdown`
  (allowlist walk, no raw HTML). Installs: plugins/mods (as before), **datapacks** into `<level-name>/datapacks`,
  **resource packs** via `server.properties` (`resource-pack` + sha1). Worlds/modpacks wait for the engine (v0.7).
  Without v0.6 `/market` shows the v0.5 browser, as now.
- Instances: **New instance** asks **Blank server** or **From a preset** (disabled until presets ship in v0.8); the
  marketplace's "Create a Fabric instance for it" opens the blank form prefilled.
- Checks: 578 frontend tests; real-browser check of the new pages (both themes, 1440/390 px): 0 serious axe issues,
  no console errors, no horizontal scroll.

## 2026-11-13

### Hardening (plan.md §40 #10, #11)
- `deploy/deploy-frontend.sh` refuses to publish a bundle with secret-shaped strings (Calagopus API keys, private keys, connection strings, `APP_ENCRYPTION_KEY`/`DATABASE_URL` assignments). Checked: current build clean, a planted key is caught.
- Frontend rollback tested live: `rollback-frontend.sh` to 20261112-221540 and back to 20261112-225257, both served by Caddy. Extension rollback (restarts the panel) not exercised.
- Add-ons with the v0.5 sources checked in a real browser before deploying (`tools/visual/local.mjs`): both themes, desktop and phone, 0 serious axe issues, no console errors. The intro now reads "Modrinth and Hangar".
- Setup screen fixed after its first real-browser check (`tools/visual/local.mjs`, both themes, desktop and phone, 0 serious axe issues): it reused the shell's `.page` class (a flex row), so the heading, text, steps and buttons were squeezed into side-by-side columns; it is a plain centred column now. The lock banner is hidden while the setup screen shows, since its "acknowledge under Settings" advice contradicted the screen's Try again. Live since the v0.4 deploy but unreachable until self-serve is switched on; fixed in the next deploy.

## 2026-11-13

### Live 2026-11-13 06:19 (owner approval; backup h0-backup 20261113-061851, migration h0_market applied; SPA 20261113-061634): marketplace providers, extension v0.5 (plan.md §29, Phase 8)
- Extension: `src/market.rs` with one normalized (Modrinth-shaped) result for **Modrinth**, **Hangar** and
  **CurseForge**; client routes `GET /api/client/h0rizon/market/providers`, `…/market/{provider}/search`,
  `…/market/{provider}/projects/{project}/versions`; admin `GET|PUT /api/admin/h0rizon/market/curseforge` (key stored
  encrypted, never returned). Migration `20261114000000_h0_market` adds `h0_settings.curseforge_api_key`.
- Safety: provider URLs built server-side only, 8 s timeout, 4 MiB body cap, files only from each provider's CDN with a
  safe name, a size and a sha512/sha256/sha1; Hangar external downloads and CurseForge files without `downloadUrl`
  (author forbids it) refused; 60 requests/min per user, panel-wide caps on cache misses, 5-minute cache.
- Frontend: Add-ons gets a **Source** switch and Hangar **Platform** select when v0.5 answers; install verifies the
  strongest hash given (sha256 for Hangar, sha1 for CurseForge). Without v0.5 nothing changes. Admin card for the
  CurseForge key on the self-serve page.
- Tests: extension 22 (7 new) plus a live-response check on saved real Modrinth/Hangar replies; migration on a
  throwaway Postgres; frontend 559 (8 new). Not checked in a real browser (the visual tools shoot the deployed build).
- Dropped from the plan's §29 for now: `h0_market_installs` records and an extension-side install route (installs keep
  using core `files/pull` with the user's own permissions), Spiget, modpacks.
- Runbook: [extension-v0.5-marketplace.md](runbooks/extension-v0.5-marketplace.md).

## 2026-11-12

### Live 2026-11-12 22:52 (extension v0.4 installed with backup h0-backup 20261112-225151, SPA 20261112-225257): setup gate ([ADR 0006](decisions/0006-setup-gate.md), revised)
- Reading the 1.2.9 source showed core already locks a server (409 on every client route) while it installs and after a
  failed install, so **no suspension** is used (ADR 0006 rewritten). The real gap was a failed first install: core's
  `unlock` is itself refused while locked, so a self-serve user would be stuck.
- Extension v0.4 candidate (no migration): `GET /api/client/h0rizon/servers/{server}/setup` and
  `POST …/setup/retry` (owner of a self-serve server only; reruns the installer with `truncate_directory: false`, 3 per
  10 min; restores the lock if the node refuses). 15 unit tests, `cargo check` clean, ownership query run on a
  throwaway Postgres. Zip `extension/dist/com_ofekassiag_h0rizon-v0.4.c7s.zip`; runbook
  [runbooks/extension-v0.4-setup-gate.md](runbooks/extension-v0.4-setup-gate.md).
- Frontend: `SetupGate` (steps, progress bar, installer tail, Try again) replaces the page for a self-serve server that is
  installing or failed (not on Instances/Settings), then opens Instances on success; New server now opens the
  server itself. 6 new tests (551 total). Works without v0.4 (setup route 404 → the old lock banner).

### Installed 2026-11-12 22:33 (owner approval; backup h0-backup 20261112-223232, both migrations applied, extension initialized): extension v0.3, server-side player history ([ADR 0008](decisions/0008-server-side-player-history.md))
- Owner said go with the suggested defaults (30 days, ping every minute and store per 5 minutes, counts only,
  v0.3 includes v0.2). Extension only; the frontend wiring is separate.
- New background task `h0_player_history`, tables `h0_player_samples` and `h0_settings`, route
  `GET …/h0rizon/minecraft/players/history`, admin switch `GET|PUT /api/admin/h0rizon/player-history`. The ping code
  moved to `mcstatus.rs` and is shared by the status route and the task.
- 14 unit tests, `cargo check` clean, migration and queries checked on a throwaway Postgres. Zip:
  `extension/dist/com_ofekassiag_h0rizon-v0.3.c7s.zip`. Runbook:
  [runbooks/extension-v0.3-player-history.md](runbooks/extension-v0.3-player-history.md). Installing needs owner approval.

### Changed: console page narrower; plan for server-side player history
- The console page stops at 1600 px and centres (was full width up to 2200 px; owner: "too stretched out").
- Planned recording player counts in the extension (background task, `h0_player_samples`, history route):
  [ADR 0008](decisions/0008-server-side-player-history.md), Proposed and added to the roadmap as Phase 11 (plan.md §39);
  nothing built or installed until the owner says go. Deploy 20261112-221540.

### Changed: console page v3 (fit to screen, players chart, shadcn)
- **Console and chart fit the screen**: the log is sized from the space actually left (banners, boot card, alerts
  included), so the console and the chart under it fit at 1920×1080; shorter screens scroll.
- **Removed** (owner): the Players and Network stat tiles and the Server and Limits lists. Command history, Save
  log, Pop out and Resource history moved into a ⋯ menu on the console.
- **Players on the chart**: a dashed line on its own scale, recorded by the browser from the extension's status
  checks (7 days in localStorage; gaps when no tab was open). Chart renamed "Usage and players".
- **New command bar** built on shadcn `InputGroup` with `Kbd` key hints, a `Field` for the prefix, and an `Esc`/`End`
  key on the filter and Jump to latest.
- **New shadcn components** (`src/components/shadcn/`): `kbd`, `alert`, `field`, `input-group`, styled with DS tokens.
  Used for the EULA, Java, suspended and no-access notices (Alert), the share dialog (Field) and the shortcut list (Kbd).
- Fixed: the area chart drew at its default width when it first rendered after the loading skeleton (scaled and
  too tall); it now measures through a callback ref.
- Deploy 20261112-220617, 543 tests; checked in a real browser at 1920×1080, 1440×900, 2000, 1100 and 390 px; contrast,
  focus and reflow checks clean.

### Changed: console page v2 and wider pages
- **Pages use the screen**: content goes up to 1400 px (was 980 px); the console page uses the full width.
- **Console page layout**: an app-style header (server icon from `server-icon.png`, software and version, address,
  power), a six-tile stat strip, the console at full height beside a column of grouped lists (Software or Active
  instance, Players, Server, Limits), and the resource chart under the console.
- **Real software detection**: from the instance, the boot log, the status ping, the jar name, then the egg, so a
  Paper egg running a Fabric jar shows Fabric. The card shows the jar, Minecraft version, loader/build and Java.
- **Minecraft skin heads** for players on the console and the Players page (mc-heads.net, initials as fallback).
- Deploy 20261112-211436, 537 tests; real-browser check at 2000, 1100 and 390 px (`tools/visual/console.mjs`).

### New: console page as a server overview
- **Overview cards** above the console: Server (status, players, address with copy, version, uptime, node), Active
  instance or Software (jar, Java, image) and Players (who's online). A **Starting server** card shows boot progress
  from the console while the server starts.
- **Resource usage chart** in the style of the owner's reference: monochrome areas for memory and CPU, with Last 7
  days / Last 24 hours / Last hour, online %, CPU average and memory peak.
- **Console level filter** (Errors, Warnings, Info, Chat & players, Panel) with live counts.
- **Share to mclo.gs**: uploads the log (IPs hidden by default, public-link warning), then shows the link and
  mclo.gs's detected problems with fixes. Needed `https://api.mclo.gs` in the CSP (owner approved; Caddy backup
  `/etc/caddy/Caddyfile.bak-20261112-203109`).
- Checked in a real browser with a fake Wings socket and a mocked mclo.gs: `tools/visual/console.mjs`. 513 tests.

### Changed
- **shadcn/ui components** (deploy 20261112-200755, 482 tests): menus, dropdowns, dialogs, checkboxes and the sign-in
  forms now run on shadcn/ui (Radix primitives), restyled with the design system's own classes and icons (D-016).
  - All 20 native `<select>`s are replaced with the DS dropdown (`components/ui/Select.tsx`): the glass menu with a
    check on the selected value, keyboard typeahead, and full-width 40px fields in dialogs (DS rules 5 and 12).
  - Menus get typeahead and collision-aware placement. On phones (and with touch or pen) they open on tap release,
    so the bottom sheet no longer risks selecting the item that appears under the finger (found in the browser check).
  - Dialogs get Radix's focus trap, scroll lock and focus return; the sign-in, two-factor, forgot-password and
    register forms use the shadcn `Label`/`Input`/`Button`. No "Remember me": Calagopus's login takes only user,
    password and captcha.
  - The main bundle grew by about 35 kB gzipped (138 → 174 kB). Real-browser checks: `tools/visual/shadcn.mjs`.

### Docs
- `CLAUDE.md` slimmed to general knowledge plus links; the pitfall list moved to [PITFALLS.md](PITFALLS.md). The no-commit rule was replaced by commit-and-push per completed task (D-010). Test counts refreshed (480).

### New
- **Instances** (Phase 5): server → Instances lists, creates, switches, reinstalls and deletes Minecraft setups that
  live side by side in `instances/<name>`. Paper, Purpur, Vanilla and Fabric; downloads are checksum-checked; the
  right Java image is picked when switching. Built on the core files and reinstall APIs plus a new egg
  (`deploy/eggs/h0rizon-minecraft/`), so no extension rebuild was needed ([ADR 0007](decisions/0007-instances-on-core-files.md)).
  Reinstalls never truncate. Live in deploys 20261112-055308 and 20261112-055628.
- Checked: 25 new tests (444 total after the fixes below), and a real browser against a fake volume (`tools/visual/instances.mjs`).
  Not yet on a real server: the owner needs to import the egg first.
- **Game pages follow the active instance**: Properties, server icon, Worlds, Players, the EULA prompt and Add-ons
  read and write inside `instances/<active>` on instance servers (deploy 20261112-060453). Normal servers unchanged.

- **Settings → Reinstall on instance servers** (deploy 20261112-104607, 479 tests): no longer offers "delete all
  files" (that would wipe every instance); it reinstalls the active instance's software instead. Startup's Docker image
  picker notes that switching instances sets the image (deploy 20261112-104921, 480 tests).
- **Safer instance backups and copies** (deploy 20261112-104141, 476 tests): an instance backup no longer contains
  the "which instance runs" and "install queue" markers, so restoring it can't switch the running instance or start
  an old install. A failed Duplicate removes its half-made copy.
- **Marketplace page**: the sidebar's Marketplace (until now a placeholder) browses Modrinth plugins and mods and
  installs into a server you pick (deploy 20261112-082345, 475 tests).
- **Duplicate an instance**: Instances → an instance's menu → *Duplicate…* copies its folder (worlds, plugins or
  mods, configs) into a new instance that's ready to switch to. Each instance also shows how much disk it uses (deploy 20261112-081158, 471 tests). Instances can be renamed (display name only).
- **Get started card**: a new account with no servers sees what to do next (create one within its quota, or ask an
  administrator) instead of empty stats (deploy 20261112-072640). Duplicate and the backup labels: deploy 20261112-080753, 470 tests.
- **Back up one instance**: Instances → an instance's menu → *Back up this instance* makes a normal backup that
  leaves out the other instances (deploy 20261112-071751). On instance servers, Backups → Restore no longer offers
  "clean restore", which would delete the instances a backup doesn't contain (deploy 20261112-072026). 458 tests.
  The Backups list shows which instances an instance backup leaves out.

- **Self-serve servers** (needs extension v0.2, built but not installed; deploys 20261112-070842 and -071108):
  - Dashboard **New server** creates a server within your quota and opens it on Instances.
  - **Account menu → Self-serve servers** (admins): switch it on, pick node and egg, set what each server gets, and
    choose who may create how many. Off by default; nobody has a quota until you give one.
  - Extension v0.2: two new tables, quota and create routes, admin routes; compiled, 8 tests, SQL checked against a
    throwaway Postgres. Install steps: `docs/runbooks/extension-v0.2-selfserve.md`.

### Docs
- New **[HOW_IT_WORKS.md](HOW_IT_WORKS.md)**: one explainer for the whole system (Caddy, Calagopus, Wings, the SPA,
  sign-in, the extension and its two routes, instances, Add-ons, deploys, backups, testing, where to change what).
- Every doc in `docs/` brought up to date: the `:heavy` image, installed extension, Turnstile and Wings origins in
  SOURCE_OF_TRUTH (plus the 2026-11-11 infrastructure log, and the instances decision renumbered D-014 because
  D-011 was taken); the extension-vs-core table in PROJECT_OVERVIEW; Add-ons and extension notes in FEATURES; the
  heavy-image runbook marked done; ADR 0003 implemented, 0005/0006 not built; this changelog split by date.

### Fixed
- **Instances, after reading the Wings source** (deploy 20261112-064100):
  - Create and Reinstall now stop a running server gracefully and wait for it, instead of leaving it to Wings's
    reinstall, which kills the server after 30 seconds and could cut a world save short.
  - An instance whose install never finished can now be deleted (its queued install is dropped too), and it reads
    "Not installed yet" instead of "Waiting to install".
  - ADR 0007's reasoning corrected: a reinstall *does* fetch fresh settings; it's a power **start** that doesn't,
    which is why switching uses files and waits after a Java image change.
- The sidebar shows the active instance's name and software on instance servers, instead of the egg name
  (deploy 20261112-064448).
- The real-browser suites (contrast, failing API, text leaks, reflow) now include Instances: 0 problems.
- The egg installer was run for Vanilla 26.3, Purpur 1.21.4 and Fabric 1.20.1 in throwaway containers (Paper was
  done before): all four software types install with verified downloads and the right Java.
- Settings → Debug information no longer prints `undefined (undefined)` if the node or location is missing
  (found by `tools/visual/leaks.mjs` with bare fixtures; deploy 20261112-060919).

## 2026-11-11

### Infrastructure and extension (each with the owner's approval and a backup)
- **Done with the owner:** compression and COOP (#14), Modrinth allowed in the CSP so Add-ons works (#12), Postgres
  password rotated (#7), certbot removed and rpcbind off (#9), passkey domain checked and kept (#11). Details and
  backups: `SOURCE_OF_TRUTH.md` §3a.
- **Extension review (before compiling):** a full read-only review against the Calagopus 1.2.9 source found nothing that should block compiling. Hardening applied (size caps, packet checks, one frame per ping, panel-wide Mojang limit), README explains registration vs `cargo check`, package rebuilt.
- **Extension hardening (before compiling):** player ids from the status ping are kept only if they are real UUIDs; a "no such Minecraft account" answer is remembered for 5 minutes instead of an hour; server descriptions built from `translate` components no longer come out empty. New unit tests for each.
- **Extension installed (#3, #4):** `com.ofekassiag.h0rizon` v0.1 compiled (0 warnings, 5 tests pass) and installed on the `:heavy` image by an agent session with the owner's approval. The panel picks it up by itself: Minecraft status on the console and offline whitelist/op on Players.
- **Sign-up protection (#13), H0rizon side:** Cloudflare Turnstile on Sign in, Create an account and Reset password (other captcha providers still hand off to old.), a "Verify your email" screen for unverified accounts and a "Set up two-factor" screen when a role requires it (deploys 20261111-200553 to -201111). Checked with tests and in a real browser with Cloudflare's test key. CSP now allows `challenges.cloudflare.com` (Caddy, owner go-ahead, backup `Caddyfile.bak-20261111-201522`). The owner turned the Turnstile captcha on the same day; email verification waits for SMTP: `docs/runbooks/signup-protection.md`.
- Security findings re-checked (2026-11-11): MariaDB exposure and stray firewall rules are fixed; leftovers, sign-up protection and SFTP passwords remain (see `research/security-findings.md`).

### Quality checks and fixes
- The database table browser was clicked through in a real browser with fake data (`tools/visual/dbexplorer.mjs`, 2026-11-11): paging, NULL and binary cells, an empty table and an error all behave. The pager now stays on one line on phones (deploy 20261111-185703). Axe is clean in both themes. A real database still needs a database host (#10).
- Accessibility check widened from 17 to 23 pages. It found two problems, both fixed in deploy 20261111-190324: the file editor's text area had no name for screen readers (now "Contents of <file>"), and the console pop-out had no main heading (the server name is now one). 0 violations in both themes.
- The interactive-state accessibility check now also opens the editor's search, a schedule step menu, database details and the upload panel. The Files page had no `h2`, so its panel headings skipped a level; it now has a screen-reader-only "Files" heading (deploy 20261111-190924).
- **Keyboard focus:** a new check (`tools/visual/focus.mjs`) Tabs through 13 pages. Search and filter boxes and the console command line showed no focus ring; they now show the same blue ring as every other control (deploy 20261111-191354).
- **Windows high contrast:** text boxes, buttons, cards, the console output, progress bars and the phone nav bar had no edges, and the selected option, switches and the current page were invisible (all drawn with backgrounds and shadows, which high contrast removes). A `forced-colors` block in `panel.css` gives them outlines and the system highlight colours (deploys 20261111-191829 to -192319). Checked on every page with `FORCED=1 ./shoot.sh`.
- **Reduced motion:** the phone menu still slid in for people who turned animations off (a later phone-layout rule overrode the reduced-motion one). Fixed in deploy 20261111-192536; with reduced motion on, nothing on the page animates.
- Reflow and text spacing (WCAG 1.4.10 and 1.4.12): no page scrolls sideways at 320 px, with or without forced extra letter, word and line spacing (`tools/visual/reflow.mjs`). Nothing needed fixing.
- A new scan (`tools/visual/leaks.mjs`) looks for `undefined`/`NaN`/`null` leaking into page text. With incomplete data a dashboard bar's tooltip read "NaN%"; `percent()` now returns 0 for missing values (deploy 20261111-193408).
- **Failing API:** a new check (`tools/visual/failures.mjs`) loads 28 pages while the API answers 500, 403 or an unexpected shape. The Files page crashed to the error screen on an unexpected reply; it now shows its normal error box with Retry. Settings limits are read defensively everywhere (deploy 20261111-194133).
- Touch targets: axe `target-size` (WCAG 2.2, 24 px) is clean on 16 pages at phone and desktop width.

## 2026-11-10

### New for players and owners
- **Files**
  - Disk meter (used of limit, plus trash), and a "What's using space" breakdown.
  - Copy, copy to another server, archive format choice (9 formats), create symlink, extract to a folder.
  - Mass rename with a live preview (clashes are blocked, never overwritten).
  - Drag rows onto folders to move them. Cut/copy/paste with Ctrl+X/C/V, plus Delete and Ctrl+A.
  - Names are real links, so middle-click opens a new tab.
  - Read-only SQLite browser for `.db` files (tables, paging, SQL box).
  - Paged viewer for files over the 10 MiB editor limit (big logs).
  - Resumable uploads for files ≥16 MiB: they survive network drops, keep their URLs within Wings' 5-use token limit, and Cancel discards the partial.
  - The editor warns before overwriting a file that changed on the server.
- **Backups:** browse a backup's files, export a backup into the server files, download in a chosen format, details (checksum, metadata), and system (admin-policy) backups.
- **Console**
  - Pop-out window, output filter, Save log, text size.
  - The lock banner shows live install, restore and transfer progress.
- **Resource history:** a server state strip (running, starting/stopping, offline).
- **Properties**
  - MOTD preview with Minecraft colour codes.
  - Server icon upload (cropped and resized to 64×64).
  - Worlds card (use, download, delete; Nether and End folders are grouped).
- **Players:** add to the whitelist or op while the server is stopped, for anyone who has joined before (from `usercache.json`). The extension is still needed for players who have never joined.
- **Schedules**
  - Templates: daily restart with warnings, backup every 6 h, hourly save, restart after a crash.
  - Cron `L`/`W`/`#` syntax.
- **Users:** permission presets (Viewer, Moderator, Developer, Co-owner).
- **Settings:** a Debug information card.
- **Account**
  - **Passkeys**: add, rename, remove, and sign in with a passkey. You can also turn off password sign-in once you have one.
  - Email sign-in codes (when the admin enables them).
  - Recovery-code login, avatar upload, and a "Hide IP addresses" privacy mode.
- **Everywhere**
  - A quick actions palette (Ctrl+K, or the search button in the top bar).
  - Keyboard shortcuts (`?`, and `g` then a key).
  - An offline banner.
- **Add-ons (Modrinth):** search and install plugins and mods. The server downloads them itself, the SHA-512 is checked, dependencies are listed, and there is an "Installed" list. **It needs owner action #12**, a one-line CSP change; see `docs/runbooks/enable-addons-modrinth.md`. Until then the page explains what's missing, and the Installed list still works. Search results page with **Load more**.

### Fixed (from three independent code reviews)
- **Console:** a token refresh failing during a network blip no longer leaves the console dead. Double Retry no longer leaks a socket.
- **Permissions:**
  - Role-only access (the API sends `["*"]`) is no longer treated as full access.
  - Saving files checks `files.create`, which is what Calagopus requires.
- **Subusers:** whose own access hides files can now add and edit other subusers (inherited ignored files are re-appended, as stock does).
- **Uploads**
  - Cancel works between chunks.
  - A leftover partial from another file is never appended to.
- **Add-ons:** a stalled download is removed rather than left unverified.
- **Schedules**
  - If blocks stay balanced: delete removes the whole block, and there's no duplicate Else.
  - The cron "simple" toggle can't misrepresent an expression.
  - The run preview counts seconds.
- **Firewall**
  - The editor can't overwrite the wrong rule.
  - Input checks now match the backend: leading-zero IPs are rejected and ports de-duplicated.
- **Startup:** the `int`/`num` rule aliases are understood, PHP-only regexes no longer block valid values, and invalid untouched variables are shown.
- **Smaller fixes**
  - Sessions bulk sign-out.
  - SSH key name and 2FA code limits.
  - Trash settings respect the admin flag.
  - The Java prompt respects the custom-image flag.
  - IP masking catches addresses at the end of a sentence.
  - Mass rename checks clashes against the full folder.

### Fixed (fourth review)
- **Worlds:** choosing another world no longer unlocks deleting the world the server has loaded, and no world can be deleted while the server runs.
- **MOTD:** editing keeps two-line MOTDs and colour codes intact, and the preview matches the game.
- **Players:** chat can't fake the online list.
- **Small fixes**
  - History keeps refreshing.
  - No reload-loop page when offline.
  - Unsaved Properties edits survive a refetch.
  - More IPs follow privacy mode (firewall, startup preview, private network, IP bans).
  - Folder names with `?`/`#` work in links.
- **Files:** a content search hit opens the file at that line.
- **Worlds:** Import world: upload a world archive; it is extracted and moved into a new folder (Paper Nether/End folders included). Nothing that exists is overwritten.
- **Sign-up and Forgot password** now work on the new panel (no trip to the classic panel unless a captcha is required).
- **Activity:** Export CSV (up to 2000 events, current filters).
- **Startup:** reset a variable to the egg default.
- **Files:** running background operations (compress, extract, downloads, copies) show live progress and can be cancelled.
- **Fixed (review of the new code):** world import never loses the uploaded world on partial moves, slow extractions or hidden tabs; leftovers go to the trash.
- **Announcements** from the admin now show on the new panel (panel-wide and per server), dismissible when the admin allows.
- **Backups:** after a failed restore, the server can be unlocked from the lock banner (as in the classic panel).
- **Fixed (first real-browser check):** some Open Sans font files were blocked by the site's security policy; the sign-up/reset buttons were the wrong size.
- **Fixed (real-browser check with mocked data):**
  - The **Resource history** and **Trash** pages were unreachable (missing routes), so the History and Trash buttons gave "page doesn't exist".
  - The server icon preview was blocked by the security policy.
  - Buttons that are links (History, Trash, Back to sign in) had the wrong layout and colour.
- **Polish from the browser check:** quick-actions results align left; the shortcut list no longer alternates text colours; on phones the console tool buttons are icons only, so the log is visible sooner.
- **Accessibility (real-browser axe, both themes, 0 violations):** darker red in the light theme, underlined links inside text, a main landmark and a top-level heading on every page.
- **Files:** image preview (PNG, JPEG, GIF, WebP, BMP, ICO) with size and dimensions.
- **Files:** old Minecraft logs (`logs/*.log.gz`) open in a viewer with a filter, instead of downloading.
- **Editor:** unsaved changes survive a reload or closed tab (kept in this browser for 3 days, cleared on sign-out) and can be restored. Files with a draft are marked in the file list.
- **Fixed (fifth review):** the post-sign-in redirect only accepts same-site paths; image preview refuses decompression-bomb images; big log viewing uses less memory; finished file operations no longer reappear; the activity export says when it stopped at 2000 events and drops duplicates; wider spreadsheet-formula guard; error messages in the image and log viewers are shown properly.
- **Dashboard:** Start/Stop right on each server card.
- **Schedules:** the list shows when each schedule runs next.
- **Console:** Tab-completion of Minecraft commands with argument hints.
- **Schedules:** import and export YAML as well as JSON (the classic panel's YAML exports now import here).
- **Resource history:** chart labels stay readable on phones.
- **Phones:** text fields in settings rows use the full width; the account avatar's initial is centred (it showed as a clipped arc).
- **Console:** press `/` to jump to the command box.
- **Rate limits:** "Too many requests. Try again in 42 seconds." instead of the raw backend text, and automatic retries wait as long as the server asks.
- **Startup:** after saving while the server runs, a Restart now button applies the change.
- **Players:** a Known players tab lists everyone who has joined, with when they were last seen and one-click whitelist/op.
- **Faster Players page:** its download shrank from 99 KB to 35 KB (lighter validation library build, same checks).
- **Fixed (sixth review):** unsaved drafts are tied to the signed-in account and can't reappear after sign-out; Discard really discards; restoring from History and typing during a save no longer create stray drafts; console suggestions no longer interrupt ↑/↓ history and are announced to screen readers; Start on a card can't be sent twice; YAML schedule imports refuse aliases and huge files.
- **Accessibility:** dark-theme secondary text is a little brighter (it was below the contrast minimum on menus, the quick-actions box and shortcut keys); dialog titles and the shortcut list are better structured for screen readers.
- **Keyboard and screen readers:** a "Skip to content" link is the first Tab stop on every page, and moving between pages announces the new page's name.
- **Files:** uploads that stopped part-way (closed tab, lost connection) are listed in their folder with Resume and Discard, so they don't silently use disk space.
- **Files:** Open in VS Code (with Calagopus's VS Code extension), for the whole server or the open file.
- **Databases:** browse a database's tables and rows (read-only) without leaving the panel, once a database host exists.
- **Phones:** the panel can be added to the home screen with a proper icon and opens like an app; search engines are asked not to index it.
- **Console:** small live graphs of CPU and memory over the last couple of minutes.
- **Desktop notifications** (opt-in): server stopped or online, install or backup finished, while the page is in a background tab.

### Docs
- The per-feature inventory moved from `CLAUDE.md` to `docs/FEATURES.md` (unchanged text). `CLAUDE.md` is now about a third of the size, so every AI session starts with less to read.
- New owner runbooks: `docs/runbooks/enable-passkeys-webauthn.md` (#11) `docs/runbooks/rotate-postgres-password.md` (#7) and `docs/runbooks/offsite-backups.md` (#8) and `docs/runbooks/remove-certbot-sftp-keys.md` (#9). Owner actions #1 and #2 turned out to be done already; the table now says so.
- `tools/visual/`: real-browser screenshots and an accessibility check against the live build with a mocked API.

### Deploy
- `deploy-frontend.sh` now smoke-tests the live site after the swap (index plus entry script through Caddy) and rolls back automatically if it fails. Only the last 2 days of old hashed assets are carried over, so the release folder stops growing forever.

### Still waiting on the owner (as of 2026-11-10; most were done on 2026-11-11, see above and `STATUS.md`)
See the owner action table in `docs/SOURCE_OF_TRUTH.md`:
- the extension and the `:heavy` image
- the WebAuthn RP ID (#11; passkeys need it set to `ofekassiag.com`)
- the Modrinth CSP (#12)
- private network, backups off-host and the other hardening items
