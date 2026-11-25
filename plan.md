# H0rizon: everything not done yet (2026-11-18)

One list of every open item, gathered from `docs/DESIGN_GAPS.md` (later, partial **and** blocked rows),
`docs/CLASSIC_PARITY.md`, `REBUILD_PLAN.md` (milestones and §9 questions) and `docs/STATUS.md` (waiting on the owner).
Round 4 is finished and live (CHANGELOG 2026-11-18), so it isn't repeated here. Tick items as they land and keep
the source docs in step (CLAUDE.md rule 11).

Legend: **[build]** can be built now · **[ext]** needs extension code (install = owner approval, panel restart) ·
**[blocked]** no data source exists; the "unblock" line says what would change that · **[owner]** your decision or
action · **[verify]** probably done already; check, then mark it built in DESIGN_GAPS.

---

## 1. Software never depends on the egg (owner request, 2026-11-18): first priority

**What you asked:** if someone picks Spigot, the server runs Spigot; if they pick Forge, it runs Forge. Nobody should
need to know what an egg is. Jars come from MCJars, so the egg shouldn't matter.

**How it works today** [Verified: `web/src/features/settings/sectionsServer.tsx` `canSwitch`/`allowed`, HOW_IT_WORKS §7]:
- On a server using the **H0rizon egg**, you're right: any MCJars software installs (Paper, Purpur, Folia, Spigot,
  Fabric, Forge, NeoForge, Quilt, Velocity…). The browser downloads the build from MCJars into the instance folder and
  the egg only supplies the launcher.
- On a server using a **stock egg** (for example a plain "Paper" egg), Settings › Software only offers *that egg's*
  software. It changes the egg's version and build variables and reinstalls, and every other software is greyed out.
  That's the part that breaks your rule.
- The egg still matters in two hidden ways: which Java Docker images the server may use, and the start command.

**Decision (owner, 2026-11-18): every Minecraft server uses the H0rizon egg.** Its start command runs our launcher,
which starts whatever MCJars installed, and it offers every Java image. So any software works and the egg never shows.
Stock eggs stay only for non-Minecraft games.

**Plan** [Proposed; check each step against the 1.2.9 source before building]:
- [ ] 1.1 [owner] **Import the H0rizon egg** (`deploy/eggs/h0rizon-minecraft/egg-h0rizon-minecraft.json`). Use
  H0rizon admin › Nests & eggs › Import, or the classic admin. Then make a throwaway test server on it and run
  the first real Wings check (the egg was only tested in throwaway containers).
- [x] 1.2 [build] **New servers default to the H0rizon egg**: the admin Create server wizard and self-serve preselect
  it, and its software step is the MCJars picker. Users never pick an egg.
- [x] 1.3 [build] **"Move to H0rizon" for existing servers** (admin server page, and in bulk). It backs the server up,
  switches its egg (core admin server update) and moves the root files into `instances/main/` (core `files/rename`;
  the world, plugins, configs and jar go along). It then writes `.h0/active` and runs one reinstall with
  `truncate_directory: false` (rule 7) so the egg writes its launcher; with nothing queued, the installer only
  writes the launcher. Rollback: switch the egg back and move the files out again; nothing is deleted.
- [ ] 1.4 [owner] **Halevi**: moved only with your OK on the day, after a fresh backup (rule 1), and after 1.3 has
  worked on a test server.
- [x] 1.5 [build] Until a server is moved, Settings › Software on a stock-egg server offers "Move to H0rizon to use
  any software" to admins, and a plain sentence to everyone else ("Ask an admin to unlock other software"). Never
  the word "egg".
- [x] 1.6 [build] Remove "egg" from everything users see; admin pages keep it.
- [ ] 1.7 [build] Mark the Instances gap row "Folia, Spigot, NeoForge, Forge, Quilt, Velocity, BungeeCord, Waterfall:
  blocked (egg installer)" as built. MCJars installs replaced the egg installer on 2026-11-17 (D-028).
