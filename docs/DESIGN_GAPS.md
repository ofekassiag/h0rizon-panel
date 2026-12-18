# Design gaps: what the design system shows that the app doesn't (yet)

The owner's rule (2026-11-16): **every screen matches its design-system preview. Anything left out is listed here
with the reason and when it will be added.** Check this file when building or changing a screen; remove a row when
it ships (and say so in CHANGELOG). Compare screens with `tools/visual/ref.mjs` (renders the previews with their
scripts and Open Sans, network blocked) next to `tools/visual/app.mjs`.

Status: **blocked** = needs something we don't have (named) · **later** = planned in the named milestone · **owner** =
needs an owner decision or setting.

## LoginPage

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| "Remember me **for 30 days**" | owner | The checkbox works (unchecked = signed out when the browser closes). The words "30 days" are only true when the session length is 30 days: Calagopus `app.session_duration_seconds`, default 7 days [Verified: settings/app.rs]. Set it to 2592000 in classic admin → Settings, then the label says "for 30 days". Until then it reads "Remember me". |
| "All systems normal **· 3 nodes online**" | built (2026-11-19, brief C; needs extension v1.2) | The count comes from the extension's public `GET /api/auth/h0rizon/nodes/online`; until v1.2 is installed (404) the line stays "All systems normal". |

Done 2026-11-16: footer Terms, Privacy, Status links and their pages (`/terms`, `/privacy`, `/status`; owner reviews the
legal wording). /status shows the panel to everyone and your nodes once signed in; nodes for signed-out visitors
need the same extension route as the node count.

## HomeOverview

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Bell with unread count (title strip) | built (M7, 2026-11-17) | NotificationCenter on the extension v1.0 store; without v1.0 the panel shows its empty state and says what fills it. |
| Title strip menus Edit, Profiles; search "servers, players, files, commands" | built (2026-11-18, brief C) | Edit: Copy address, Find in console, Rename server; Undo / Redo stay disabled (the file editor has its own keys). Profiles: the signed-in account (checked), Shared with me, Sign out. Add account is left out (2026-11-19): Calagopus keeps one session per browser, so it could only sign out, a second button doing the same as Sign out. The palette finds console commands by name ("Commands" group; Enter opens console mode with it). |
| NavBar tabs "Servers", "Shared with me" | built (2026-11-18) | `/servers` (the Table) and `/shared` (access passes), `features/home/ServersPage.tsx`. Shared can't name who shared a server: core `GET /api/client/servers` has no owner field for subusers [Verified: openapi.json]. On phones the table has no sort control (its header row hides, as the DS phone table does). |
| Server card "20.0 TPS" | blocked | No TPS source: Wings stats have none; needs the extension to ask the server (M7). |
| Server card "Loading 112 mods…" while starting | built (2026-11-18, brief C) | Each starting server's card opens its own console socket (`send logs`) and shows the latest boot step (mods, plugins, preparing the world, spawn %); it closes when the server stops starting. |
| Stopped card shows "Players 0 / 20" | built (2026-11-18, brief C) | Stopped and starting Minecraft servers read `max-players` from server.properties (the active instance's on multi-instance servers); without `files.read-content` the card shows Disk as before. |
| Players and memory: "Unique players" | blocked | The extension stores counts, not names (needs a player-names history, M7). |
| Needs attention "Plugin error in Shops" | built (2026-11-19, brief C; needs extension v1.2) | Home adds `GET /api/client/h0rizon/attention`: "Plugin error in <plugin>" per server (up to two) and the bad/warn factors the browser can't see (crashes, updates, Java, backups); memory stays the browser's own line. Without v1.2 (404) only the browser's items show. |
| Updates: software builds ("Paper 1.21.4 build 233") | partial | Add-on updates are shown on Home (built 2026-11-18, `features/home/sections.tsx`). The software-build row is not on Home: builds come from MCJars per server (Settings › Software shows "Build N is out", plus the extension v1.0 `builds` notification), so Home would need one MCJars lookup per server. "Update" opens the server's Content page, where the update runs with its restart prompt; "Update all" only shows when every update is on one server. |
| Picked for your servers: compatibility line, Preset and Modpack cards, Install in place | built (2026-11-18, brief C) | An add-on for the marketplace target's software (its compatibility line; Install opens InstallDialog on Home), the most popular server preset ("Works on 1.21.4" or "New Paper 1.21.4 instance"; View opens New instance with it) and a modpack ("New Fabric instance", Set up opens its page). A missing kind is filled with another add-on. |
| Coming up "· keeps 3" | built (2026-11-18, brief C) | Calagopus has no retention field: a schedule with a Back up step keeps the server's backup limit (core evicts the oldest unlocked one), minus one per "delete oldest backup" step. Shown when every server in the row agrees. |
| Shared with me "by Alex" | built (2026-11-19, brief C; needs extension v1.2) | Home's Shared with me reads `GET /api/client/h0rizon/shared/owners` (username per server uuid); without v1.2 it shows the permissions only. The `/shared` page doesn't use it yet. |
| Recent activity "Alex installed Warp Master 2.4.1" (marketplace wording) | built (2026-11-18, brief C; data with extension brief F) | The wording reads `h0rizon:market.install/update/remove` events (`title`, `version`, D-033). Until the extension writes them, the engine's `market.job.*` rows carry no item name and keep the generic label. |

Done 2026-11-18: header Marketplace button; Updates; Picked for your servers.

Additions not in the preview (2026-11-18, classic parity; built from DS parts): server **groups** as `.hm-sec`
sections with a ghost "New group" button; Schedules **Import** button and Stop/Export in the row menu, "Running · step N"
in `.s2-runs`; Files **From link** button, **Copy to…** in the selection bar, **History** in the Advanced status bar
(RichDialog with `.lst` + `.cbk`; its **Changes since** view is a ToggleGroup over a CodeBlock `.cbk.nums` with
`.cl.add` / `.cl.rm` diff lines, A9), **Browse tables** for SQLite files (the databases Explorer dialog); `/me` **Command snippets** section and **Sign in with a password** switch;
sign-in **Continue with <provider>** rows reuse the passkey row `.lg2-pk` (the preview lists OAuth as a method but
draws no button), and the reset-password / verify-email boxes reuse `.lg2-box`.

Done 2026-11-16 (kept here as a record for one release): Players now with peak, trend and sparkline; Servers online
24-hour strip; Backups "last 03:00"; "Add memory" (admins; opens the server's admin page); "Stopped 3 days ago";
Needs attention "Slow start"; Coming up grouped across servers; Recent activity from your servers; rail "Create
server" (admins).

## ServerOverview

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Instance: Folder `/instances/…`, "All instances", Others "2 more · Switch", build | built (2026-11-18, brief C) | On multi-instance servers: the active instance's name, Folder, "All instances" in the header and Others "N more · Switch" (both open Instances). Single servers keep "Startup" and no Folder row (owner 2026-11-17: Server type instead of Folder, Jar, Egg). The subline says "build 232". Jar stays left out (owner). |
| Health: crashes factor | built with v1.0 | Corrected 2026-11-17: Wings does log `server:crash.detected` in the activity log; the extension v1.0 counts it. The browser-only score (no v1.0) still leaves it out and says so. |
| Health card: TPS factor | blocked | No TPS source (Wings stats have none; asking the game with `tps` floods the console). The extension v1.0 scores updates and Java; TPS is listed under "Not counted". |
| HealthScoreDialog "See when" / usage chart at the dips, crash log | built (2026-11-18, brief C) | "See when" and "See usage" close the dialog, open the usage chart's last 24 hours and put its hover line on the lowest health score (extension history) or the measure's highest point. "View crash" and "Open in console" filter the console to `crash` / `error`; without console access the crash goes to Activity. The console only holds lines since the last start, so a crash before a restart may not be there. |
| Players "first join" | built (2026-11-18) | "First joined" is in the player side card, from the stats file creation date (`features/players/PlayersPage.tsx`). Not a table column. Online time (console join lines) and "op" (ops.json) are shown too. |

| Server NavBar Content, Instances; More: Properties, Worlds | partial | Built (2026-11-18): Content, Instances and Worlds pages (`shell/AppShell.tsx` `serverLinks`: Overview, Files, Players, Content, Instances, Schedules, Settings; More holds Worlds and Activity). Left: a Properties page (no route; `server.properties` is edited under Settings and Files). Backups, Startup, Databases, Network and Users stay in the classic More list until Files and Settings hold them as tabs. |
| UsageChart range control "Last hour" | deliberate | The card's ranges are Last 24 hours / 7 days / 30 days / 3 months (the design allows 2–4; its RangeControl example is "Last 3 months · Last 30 days · Last 7 days"). Longer history lives in the card instead of a separate view (owner, 2026-11-16); the live tiles cover the last minutes. |

Done 2026-11-16 (later): Network and Disk strips on the usage chart's time axis with one hover line and one tooltip;
tiles highlight their measure in the chart; console text size, timestamps, save, pop out, clear; 1 000 lines in view
with older lines on scroll-up; Jump to latest; power changes as Marker separators; command echo; completions with
plain descriptions; rejected commands (`.cmd.bad`); EULA and Java prompts; lock banner.

Done 2026-11-16: Health card and dialog (score from console errors, 24-hour CPU/memory, disk, backups); Content
"14 plugins · 3 worlds"; players' online time and op; Recent events from the console (plugin errors with counts, last
boot, "Started by Steve" when the activity log shows who pressed Start) merged with the activity log.

## FileManager (M3, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| FileManagerAdvanced: activity bar "Backups" and "Server" panels | built (2026-11-18) | The preview draws neither panel, so they use the explorer's frame: Backups lists the latest 8 backups (state dot, age and size, or a running one's % and files), Back up now (same request and ignore list as Create backup) and "Open all" (the Backups tab). Server shows the power state, the files saved while it ran ("Restart to apply", with Restart now) and the server header's power group. Editor settings menu: minimap on/off, Quick open, Format document. |
| FileManagerAdvanced: Format | built (2026-11-18) | `@h0/core/formatConfig`, conservative so hand-written comments survive: JSON is printed again with its own indent; properties become `key=value`; TOML gets `key = value` and tidy headers (multi-line strings untouched); YAML only gets indent tabs turned into spaces (then checked with js-yaml: a mistake is named with its line). All trim trailing spaces (not in properties values), keep one blank line at most and end with a newline. Status bar button, the settings menu and Shift Alt F; the toast has Undo; nothing is saved until Ctrl S. |
| Storage "Upgrade" link | blocked | There is no plan or upgrade flow to link to. |
| "By" avatar and name on every row | partial | Calagopus' listing has no author. The column shows who last wrote a path according to the activity log (`activity.read`), narrowed to file events with `search=server:file.` and read up to 3 pages of 100 (the API's maximum per page), so it looks back 300 file changes; older paths show "—". |
| Quick access details ("14 plugins", "latest.log · 2 min ago", "Opens in Properties") | built (2026-11-18) | Plugin and mod counts are the `.jar` files in those folders' listings, with the size from `files/directory-sizes` (top level only); logs show "latest.log · <time ago>" from its modified time. server.properties says "Opens in Game settings" (our name for the Properties section) and opens Settings › Game settings. |
| Recent changes "· 2 lines" | blocked | Activity events carry no line counts. |
| Title strip Edit/Profiles menus, NavBar Players/Content/Instances | later | Shell items, as on ServerOverview. |

