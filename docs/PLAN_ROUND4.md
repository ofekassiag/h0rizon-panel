# Round 4 plan: finish the admin panel, close system gaps, owner's 25 items (2026-11-17)

Checklist for the owner's list of 2026-11-17 (numbers are the owner's). Tick a box in the same commit that ships it.
Every page touched gets a screenshot check at phone (390×844), desktop (1440×900) and 4K (2560×1440) with
`tools/visual/app.mjs`, so nothing is cut off.

**Owner's style rule for this round:** be creative and pick the component by what it does for the person: not
everything is a dialog, not everything is a popover. Inline expansion, side sheets, in-place editing, drawers,
hover cards, sliding panels, timelines and so on are all fair game when they serve the purpose better.

## Answers from the owner
1. Console commands: plugin commands too, through the Phase F extension update. Until then: vanilla plus the
   server software's own commands.
2. Create-server wizard: one shared component for the admin and the self-serve user, with extra admin controls
   (owner, node, allocations, limits, egg).
3. Preset maker: from scratch and from an existing server; admin presets are marked "Official".
4. Badges: admin-made (name, colour, icon) with Staff pick, Verified, New and Popular ready to use.
5. Search: "Search all": the current server deeply, plus file names on the person's other servers; look and work
   like the design system's CommandPalette, with the quick-look preview.
6. Phones: the bottom bar stays fixed; the top bar hides on scroll down.

## Phase A: quick fixes
- [x] 2 Usage and players ranges: Last hour, 24 h, 7 days, 30 days; no "Last 3 months", no Table button
- [x] 3 Instance card: no folder, no egg; server type (Paper, Forge…) instead of jar count
- [x] 7 Charts show 0 instead of "offline / no history"
- [x] 10 Health card not cut off
- [x] 25 Health meter centred in its card
- [x] 13 Add role / edit role: narrow centred page
- [x] 16 Marketplace item Details card not cut off
- [x] 19 Profile button bottom-left on the marketplace (it exists but sits at the bottom of the long page: fixed with 21)
- [x] 20 No false "Should work": neutral "Not checked" unless versions match; a failed install check marks it
- [x] 22 Admin setup checklist: title, "N of M done" and the bar on one row
- [x] 24 Real logos for server software and marketplace sources (bundled, no hotlinking)

## Phase B: shell and motion
- [x] 21 Nav, rail, toolbar and profile stay on screen (panel and admin); content scrolls
- [x] 5 Nav hover: one soft pill that slides between items
- [x] 18 Item pages keep the marketplace bar (Search, Install to, My Library, Publish preset)
- [x] 17 Hero dots fill like a timer and move on
- [x] 4 Server overview skeleton while console and stats load

## Phase C: console, files, health, schedules
- [x] 1 Quick type lists every available command; opens inward (inside the console card) with motion; plugin commands too
- [x] 11 Console Share as a Popover; Markers in the console, the Activity page and schedule run history
- [x] 12 Right-click menu in Files
- [x] 9 Health dialog one-to-one with HealthScoreDialog
- [x] Health score falling into Poor shows in the bell (extension code; ships with the next extension install)
- [x] Schedules empty state redesigned (start card with one-click recipes)

## Phase D: Search all (6)
- [x] CommandPalette scopes (All, Servers, Actions, Players, Files, Marketplace) with counts
- [x] Deep search: players, files (current server deep, other servers by name), marketplace
- [x] Quick-look preview pane; `>` `@` `/` prefixes

## Phase E: create-server wizard (8)
- [x] Instance wizard Import (zip → new instance, the chosen jar downloaded over it)
- [x] One wizard (NewServerDialog = InstanceWizard's software step) for self-serve and admin; admin extras

## Phase F: extension update (needs owner approval to install)
- [x] Plugin commands for quick type (each jar's plugin.yml, read in the browser; no extension change needed)
- [x] 14 Admin preset maker (from scratch, from a server; Official) (`/manage/market/presets`; Official needs the
  round 4 extension install)
- [x] Marketplace bar: My library and Publish preset working (built by the panel-redesign session, deployed 2026-11-18) (extension has library/history, presets/mine, POST/submit/versions, capture); Instances "Export as preset" (PresetPublishWizard)
- [x] 15 Marketplace customisation: badges (admin-made + 4 defaults), home layout (shelves order/hide/rename, hero on/off)
  (`/manage/market/badges`, `/manage/market/layout`; extension `market::showcase`, not installed yet. No "badge shelf":
  the browser only knows badged ids, so a shelf would need a dozen project reads; Featured covers hand-picked rows)

## Phase G: rest of the admin panel (docs/CLASSIC_PARITY.md)
- [x] System: health, debug report, telemetry preview, updates (`/manage/system`)
- [x] Database agents (hosts, templates) (`/manage/database-agents`)
- [x] System backup policies (`/manage/backup-policies`)
- [x] Extensions: add, rebuild, restart, remove (owner-only, typed confirm)
- [x] Leftover admin rows in docs/DESIGN_GAPS.md (policy covers servers and agents, run targets, agent backups
  and config, template updates; what's left there is blocked on Calagopus or a stated choice)