- [ ] 1.8 [build] Tests for the move (files, rule 7, rollback) and each software type on the H0rizon egg; a real move
  of a test server, never Halevi first. *Tests built 2026-11-18 (`moveToH0rizon.test.ts`, `admin/move.test.ts`,
  `instances/softwareTypes.test.ts`); the real move waits for 1.1.*

---

## 2. Clean up the gaps file (rows that look stale)

[verify] each of these, then update `docs/DESIGN_GAPS.md`:
- [x] Server NavBar "Content, Instances; More: Properties, Worlds" (later M4): the bar now has Content, Instances and Worlds.
- [x] Settings "Stop when empty" (later): built with extension v1.0 (`sectionsBehaviour.tsx`).
- [x] Instances "Export as preset" (later): the button opens the Publish wizard now.
- [x] Marketplace "Worlds pill, Publish preset, My library" (later): Publish preset and My library exist (`market/Library.tsx`); only the Worlds pill may be left.
- [x] Content "Browse marketplace" (later): now a working link.
- [x] Instances "Version dates, Long support chip, build picker" (partial): MCJars gives dates and builds now.
- [x] Marketplace "Browse CATEGORY facet with counts" (blocked): extension v0.6 added `category`, and the market has category pills. The genre facet itself came with extension v1.3.0 (2026-11-21, owner OK); counts are left out (DESIGN_GAPS).
- [x] Players "· first join" (later): PlayersPage reads first join from the stats file.
- [x] HomeOverview "Updates: software builds" (later): Settings › Software and the v1.0 `builds` notification show them; Home may still lack the row.
- [x] Item 1.4 above (software types on the egg).

---

## 3. Buildable now (later / partial in the gaps)