## Backups (M3, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Upload backup (header) | blocked | Calagopus 1.2.9 has no route to upload a backup archive (only create, download and export). |
| Storage "of 20 GiB" with a bar and % | blocked | Calagopus has no backup storage limit; the tile shows the bytes in backups (`backups/usage`) and the count. |
| Progress text "compressing world_nether…" | blocked (checked 2026-11-18) | Wings' `backup progress` frame is `BackupProgress { bytes_processed, bytes_total, files_processed }` with no path [Verified: calagopus-wings 1.2.9 models.rs, backup/manager.rs]: the row shows "64 % · 1 200 files". Unblocks if Wings ever sends the current path. |
| Failed row reason ("disk quota reached") | blocked | The API keeps no failure reason; the row says "didn't finish". |
| Automatic backups card | built on schedules | Calagopus has no automatic-backup setting: the card finds or creates an ordinary schedule (cron + save-all + create_backup) and edits its trigger and the step's ignored files. A custom cron shows as "A custom time set under Schedules". |

## Players (M4, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Ping column and ping in the card, World column, Position, Client version, Inventory | blocked | Vanilla exposes none of these to the panel (no query, RCON or file holds per-player ping, world, live position or client version). They need a server-side plugin or extension work (M7); the columns show "—" and the card leaves the rows out. |
| "· first join" on the session | partial | First joined is in the card (built, 2026-11-18, `features/players/PlayersPage.tsx`); the session line has no first-join suffix. A true first-join record (before the stats file existed) needs M7 player history. |
| Ban duration | blocked | Vanilla bans are permanent (no temp-ban command); the dialog asks for a reason only. |
| Teleport target | built differently | The preview's button has no target; the dialog asks for a player or x y z (`minecraft:tp`). |

## Worlds (M4, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Biome-coloured terrain map | partial (M7, 2026-11-17) | Terrain is read in the browser from region files (Web Worker, IndexedDB cache): the 9 regions nearest the spawn first, "Draw more" adds 9 (up to 64). LZ4 chunks (1.20.5+) and pre-1.18 chunks (1.13–1.17 palettes and older numeric ids) are drawn (2026-11-18). Files over the panel's 10 MiB view limit come through a signed Wings download; files above 96 MiB stay flat. 4 samples per chunk (not per block). |
| Pre-generation card (Pause / Stop) | built (M7, 2026-11-17) | Chunky through the console (no extension API): offered when Chunky is installed, else "Find Chunky". Progress is read from Chunky's console lines [Unverified format]; "TPS is protected" is not claimed (Chunky has no such guarantee we can show). |
| Pre-generation: the lit circle on the map | built (2026-11-18) | A lit square (see Deliberate fixes) of √chunks × 16 blocks a side, from the chunk count in Chunky's console progress, around the centre Pregen starts it at (border centre, else spawn), with the rest dimmed. An estimate: it assumes Chunky's default square shape and outward pattern; it shows only while this browser has seen Chunky's console lines. |
| Other worlds thumbnails | picture | A small pattern per world (flat worlds checkered), like the preview's; not their terrain. |
| "Imported from event_2025.zip" | built (2026-11-18) | Upload world writes `<world>/.h0/world.json` (`{source, imported}`) into each new world folder once the background unpack shows it (polls every 3 s, up to 2 min). The line reads "Imported from event_2025.zip · 620 MB" for those; other worlds keep type, size and when last played. Worlds imported before this, or by SFTP, have no marker. |
| Game rules while stopped | built (2026-11-18) | Running: `/gamerule` (applies now). Stopped: the rule is written into level.dat (`@h0/core/minecraft/nbt` writer, types kept; the old file saved as level.dat_old first) and applies when the server starts. Disabled while starting or stopping. |

## ServerSettings (M4/M5, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| "Change software…" | built (2026-11-17) | The SoftwarePicker opens from the Software section. On the H0rizon egg it offers Paper, Purpur, Fabric and Vanilla (what its installer sets up) and installs the choice into the active instance without wiping; on a stock egg only the egg's own software, by its version variable. |
| SoftwarePicker version dates, builds list, snapshots, Proxy | built (2026-11-17) | From MCJars: every software type, versions with dates, Releases / Snapshots, the Build Select (newest first) and "#232 is installed". Snapshots make an instance backup first. Only on the H0rizon egg; a stock egg offers its own software's releases and sets its version and build variables. |
| SoftwarePicker software list | changed | MCJars lists ~25 types; the well-known ones show and the rest (Leaf, Canvas, DivineMC…) sit behind one "More software" row, so the list isn't overwhelming. Limbo servers are left out. |
| SoftwarePicker "content support counts" in the build hint | blocked | No source counts mods per loader version. |
| SoftwarePicker "Can't open your worlds" rows | changed | Versions older than the worlds are hidden behind one line ("9 older versions can't open your worlds, so they're hidden") instead of a column of red chips (owner 2026-11-17: never intimidating). |
| "Build 233 is out · Update" chip | built (M7, 2026-11-17) | From MCJars in the browser (works without the extension); Update runs the SoftwarePicker install. |
| Software index dot "Update available" | built (2026-11-19) | The index runs the same MCJars build check as the Software section (`useSoftwareUpdate` in `settings/sectionsServer.tsx`) and shows the DS `.wd` dot with "Update available". |
| Every section on one long page | changed (owner 2026-11-17) | Thirteen stacked sections overwhelmed people. The `.tvert` index now shows one section at a time (unsaved changes in other sections stay in the save bar), Configuration is called "Game settings", Startup and Java & image sit in a "For experts" group, and Mounts only appears when an admin added one. The server jar choice moved out of Software (it is a Startup variable for experts). |
| Memory "Upgrade" link | blocked | No billing or plans in Calagopus. |
| Restart after a crash switch | read only | Wings' node-wide crash detection restarts crashed servers; a client can't change it. The row says what the node does. |
| Stop when empty | built (2026-11-18) | Settings › Behaviour, `features/settings/sectionsBehaviour.tsx` (5 to 1440 minutes), through the extension v1.0 `automation` route (`api/extras.ts`); needs `control.stop`. |
| Users "Last active …" / "Invite sent · not joined yet" | built (2026-11-19, brief G), needs extension v1.2 | From `GET …/h0rizon/subusers/activity` (`api/extrasSettings.ts`); until v1.2 is installed the row shows the email and "Since …" as before. |
| Databases "Browse tables" | built (2026-11-19), in the row ⋯ | `features/databases/Explorer.tsx`, read only. It sits in the ⋯ menu instead of replacing the row's Details button, to keep the Settings edit small while brief G works there. |
| Databases "Connections from %" | built (2026-11-19, brief G) | In the row's details, for MySQL only: core creates every MySQL user as `'name'@'%'` [Verified: shared/src/models/server_database/mod.rs]. PostgreSQL access is the host's pg_hba, which clients can't see, so it isn't shown there. |
| Mounts "source → target" | blocked | The client API (`GET /mounts`, ServerMount: uuid, name, description, target, read_only) has no source path [Verified: openapi 1.2.9, 2026-11-19]; only admins see it. Needs a Calagopus change or an extension route. |
| Firewall rule notes ("Bot attack 9 Nov") | built (2026-11-19, brief G), needs extension v1.2 | `GET|PUT …/h0rizon/firewall/notes`; the rule menu gets "Add a note…" / "Edit note…". Until v1.2 is installed the column shows the rule's source file and the menu has no note item. |
| Content order Databases → Mounts → Network | fixed | The preview's index lists Network before Mounts but its cards are the other way; the app follows the index. |

