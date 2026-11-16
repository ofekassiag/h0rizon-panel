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
| "All systems normal **· 3 nodes online**" | later (M7) | Node counts aren't public without signing in; needs an extension route. "All systems normal" is shown. |

Done 2026-11-16: footer Terms, Privacy, Status links and their pages (`/terms`, `/privacy`, `/status`; owner reviews the
legal wording). /status shows the panel to everyone and your nodes once signed in; nodes for signed-out visitors
need the same extension route as the node count.

## HomeOverview

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Bell with unread count (title strip) | later (M7) | NotificationCenter needs the extension's notification store. |
| Title strip menus Edit, Profiles; search "servers, players, files, commands" | later (M2–M5) | Profiles and command search come with the pages they open. |
| NavBar tabs "Servers", "Shared with me" | later (M5) | Their pages (all servers, servers shared with you) aren't built. |
| Rail Marketplace icon; header "Marketplace" button | later (M4) | Marketplace pages. |
| Server card "20.0 TPS" | blocked | No TPS source: Wings stats have none; needs the extension to ask the server (M7). |
| Server card "Loading 112 mods…" while starting | later (M2) | Needs each starting server's console on Home; the server page shows boot progress. |
| Stopped card shows "Players 0 / 20" | blocked | The slot count comes from the live ping, which a stopped server doesn't answer. Stopped cards show Disk instead. |
| Players and memory: "Unique players" | blocked | The extension stores counts, not names (needs a player-names history, M7). |
| Needs attention "Plugin error in Shops" | later (M7) | Needs log scanning per server (extension); the server page shows errors from its console. |
| Updates section (plugin/software updates, Update all) | later (M4) | Needs installed-content detection and the marketplace engine. |
| Picked for your servers | later (M4) | Needs the marketplace catalog. |
| Coming up "· keeps 3" | later (M5) | Needs each schedule's steps (backup retention); comes with Schedules. |
| Shared with me "by Alex" | blocked | The client server object has no owner name [Verified: openapi 1.2.9 ApiServer]; needs an extension route. The permission summary ("Console, Files") is shown. |
| Recent activity "Alex installed Warp Master 2.4.1" (marketplace wording) | later (M4) | Marketplace installs don't write activity yet; other server activity is shown with who did it. |

Done 2026-11-16 (kept here as a record for one release): Players now with peak, trend and sparkline; Servers online
24-hour strip; Backups "last 03:00"; "Add memory" (admins; opens the classic admin server page); "Stopped 3 days ago";
Needs attention "Slow start"; Coming up grouped across servers; Recent activity from your servers; rail "Create
server" (admins).

## ServerOverview

| What the preview shows | Status | Why / what it needs |
|---|---|---|
| Instance: Folder `/instances/…`, "All instances", Others "2 more · Switch", build | later (M4) | Multi-instance servers (InstanceWizard, extension markers). Single servers show `/home/container`. |
| Health: crashes factor | blocked | No crash record: Calagopus logs no crash event we can read (needs the extension, M7). |
| Health card: TPS, outdated content, Java version factors | blocked / later | The score is computed from what we have (errors in the log, memory, CPU, disk, backups); TPS (M7), updates (M4) and Java-vs-software (M4) factors are left out and the dialog says so. |
| Players "first join" | blocked | Needs player history by name (M7). Online time (from the console's join lines) and "op" (ops.json) are shown. |

Done 2026-11-16: Health card and dialog (score from console errors, 24-hour CPU/memory, disk, backups); Content
"14 plugins · 3 worlds"; players' online time and op; Recent events from the console (plugin errors with counts, last
boot, "Started by Steve" when the activity log shows who pressed Start) merged with the activity log.

## Pages without a preview

| Page | How it was built |
|---|---|
| `/status`, `/terms`, `/privacy` | No design-system preview exists. Built from its tokens, the sign-in brand header and `.kvl` rows; ask the design system for a "Document" and "Status" preview if they should look different. |

## Deliberate fixes (common sense over pixel-copying, owner rule 2026-11-16)

Places where the app intentionally differs from a preview because the preview has an obvious flaw. Fixes live in
`packages/ds/src/styles/glue.css` (never in `design-system/`).

| Where | Preview flaw | Fix |
|---|---|---|
| LoginPage passkey button | The key sits off-centre in its tile: `.lg2-pk .i:last-child { margin-inline-start: auto }` (for the chevron) also matches the key, the only child of `.ti`. | `.lg2-pk .ti > .i { margin: 0 }`: the key is centred. |
