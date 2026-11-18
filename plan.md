# H0rizon: everything not done yet (2026-11-18)

One list of every open item, gathered from `docs/DESIGN_GAPS.md` (later, partial **and** blocked rows),
`docs/CLASSIC_PARITY.md`, `REBUILD_PLAN.md` (milestones and §9 questions) and `docs/STATUS.md` (waiting on the owner).
Round 4 (`docs/PLAN_ROUND4.md`) is finished and live, so it isn't repeated here. Tick items as they land and keep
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

**Plan** [Proposed; check each step against the 1.2.9 source before building]:
- [ ] 1.1 [build] **MCJars install for stock eggs too.** Use the same `installFromMcjars` steps (core `files/pull`,
  `files/decompress`, `files/delete`) to install into the server root instead of an instance folder. Then set the
  egg's jar variable (`SERVER_JARFILE`) to the installed jar and pick the Java image the version needs
  (`startup.docker-image`). Back up first when a switch changes software type. No reinstall, so nothing is wiped.
- [ ] 1.2 [build] Check each software type's start command against a stock egg's `java -jar {{SERVER_JARFILE}}`.
  This works for single-jar software (Paper, Purpur, Folia, Spigot, Fabric, Quilt, Vanilla, Velocity, and Forge or
  NeoForge through MCJars' prebuilt `server.jar`). Anything that needs a different launch only gets greyed out if a
  real test shows it can't start, and then the reason is given in plain words, never "egg".
- [ ] 1.3 [build] Remove the word "egg" from everything users see. Admin pages keep it, since admins need it.
- [ ] 1.4 [build] Mark the Instances gap row "Folia, Spigot, NeoForge, Forge, Quilt, Velocity, BungeeCord,
  Waterfall: blocked (egg installer)" as built. MCJars installs replaced the egg installer on 2026-11-17 (D-028), so
  the row is stale.
- [ ] 1.5 [owner] Option B, if 1.1 turns out fragile: an admin action "Move to the H0rizon egg" that switches a
  server's egg and keeps its files (reinstall with `truncate_directory: false`, rule 7). Needs your OK per server, and
  Halevi gets a backup first (rule 1).
- [ ] 1.6 [build] Tests for every software type on both egg kinds, plus a real switch on a test server (never Halevi).

---

## 2. Clean up the gaps file (rows that look stale)

[verify] each of these, then update `docs/DESIGN_GAPS.md`:
- [ ] Server NavBar "Content, Instances; More: Properties, Worlds" (later M4): the bar now has Content, Instances and Worlds.
- [ ] Settings "Stop when empty" (later): built with extension v1.0 (`sectionsBehaviour.tsx`).
- [ ] Instances "Export as preset" (later): the button opens the Publish wizard now.
- [ ] Marketplace "Worlds pill, Publish preset, My library" (later): Publish preset and My library exist (`market/Library.tsx`); only the Worlds pill may be left.
- [ ] Content "Browse marketplace" (later): now a working link.
- [ ] Instances "Version dates, Long support chip, build picker" (partial): MCJars gives dates and builds now.
- [ ] Marketplace "Browse CATEGORY facet with counts" (blocked): extension v0.6 added `category`, and the market has category pills.
- [ ] Players "· first join" (later): PlayersPage reads first join from the stats file.
- [ ] HomeOverview "Updates: software builds" (later): Settings › Software and the v1.0 `builds` notification show them; Home may still lack the row.
- [ ] Item 1.4 above (software types on the egg).

---

## 3. Buildable now (later / partial in the gaps)

### Home and shell
- [ ] [build] Title strip **Edit** and **Profiles** menus; palette search for commands.
- [ ] [build] Server card "Loading 112 mods…" while starting (read the boot line from each starting server's console).
- [ ] [ext] Needs attention "Plugin error in Shops": the v1.0 health check already reads plugin errors from the log; send them to Home.
- [ ] [build] Coming up "· keeps 3" (backup retention from the schedule's steps).
- [ ] [build] Recent activity in marketplace wording ("Alex installed Warp Master 2.4.1"), once installs write activity.
- [ ] [ext] Activity events for marketplace installs (so the line above has data).
- [ ] [build] Picked for your servers: compatibility line, Preset and Modpack cards, Install in place.
- [ ] [ext] Login page "· 3 nodes online": a public, count-only extension route.

### Server overview
- [ ] [build] Instance card: folder `/instances/…`, "All instances", "2 more · Switch", build.
- [ ] [build] HealthScoreDialog "See when": jump to the usage chart at a dip and to the crash line in the log.

### Files
- [ ] [build] Advanced editor **Format** (JSON, YAML, properties, TOML).
- [ ] [build] Advanced editor activity bar: real Backups and Server panels.
- [ ] [build] Quick access details: plugin counts, "latest.log · 2 min ago", "Opens in Properties".
- [ ] [build] Better "By" column (look further back than the latest 50 events).

### Backups
- [ ] [build] Progress text: name the folder being compressed, if the progress frames ever carry it (otherwise blocked).

### Worlds
- [ ] [build] Pre-generation: light up the chunks Chunky has done on the map.
- [ ] [build] Game rules while stopped (an NBT writer for `level.dat`).
- [ ] [build] Terrain map: LZ4 chunks, files over 24 MiB, pre-1.18 chunks.

### Settings
- [ ] [build] Software section "Update available" dot in the settings index.
- [ ] [build] Databases: **Browse tables** (core explorer API exists); "Connections from %".
- [ ] [build] Mounts "source → target" (if the client API ever gives the source; else blocked).

### Instances
- [ ] [build] Import a folder over SFTP (today: zip only).
- [ ] [build] "Needs 6 GiB, plan has 4": estimate per software and modpack.
- [ ] [build] Switch history with names (write who switched into `instance.json`), Activity link.
- [ ] [build] Start from a modpack; Vanilla "start with a copy of the world".

### Content and marketplace
- [ ] [build] Content row menu **Versions** (pick an older version).
- [ ] [build] One-line descriptions for installed plugins (from the marketplace record).
- [ ] [ext] "Version mismatch" status and "Checked 4 min ago" (a compatibility check per installed version).
- [ ] [build] Recently changed with names ("Alex installed…", "Steve turned off…") and an Activity link.
- [ ] [build] Item page tabs **Alternatives** and **Reviews**; **Add to collection**; **Report** (the extension v0.9 community routes exist).
- [ ] [build] Hero "FEATURED PRESET" with install counts.
- [ ] [build] Rich provider descriptions (headings, images, tables) through a safe renderer.
- [ ] [build] Modpack **Set up** (opens the InstanceWizard with the pack).
- [ ] [build] Worlds pill (a world catalog).
- [ ] [build] Creator page: ⋯ Report (publisher reports in moderation); "On your servers", compatibility line and Install on cards.

### Schedules
- [ ] [build] Steps: Switch instance, Run another schedule, Notify me / Discord; drag to reorder.
- [ ] [ext] **Tell me** on failure or every run; Players at that time; View log for a run.
- [ ] [build] "Ran N times" in the editor.

### Setup, notifications
- [ ] [ext] SetupProgress "Notify me when it's ready" (a setup producer for the bell).
- [ ] [build] Notification settings (the gear: which kinds you get).
- [ ] [build] Notification item actions (View log, Raise memory).
- [ ] [build] Phones: notifications as a full-height sheet.

---

## 4. Blocked (no data source yet), and what would unblock each

| Item | Why blocked | What would unblock it |
|---|---|---|
| TPS on server cards and the health score | Wings has no TPS; `/tps` floods the console | [owner] §9 Q3: a tiny companion plugin, or Paper's `tps` read quietly by the extension |
| Players: ping, world, position, client version, inventory | Vanilla exposes none of these | a companion plugin (same one as TPS) |
| "Unique players", "first join" on the session, player history by name | the extension stores counts, not names | [ext] store names from the join lines (privacy: say so in /privacy) |
| Stopped card "Players 0 / 20" | the slot count comes from the live ping | [build] read `max-players` from server.properties |
| Shared "by Alex" (who shared it) | client server object has no owner | [ext] a route that returns the owner's name to subusers |
| Users "Last active", "Invite sent · not joined" | subuser API has no last-seen or invite state | [ext] record last activity per subuser |
| Storage / Memory "Upgrade" links | no plans or billing | [owner] only if you ever sell plans |
| Upload a backup archive | Calagopus 1.2.9 has no upload route | a Calagopus release, or an [ext] route |
| Backup storage "of 20 GiB" | no backup storage limit in Calagopus | [ext] a per-server backup quota setting |
| Failed backup reason | API keeps no reason | [ext] read Wings' log for the failure |
| Recent changes "· 2 lines" | activity has no line counts | [ext] record diffs on save |
| Ban duration | vanilla bans are permanent | [ext] timed unban via a schedule |
| World "Imported from event_2025.zip" | nothing records a world's origin | [build] write it into a `.h0/` marker on import |
| SoftwarePicker "content support counts" | no source counts mods per loader version | a Modrinth facet count query |
| Firewall rule notes | rules have no note field | [ext] notes stored beside the rule |
| Schedules "Repeats: Once" | cron has no year | [ext] one-shot schedules that delete themselves |
| Schedules "only if fewer than N players" | no player condition in Calagopus | [ext] a condition checked by the extension before running |
| Schedules "Last edited by Alex" | not in the schedule API | read it from activity events |
| SetupProgress five steps, "Pick another build" | the first install has three real steps | becomes moot after item 1 (software from MCJars) |
| NotificationCenter Mentions tab | nothing mentions users | only if comments or mentions are added |
| "Planned maintenance on node1" | no maintenance source | [ext] admin maintenance notices, or node `maintenance` flag |
| Creator profile links, location, languages, team, releases | publisher profile has name and bio only | [ext] more publisher fields |
| Creator "On your servers" stat, ⋯ menu | no per-creator install count | [ext] count installs by author |

---

## 5. Classic panel parity left (`docs/CLASSIC_PARITY.md`)
- [ ] [build] Database instances and the database explorer (needs a database agent; none exists yet).
- [ ] [build] Backup groups (folders for backups).
- [ ] [build] Server tunnels (Calagopus tunnels; not set up on this panel).
- [ ] [build] Niche file routes: symlinks, SQLite query, largest directories, fingerprint, lines (low priority).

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
  3. TPS: companion plugin, quiet `tps` command, or leave it out?
  4. Player ping and world per player: drop, or a plugin?
  5. Which notifications matter most?
  6. Stop when empty: owner's permissions, or only the setter's `control.stop`? (built with the setter's; confirm)
  7. Admin "Impersonate" (no core route): drop, or link to classic admin?
  8. OOBE: build it, or leave first-time setup to the stock UI?