## Instances and InstanceWizard (M4, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Import over SFTP ("A zip, or a folder over SFTP") | built (2026-11-19) | Import has "A zip" / "A folder over SFTP" (`instances/SoftwareStep.tsx` ImportDrop). Over SFTP, Create makes the folder with the chosen software and shows the SFTP host and username (`<user>.<server>`) to upload into `/instances/<slug>/`; the instance isn't started or switched to (only offered with `files.sftp` and an SFTP host). |
| Export as preset | built (2026-11-18) | The Instances card button opens the Publish wizard for that instance (`features/instances/InstancesPage.tsx` → `features/market/PublishWizard.tsx`). Worlds are not captured by the wizard (see the Marketplace Worlds row). |
| "Needs 6 GiB, plan has 4" | built (2026-11-19) | An estimate, not a measurement (Calagopus has none): `memoryNeedMiB` in `@h0/core/instances` (proxies 512 MiB, plugins/Vanilla 2 GiB + 1 per 50 plugins, Fabric/Quilt 3 GiB, Forge/NeoForge 4 GiB, + 1 per 40 mods). Cards warn with the jar count; the wizard's build hint says "About N GiB" or the warning. Unlike the preview, Switch to stays enabled (see Deliberate fixes). Modpacks from the marketplace get the loader's estimate in the wizard (the pack's mod count isn't known until it's installed; the card counts them after). |
| "Players get a 30 s warning" | changed | Switching stops the server right away (no countdown command); step 1 says players are disconnected. |
| Switch history "Steve switched…", Activity link | built (2026-11-19) | A switch writes `switches: [{at, by, from}]` (newest first, last 10) into the instance's `.h0/instance.json`; the side list shows "by Alex · from Survival", and the header link goes to the server Activity page. Older switches without names still show from `activated`. |
| Folia, Spigot, NeoForge, Forge, Quilt, Velocity, BungeeCord, Waterfall | built (2026-11-17) | MCJars installs replaced the egg installer (D-028): every software type is offered in the wizard (`instances/SoftwareStep.tsx`). Only on the H0rizon egg; Proxy's Connect servers panel needs a proxy install. |
| Version dates, Long support chip, build picker | partial | Version dates and the build picker are built (2026-11-17, MCJars: `instances/SoftwareStep.tsx`, `mcjarsQueries.ts`). The Long support chip is not built: MCJars gives no long-term-support flag, and nothing in the app shows one. |
| Modpack start, Vanilla "start with a copy of the world" | built (2026-11-19) | Modded shows "Or start from a modpack" → the marketplace's modpacks; Set up there opens the wizard with the pack (brief E, `instances/modpack.ts`). A Vanilla snapshot shows "Start with a copy of the active world", on by default; it ticks Copy from → Worlds on the next step. |
| "Keep Survival running" | changed | Installing needs a reinstall, which stops the server for a minute or two; the active instance starts again afterwards and the text says so. |

## Content (M4, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Browse marketplace | built (2026-11-18) | A working link on the Content page to `/market` with the category matching the server (`features/content/ContentPage.tsx`). |
| One-line plugin descriptions | built (brief E, 2026-11-19) | From each item's marketplace record (the item page's detail query, cached for an hour, at most 60 per page); uploaded jars keep the file name. |
| "Version mismatch" status, Health "Checked 4 min ago" | partial | Needs a compatibility check per installed version (extension `diagnose`); the status comes from the boot log: Loaded, Not loaded, Errors since HH:MM, Restart to load, Disabled, Running (when the log doesn't reach back to the boot). |
| Menu: Versions | built (brief E, 2026-11-19) | Versions… lists the project's versions for the server's loaders (newest 40); picking one runs an engine plan for that version (restore point first, the old file is replaced). |
| Recently changed "Alex installed …", "Steve turned off …", Activity link | built (brief E, 2026-11-19) | Names come from the server activity log: turning off/on is core `server:file.rename` into or out of `.disabled/`; an install or update is matched to the `h0rizon:market.job.create` entry up to 20 min before its `installed_at`. Without Activity permission the lines have no names and no link. |
| Restart button in the Alert | changed | The Alert lists what waits; restarting is the header's power control, so it isn't repeated. |

## CreatorProfile (2026-11-17)

Built at `/market/creators/<provider>/<id>`: your own page from the account menu's **Profile** row (an H0rizon
publisher, with your presets) and any Modrinth or Hangar author from an item page's author name.

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Follow, Followers stat | built with v1.0 (M7) | Extension v1.0 follow routes; hidden without it. |
| "On your servers" stat, More (⋯) menu | built (brief E, 2026-11-19) | On your servers = how many of their projects are in your library (`market/library`); More holds Report. |
| Links (website, Discord, GitHub, donate), Location, Languages, Licence, Team, Recent releases, Pinned project | blocked | The publisher profile has a name and bio only; Modrinth/Hangar authors come with a bio and projects. About shows member since, where they publish and the project count. |
| ⋯ Report | built (brief E, 2026-11-19) | `POST market/reports` with `target_kind: publisher` (`h0rizon` uuid or `provider/author`); it lands in Admin › Moderation › Reports. |
| "On your servers" stat, compatibility line and Install on cards | built (brief E, 2026-11-19) | Cards show the Install into fit, Install opens the InstallDialog, a preset sets up a new instance; installed projects wear the Installed chip and no Install button. |
| Edit profile | changed | Edits name and bio in place on the page, not in a dialog (owner 2026-11-17: not everything is a dialog). |
| `@handle` | changed | Calagopus users have no public handle; the line says where they publish ("On this panel", Modrinth, Hangar) and when they joined. |