### Home and shell
- [x] [build] Title strip **Edit** and **Profiles** menus; palette search for commands.
- [x] [build] Server card "Loading 112 mods…" while starting (read the boot line from each starting server's console).
- [x] [ext] Needs attention "Plugin error in Shops": the v1.0 health check already reads plugin errors from the log; send them to Home. **Data built in extension v1.2 (not installed); Home UI = brief C** (`GET /api/client/h0rizon/attention`).
- [x] [build] Coming up "· keeps 3" (backup retention from the schedule's steps).
- [x] [build] Recent activity in marketplace wording ("Alex installed Warp Master 2.4.1"), once installs write activity.
- [x] [ext] Activity events for marketplace installs (so the line above has data). **v1.2: `h0rizon:market.install|update|remove`, data `{title, version, kind, action}` (not installed).**
- [x] [build] Picked for your servers: compatibility line, Preset and Modpack cards, Install in place.
- [x] [ext] Login page "· 3 nodes online": a public, count-only extension route. **v1.2: `GET /api/auth/h0rizon/nodes/online` (not installed); UI = brief C.**

### Server overview
- [x] [build] Stopped server card "Players 0 / 20": read `max-players` from server.properties (was listed as blocked).
- [x] [build] Instance card: folder `/instances/…`, "All instances", "2 more · Switch", build.
- [x] [build] HealthScoreDialog "See when": jump to the usage chart at a dip and to the crash line in the log.

### Files
- [x] [build] Advanced editor **Format** (JSON, YAML, properties, TOML).
- [x] [build] Advanced editor activity bar: real Backups and Server panels.
- [x] [build] Quick access details: plugin counts, "latest.log · 2 min ago", "Opens in Properties".
- [x] [build] Better "By" column (look further back than the latest 50 events).

### Backups
- [x] [build] Progress text: name the folder being compressed, if the progress frames ever carry it (otherwise blocked). **Checked 2026-11-18: blocked**, Wings frames carry bytes and files only (DESIGN_GAPS).

### Worlds
- [x] [build] World "Imported from event_2025.zip": write the source into a `.h0/` marker on import (was listed as blocked).
- [x] [build] Pre-generation: light up the chunks Chunky has done on the map.
- [x] [build] Game rules while stopped (an NBT writer for `level.dat`).
- [x] [build] Terrain map: LZ4 chunks, files over 24 MiB, pre-1.18 chunks.

### Settings
- [x] [build] Software section "Update available" dot in the settings index.
- [x] [build] Databases: **Browse tables** (core explorer API exists; brief H, row ⋯); "Connections from %" (brief G, MySQL).
- [x] [build] Mounts "source → target": **blocked**, the client API has no source (openapi 1.2.9, 2026-11-19); see §4.

### Instances
- [x] [build] Import a folder over SFTP (today: zip only).
- [x] [build] "Needs 6 GiB, plan has 4": estimate per software and modpack.
- [x] [build] Switch history with names (write who switched into `instance.json`), Activity link.
- [x] [build] Start from a modpack; Vanilla "start with a copy of the world".

### Content and marketplace
- [x] [build] Content row menu **Versions** (pick an older version).
- [x] [build] One-line descriptions for installed plugins (from the marketplace record).
- [x] [ext] "Version mismatch" status and "Checked 4 min ago" (a compatibility check per installed version). **v1.2: `compat`, `compat_reason`, `checked_at` on installed items (not installed); UI = brief E.**
- [x] [build] Recently changed with names ("Alex installed…", "Steve turned off…") and an Activity link.
- [x] [build] Item page tabs **Alternatives** and **Reviews**; **Add to collection**; **Report** (the extension v0.9 community routes exist).
- [x] [build] Hero "FEATURED PRESET" with install counts.
- [x] [build] Rich provider descriptions (headings, images, tables) through a safe renderer.
- [x] [build] Modpack **Set up** (opens the InstanceWizard with the pack).
- [x] [build] Worlds pill (a world catalog). Built 2026-11-21 (Phase B): CurseForge worlds, browse and install (new folder or replace); it opens once the CurseForge API key is set (STATUS item 17).
- [x] [build] Creator page: ⋯ Report (publisher reports in moderation); "On your servers", compatibility line and Install on cards.

### Schedules
- [ ] [build] Steps: Switch instance, Run another schedule, Notify me / Discord; drag to reorder. Partly done (brief E): Switch instance, Discord and drag built; Run another schedule has no core step, Notify me needs an extension producer (brief F).
- [x] [ext] **Tell me** on failure or every run; Players at that time; View log for a run. **v1.2: `schedules/extras`, `…/tell`, runs carry `players` + `errors` (not installed); UI = brief E.**
- [x] [build] "Ran N times" in the editor.

### Setup, notifications
- [x] [ext] SetupProgress "Notify me when it's ready" (a setup producer for the bell). **v1.2: `PUT|DELETE …/h0rizon/setup/notify` (not installed); UI = brief E.**
- [x] [build] Notification settings (the gear: which kinds you get).
- [x] [build] Notification item actions (View log, Raise memory).
- [x] [build] Phones: notifications as a full-height sheet.

---

## 4. Blocked (no data source yet), and what would unblock each

| Item | Why blocked | What would unblock it |
|---|---|---|
| "Unique players", "first join" on the session, player history by name | the extension stores counts, not names | [ext] store names from the join lines (privacy: say so in /privacy) → **not built: privacy, waiting for the owner (brief F question)** |
| Shared "by Alex" (who shared it) | client server object has no owner | [ext] a route that returns the owner's name to subusers → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| Users "Last active", "Invite sent · not joined" | subuser API has no last-seen or invite state | [ext] record last activity per subuser → **built in extension v1.2, not installed; UI built (brief G), shows once v1.2 is installed** |
| Settings › Mounts "source → target" | client `GET /mounts` has no source path (admins only) | a Calagopus change, or an extension route that returns the source to users with mount access |
| Storage / Memory "Upgrade" links | no plans or billing | [owner] only if you ever sell plans |
| Upload a backup archive | Calagopus 1.2.9 has no upload route | a Calagopus release, or an [ext] route → v1.2 checked: Wings 1.2.9 has no backup import route, so no [ext] route is possible |
| Backup storage "of 20 GiB" | no backup storage limit in Calagopus | [ext] a per-server backup quota setting → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| Failed backup reason | API keeps no reason | [ext] read Wings' log for the failure → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| Recent changes "· 2 lines" | activity has no line counts | [ext] record diffs on save → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| Ban duration | vanilla bans are permanent | [ext] timed unban via a schedule → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| SoftwarePicker "content support counts" | no source counts mods per loader version | a Modrinth facet count query |
| Firewall rule notes | rules have no note field | [ext] notes stored beside the rule → **built in extension v1.2, not installed; UI built (brief G), shows once v1.2 is installed** |
| Schedules "Repeats: Once" | cron has no year | [ext] one-shot schedules that delete themselves → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| Schedules "only if fewer than N players" | no player condition in Calagopus | [ext] a condition checked by the extension before running → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| Schedules "Last edited by Alex" | not in the schedule API | read it from activity events |
| SetupProgress five steps, "Pick another build" | the first install has three real steps | becomes moot after item 1 (software from MCJars) |
| NotificationCenter Mentions tab | nothing mentions users | only if comments or mentions are added |
| "Planned maintenance on node1" | no maintenance source | [ext] admin maintenance notices, or node `maintenance` flag → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| Creator profile links, location, languages, team, releases | publisher profile has name and bio only | [ext] more publisher fields → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |
| Creator "On your servers" stat, ⋯ menu | no per-creator install count | [ext] count installs by author → **built in extension v1.2, not installed; UI notes in DESIGN_GAPS** |

---

## 4b. Later: needs a companion plugin (owner will plan this separately)
Not part of this plan's work. Nothing here gets built until the owner plans the plugin.
- TPS on server cards and in the health score (REBUILD_PLAN §9 Q3).
- Players: ping, world, position, client version, inventory (§9 Q4).
- Anything else that needs data from inside the game that vanilla, Wings and the console don't give.

## 4c. Later: ideas the owner saved (2026-11-25)
- **A Minecraft theme for the whole panel.** Start from direction B · Inventory in
  `tools/prototypes/software-step-directions.html` (inventory slots, item tooltip lore, version hotbar, XP-bar build).
- **Shelf layout for the software step** (direction A in the same file), kept as an alternative to the Ruler.

---

## 5. Classic panel parity left (`docs/CLASSIC_PARITY.md`)
- [x] [build] Database instances and the database explorer (needs a database agent; none exists yet).
- [x] [build] Backup groups (folders for backups).
- [x] [build] Server tunnels (Calagopus tunnels; not set up on this panel).
- [ ] [build] Niche file routes: symlinks, SQLite query, largest directories, fingerprint, lines (low priority).

---

## 5b. Phase C: the fork (plan approved 2026-11-21)
- [x] C1 Fork source in `upstream/` (1.2.9), extension v1.1 compiled in, image build and throwaway check (2026-11-21).
- [x] C2 `deploy/deploy-panel.sh` and `rollback-panel.sh` (backup, compose override image swap, smoke, auto-rollback). Done 2026-11-21; dry run passed, live switch not run.
- [x] C3 Cutover (2026-11-21, owner OK): web on `h0rizon/panel:1c4f0a0e434c`, Caddy panel. proxies everything (backend CSP), old. 301 to panel. except `/api/remote/*` (Wings). **Left for you:** set app.url to panel.
- [x] C4 Clean up and docs (2026-11-21): `deploy-frontend.sh`/`rollback-frontend.sh` removed, h0-backup.sh tars the override, `calagopus/panel:latest` deleted, docs. `/srv/h0rizon-panel` kept for the Caddy rollback. Wings `remote` → panel. and old.'s `/api/remote` proxy removed (2026-11-21, owner OK). Left for you: delete the old. DNS record (then the Caddy block goes).
- [x] C5 Extension v1.2 compiled in (owner OK; live 2026-11-21, `h0rizon/panel:69e8acc7404d`).
- [x] D Extensions page fits the fork image: no add/build/restart outside the heavy image (2026-11-21).

---

## 6. Milestones not started (`REBUILD_PLAN.md`)
- [ ] **M8 Hebrew**: full Hebrew copy, RTL checks on every page; you sign off the copy.
- [ ] **M9 Cut-over**: hand-off table empty, full visual + axe matrix green, two-week soak; you say "cut over".
- [ ] **M10 Clean up v1**: delete old v1 releases; decide about `/home/ubuntu/h0rizon-v1/` (your approval).
- [ ] **M11 Retire old.**: app URL, Caddy, Wings `allowed_origins`, OAuth redirects, DNS (your approval, final step).
- [ ] **Phase 2 desktop app (Tauri v2)**: `docs/DESKTOP_AND_NODES.md` §1a.
- [ ] **Phase 3 nodes / "Host on this PC"**: §1b–1c (relay through the panel host, D-030).

---

## 7. Waiting on you
- [ ] Sign in once on panel.ofekassiag.com and tell me what looks wrong (first real-account check).
- [ ] **Set the app URL** to `https://panel.ofekassiag.com` (classic admin → Settings), so emails and OAuth land on H0rizon.
- [ ] Read `/terms` and `/privacy` and tell me what to change.
- [ ] Email (SMTP), then require email verification for sign-ups (`docs/runbooks/signup-protection.md`).
- [ ] Import the H0rizon egg and make a test server (needed for testing item 1).
- [ ] Optional: session length 30 days; CurseForge API key; a database host; off-site backups; private network.
- [ ] Switch on self-serve servers when you want it.
- [ ] Answer `REBUILD_PLAN.md` §9:
  1. Go-live timing (answered in practice: live since M1, so close it).
  2. Who writes the Hebrew copy, and which pages first?
  3. TPS: deferred to the companion-plugin plan (§4b).
  4. Player ping and world: deferred to the companion-plugin plan (§4b).
  5. Which notifications matter most?
  6. Stop when empty: owner's permissions, or only the setter's `control.stop`? (built with the setter's; confirm)
  7. Admin "Impersonate" (no core route): drop, or link to classic admin?
  8. OOBE: build it, or leave first-time setup to the stock UI?

---

## 8. Who should do this work (for handing it to other agents)
Briefs A–H (sections 1–5) were done and deployed on 2026-11-19 (release 20261119-112209). For later work, each section can go to its own Claude Code session in this repo, briefed with "do section N of plan.md; read
CLAUDE.md first". Suggested split:

| Section | Kind of work | Suggested agent |
|---|---|---|
| 1. Software on the H0rizon egg | live data moves, rule 1 and rule 7 risks, Wings checks | **Opus, high effort**, one session, nothing else running on servers at the same time; needs your OK for the egg import and every real move |
| 2. Gaps file cleanup | reading code and docs, editing DESIGN_GAPS | **Sonnet** (cheap, mechanical); fine in parallel with anything |
| 3. Buildable UI items | React pages to the design system, tests, screenshots | **Opus**, one session per page group (Home+shell, Files, Worlds, Settings+Instances, Content+Marketplace, Schedules+Notifications) so they don't touch the same files |
| 4. Extension items ([ext]) | Rust extension routes and migrations | **Opus, high effort**, one session for all of them (one crate, one install); the install needs your OK |
| 5. Classic parity | mixed UI + API | **Opus** |
| 6. Milestones (Hebrew, desktop, nodes) | big, need your decisions first | plan with you first (Plan agent), then Opus sessions |

Rules for every agent: never touch Halevi without a backup and your OK; deploy only through
`deploy/deploy-panel.sh` with your OK; commit per task; tick items here as they land.