## Marketplace: MarketplaceHome, MarketItemPage, InstallDialog (M4, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Category pill counts (31K plugins …) | built (2026-11-17) | One empty Modrinth search per category (its total, cached an hour) and the preset total. Plugins count Modrinth only; Hangar and SpigotMC add to it in browse ("about …"). |
| Presets shelf and Presets pill | built (2026-11-17) | Three `.pc` cards (mini tiles, publisher, compatibility, downloads, View) and a Presets page of the same cards. View opens New instance on the Install-into server with the preset chosen (presets install as a new instance); a server without instances gets a message instead. |
| Worlds pill | built (2026-11-21, Phase B) | Opens once the extension's `categories` list a provider for `world` (only CurseForge, only with its API key, STATUS owner item 17); without a key it stays disabled with "soon", as the preview draws it. The count is the CurseForge search total. Publish preset and My library are built. |
| Worlds browse and the install dialog's world choice | added (2026-11-21) | Not in the preview (it has no world rows or world install). Browse is the plugin row layout with a globe tile and no Loader/Platform facets. The InstallDialog gets a `ToggleGroup` (Add as a new world / Replace the current world) and a `Field`: the folder name, or the server's name typed to confirm a replace; the button reads Replace world, and a running server turns the verdict into "Stop the server first". |
| Hero "FEATURED PRESET" with installs | built (brief E, 2026-11-19) | The first slide is a server preset (an Official one first, else the most installed) with its software, version and installs; plugin count and world count are left out (the preset card carries neither). |
| Installed badge on cards | built (2026-11-17) | From the engine's installed list for the target: the card shows Installed and Open; a result row shows an Installed chip. |
| Shelf hint and See all | built (2026-11-17) | Hints are fixed words per shelf (Most downloaded, Fresh releases); See all opens that category's browse. |
| Results from SpigotMC and Hangar, one row per project | added (2026-11-17, owner) | Not in the preview: plugins come from Modrinth, Hangar and SpigotMC at once and the same project is merged (`marketFuse`), with a "Modrinth · Hangar · SpigotMC" line. SpigotMC-only plugins install by a direct download into `plugins/` (no dependencies or restore point, the dialog says so); external or paid ones show View and link out. |
| Browse CATEGORY facet with counts | built (2026-11-21, extension v1.3; counts left out) | Genre rows per category from the extension's `categories` (`genres`), any ticked one matches (`genres=` on search). Plugins use one list mapped to Modrinth and Hangar tags (Admin tools = Modrinth `management` / Hangar `admin_tools`, Chat = `social` / `chat`, World tools = `worldgen` / `world_management`, Minigames = `minigame` / `games`; Protection and Role-playing are Hangar-only); mods, data packs, modpacks and resource packs use Modrinth's own names. No per-row counts: neither Modrinth nor Hangar returns facet counts, and one count search per row would be 10–18 extra requests per page. CurseForge has no genres (its category ids need the key). SpigotMC is left out while a genre is ticked (its search can't filter). |
| Item page tabs Alternatives, Reviews; Add to collection, Report | built (brief E, 2026-11-19) | Extension v0.9 routes. Alternatives = popular projects of the same category sharing the first tag (the catalog search has no tag filter). Reviews: average, distribution, write/edit/remove yours, report others. No design exists for the tab bodies, so they use `.card`/`.atb`. SpigotMC item pages have neither tab (no project id the review route accepts). |
| Badges on cards, rows and the item page; Official on presets | added (2026-11-18, owner answer 4) | Not in the preview: small `.h0-bdg` tags (an `.atag` in the badge's colour, icon plus word) under the author. The admin makes them in Marketplace › Badges. Old extensions return 404 and nothing shows. |
| Home shelf order, titles and the hero | added (2026-11-18) | The admin's Home layout reorders, renames and hides shelves and can turn the hero off; with no layout saved the home is as in the preview. |
| Item page Install into as a picker | changed | It shows the current target; the install dialog has the picker. |
| Rich provider descriptions (headings, images, tables) | built (brief E, 2026-11-19) | The safe Markdown tree gains https images (lazy, no referrer; badges, SVGs and linked images dropped) and pipe/HTML tables; still never HTML. |
| Modpack "Set up" (opens InstanceWizard with the pack) | built (brief E, 2026-11-19) | Set up → Instances `?modpack=provider/project`: the newest pack version picks the loader and Minecraft version, then the engine installs the pack into the new instance. Only on servers with instances (H0rizon egg). Not tried against a live pack. |

## Schedules (M5, 2026-11-16)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Last 5 runs as squares, "Ran 24 times", Run history, run durations | partial | With the extension v1.0 rows show the last 5 runs and Recent runs real runs (recorded once a minute from core's `last_run`). "Ran N times" in the editor is built (brief E, from the run total); run durations are left out (core records no duration). Without v1.0: the last result only. |
| Lane colours chosen in the editor | changed | Calagopus has no colour field: the slot is saved in this browser (`h0:sched-colours`), else picked from the id. |
| Repeats: Once | blocked | Cron here has no year field, so a one-off would repeat every year; not offered. |
| Only if: fewer than N players, skip when nobody is online | blocked | No player-count condition in Calagopus 1.2.9 (server state, uptime, resources, files and variables only). "The server is running" is offered; other conditions are kept and shown in words. |
| Steps: Switch instance, Run another schedule, Notify me or Discord; drag to reorder | partial | Built: Switch to <instance> (stop, wait offline, write `/.h0/active`, start; no Java image change), Discord message (an `http_request` to a webhook), drag to reorder (Move up/down stays for keyboards). Left out: Run another schedule (Calagopus 1.2.9 has no step that triggers a schedule; the other schedule can use the trigger "when a schedule finishes") and Notify me (needs an extension producer, brief F). |
| Tell me (on failure / every run), Players at that time, View log | later | Needs notifications (M5 account pages) and per-run logs. |
| "Last edited by Alex" | blocked | Not in the schedule API. |

## SetupProgress

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Five steps (image, download Paper, EULA, first start) | blocked | A self-serve server's first install has three real steps (created, launcher install, ready for Minecraft); Minecraft itself is added later under Instances (ADR 0006). The dialog shows those three. |
| Notify me when it's ready (Checkbox) | later | NotificationCenter exists (M7) but setup progress has no producer yet. |
| Footer "Pick another build" | blocked | The setup install picks no build; Try again resumes it. |
| Exact time left | — | Shown only once the installer reports progress (estimated from its speed). |

## Pages without a preview

| Page | How it was built |
|---|---|
| Pop-out console (`/popout/:id`) | The Console card filling the window, with the CommandInput preview's `.cbk-h` header (status, "Console · name") and the power group. |
| Server Activity (`/servers/:id/activity`) and account Activity (`/activity`) | The Table preview (`.dtx` toolbar with SearchPill and dashed facet buttons, `.acard.atb` rows, `.pgft` footer), with an Export CSV outline button in the toolbar. No sortable columns: Calagopus returns newest first only. The Type facet filters the loaded page only (Calagopus has no event-type filter). |
| Admin users (`/manage/users`, `/manage/users/:id`) | The T1 list (AdminServerList parts) and T2 detail (AdminServerDetail parts); no user preview exists. |
| Account (`/me`) | The ServerSettings layout (`.fm2-h`, `.sst` + `.tvert` index, `.acard` sections, `.frow` rows, `.sst-us` lists), every change in a RichDialog or ConfirmDialog, the TwoFactorStep `.otp` boxes for the authenticator code. The QR code is drawn on a white plate so it scans in every theme. Missing for now: command snippets and the account `settings` blob (no design for either), choosing individual API-key permissions (read-only or everything you can do; the classic panel has the full matrix). |
| `/status`, `/terms`, `/privacy` | No design-system preview exists. Built from its tokens, the sign-in brand header and `.kvl` rows; ask the design system for a "Document" and "Status" preview if they should look different. |
| Admin › Move to H0rizon (plan §1.3) | No preview. A RichDialog like Transfer (AdminDialogs D2 body, `.mrv-ck` rows saying what happens, hint lines for skipped servers, a warn Alert when the egg isn't imported), then the D8 progress tray one server at a time; the server page's row is an `.arow` inside the egg card (Move to H0rizon / Move back with a ConfirmDialog). Settings › Software's unlock line is an info Alert (admins) or a `.hint` sentence (everyone else). |

## NotificationCenter and HealthScoreDialog (M7, 2026-11-17)

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Mentions tab | blocked | Nothing in Calagopus mentions a user; only All and Unread are shown. |
| Notification settings (gear) | built (brief E, 2026-11-19) | Switches per group, saved in the Calagopus account settings blob (`h0.notifications.muted`); muted kinds are hidden from the list and the count (the store still keeps them). Mentions tab left out (no mentions exist). |
| Item actions (View log, Raise memory, Accept / Decline an invite) | partial | Crashes get View log (the server's console) and, for admins when it ran out of memory, Raise memory (the admin server page). Accept/Decline: Calagopus has no invites. |
| "Planned maintenance on node1" | blocked | No maintenance source. |
| Phone: full-height sheet | built (brief E, 2026-11-19) | Under 640px the panel fills the screen with a Close button; the list scrolls between header and footer. |
| HealthScoreDialog trend and 7-day sparkline | built with v1.0 | Need the extension's hourly samples; without v1.0 they are left out and the dialog says so. |

## Plan §5 screens without a preview (brief H, 2026-11-19)

No design-system preview covers database servers, private links or backup folders; they reuse ServerSettings
(`.acard`, `.frow`, `.sst-db` rows, RichDialog) and Backups (`Segmented` above the table) parts.

| Left out | Status | Why |
|---|---|---|
| Explorer: edit rows, add/rename/drop tables and columns, filters, sort | not planned for now | The DS asks for a read-only viewer; Calagopus has the routes (`explorer/rows/*`, `explorer/tables/*`) if wanted later. |
| Database servers: import/export, logs, resources graph, image update, recreate, edit a user's grants later | later | Routes exist (`databases/instances/{i}/…`); no agent here to try them against. |
| Backup folder keep rules daily / weekly / monthly / yearly | later | Only "newest N" and "after N days" are offered (kid-friendly); the other buckets are kept as they are on save. |
| Backup folder order (drag) | later | `backups/groups/order` exists; folders show in the server's order. |
| Database instance backups in the Backups tab | later | The tab lists `kind: server` only. |

## Create server wizard: "Focus" on shadcn + ReUI (owner, 2026-11-22, D-038)
The owner asked for the dialogs and wizards to be remade **without the design system**, on shadcn and ReUI, and
picked the Focus prototype. So Admin › Create server does not follow AdminCreateServer (D2) at all; this is
deliberate, not a gap to close. What it means in code and what it leaves out:
- **Scope:** only `web/src/features/admin/create/` (the wizard, its three software-step styles and its own copies of
  the shadcn/ReUI parts, since 2026-11-23 shared in `features/admin/ui-shad/`). Its styles live under `.h0-shad` (`ui-shad/shad.css`): shadcn's zinc
  tokens, a scoped preflight (the app keeps Tailwind's preflight off for the design system) and the step motion.
  Dark is the default; `[data-theme='light']` switches it; Charcoal shows the dark set. The panel font is not used
  (system UI stack). The Settings card that picks the style is ordinary design-system UI.
- **Left out vs the old stepper:** extra allocations (one address; add more on the server's page), swap (always
  off; change it in Build & limits), the raw startup command (the egg's first one is used), schedules (5).
  Non-H0rizon eggs show their editable variables on the software step; H0rizon servers keep the egg's defaults.
- **Software step (Ruler, owner 2026-11-25):** Software, Modpack (Modrinth, CurseForge, FTB and ATLauncher in one list, or an uploaded zip) and Preset.
  Import is not offered: it has no create-time path. The modpack zip upload (2026-11-27) is built
  from the wizard's own shadcn parts: the Upload zip popover copies the All servers Update popover (the owner's
  tooltip reference), the chosen zip's card has two Selects, and the drop overlay is a dashed frame; no preview has
  them. The timeline shows every version, not a short list.
- **After Create:** the first instance, preset and proxy wiring run from the browser, so the dialog says to keep it
  open until they finish (closing stops them, as with the old stepper).
- **Proxy:** the "server ports closed to the internet" step from the prototype is not built (firewall changes need
  separate owner approval). Servers a proxy can join are the owner's other Minecraft servers, never Halevi. Fabric,
  Forge, Vanilla and other software that can't read forwarding by itself is listed but left alone and reported.

## Admin › All servers: "Focus" on shadcn + ReUI (owner, 2026-11-23, D-039)
The owner asked for a full redesign of Admin › All servers and picked the "Focus sheet" direction with the sentence
header, so the page no longer follows AdminServerList (T1) or the Triage page (D-037). Deliberate, not a gap to close.
- **Scope:** `web/src/features/admin/ServerList.tsx` and `features/admin/servers/`, on the shared shadcn/ReUI parts
  in `features/admin/ui-shad/` under `.h0-shad`. Server detail, Transfer, confirms and the progress tray are unchanged.
- **Left out vs the spec's ideas:** stars/favourites, MOTD, console, activity, the sheet in the URL, keyboard j/k
  between rows, phone long-press (not picked by the owner). "Stopped N ago" and last-backup lines in the sheet are
  left out: neither is in the list data and one request per row is too many.
- **Needs the extension (1.4):** players, version, server icons and saved views. Without it the Players column shows
  "—", logos fall back to initials, and the Views button and Saved views are hidden.
- **Empty states (owner, 2026-11-25):** shadcn's Empty (`ui-shad/empty.tsx`, from `shadcn view empty`), not the
  design system's AdminStates card: the owner didn't want the card's own background. The `.h0-ds` island that the
  scoped preflight in `ui-shad/shad.css` skips stays for any later design-system part inside a shadcn page.
- **Fonts (owner, 2026-11-24):** the page uses the design system's Open Sans; software names use Monocraft 4.2.1
  (OFL-1.1, a Minecraft-style face, Latin subset self-hosted at `web/src/fonts/`), which the design system doesn't
  have.
- **Update badge and Instances badge** show only for H0rizon multi-instance servers (they read the active
  instance's `.h0` meta); other servers never get them.
- **Phones (< 640 px):** the table keeps Server, Status and the row menu; Software, Players and Memory are in the
  Focus sheet, which opens full screen. Owner and Address need 1280 px. The sheet is a modal drawer over the page
  (owner, 2026-11-24), so it takes no columns; the page behind it can't be used until it closes.
- **Light theme:** `--success`, `--warning`, `--brand` and `--destructive` are darker in `ui-shad/shad.css`'s light
  set than shadcn's so tinted badges pass 4.5:1 (axe); this also darkens them in the Create wizard's light mode.
- The old Triage CSS ("Admin › All servers" in `index.css`) is removed.

## Admin shell: "Inset" sidebar and header (owner, 2026-11-27, D-041)
The owner asked for the admin sidebar and navbar redesigned "disregarding the design system", in the look of
All servers and the Create server dialog, and picked **Inset** from `tools/prototypes/admin-shell.html` (Rail and
Tabs were the other two; the prototype was deleted once Inset was built). So `/manage` **no longer matches the
AdminOverview "Shell" and AdminSidebar previews**. Deliberate, not a gap to close.
- No title strip in `/manage`: back/forward and the File / Edit / View / Profiles / Help menus are gone there. Theme
  is in the account menu, New server is the Create server button on All servers, shortcuts are the header's Help.
- The header's "where you are" replaces the pages' own breadcrumb rows (`nav.crumb` is hidden inside the shell).
  A detail page reads its kind ("Infrastructure › Nodes › Node"), not its name; the page title carries the name.
- The `.anav-sel` phone button and its RichDialog sheet are gone: the header's sidebar button opens a shadcn sheet
  from the left with the same tree.
- New: the area switcher at the top (Admin / Panel / Marketplace), icons-only mode (Ctrl B), sections fold with a
  height animation (220ms) instead of appearing at once.

## Dialogs: the owner's dialog shell (owner, 2026-11-24, D-040)
The owner found the design system's dialogs generic (blue-tinted surfaces, red icon tiles and Delete buttons) and
picked a new look in `tools/prototypes/dialogs.html` (A · Plain, Neutral, Mono, Fraunces titles, Glow). So every
dialog **no longer matches the Dialog, RichDialog and ConfirmDialog previews**. Deliberate, not a gap to close.
Spec: `docs/superpowers/specs/2026-11-24-dialog-shell-design.md`.
- **Scope:** the shell of `RichDialog` and `ConfirmDialog` (`packages/ds/src/components/overlays.tsx`,
  `packages/ds/src/styles/dialog.css`) and the two shadcn dialogs (Create wizard, Saved views). What is inside a
  dialog (fields, lists, tabs, alerts) keeps its design-system components; only red turns amber.
- **Left out vs the previews:** the icon tile / icon disc (`icon`, `iconTone` are accepted but not drawn), the footer
  band and its divider, the red Delete fill. A server's own icon (or its initials) takes the tile's place on dialogs
  about one server.
- **Left out vs the prototype:** dialog body text stays Open Sans (owner); body content keeps the design system's
  filled inputs and boxed alerts rather than the prototype's outline inputs and plain notes.
- **No red:** inside the shell `--bad` is amber (`#d97706`, light `#b45309`). An error note's title keeps the normal
  text colour (amber title text on the raised fill is 4.48:1 in light, under axe's 4.5; spec: "icons only").
- **Phones (< 860 px):** bottom sheet and stacked buttons as before; every dialog's footer start is hidden, including
  the New instance / New server wizards' "Step 1 of 3 · Enter Continue" (before the shell their unlayered `:has(.keys)`
  rule showed it). The step rail at the top of those wizards still shows the step.
- **Phone wizards (`nw h0-p0`):** the type row sits right under the header with no gap and its tiles are clipped at
  the bottom; this was the same before the shell (compared against a `main` build, 2026-11-24).

## Deliberate fixes (common sense over pixel-copying, owner rule 2026-11-16)

2026-12-18 Marketplace: The approved audit fixes collapse mobile filters behind a disclosure, maintain the
installation action at the logical end of the table in both layout directions, bring the item-install panel forward
on narrow screens, improve comparison contrast, and replace failed provider images with a fallback. The Marketplace
search is a combobox and the target picker supports arrow and Escape navigation. The Installed tab and preset
detail page support the existing Marketplace API. The merged catalog reports loaded results with an explicit
Load more action because a unique provider-wide total is unavailable.

- LoginPage footer "Old panel" (2026-11-21, A10): left out here and on the public pages; the owner decided the app
  hands nothing off to the classic panel (D-034). With password sign-in off, the box keeps only the passkey row (with
  the username it needs) and the provider rows, as the stock Login does.
- Instances "Needs 6 GiB, plan has 4" (2026-11-19): the preview disables Switch to; the app's figure is a rule of
  thumb, so it warns (amber dot, tooltip) but lets people switch. A server over its memory runs slowly, it doesn't break.
- Worlds map pre-generated area (2026-11-18): the preview lights a circle, but Chunky's default shape is a square
  and the panel starts it that way, so the lit area is a square (`.gen.h0-gen`, 3px corners) that grows smoothly.
- Files Quick access (2026-11-18): server.properties says "Opens in Game settings", the name the Settings page
  uses for that section, instead of the preview's "Opens in Properties".
- MarketplaceHome Browse: the inner "Search N admin tools" bar is left out; the top search box searches the open category as you type (owner 2026-11-17: two search bars were confusing).
- Top nav hover (2026-11-17, owner): the FileTree row rule `.tn:hover` also matched the NavBar's link strip
  (`.tnav .tn`), so hovering anywhere on it lit the whole strip. Only the hovered link lights now (web/src/index.css).
- Dialog backdrop (2026-11-17, owner: "don't use blur as background when a dialog pops out"): the scrim is a
  plain dim with no backdrop blur (packages/ds/src/styles/glue.css). Dialog surfaces stay solid `surf`.
- Console Share (2026-11-17): after the mclo.gs upload the dialog shows the link with Copy link and Open log,
  instead of opening a window after the upload (browsers block that as a popup, so the log seemed not to open).
- Wide screens (owner, 2026-11-16): previews are drawn at 1280px; past 1440px of content the page is centred
  instead of stretching (`.h0-dk > .dk-c` side padding). The toolbar and NavBar still span the window.
- Menus (2026-11-16, owner: "under Menu in the design system is how you make menus, not blur"): every `.pop`
  (menus, Select lists, submenus) is solid. It paints the `pop` colour over `bg`, which is exactly what the Menu
  preview shows, and drops the `blur-menu` backdrop, so the page never shows through. The Menu component gained
  the preview's parts: the account row `.r.me`, `menuitemradio` rows with `.ck`, a small Checkbox for
  `menuitemcheckbox`, `small.d` values and `.k` icons. The account menus use the preview's order.
- FileManagerAdvanced: line numbers at full opacity in the muted colour (the preview's 70 % fails 4.5:1 contrast);
  tree folders are buttons with `aria-expanded` instead of `<details>` (the native element replayed the fade-in on
  every render and needs no tree role it can't keyboard-drive); editor tabs are buttons in a toolbar, so the close
  button isn't nested inside a tab.

Places where the app intentionally differs from a preview because the preview has an obvious flaw. Fixes live in
`packages/ds/src/styles/glue.css` (never in `design-system/`).

| Where | Preview flaw | Fix |
|---|---|---|
| Usage chart: disk colour | The colour slots are memory, CPU, players, network in and out; disk has none. | Disk uses the neutral chart ink (`.c6` → `--chart-line`), so it never borrows another measure's colour. |
| Lock banner | — | Uses Alert (info / err) with the state as the title, the reason, live progress and the matching Calagopus unlock; no per-page 409 handling. |
| Content turned-off rows | The DS fades the whole row to 60 %, which drops names, versions and chips below 4.5:1. | Only the tile fades; the name turns muted (web/src/index.css). |
| Content Health rows | `.irow-c` inherited centred text when the row is a button. | Rows align to the start. |
| ServerSettings startup command, Light | `.sst-cmd .v` (accent text on a 14 % accent tint) misses 4.5:1. | Light uses the accent darkened 20 % for the variable text (web/src/index.css). |
| LoginPage passkey button | The key sits off-centre in its tile: `.lg2-pk .i:last-child { margin-inline-start: auto }` (for the chevron) also matches the key, the only child of `.ti`. | `.lg2-pk .ti > .i { margin: 0 }`: the key is centred. |
- AdminModeration on phones: the generic `.atb .r` phone grid (a 28px tile column, `!important`) overrode `.mq-t`'s
  own phone columns and squeezed the item into 28px; `.mq-t` now wins (item + Review, as its README says; glue.css).

## Home: "Coded" (owner, 2026-11-29, D-044)
The owner chose a look outside the HomeOverview preview ("disregard the design system"; picked "Coded" from
`tools/prototypes/home-overview-tweaks.html`). The preview's layout and sections stay; changed:
- **Cards:** shadcn-style (12px radius, 1px line, soft gradient) for the stat cards, server cards, chart and every side
  section, in `web/src/features/home/home.css`; the preview has flat `.st2` tiles and loose side sections.
- **Colours:** the server page's metric colours (`--chart-1..5`) for keys, meters, lines and blocks; the preview's
  tiles and meters are monochrome.
- **Stat cards:** a badge and two lines on each; Servers online shows a block per server instead of today's uptime
  strip; Memory shows today's memory line instead of a bar (the bar when there's no history); Backups shows its slots
  (a bar past 40) and an amber "n / limit" badge at 90 % instead of "OK".
- **Usage chart:** "Usage and players" with Memory and CPU areas and Players dashed (the preview: Players area and
  Memory dashed), plus a CPU average figure.
- **Order:** the memory warning sits above Your servers, not above the stat cards.
- **One-to-one with the prototype (owner, 2026-11-29: "the exact same as in the prototype"):** every section uses the
  prototype's markup and sizes (`.hx-*` in home.css): New server back in the greeting row (admins: the admin
  stepper; others: self-serve while their quota allows, as the rail), no meta line under the greeting, segmented
  filter tabs and a bordered Cards/List toggle, server cards with a status ring, 3 meters (running: Players, CPU,
  Memory; otherwise CPU, Memory, Disk) and a footer of console, copy and a small Stop/Start ("Installing" with a
  spinner), side cards with a title and a muted description, Uptime as 30 bars, the heat map as short cells, Coming
  up as "Today 06:00"/"Tomorrow 03:00", activity as "steve started the server", and waiting updates as one Needs
  attention row. **Picked for your servers is gone from Home** (the prototype has no such section; the marketplace
  still has its picks). Kept from our data, not the prototype's mock: "Average over the last week" (the heat map
  reads 7 days, not 4 weeks), "On node1" instead of "node1 is answering" (Home has no node ping), "No backup limit"
  when there is no limit, and no software version or logo in a card's subtitle (the server list doesn't carry them).

- Marketplace Shelf, Suggestion (Spotlight) and Customize (owner, 2026-11-29) come from
  `tools/prototypes/home-marketplace.html`, not the Coded prototype, which has no marketplace section or layout
  editor. The prototype's made-up reasons ("CPU reached 92 % at 19:40") were replaced by plain facts Home can read:
  live memory (spark) and which add-ons are installed (the others say "isn’t installed" / "no block logger found").
## Marketplace: "Console + Storefront" (owner, 2026-11-29, D-046)
The owner chose the fused prototype (`tools/prototypes/market/fused.html`) over the MarketplaceHome, MarketItemPage
and CreatorProfile previews ("lets replace the current marketplace with this"). Styles in
`web/src/features/market/market.css`, scoped under `.mkf` with `mf-` names. Changed against the previews:
- **Bar:** Discover / Browse / My library tabs instead of the category pills; one search; "For <server>" with the
  software's logo and its version in Monocraft. Publish preset moved from the My library menu into the For menu.
- **Discover:** a pixel-mosaic hero with progress bars instead of dots and a tilted art tile; seven kind tiles with
  counts; the layout's Trending shelf is a two-column ranked list in Monocraft with kind chips; shelf cards are
  bordered cards with a verdict chip. Discover no longer has the Browse table under it (Browse is its own tab).
- **Browse:** kind pills; a sidebar of folding boxes (Views, Server software with REC tags, Platform, Category with
  an exclude button per row, Minecraft version with snapshots) instead of the `.flt` checklist; results are a table
  with verdict, runs on, Minecraft range, a downloads bar and updated, instead of `.brw` rows.
- **Item page:** a mosaic banner, a 116 px icon over it, the title with the latest version in the accent colour, a
  meta row (kind, by, stars and reviews, downloads, followers, updated, sources) and an install card with a full-width
  "Install <version>" button. Tabs and their panels stay the preview's.
- **Creator page:** the banner is the pixel mosaic; the rest stays the preview's.
- **Phase 2 (2026-11-30):** the in-page Discover editor, custom sections, hero slides and Trending modes with the
  pixel movement badge are built as in the prototype, with these differences: no audience setting per section
  (everyone sees the same page), no "Works on my server" option on rule sections, the editor's dialogs use the
  owner's dialog shell (D-040), and the movement is measured from the panel's own daily snapshots, not votes.
- **Phase 3 (2026-11-30):** the Moderation tab (tiles, Reports, Held reviews, Submissions, Blocked, Audit log,
  Rules) and SpigotMC reviews are built as in the prototype, with these differences: no world submissions (uploads
  aren't built, D-M6; Submissions lists submitted presets and bundles); a creator elsewhere (a Modrinth or SpigotMC
  author) can only be dismissed, not hidden, and a creator on this panel is suspended instead; blocked add-ons can't be
  installed but still show in search; no "Scan uploads" switch (every submission is scanned against the flags); no undo
  toasts; a "Full review" link to Admin › Marketplace › Queue for the manifest diff; a list of people who can't review
  under Blocked (the prototype has none, so a ban could never be undone). SpigotMC plugins show only SpigotMC's reviews
  (with the author's reply), not reviews written here, since the extension has no SpigotMC listing to attach them to;
  no review source filter, helpful votes or rating histogram mixing sources. Item pages have no admin panel (feature,
  pin, block); blocking is done from a report.
- **Deliberate fixes (2026-11-30):** the prototype always has a server picked; with none, cards and rows show no
  verdict chip and the For button says "Pick a server to see what works". Any verdict chip shrinks with "…" instead of
  pushing the card's button out. The bar stays in the shell's tab bar (sticky) but is inset to the page column.
- **Phase 4 (2026-11-30): one-to-one with the prototype** (owner: every Marketplace page exactly as `fused.html`).
  Still different, with the reason:
  - Dim text uses `--mute`, not the prototype's dimmer grey, and some accent text is mixed toward the text colour:
    the prototype's values fail axe contrast. Light theme: the Monocraft gold is `#a77f00`, the creator banner fades
    under the name (the prototype is dark-only).
  - Votes sort and filter Browse only on the page shown ("Votes (this page)"): the sources can't sort by our votes.
    No page-size choice (the search route has no limit), no facet or view counts (the search returns none), Rating
    only for SpigotMC; Install from the bulk bar installs one at a time (the dialog takes one item).
  - Add-on page: no "Only breaking changes" filter (no such flag), no memory estimate, no "Needed by", no Feature /
    Pin admin buttons (only through Edit Discover), no update action; Installed together shows "On n servers"
    instead of a description; the SpigotMC add-on page is not restyled and has no votes or Watch.
  - Creator page: card footers show downloads where the prototype shows votes until they load; only the author's one
    link (no GitHub/Discord/Donate fields); no Remove verified (core type lacks `unverify`); no admin actions for
    Modrinth/Hangar creators; "Installed it" instead of a source site on reviews; Edit profile kept for your own page.
  - Moderation: no Auto-flagged chip (reports have no source), reports about one add-on stay separate cards with a
    count; creator reports show the id, not a name; extras kept (word list, can't-review list, Full review, Suspend).
  - Discover: real icons when there are any (pixel art is the fallback); the fixed sections can't be moved in Edit
    Discover; no counts on software or categories; no stars in the hero.
  - Collections and Watching: rows have no verdict or description (the lists don't carry listing data); collection
    cards load each collection separately (at most 12).
  - On phones the header stacks and the 26 px indents go (below 760 px).
- **Data the prototype mocks that the API lacks:** ratings on cards and table rows (reviews exist per item only),
  RAM and tick cost, conflicts, size; these columns are left out.

## Consumer shell: "Variant 9" (owner, 2026-11-28, D-042)
The owner chose a shell outside the DS `Dock`/`TitleStrip`/`NavBar` previews ("disregard the design system"). Left out or changed:
- **Menubar** (File/Edit/View/Profiles) replaced by a breadcrumb and a copy-address button; its items live in the account menu and the command palette. The admin area keeps the menubar.
- **No rail toggle; centred search (owner, 2026-11-28):** the prototype's rail show/hide button is left out; the search box sits in the middle of the strip, so a long breadcrumb is cut short before it. The switcher's second line leaves out the software name.
- **Home without a tab bar (owner, 2026-11-28):** Overview and Servers are rail buttons (Home, Servers), not tabs; the prototype's Home has a tab bar. The bar slides open on pages that have tabs.
- **Rail and Home tabs (owner, later 2026-11-28):** no All servers button and no fly-out (the prototype has both); no Activity on the rail or Home's tab bar (Activity is a section of Account settings); Shared is a filter on Servers. The Marketplace bar is one row (the prototype's version B has two). The status bar's node ms is the panel's round trip to the node's Wings, not a network ping.
- **Power buttons:** since the owner's 2026-11-28 fidelity pass power sits at the end of a server's tab bar, as in the prototype (the Overview's page header is gone). Left out: the exact Minecraft version in the switcher (the egg's name instead; the version is detected on the Overview).
- **Admin button** on the rail: gone; Admin area is in the account menu.
- **Status bar with the profile notch**: not in the DS; drawn with the DS tokens (`--bg`, `--w2`, `--w3`).
- **Deliberate fixes** from the worst-case test: the switcher shrinks with an ellipsis; icon-only tabs under 1100px keep their label for screen readers; initials use any script (`shell/initials.ts`); status items and category pills fade at the edge; the rail shows "+N" past 12 servers and a thin scrollbar.

## Admin area (M6, partial)
- AdminOverview: Backup runs shows three bars (8–30 days ago, 2–7 days ago, today; disjoint, so heights compare): Calagopus keeps backup totals per period,
  not per night. Players online sums at most 40 servers' extension history. The shell is the "Inset" one since 2026-11-27
  (section above, D-041). The sidebar's area row reads "Admin · <version>" from the extensions list (just "Admin"
  without extensions.read). Marketplace's Featured, Flags and Sources are T1 lists (no DS screen of their own).
- AdminServerList (redesigned with the owner 2026-11-21, D-037; the preview is the base, not one-to-one): the
  header's description line stays, then a health bar with a filtering legend and a "Needs you" card come before the
  toolbar (not in the preview); the toolbar adds Group and Sort Selects on the right instead of the view Select
  (no card view); Node and egg share one column; Address hides between 861 and 1279 px wide. Kept from the preview:
  header with count, Import (disabled) and the one white Create server, `.atool` search + `.fchip` chips + "+ Filter",
  the `.acard.atb` table with status first, the `.pgft` pager and the `.selpop` bulk bar. Deliberate fixes: long
  names truncate with a title instead of running into Owner; initials use letters of any script.
- AdminServerList: Import is shown disabled with the reason (Calagopus 1.2.9 has no server import route; the classic
  admin has none either). No card view, no "Open as owner". Transfer offers the archive format, compression level and
  parallel streams (Calagopus' defaults preselected).
- AdminServerDetail: the tab bar follows the preview (Overview … Content, then More ▾), with Databases also under
  More. Preset follows the preview's "Preset · name version" row with the drift tag; drift is per file (the
  extension's applied record), not a diff view, so there is no "Review drift" button. No "Preset applied" tag in the
  header (it would need the record on every page load). Tabs carry no counts (each would need its own request on page load). The Players tab shows who
  is online now; the history chart is on the panel's Players page. Players in the stat strip is replaced by Network
  (the admin has no player count without opening each server).
- AdminSettings: sections follow the preview's list where Calagopus has the settings (General, Accounts & sign-up,
  Passkeys, Servers, Email, Captcha, Activity & privacy, Rate limits, Player history; Captcha is extra). Storage
  (filesystem folder or S3, secret key write-only) follows Rate limits as in the preview; Sign-in providers is its own page. The preview's Digest card (a daily alert email on a cron) is left out:
  Calagopus has no digest setting and we add no backend for it yet. Branding, Updates and Email templates are sections too; nothing opens the classic admin settings. Captcha
  offers Off and Cloudflare Turnstile (other providers show as read-only). "From" is one `Name <address>` field as
  in the preview, split into Calagopus' `from_name` and `from_address`.
- Import egg (D7): JSON or YAML (js-yaml, loaded only when the dialog opens), from a file, pasted text or a link. The preview's "Importing
  makes Paper (2)" isn't how Calagopus behaves (it refuses duplicate names), so the conflict offers updating the
  existing egg instead; one egg per import.
- Node Settings tab: AdminServerDetail's preview has no node settings; it uses the AdminSettings `.frow` cards and
  save bar inside the T2 page. The private network card shows the tunnel's metrics and offers key rotation behind a
  typed confirm (needs nodes.tunnel).
- Node Configuration tab (no DS screen): Wings' config.yml as an editable `.cbk` CodeBlock (header "config.yml", a
  textarea set like the block's <pre>), one info Alert, and the T3 save bar. Plain text, no line numbers or
  highlighting (the Advanced file editor's overlay is desktop-only and file-bound). Secrets are blanked and the
  locked (machine-only) settings left out, so unlike the classic admin it never shows the token; a new token comes
  from "Make a new token…" (typed confirm, then D6 reveal once).
- Node onboarding: Add node is a Dialog (no DS screen; D-031) with the essentials only: the public URL, SFTP host,
  description and backup target are set afterwards on the node's Settings tab. Connect Wings follows D6; the enrollment command
  wraps rather than scrolling sideways (common sense: the whole command is readable and copyable).
- Mounts and Databases (T1 per D-031, no DS screen of their own): Mounts edits in a Dialog, and "Nodes and eggs…" picks
  where it may be used. Databases adds and edits hosts (password typed once, saved details never loaded), tests and
  deletes them. On phones the path and switch columns hide, as on
  every T1 list. The dialog's switch rows use `.frow` with a narrow control column so labels don't wrap per word.
- Devices and Egg repositories (T1 per D-031, no DS screen of their own): Devices mirrors Mounts. Egg repositories
  adds and edits public or private repositories (credentials typed once, never shown; editing sends them only when
  "Replace sign-in details" is on, and a sign-in inside the address is removed from the field) and installs eggs in bulk.
- Networking (2026-11-28, D-043; T1 lists + a settings card per D-031, no DS screen of its own): line Tabs
  (Overview, Pools, Exceptions, Firewall rules, Activity) under the page header, Self-serve's `.frow` settings card and
  `.savebar`, Devices' `.atb` tables and dialogs, StatusChip for rule states. The Test result is a list of chips with a
  line each, as no DS component shows check steps. The Activity tab is a plain `.atb` table, not the ActivityLog screen
  (that one is for core's activity records).
- Egg configurations (T1 per D-031): the editor covers flat rules (all servers or one list), startup, features and
  owner-picked ports as a form; combined and/or/not rules ("Applies to › Combined"), port deployment and page order
  are JSON blocks (`.cbk`), checked before saving. There is no form per rule node or a drag list for the page order.
- Assets (T1 per D-031, no DS screen of its own; FileManager is for server files): one page of 100 per folder, no
  search, no multi-select, no new-folder (Calagopus has no endpoint for an empty folder; uploading creates them).
- Nests & eggs (T1/T2 per D-031): new nests and eggs, import, export, move, duplicate, bulk actions, a Settings tab
  (including startup-done patterns, features, the file deny list and config-file parsers as JSON) and variable
  editing are built. Config-file parsers are edited as JSON, not a form per file.
- Announcements (AdminSettings editor + preview, per REBUILD_PLAN §2.4): the preview card sits above the form (one
  column) instead of beside it. "Who sees it" (locations, nodes, backup targets, eggs) is a picker Dialog; translations
  and "dismissible until" are edited in the form.
- Roles (no DS screen; T1 list + T3 fields + PermissionMatrix per D-031): people per role are counted from the admin
  user list (no per-role users call on the list page).
- Nodes (no DS screen; built from T1/T2 per D-031): tabs Overview, Allocations, Backups, Databases, Logs, Settings
  and Configuration. Allocation aliases are edited in bulk ("Edit N…"), not in place in the row.
- AdminDialogs: built are the Picker (D3, Change owner on a server) and the Progress tray (D8, bulk start, restart,
  stop, kill, suspend and delete on the server list; power goes one server per call so each row has its own
  result), the reveal-once secret (D6, node tokens) and Import (D7, eggs).
- AdminSearch: Nodes and Eggs rows open their pages in the new app. Alert rows show
  what they are about instead of a time (alerts are worked out from live data, not stored with a time). No
  Ctrl Enter "New tab" key in the palette footer.
- NewServerDialog (self-serve, round 4): Location is one "Picked for you" card (the admin's self-serve config chooses
  the node; there's no list of locations with ping or capacity for a user). The address isn't shown in Review: it
  exists only after the extension creates the server. No Upgrade button (plans aren't sold here). The chosen
  software waits in this browser until the setup finishes (opening the server elsewhere first means adding it from
  Instances).
- AdminCreateServer: replaced by the Focus wizard (2026-11-22, see "Create server wizard" above).
- AdminModeration (`/manage/market`, updated 2026-11-30): unified inside the Admin area (removed from the
  customer-facing Marketplace nav; `/market/moderation` redirects to `/manage/market`). Legacy `/manage/market/featured`,
  `/manage/market/layout`, `/manage/market/badges`, and `/manage/market/flags` routes are retired or consolidated:
  `featured`/`layout` redirect to `/market` (live in-page Edit Discover now customizes EVERY block on Discover —
  Hero slides/visibility, Quick categories, Featured, Trending, Top for server, Find by server software, Genres,
  Recommended, Creators, Most popular, Presets, New, Recently updated, Resource packs, Collections, and custom
  sections — all orderable, hideable, and renamable), `badges` was deleted (only `Official` remains on official
  presets), and `flags` was verified active in backend install planning (`malicious` hard-blocks installs,
  `vulnerable`/`deprecated` surface warnings) and merged into Moderation (`/manage/market?tab=flags`). The 3 active
  Admin › Marketplace pages are `Moderation` (redesigned with Homepage-style status hero, 5 interactive KPI tiles,
  All Servers–style `FleetTable`, right-hand slide-over `FocusSheet` review drawer with `↑`/`↓`/`J`/`K`/`A` stepping,
  and merged Flags tab), `Official presets`, and `Sources` (with Enable/Disable switches for all 6 catalog sources:
  Modrinth, Hangar, CurseForge, SpigotMC, FTB, ATLauncher, backed by `GET/PUT /api/admin/h0rizon/market/sources`).
  In Marketplace itself, the top nav was simplified to `Discover`, `Browse`, unified `Collections` (combining
  Collections + Watching under segmented tabs; `/market/watching` redirects to `/market/collections?tab=watching`),
  and `Profile` (`/market/profile`: creator profile editor, KPI strip, Upload & Publish Studio for Server Presets,
  Add-on Bundles, and direct Plugin/Mod/World/Datapack/Resource Pack uploads via Wings, plus My Submissions;
  `/market/library` deleted and redirects to `/market/profile`). The `For` dropdown (`ForPicker`) is opaque
  (`var(--card)`) and compacted. Worlds Browse hides the loader-only `Runs on` column (also for datapacks/resource
  packs), truncates long titles cleanly with a sticky right Actions column so `Install` is never clipped, and links
  CurseForge/FTB/Spigot listings by numeric `project_id` (`itemRouteId`). Ratings and reviews were removed across
  the Marketplace and Admin Moderation (votes-only marketplace); `Runs on` jar stacks (`JarStack`) fan open on
  hover/focus into a portaled grouped compatibility deck with click-to-filter. Publisher record shows published
  presets, installs and reports; automatic checks run submit-time secret scan, flag scan, and known-source checks
  ("test start" stays unavailable until `test_boot` exists).
- Phones: the shell's content area keeps the design system's own 12px/8px side padding (the wide-screen rule had
  set it to 0 in release 20261116-212450; fixed).
- Charts (round 4, owner 2026-11-17): slices without data are drawn as 0 (no "Offline" hatched band, no "No history
  yet" empty state); uptime with no samples counts as down, the "when online" heatmap shows an empty grid. The usage
  card has Last hour / 24 h / 7 days / 30 days and no Table view.
- Overview Instance card (owner 2026-11-17): "Server type" (Paper · 1.21.4) instead of the Folder, Jar and Egg rows.
- Health card: the gauge is 104px and the band word slightly tighter so "Excellent" stays inside the ring; the
  "fine" line names two checks and "+N". HealthScoreDialog: the gauge column is centred vertically (owner's picture);
  the empty sparkline box is hidden without the extension; the primary fix button shows whenever a fix exists.

## Admin round 4: System, Database agents, Backup policies (2026-11-18)
No design-system screen exists for these three; they follow the admin T1 list / card patterns.
- Database agents: an opened agent switches between Overview, Backups (recent ones, clear failed, retry failed
  deletions) and Configuration (the agent's config as YAML, the same editor as a node's Wings config: secrets blank,
  machine-only settings out). Templates have "Update its databases…" (moves outdated ones to the template's version).
  Backups show the latest 20 with a count of older ones (no paging).
- Backup policies: What it covers ticks nodes, locations and single servers (server policies, with a search) or
  database agents (database policies). A run opens in place to list its first 100 targets, failures first, each with
  the reason in words.


## Extension v1.2 data waiting for UI (brief F, 2026-11-18; extension built, **not installed**)
Each row's data now exists in extension v1.2 (routes in `extension/README.md` "What v1.2 adds"). The screens are
still **blocked** until v1.2 is installed (owner approval) and then **later** for the brief named. When v1.2 is not
installed the routes answer 404, so every screen must keep working without them.
- **C: Home/overview** — "Needs attention: Plugin error in Shops": `GET /api/client/h0rizon/attention` (`plugin_errors`
  per server). Recent activity "Alex installed Warp Master 2.4.1": server activity `h0rizon:market.install` /
  `.update` / `.remove`, data `{title, version, kind, action}`. Shared "by Alex": `GET /api/client/h0rizon/shared/owners`
  (username only). Login "· 3 nodes online": `GET /api/auth/h0rizon/nodes/online` (`{online}`). "Planned maintenance
  on node1": `GET /api/client/h0rizon/maintenance` (notices + nodes in maintenance mode; admins write them at
  `/api/admin/h0rizon/maintenance`, no admin screen yet).
- **D: Files/Backups/Worlds** — Backup storage "of 20 GiB": `GET …/h0rizon/backups/storage` (quota set by admins at
  `/api/admin/h0rizon/servers/{server}/backup-quota` or the default `/backup-quota`; shown, not enforced). Failed
  backup reason: `GET …/h0rizon/backups/{backup}/failure`. Recent changes "· 2 lines": `GET …/h0rizon/files/changes`
  (join on `revision_id` with the `server:file.write` activity). Upload a backup archive stays **blocked**: Wings
  1.2.9 has no route to import a backup archive (create, restore, delete, export only), so it needs a Calagopus release.
- **E: Content/Market/Schedules/Notifications** — Content "Version mismatch" / "Checked 4 min ago": `compat`,
  `compat_reason`, `checked_at` on installed items (filled by `updates/check` and the daily check). Schedules
  **Tell me**, players at the run, View log, **Repeats: Once**, **only if fewer than N players**:
  `GET …/h0rizon/schedules/extras`, `PUT …/schedules/{id}/tell`, `PUT|DELETE …/once`, `PUT|DELETE
  …/players-condition` (the SPA must also add the returned `{"type": "file_exists", …}` condition to the schedule via
  core), runs carry `players` and `errors`. SetupProgress "Notify me when it's ready": `PUT|DELETE …/h0rizon/setup/notify`.
  Creator profile links, location, languages, team, releases and "On your servers": publisher fields on `PUT
  market/publishers/me`, `releases` + `on_your_servers` on the publisher route, `on_your_servers` on author pages.
  New bell kinds `setup_ready`, `setup_failed`, `schedule_ran`, `maintenance` need icons in NotificationCenter.
- **Server settings** — built (brief G, 2026-11-19; shows once v1.2 is installed): Users "Last active 4 minutes ago" /
  "Invite sent · not joined yet" (`api/extrasSettings.ts`, `GET …/h0rizon/subusers/activity`; without it the email
  shows as before) and firewall rule notes (the rule's third column and "Add a note…" / "Edit note…" in its menu;
  without v1.2 the column shows the rule's source file and the menu has no note item). A rule's note follows the rule
  when it moves; editing the rule itself starts it without a note (the extension keys notes by rule content). Phones
  hide that column, as the DS does.
- **Players (no brief yet: H)** — Ban duration: `GET|POST …/h0rizon/bans/timed`, `DELETE …/bans/timed/{id}`. Bans
  live on the Players page, not in Settings, so brief G left it.
- Not built (privacy, owner decision pending): unique players, first join, player history by name.

## Server pages redesigned in the design system, app not yet (D-048, 2026-11-30)
The previews of NewServerDialog, InstanceWizard, SoftwarePicker, ServerOverview, Console, Backups, FileManager,
Players, Schedules, ServerSettings, Content and Instances are now in the Marketplace look (`components/server.css`).
The live pages still follow the earlier previews (and the owner's shell and Home exceptions, D-042, D-044). Building
each page to its new preview is a separate task; until then these pages differ from their previews by design.

