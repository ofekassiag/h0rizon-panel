# H0rizon Panel changelog

Everything is deployed to https://panel.ofekassiag.com, since 2026-11-21 with `deploy/deploy-panel.sh` (before: `deploy-frontend.sh`). Each completed task is committed and pushed to the private GitHub repo (CLAUDE.md rule 9).
"Live" means deployed and covered by tests. It has **not** been clicked through in a real browser unless stated.

## 2026-12-18: Marketplace reliability, responsive layout and accessibility audit
- The selected server and instance are shared across Marketplace, the item pages, Home, and the installation dialog. A missing selected target requires a new selection. Plan compatibility is scoped to the provider, category and exact target and expires; a failed install job does not mark the add-on incompatible.
- Browse merges provider result windows before sorting and pagination, shows the exact loaded counts, offers Load more results up to the provider limit, and preserves healthy sources during outages. Installed here and Watchlist use their respective records. The global search opens cross-category results including presets and bundles.
- Presets have their own details and filterable, paginated catalog; the New instance wizard can resolve a linked preset directly. Installed add-ons and activity are available again under Marketplace › Installed. Started installation jobs remain visible with progress, restart guidance, cancel and restore actions where the engine permits them, even after navigation.
- Discover prioritizes the selected server and defers lower shelves while preserving the admin's configured layout. Mobile Browse uses collapsible filters and reachable actions, item installation stays prominent, comparison contrast and missing images are handled, and the server picker and search support keyboard navigation. Primary controls also have Hebrew copy and RTL layouts.
- Source and existing working-tree backup: `/home/ubuntu/h0rizon-backups/marketplace-before-fixes-20261218-115129`; production backup `20261218-130008` verified before the release, and the switch uses the standard deployment backup and rollback procedure.

## 2026-12-05: Port opener accepts the mail ports 25, 465, 587, 993 (not deployed yet)
- Admin › Networking › Exceptions can open 25, 465, 587 and 993 (`MAIL_PORTS` in `networking/mod.rs`, TCP only);
  the 1024 floor and `DENIED_PORTS` stay for everything else. New migration `20261204000000_h0_mail_ports` relaxes the
  `h0_port_exceptions.port` CHECK. The overview returns `mail_ports`; the form and the firewall chip use it.

## 2026-12-01: "Install on" uses the nav bar's server picker; Spigot "Tested on" wraps (live as `1b56412bf626`)
- Owner: the dropdown on plugin/mod pages should be the same as in the nav bar. The market bar's "For …" picker moved
  to `ForPicker.tsx` (variants `nav` and `field`); the add-on page and the SpigotMC page now use the `field` variant
  for "Install on" instead of a native `<select>` (same server/instance list, jar logos, versions, check mark; no
  "Publish preset" row there). The menu opens at the field's width.
- Owner screenshot of `/market/spigot/9089`: the "Tested on" list (a dozen versions) was `nowrap` and spilled out of
  the details panel; it now wraps (`item.css` `.mf-ikv dd.mcv`).

## 2026-12-01: Dependencies a provider can't list (live as `5e3312e3ae95`)
- Owner: EssentialsX's page lists LuckPerms (optional) but Modrinth's own text says you also need Vault, which is on
  SpigotMC and so not in Modrinth's dependency data. Three layers now cover it:
  - **Known list** (`market/known_deps.rs`, in `upstream/backend-extensions/`): requirements read from a project's own
    page, added to its versions as `source: "known"` dependencies with a `note` and an https `url`. First entries:
    Vault for EssentialsX and EssentialsX Chat. The resolver turns a required one into the existing
    `external_dependency` warning (now with the note and link) and an optional one into `known_dependency`. A
    provider's own entry for the same name wins.
  - **Description hints** (`packages/core/src/requirements.ts`): reads "you also need **X**", "requires X", "X needs to
    be installed", "we recommend X" and "Dependencies: …" from the description. Shown on the item page's Dependencies tab
    and in the Install dialog as "mentioned in the description" (needed or recommended), never installed from.
    Checked on 100 real Modrinth plugin pages; skips platforms, Java, Discord/help links, domains and struck-through text.
  - **Crash log** (`engine/diagnose.rs` + Content page "Problems › Check the log"): the crash detective's
    `missing_dependency` finding now carries the names (`missing`), read from Paper, Bukkit and Fabric Loader lines, and the
    Content page offers "Find <name>" to the marketplace search. It runs only on a click (the route counts a crash on
    a preset's server each time it finds one).
- Deployed 2026-12-01 as `5e3312e3ae95` (image checks passed, backup `20261201-194947`). It was built from this branch
  merged with `origin/main` and with the live commit `35d5aabd1f8d` (the D-048 design-system server pages, still on
  `claude/design-system-marketplace-redesign-e7d034`, not on main), so nothing live was dropped. The live openapi.json has
  the three new `Dependency` fields. `extension/com_ofekassiag_h0rizon/` is stale (drift noted in FORK_PATCHES), so the
  change is only in the compiled copy. `schema.d.ts` has the three fields added by hand: a full `npm run gen:api` now
  changes ~2,900 lines (the committed file is far behind the live API), so regenerating is its own task.

## 2026-11-30: the design system's server pages in the Marketplace look (D-048, not deployed)
- Owner: "redesign everything you think is not like MarketBrowse MarketCreator MarketItemPage MarketJarStack
  MarketplaceHome and the New server dialog in admin (all of its steps)". Owner chose: design system only (the app is
  unchanged), the admin New server dialog is a reference, server pages first.
- **Redesigned previews:** NewServerDialog, InstanceWizard (the admin wizard's frame and its jar-logo software step),
  SoftwarePicker, ServerOverview (MarketItemPage-style mosaic hero), Console, Backups, FileManager, Players, Schedules,
  ServerSettings, Content, Instances; 4 new states. Built by `tools/ds-site/server-pages.mjs` from
  `tools/ds-site/server/{pages,parts}.mjs` and `server.css` (written to `components/server.css`, classes `h0sv-`).
- **AdminCreateServer** shows all seven steps (new checks `admincreate-s4`…`-s7` in `tools/visual/app.mjs`;
  `ONLY=<Comp>` in `tools/ds-site/from-app.mjs` rebuilds one component and appends the rules it needs).

## 2026-11-30: the design system's Admin brought up to date (D-047, live as `d75beda24a6d`)
- Owner: "AdminCreateServer and AdminDialogs and AdminSidebar and alot of the admin is not updated."
- **Updated from the app:** AdminOverview, AdminSidebar, AdminSearch, AdminServerList, AdminServerDetail,
  AdminCreateServer (now the seven-step wizard), AdminSettings, AdminDialogs, PermissionMatrix. **New:** AdminUsers,
  AdminRoles, AdminNodes, AdminLocations, AdminResources, AdminEggs, AdminBackups, AdminAnnouncements,
  AdminSignInProviders, AdminSelfServe, AdminSystem. 20 components with 59 states; styles in `components/admin.css`.
  AdminStates and AdminStatusBadges are unchanged (no single page to capture).
- `tools/ds-site/market.mjs` is now `tools/ds-site/from-app.mjs` (both sets), `assets/market/` is `assets/app/`;
  `capture.mjs` also saves the whole app frame for shell previews; new checks `admincreate-s2`, `admincreate-s3`.
- The viewer and `ref.mjs` load `bundle.css` in the `components` cascade layer for captured cards, as the app does,
  so Tailwind utilities win as they do live.

## 2026-11-30: the design system at /design, with the live Marketplace (D-047, live as `037d7694eb56`)
- Owner: put the design system at https://panel.ofekassiag.com/design and update it with the latest Marketplace.
- **Site:** `/design` (and `/design/`) opens `/design/index.html`, a viewer for every design-system component: grouped
  nav with search, Overview, Colour tokens, Icons; each component's preview in an iframe the way the DS viewer builds
  it (tokens.css + bundle.css + bundle.js + the preview's script), with Dark / Light / Charcoal, Fit / 1024 / Phone
  and a state picker, and its README. Files: `web/ds-site/{index.html,viewer.css,viewer.js,build.mjs}`, the `dsSite`
  plugin in `web/vite.config.ts`, `COPY design-system` in `deploy/image/Dockerfile`, the `/design` route in
  `web/src/app/router.tsx`.
- **Design system, Marketplace:** MarketplaceHome, MarketItemPage and AdminModeration now show the live pages;
  MarketBrowse, MarketJarStack, MarketPresets, MarketCreator, MarketLibrary, MarketCollections, MarketWatching and
  AdminMarketCuration are new, 11 components with 17 states, captured from the app by `tools/ds-site/from-app.mjs`
  (`CAPTURE=<dir>` in `tools/visual/app.mjs`; new checks `marketpresets`, `marketjars`, `marketlib`). Styles in
  `components/market.css`; logos, Monocraft/Fraunces fonts and pixel covers in `assets/app/`. `ref.mjs` loads
  market.css for these cards.

## 2026-11-30: Marketplace one-to-one with the prototype, votes, Watching and Collections (D-046 phase 4, live as `6c56323cc777`)
- Owner: "i want the marketplace and all the pages to be exactly the same as the prototype" (every Marketplace page,
  `tools/prototypes/market/fused.html`). Rebuilt to its markup and sizes, each page in its own file and stylesheet:
  - **Discover** (`Discover.tsx`): `.sc` cover cards with pixel vote arrows, hero with prev/pause/next, and the
    sections Top <kind> for <software> servers, Find by server software, Popular categories, Creators to follow,
    Resource packs your players will see, Collections and Start fresh.
  - **Browse** (`Browse.tsx`): the console: folding facets, Add filter with chips (AND/OR), table or cards, Comfortable
    or Compact, a Columns picker, checkboxes with a bulk bar (Compare drawer, Install one by one, Save, Watch),
    expandable rows with a loader × Minecraft grid, a Votes column, a watch star, views incl. Watchlist and Updated
    this week, j/k/x/o/i/c keys; `?loader=` and `?genre=` preselect facets.
  - **Add-on page**: Back, ringed 112 px icon, 44 px title, dot meta row, creator hover card with Follow, sticky
    tabs (Overview with gallery, Changelog timeline, Reviews, Dependencies and Files trees), sticky sidebar (install
    target, verdict, version picker, Watch, Save, Share, report, admin Block, details), Installed together shelf
    (falls back to More like this).
  - **Creator page**: pixel banner and avatar, Follow/Share/report, kind pills, cover cards, What server owners say,
    About and admin panels. **Moderation**: Monocraft tiles, prototype cards, quotes, rows and Rules.
  - New tabs **Collections** (`/market/collections`, `/market/collections/<id>`) and **Watching** (`/market/watching`).
- Extension: migration `20261202000000_h0_market_social` (tables `h0_market_votes`, `h0_market_watches`,
  `h0_market_watch_latest`; notification kind `watch`), routes for votes, watches, installed together and collection
  items (docs/marketplace-api-presets-community.md "Social"). A background round every 30 min checks up to 25 watched
  projects (each every 6 h, leaving half of each provider's panel-wide limit, backoff on failure) and notifies
  watchers of a new version. Installed together counts only servers the caller can open (admins: the whole panel).
  Reviewed by the reviewer agent twice; its findings are fixed. Core `marketSocial.ts`.
- What still differs and why: docs/DESIGN_GAPS.md, D-046 "Phase 4".
- Deployed with `deploy/deploy-panel.sh` (owner: "u got permission to do all"): backup `h0-backup 20261130-170728`,
  `5c4ef67ee2b0` → `6c56323cc777`; the panel ran the new migration (50 `h0_*` tables); new routes answer 401 without a session.

## 2026-11-30: Marketplace on wide screens and with no server picked (live as `5c4ef67ee2b0`)
- Owner, from photos on a 1920 screen: Install buttons ran into the next card and the Browse "Verdict" column ran into
  "Runs on". Cause: with no server picked every card and row showed the long "Pick a server to check" chip, which
  never shrank. Now a card or row shows no chip until a server is picked (the For button says "Pick a server to see
  what works", or "No server" when there are none); any long chip shrinks with "…" and the full text on hover.
- The For button no longer says "Loading…" forever for someone with no servers.
- "Updated" and other relative times are in English whatever the browser's language (a Hebrew browser showed
  "לפני 5 חודשים").
- The Marketplace bar (title, tabs, search, For) now lines up with the page under it, as in the prototype
  (`fused.html` `.snav` inside `.page`); before, it ran to the window edges at 1920. The search sits at the end of the
  bar, min(420px, 40vw) wide; the title is full white.
- `tools/visual`: `DESKTOP=1920x1080`, `VIEWPORT=1` and `LOCALE=he-IL` re-run checks at another screen size, as seen on
  screen, in another language; checks `marketnt`/`marketbrowsent` (no servers); `proto.mjs` screenshots the prototype
  per route for one-to-one comparison.

## 2026-11-30: Deployed Marketplace phases 1–3 and the Home engine (D-045, D-046) as `dcd11d677124`
- Owner: "Deploy Phases 1–3". `deploy/deploy-panel.sh` from `dcd11d6` (main fast-forwarded to it; it contained origin/main
  `a04d552` and the live `e674912`): checks passed, backup `h0-backup 20261130-065842`, `e674912f63d4` → `dcd11d677124`.
  The panel applied migrations `20261129000000_h0_home_layout`, `20261130000000_h0_market_trend` and
  `20261201000000_h0_market_moderation`. Live: `/` and `/api/settings` 200; the new review-rules, moderation and layout
  routes answer 401 signed out. Not clicked through signed in. Roll back with `deploy/rollback-panel.sh`.

## 2026-11-30: Marketplace phase 3: Moderation tab, held reviews, blocked add-ons, SpigotMC reviews (live as `dcd11d677124`, D-046)
- **Marketplace › Moderation** (admins; the tab shows how many things wait): tiles and tabs for Reports, Held reviews,
  Submissions, Blocked, Audit log and Rules (`web/src/features/market/Moderation.tsx`, route `/market/moderation`).
  - Reports: a reported review shows what it says, with Remove review, Remove and stop <name> reviewing, and Keep it;
    a reported add-on can be blocked; a reported preset removed; a creator on this panel suspended. Each action asks
    for a reason where one is needed and closes the report.
  - Held reviews: Publish or Reject. Submissions: submitted presets with their components, scanned against the flags
    ("Flagged: includes FreeRanks Pro, which is blocked"), Approve and publish or Reject, and a Full review link.
  - Blocked: blocked add-ons (Unblock) and people who can't review (Let them review). Audit log: every moderation
    action and Discover publish, in words. Rules: hold reviews with links (on by default), word filter with a word
    list, only people who installed it can review, and SpigotMC reviews on or off.
- **Reviews:** a review the rules hold is saved but only its author sees it, marked "Waiting for a moderator", until a
  moderator publishes it; people stopped from reviewing get a clear refusal. SpigotMC plugin pages show SpigotMC's own
  reviews (read from Spiget in the browser, with the author's reply, 10 a page).
- **Extension** (compiled copy): `src/market/moderation.rs`, `src/routes/moderation.rs`, migration
  `20261201000000_h0_market_moderation` (held columns on reviews, `h0_market_review_bans`, `h0_market_mod_rules`, a
  title on flags). Routes in extension/README "Marketplace phase 3".
- Review fixes (opus reviewer): held ratings no longer count on preset cards or the rating sort; a player opening
  `/market/moderation` never asks for the admin queue; saving Admin › Marketplace › Flags keeps block names; blocking a
  project with a Vulnerable or Deprecated flag puts that flag back on unblock; an author held by the word filter is
  told "Word filter", never the word.
- Tests: Rust `market::moderation` (links, word filter, hold reasons, rules) and the route table: 5 passed (whole
  extension suite 245 passed, 1 ignored). Core
  `spiget.test.ts` (review parsing): 2 passed. App `Moderation.test.tsx` (ban from a report, publish held, scan and
  approve, unblock, audit text, a rule, admins only, SpigotMC reviews on and off): 6 passed. Visual checks `marketmod*`,
  axe clean in dark, light and charcoal.

## 2026-11-30: Marketplace phase 2: edit Discover on the page, custom sections, Trending modes (live as `dcd11d677124`, D-046)
- Owner: "make it possible for admin to edit the discover page, decide whats trending or automatic, decide what
  section there are, custom sections like … "Top Plugins for Prison servers"".
- **Edit Discover** (admins, on the page): a draft with an editing bar (Hero, Trending, Reset to default, Discard,
  Publish). Each section gets a frame with move up/down, Hide/Show, Edit and (custom) Delete; "Add a section here"
  sits between sections. Nothing changes for players until Publish (`PUT /api/admin/h0rizon/market/layout`).
- **Custom sections:** title (with `{server}` and `{software}`), a line under it, Shelf / Grid / Ranked list, and
  either hand-picked projects (search, add, order, a note each, up to 24) or a rule (kind, category, software, sort,
  how many) with a live preview.
- **Hero slides:** up to 6 picked projects with a kicker and a line of why; none = the first shelf, as before.
- **Trending:** Automatic takes the catalog's 40 most followed, 40 most downloaded and 40 recently updated (read
  with the shelves' own requests) and ranks them by growth over a week or a month: downloads gained divided by the
  square root of where each started, so a small project that doubled beats a giant's rounding error. It uses a
  daily snapshot the extension keeps (`h0_market_trend_days`) and shows places moved as a pixel arrow in the
  Minecraft face (NEW for newcomers). Hand-picked uses the admins' list; Pins + automatic puts pins on top. A new
  panel shows the catalog's order, with no arrows, until it has snapshots ranked by growth.
- Review fixes (opus reviewer): Edit Discover starts only from the loaded layout (a draft built from the defaults
  could have wiped it on Publish); duplicate hero slides are dropped server-side; Trending falls back to Popular
  when the trending search fails.
- Admin › Marketplace › Home layout keeps custom sections, hero slides and Trending when it saves (it dropped every
  field it didn't know before).
- Tests: Rust `market::showcase` (custom sections, hero and trending validation) and `market::trend` (gain ranking,
  movement): 11 passed. App: DiscoverEditor tests (moves on Trending, add a section with a note + pins + publish,
  drawing a published layout with hero slides, a rule section and a hand-picked Trending). Visual checks
  `marketedit` and `marketsec`, axe clean in dark, light and charcoal.

## 2026-11-29: Marketplace replaced by the "Console + Storefront" design, phase 1 (live as `dcd11d677124`, D-046)
- Owner: "lets replace the current marketplace with this" (the fused prototype). Phase 1 is frontend only on
  today's extension API; nothing in the extension or the database changed.
- **Bar:** Discover, Browse and My library tabs, one search, and "For <server>" with the software logo and its version
  in the Minecraft face (Publish preset is in that menu now).
- **Discover:** pixel-mosaic hero, kind tiles with counts, an admin note linking to Home layout, the Recommended row,
  shelves as cards with verdict chips, and **Trending this week** in Monocraft with All / Plugins / Mods / Modpacks /
  Data packs / Resource packs chips (from the catalog's trending shelf; no weekly movement yet).
- **Browse:** kind pills; Views (Everything, Works on my server, Installed here); Server software with logos and REC
  for what fits the server; Platform; Category with **include and exclude**; every Minecraft release and snapshots on
  request; a table with verdict, runs on, Minecraft range, downloads bar, updated and sources; active filter chips.
- **Item page:** banner, big icon, title with the latest version, meta row with stars, and an install card with
  "Install <version>". **Creator page:** pixel banner.
- Tests: MarketPage (Trending ranks and kind switch; exclude a category; Browse tab), Community and Library updated;
  267 tests in market, admin and home pass. Checked in Chromium with the mocked API (`tools/visual` market,
  marketbrowse, marketitem, creator), axe clean in dark and light.

## 2026-11-29: Home layout set by admins for everyone, Hide, and a recommendation engine (live as `dcd11d677124`, D-045)
- Owner: "customizable only to Admins, add a feature to disable a container", plus "a system of recommendations,
  so the Spotlight would be accurate, and also for the marketplace itself". The owner's answers: admins set one
  layout for everyone; "disable" hides a Home section; the engine runs server-side in the extension.
- **Customize is admins only** (`features/home/layout.tsx`): edits are a draft until **Save**, which stores the
  layout in the extension (`PUT /api/admin/h0rizon/home/layout`); everyone reads it
  (`GET /api/client/h0rizon/home/layout`) and falls back to the default. Each section has a **Hide** switch; hidden
  sections keep their place and are not drawn for anyone. Cancel drops the draft; Reset layout goes back to the
  default (saved as `null`). The per-browser `h0:home-layout` key is no longer read.
- **Recommendation engine** (extension `src/market/recommend.rs`, route `.../market/recommendations`): scores
  Modrinth add-ons per install target from its software and version (loader and release must fit), what it already
  has (manifest, unknown files, indexed titles; e.g. Prism or LogBlock count as a block logger), 24-hour memory,
  crashes and OOM kills in 7 days, peak players in 7 days, and co-installs on this panel's other servers (counts
  of distinct other servers only, from 2 up; this server's own instances never count). The top 12 are checked
  against their real versions for the target's loader and version together, so every suggestion installs. Results
  are cached 5 minutes, keyed by the target's manifest, so an install changes them at once. Home's Suggestion card shows its headline and reasons; Home's Marketplace shelf starts with a
  "For <server>" chip; the Marketplace page has a "Recommended for <server>" row above its shelves.
- Tests: Rust `market::recommend` (6) and `routes::home` (1); Home (admin save with Hide, non-admin view),
  layout logic. Visual mocks for the new routes. Reviewed by the opus reviewer; its findings (instances counted as
  servers, loader and version checked apart, stale results after an install, Customize before the layout loaded)
  were fixed.

## 2026-11-29: Home: Marketplace Shelf, a Spotlight suggestion and Customize (deployed as `e674912f63d4`)
- Owner picked two of four prototype directions (`tools/prototypes/home-marketplace.html`): "Shelf" and
  "Spotlight", "with the option to reorder the entire page".
- **Marketplace (Shelf)** (`features/home/market.tsx`): a scrolling row of add-ons for the marketplace's chosen
  server (the same "Install into" choice as the Marketplace page), with chips for the marketplace's home sections,
  Modpacks and Presets. Install opens InstallDialog in place; items the server can't load are left out.
- **Suggestion (Spotlight)**: one suggestion at a time with a reason taken from the server's real state: spark when
  its live memory is at 80 % or more; CoreProtect (Ledger on mod servers) when no block logger is installed; Chunky
  when no pre-generator is installed; Geyser (plugin servers) when Geyser isn't installed. The pick is found by
  slug in the Modrinth search for that server's loaders and version; if it isn't found the button opens a search
  in the Marketplace instead. Hidden when nothing applies or the server can't load add-ons.
- **Customize** (`features/home/layout.tsx`): every Home section can be dragged, or moved with its arrows, and put
  Wide, in the Main column or in the Side column. Saved per browser under `h0:home-layout`; Reset layout goes back
  to the default. An empty section shows a note in edit mode so it can still be moved.
- Tests: layout logic and Spotlight rules (`layout.test.ts`), Customize on Home. Visual check `home-edit` added.

## 2026-11-29: Home made the same as the "Coded" prototype (deployed as `e674912f63d4`)
- Owner: "make the Home page the exact same as in the prototype", naming When players are online and the
  marketplace section. The prototype (deleted earlier) was rebuilt from this session's history and compared side by
  side at 1440 px.
- Every section now uses the prototype's markup and sizes (`web/src/features/home/home.css`, `.hx-*`; new
  `HomeCard.tsx`): greeting with Marketplace and New server, no meta line; stat cards with the prototype's spacing
  and backup blocks; a plain memory notice; segmented tabs and a Cards/List toggle; server cards with a status ring,
  three meters, console/copy icons and a small Stop/Start; the usage chart's toggle and legend chips; Updates with
  muted versions; side cards with a description line; Uptime as 30 bars; the heat map as short cells; Coming up
  with "Today"/"Tomorrow"; activity in words ("steve started the server"); waiting updates in Needs attention.
- **Removed from Home: Picked for your servers** (not in the prototype) and its test.
- Tests: 22 Home tests (a stopped card shows Disk, not Players; a starting one reads its slots).

## 2026-11-29: Home fixes after "Coded" (deployed as `90124ef40980`)
- Owner: "a lot of visual bugs", "when empty it's bugged". The Memory, Backups and Disk bars used the classes `bar`,
  `bk` and `dk`; `.dk` is the dock's own class, so with no history the Disk/Memory cards drew an 800 px black shape
  (status blocks used `ok`/`bad`/`info` too; `.bad` is a text style). They have their own names now.
- With no servers the stat cards (all zeros) and the filter tabs are hidden; the empty state says it.
- Uptime with no history at all says "No history yet" over a neutral strip, not 30 red "Offline" days.
- Empty states inside side cards are small text, not a second box.
- Closer to the prototype: filter tabs in one segmented track; a colour key before each meter's label and shorter
  values ("3.7 / 4.0 GiB"); a line above each server card's buttons; status pills in their colour; Coming up has a
  clock tile per schedule; the chart scales Memory to its own peak so it isn't buried under CPU.
- `tools/visual/app.mjs` checks two new Home states: no servers (`home-empty`) and one server with no history,
  backups, schedules or extension (`home-bare`).

## 2026-11-29: Home restyled as "Coded" (deployed as `e9d18b0b67ec`, D-044)
- Owner: Home takes the "Coded" look from the prototypes (outside the design system): cards in the server page's
  colours. The four stat cards each have a colour key, a badge, the number, two lines and a picture: a block per
  server in its state's colour, the players line (green), the memory line for today (blue) and the backup slots
  (violet; amber "15 / 16" when nearly full instead of "OK").
- Server cards: Players green, CPU orange, Memory blue, Disk violet meters, and a status ring around the icon.
  Running and Stopped tabs have their dots.
- The memory warning sits above Your servers. The usage chart ("Usage and players") draws Memory and CPU as areas
  and Players dashed, with the CPU average. The side column and the Updates and picks are cards; the "When players
  are online" heatmap is green.

## 2026-11-28: Smoother tab bar, steadier switcher, no rail toggle, search in the middle (deployed as `4e604d144cd4`)
- Owner: "the animation is not smooth". The bar's row now takes or drops its height at once, and only transforms
  move: the page (opaque for the moment) slides off the bar or over it, so the compositor runs it even while a server
  page mounts (it held the first frame for ~300 ms, which also cut the old animation short). Cleared on animationend.
- Owner: the switcher says "Running" or "Offline" without the software ("Minecraft"); until Wings sends the first
  state it shows a skeleton instead of a guess that flipped a moment later ("Not connected" if the socket fails).
- Owner: the rail's show/hide button is gone (and with it the hidden-rail mode).
- Owner: the search box is in the middle of the strip; a long breadcrumb is cut short before it.

## 2026-11-28: EULA prompt after a reload (deployed as `88736d0a8b44`)
- Owner: on a first start the EULA prompt didn't show, so the server kept stopping. Wings sends no console
  history for an offline server (`send_offline_server_logs: false`), so after a reload or reconnect the console was
  empty and the prompt, which only read the console, never appeared. It now also reads `eula.txt` in the game root
  while the server is offline and shows when the file says anything but `eula=true` (PITFALLS "Server pages").

## 2026-11-28: Servers on the rail, Home without a tab bar (deployed as `7da3a9202ae1`)
- Owner: the rail has a Servers button (under Home; also on the phone's bottom bar), so Home needs no tabs.
- Owner: Home has no tab bar. Its row folds to nothing, and a page with tabs (a server, the Marketplace) slides the
  bar open (240 ms; the tabs fade in); going back Home folds it shut (200 ms). Not on phones, not with reduced motion.
  New server is the rail's "+" (it was also at the end of Home's bar).

## 2026-11-28: Rail, Servers, Account activity, node status and a one-row Marketplace bar (deployed as `b7352612bb87`)
- Owner: the rail has no All servers button any more (and no servers fly-out); "+" creates a server again.
- Owner: Shared is part of Servers: the All / Mine / Shared control on Servers shows the access-pass cards under
  Shared (`/servers?show=shared`); `/shared` redirects there. Home's tab bar is Overview and Servers.
- Owner: Activity is a section of Account settings (History › Activity); `/activity` redirects to
  `/me#set-activity`. The rail's Activity button is gone; on phones the bottom bar's Activity became Marketplace.
- Owner: the status bar ends with the node as in the prototype: a dot, its name and the round trip in ms, timed on
  `GET /api/client/servers/nodes/{node}/resources` every 30 s (browser → panel → node); "not answering" when it fails.
  Home with several nodes shows "N nodes" and the slowest.
- Owner: the Marketplace bar is one row: title, category pills, search, My library.
- A thin custom scrollbar on the page and on the category pills.

## 2026-11-28: Variant 9 built closer to the prototype (deployed as `h0rizon/panel:2cbcccf86880`)
- Owner: "Variant 9 wasn't implemented as it shows in the HTML file". Compared side by side with
  `tools/prototypes/consumer-shell-alt.html` (variant 9, 1440×900, dark) and brought the shell in line:
  - Title strip: a rail show/hide button before the logo (kept per browser, `h0.rail`); the prototype's search text.
  - Rail: an All servers button with a count of servers that need you, opening a servers fly-out (summary, a bar per
    server, filter, yours and shared with state, software and memory); "+" and the quota open it too; tiles have
    status rings (running, memory past 85 %, installing, broken); shared tiles show the owner's initial.
  - Tab bar: runs to the window edge; the switcher shows the live state and software; Restart/Stop (Start when off,
    Kill while stopping, all four while the state is unknown) at its end on server pages, New server on Home; one
    32px height for tabs, pill, hover and power, and an underline under the current tab (the strip was 26px from an
    unrelated DS rule, so the pill and hover sat off the tabs).
  - Server Overview has no page header any more (owner: remove it; name, state, address and power are in the shell).
    Home's New server moved to the tab bar.
  - Status bar: "N of M online" and memory warnings on Home; "Last backup" on server pages.
- Owner: the fly-out has no self-serve card or New server button.
- Not in the prototype's way yet: per-server player counts in the fly-out, the node's latency in the status bar, the
  exact Minecraft version in the switcher (it shows the egg's name).

## 2026-11-28: Rail hover pill and Create server address list (deployed as `h0rizon/panel:9d084bc3d9f6`)
- Owner screenshot: hovering a rail tile drew its hover pill far below the rail. Something in the rail's cascade made
  the pill `position: relative`, so it fell into the flow after the last tile; it is pinned absolute again.
- Owner: the Address picker in Create server took too much space. Radix's default item-aligned select ignores the
  `max-h-72` and filled the window with the pool's thousands of ports; it is a popper dropdown under the field now,
  288px tall.

## 2026-11-28: Variant 9 rail and tab bar fixes (deployed as `h0rizon/panel:a674eaf5f692`)
- Owner: "I can scroll the rail, and the nav bar buttons look like the overlay is getting caught up".
  The rail no longer scrolls (a scrolling rail also clipped every tile's tooltip to its arrow): it measures its column
  and shows as many server tiles as fit, the open server always among them, with "+N" links to Servers and Shared.
- The tab bar's sliding marker sat 2px below its tab (the DS `top: 2px` on top of the measured offset); the hover
  highlight now follows a tab that moves or resizes under the pointer (`useHoverGlide` in `packages/ds/src/motion.ts`);
  the server switcher no longer shrinks a short name to "surviva…".

## 2026-11-28: Port pools and the OCI firewall (deployed as `h0rizon/panel:d7c5e3f552f0`, extension 1.7)
- Owner brief (a ChatGPT prompt, "Implement OCI Automatic Port Management"), checked against the fork first:
  [docs/design/port-allocator-oci.md](design/port-allocator-oci.md). Owner decisions: TCP + UDP per pool, the full
  design, a first pool of 20000–30000, existing allocations left alone (D-043).
- **Admin › Infrastructure › Networking** (`web/src/features/admin/Networking.tsx`): Overview (status, the cloud
  firewall settings with a read-only **Test**), Pools, Exceptions, Firewall rules and Activity; Sync now.
- **Extension 1.7** (`src/networking/`, `src/routes/networking.rs`, migration `20261128000000_h0_networking`):
  pools fill core's `node_allocations` (`NodeAllocation::create_many`); one OCI network security group gets a TCP
  and a UDP ingress rule per pool and per exception, tagged `h0rizon:<uuid>`; a sync every 10 minutes (task
  `h0_networking`) and after each change adds missing rules, removes only owned unwanted ones and never touches
  others. OCI request signing and Instance Principals are written by hand (Oracle has no Rust SDK), from the OCI
  Go SDK. Ports below 1024 and the panel's own ports are refused; the panel keeps to 100 NSG rules.
- **Create server** preselects a random free pool port (`GET …/networking/nodes/{node}/pick`); **self-serve** draws
  from the node's pools (no pool: its own range as before). Nodes › Allocations says when it shows only 2000 rows.
- Tests: 41 Rust unit tests (signer, token helpers, reconcile plan, deny-list, settings, and the NSG client and
  sync against a local OCI stand-in: 401, 429, 5xx, timeouts, the 120-rule limit, external rules untouched);
  Vitest: the page, its checks and the wizard's pool pick. **Never run against real OCI**: the firewall is off until
  the owner's console steps and Test.
- Deployed together with the Inset admin shell (D-041) and the Variant 9 consumer shell (D-042), merged into one
  image: separate deploys from separate branches had been replacing each other (216dac845835 dropped Inset,
  68302aedc8b7 dropped Variant 9). Branches should be merged into main before deploying.
- Owner steps: [runbooks/oci-networking.md](runbooks/oci-networking.md).

## 2026-11-27: Admin sidebar and header redesigned, "Inset" (deployed as `h0rizon/panel:1f8eaaae7be8`)
- Owner: "redesign the sidebar + navbar … disregard the design system, regard the Servers page and the Create server
  dialog". Three directions were prototyped (Inset, Rail, Tabs); the owner kept **Inset** (D-041).
- The admin sidebar sits on the window; the page sits in a raised, rounded card. The sidebar has an area switcher
  (Admin / Panel / Marketplace), a node health card, the same sections (they now fold open with a 220ms height
  animation) and the account row. The card's header: sidebar toggle (**Ctrl B** leaves icons only, remembered in
  this browser; a section then opens its first page), where you are (a detail page links back to its list), search
  (Ctrl K), alerts with the unread count on the bell, help. On phones the toggle opens the same tree as a sheet from
  the left and the header slides away while scrolling down.
- The title strip with File / Edit / View / Profiles / Help is no longer shown in the admin area; the pages'
  breadcrumb rows are hidden there (the header says where you are). Colours follow Dark, Charcoal and Light.
- Files: `features/admin/AdminShell.tsx`, `AdminSidebar.tsx`, new `adminShell.css`; `AppShell.tsx` passes search,
  help and the bell instead of a toolbar. Tests: a shell case in `Admin.test.tsx` (fold, Ctrl B, a section in icon
  mode opens its first page); `tools/visual/app.mjs` adds `adminmini` and `adminsheet`, admin checks axe clean.

## 2026-11-28: "Variant 9" consumer shell (live since `h0rizon/panel:d7c5e3f552f0`)
- Owner picked Variant 9 from `tools/prototypes/consumer-shell-alt.html` (D-042): breadcrumb strip, rail without the
  Admin button, server switcher, the Marketplace bar fused into the tab bar (version B), and a status bar with the
  profile picture in a notch and live server stats (shared from the server page's socket, `shell/liveServer.ts`).
- Animated (sliding markers, press feedback, chevrons, copy→check, meters, status cross-fade; reduced motion keeps fades).
- Worst-case test (long, Hebrew, Greek and emoji names, 16 + 6 servers, 1,284 players, empty, one server; 1440, 1000,
  phone) found 8 breaks, all fixed: switcher wrapping, unnamed icon-only tabs under 1100px, "?" initials for non-Latin
  names, hard-cut status items and pills, My library wrapping on phones, unformatted player counts, hidden rail overflow.
- Tests: three title-strip tests replaced by Variant 9 tests; Marketplace tests follow the new bar.

## 2026-11-27: Modpack zip upload as a popover, and drop a zip on the dialog (deployed as `h0rizon/panel:732b6206609e`)
- Owner: "put this as a Popover … the button as in the photo, make animation, also do drop in files on the dialog".
  **Upload zip** now sits at the right of the Software / Modpack / Preset switch (icon-only on phones) and opens a
  popover built like the All servers Update popover (header and muted note, dot rows, Browse Technic / Choose zip,
  then a done state with a popping check, Undo and Take me there). It grows from the button (`.h0-popover`, 180ms in,
  120ms out, fade only with reduced motion); the button presses to 96%. Choosing a zip from any tab switches to
  Modpack. The Technic note and the empty upload card under the list are gone; the chosen zip's card stays there.
- **Drop a zip anywhere on the dialog** on the software step: a dashed overlay fades in (`.h0-drop`, 150ms), the
  drop reads the zip the same way (`create/packFile.ts`), an unusable file says why in a toast.
  While the wizard is open a file dropped anywhere else never makes the browser open it, and a cancelled drag or
  leaving the step always takes the overlay down.
- The popover uses the radix popover the wizard's shadcn `ui-shad/popover.tsx` wraps (already added; the CLI wasn't
  run again).
- Tests: a popover case in `Ruler.test.tsx`; the browser check (`tools/visual/create.mjs`) opens the popover,
  chooses a zip, and drags and drops one on the dialog (read as Fabric 1.20.4), axe clean.

## 2026-11-27: Upload a modpack zip in Create server (deployed as `h0rizon/panel:670d86dfe220`)
- **Technic, and any pack the panel can't fetch** (owner: "implement 1 and 2", after Technic's API was found to
  answer this server only with a Cloudflare challenge, 403 [Verified 2026-11-27: `api.technicpack.net` launcher
  version and modpack routes, with the extension's and a browser's user agent]):
  1. The modpack step has an **Upload a modpack zip** card. The browser reads only the zip's central directory
     (`packages/core/src/packZip.ts`) and preselects the loader and Minecraft version from the file names (Forge and
     NeoForge libraries or jar names, Fabric/Quilt launchers with intermediary); the owner can change both. CurseForge
     and Modrinth exports are refused, a Technic client pack gets a client-only-mods warning. After Create the zip is
     uploaded into the first instance and unpacked by Wings before the loader is downloaded over it (the existing
     Instances › Import code, `importZip`; `runFirstInstall` gained `prepare`). Core file routes only, no extension
     change. No checksum: the owner picked the file.
  2. The Technic note says many Technic packs are on Modrinth or CurseForge too (the list above searches both).
- Tests: `packZip.test.ts` (8), 4 upload cases in `Ruler.test.tsx`, `firstSetup.test.ts` (2).

## 2026-11-27: Most ATLauncher packs install; modpack loose ends (deployed as `h0rizon/panel:00a6629d8236`)
- **ATLauncher `extract` archives** (owner: "fix everything"): the panel now does ATLauncher's `extract` step the
  launcher's way: each archive is downloaded and checked by md5, inspected like any pack archive, unpacked in staging
  and moved into the server root, `mods` or `coremods`; the pack's Configs.zip goes last and wins a file both write
  [Verified: ATLauncher `Mod.java` 801-823, `InstanceInstaller.java` 2360-2385]. Of the 132 public server packs,
  120 now pass the install rules (72 before) [Verified 2026-11-27: every pack's newest Configs.json scanned; all 134
  extract archives downloaded, md5-checked and run through the archive inspector: 132 accepted, 2 refused as
  zip-bomb-like world data]. Still blocked, with the reason shown: a file without a checksum (6 packs), a download
  from github.com or Overwolf (3), an `extract` of a sub-folder or `decomp` (3), a browser-only download (1).
- ATLauncher may also download from CurseForge's `media.forgecdn.net` and `mediafilez.forgecdn.net`.
- Mods an archive places in `mods/` or `coremods/` are recorded with the pack, so updating the pack removes the ones
  the new version dropped; a file that moves from a download into an archive between versions is no longer removed
  right after it is placed. A pack whose archives unpack to more than 4 GiB together, download more than 1 GiB
  together, or hold a file named `pack.zip` is blocked with the reason (review findings).
- **CurseForge key check** (owner: CurseForge last): saving a key, and opening Admin › Marketplace › Sources, now ask
  CurseForge whether it takes the key; a refused key shows "Refused by CurseForge" and saving one says so, instead of
  the error only showing up in the modpack list. The live key is refused (403, an empty CloudFront answer, the same
  as no key at all), so a new key from console.curseforge.com is needed.
- **CurseForge packs:** when CurseForge's mod lookup fails, a jar still goes to `mods/` but any other file blocks the
  pack by name instead of landing in `mods/` (it might be a resource pack).
- Archives without a stated size are downloaded up to 1 GiB and checked by hash; the web checksum helper knows md5.
- Not changed, already safe [Verified: calagopus-wings `server/filesystem/pull/mod.rs` 40-55]: Wings refuses pulls and
  redirects to internal addresses, and a pull is bounded by the server's disk.
- FTB: the 25 most installed packs pass the install rules [Verified 2026-11-27 against the live API].

## 2026-11-26: Modpacks from CurseForge, FTB and ATLauncher; View in marketplace; the Modrinth pick bug (deployed as `h0rizon/panel:a82389f88118`)
- **Bug** (owner: picking a modpack said "Modrinth could not be reached right now"): Modrinth was fine. The panel's
  cache stores values as MessagePack arrays, and the file-hash type left out the hash Modrinth doesn't send, so every
  cached Modrinth version list failed to read back (log: "invalid length 2, expected struct Hashes with 3
  elements"). Every hash field is now kept and the cache keys are bumped (PITFALLS "MessagePack cache").
- **Modpack sources** (owner): step 5's Modpack searches Modrinth, CurseForge, FTB and ATLauncher at once and shows
  them in one list, each card labelled with its source (owner: no source switch, all modpacks in one place); a
  source that fails is named under the list while the others still show. The install
  engine turns every source into one pack shape: Modrinth `.mrpack`, CurseForge `manifest.json` (client-only and
  optional mods skipped; a mod whose author forbids third-party downloads blocks the pack by name), FTB's file list
  (client-only files skipped) and ATLauncher's Configs.json plus Configs.zip (server mods only; mods that need a
  browser, an `extract` step or an unlisted host block the pack with the reason). Every file comes from that
  source's allowed hosts and is checked by hash (sha512, else sha1, else md5 for ATLauncher). Forge and NeoForge
  packs now install too, when the instance already runs that loader (the wizard installs the loader first).
  Technic is a link to technicpack.net under the list: its API answers this server with a Cloudflare challenge.
- **View in marketplace** (owner): on every modpack card and on the picked pack; opens `/market/{source}/{id}` in a
  new tab. The marketplace item page shows FTB and ATLauncher packs.
- CurseForge needs a working key: the saved key is refused (403), so CurseForge shows its error until a new key is
  saved (STATUS item 17). Many ATLauncher Forge packs stay blocked (an `extract` step; fixed 2026-11-27); FTB's terms for third-party
  installers were not found (Prism Launcher dropped FTB after legal contact).

## 2026-11-26: Software step: modpack cards, keyboard everywhere, proxy motion, no scrollbar flash (deployed 2026-11-26 as `731d6fa40de3`)
- **Snapshots** (owner: "for a split second there is the scroll"): switching jumps straight to the newest snapshot
  (the timeline never empties), and the wizard body hides its scrollbar while its height eases (back after 340 ms
  at most, also under reduced motion).
- **Modpacks as cards** (owner): a 3/2/1-column grid of cards (icon, title in two lines, author and downloads, two
  lines of description), never wider than the dialog. The Create wizard's scroll areas get a slim rounded scrollbar
  on no track, and the lists fade at their top and bottom edges.
- **Keyboard** (owner): on the timeline, type a version to jump to it ("1.20" → the newest 1.20.x, Backspace,
  Esc; a bubble shows what's typed) besides the arrows, Home/End, PageUp/PageDown. Arrow keys move through the
  Software/Modpack/Preset and forwarding switches and the jars (they pick as they move, like radios), the modpack
  cards (as a grid) and the presets. Esc closes the outside-address field.
- **Proxy motion** (owner): "+ server" and Connect pop the new pill in (its wire draws first, 160 ms, then the pill
  200 ms); a removed outside address fades out (150 ms); connect/disconnect cross-fade the pill; "Outside address"
  opens its field by unclipping it from the left (220 ms). Strong ease-out; a plain fade under reduced motion.

## 2026-11-25: The renamed H0rizon egg is recognised; the first instance is "Default" (deployed 2026-11-25 as `fb1b188c80aa`)
- **Bug** (owner: step 5 said "Minecraft installs its own game files"): the live H0rizon egg is renamed "Minecraft",
  and the panel found it by name. It is now known by its launcher (a start command running `.h0/boot.sh`) everywhere:
  the Create wizard (preselected, listed first, software step), Self-serve, the Overview checklist, Eggs, Move to
  H0rizon, a server's Instances and Preset tabs, and the proxy's server list.
- **First instance** (owner): always named "Default" in `instances/default`, whether it starts from a software, a
  modpack or a preset; renamed later on the Instances page.

## 2026-11-25: Software step "Ruler", modpacks, shadcn Empty, dialog grows between steps (deployed 2026-11-25 as `2ee0ad927086`)
- **Create server › software** (owner picked "Ruler"): Software / Modpack / Preset. A software is picked by its
  logo; the version sits under a fixed pointer in the middle while the timeline slides beneath it and fades out at
  both edges; every version is on it (drag 1:1, trackpad, tap, arrow keys, Home/End, PageUp/Down). Big Fraunces
  readout with release date and Java, build stepper ‹ ›, Snapshots switch, capabilities. A proxy draws its network
  as one line (connect, disconnect, "lands here", + server, outside address, forwarding). Sentence is removed.
- **Modpacks** (new): search Modrinth modpacks in the wizard; the pack's newest installable version picks the loader
  and Minecraft version; after Create the first instance is named after the pack and the marketplace engine
  installs the pack into it (`installModpack`), with its own progress row. `runFirstInstall` now returns the
  instance folder and takes an optional name.
- **Dialog size** (owner: "animation of its expanding"): the Create wizard's body eases its height to each step
  (300 ms, the same curve as the width), the first height without a transition, none under reduced motion. The
  software step is 880 px wide so all 12 jars sit in one row (owner); the Software/Modpack/Preset switch is only as
  wide as its labels; the build and Snapshots sit beside the readout, so the Software part needs no scrolling down
  to a 1280×720 screen (checked at 1440×960, 1366×768, 1280×720; a proxy with many servers can still scroll).
- **Like the prototype** (owner): the jars use the prototype's spacing (labels flush, 4 px apart, spread over the
  row) and the readout is its 44 px Fraunces line with the version in the accent colour. When the version changes,
  only its changed characters roll in (up for newer, down for older, 260 ms; a fade under reduced motion).
- **Empty state** (owner: "use shadcn empty, no background of its own"): All servers uses shadcn's Empty instead of
  the AdminStates card.
- **Saved for later** (owner): the Inventory direction (a future Minecraft theme for the panel) and Shelf, in
  `tools/prototypes/software-step-directions.html` (renamed), listed in plan.md §4c.

## 2026-11-25: All servers empty state, Views in the toolbar, Wizards setting removed (deployed 2026-11-25 as `2ee0ad927086`)
- **Empty page** (owner: "use AdminStates"): with no servers the page shows only the title and the design system's
  AdminStates card (box icon, "No servers yet", one line, a white Create server); the sentence, bar, toolbar and the
  header's Create server are hidden. A filter that matches nothing shows the "No results for these filters" card with
  what was asked and Clear filters. The cards sit in an `.h0-ds` island the shadcn preflight skips.
- **Views** (owner: remove "Views: none saved · Save the current filters"): the line under the sentence is gone; a
  Views button after Filter lists your views, the ones admins share, and Save or manage.
- **Spacing** (owner: "too close and not aligned"): the page starts 28 px under the top bar (it was ~10 px), the
  breadcrumb sits 12 px over the title, and header, toolbar and table share one 20 px rhythm.
- **Admin › Settings › Wizards removed** with everything only it used: the style setting, its card and the Map and
  Catalog software steps. The Create wizard always shows Sentence. The extension route stays, unused.
- **Software step redesign:** prototype `tools/prototypes/software-step.html` with three directions (Shelf,
  Inventory, Ruler); nothing built yet.
- Checks: typecheck 0, lint 0, tests core 358 / ds 18 / web 417 passed, build OK; independent verifier PASS.
  Screenshots (`servers.mjs`): empty, empty-wide (2000 px), empty-phone, empty-filtered, views menu and dialog: no
  overflow, no errors.

## 2026-11-25: Polish: Update popover, drawer graphs, Create wizard (deployed 2026-11-25 as `2ee0ad927086`)
- **Update** (owner: "instead of a dialog make it a popover", with a reference picture): the badge opens a popover
  under it, in the table and the sheet: "New build · Paper 1.21.4", a track from the installed build through each
  newer stable build to the newest, rows for Running now, Newest and what happens to the server, then Not now /
  Update. While it installs the button spins and the step shows in place; afterwards a check, "<server> is on build
  N" and Done / Open console. It grows from the badge (180 ms in, 120 ms out; a fade with reduced motion).
- **Sheet graphs** (owner: "get rid of the black thing"): the Spark line had no `fill: none` outside the DS `.st2`
  tile, so its own path filled black under the curve; fixed for every `.sp` in the shadcn pages. A CPU burst over the
  server's limit no longer runs off the top of the graph. "live" is a slowly breathing green dot (still with reduced
  motion). While a power action runs the sentence says "Stopping on node1…" instead of "Running for 0m"; the
  location badge is gone (Details has it); a Players tile with nobody in 24 h says so instead of a flat line.
- **Create wizard:** step titles are larger (Fraunces 22 px); on desktop the dialog's top edge stays put between steps
  (only the bottom moves); the review card leads with the new server's initials tile and its name in Fraunces.
- Checked: typecheck 0, lint 0 errors, web tests 419 passed (core 358, ds 18), build OK; servers.mjs and
  create.mjs screenshots: no overflow, no errors, axe clean.

## 2026-11-25: All servers: players and uptime history, bulk Update, server alerts (extension 1.6; deployed 2026-11-25 as `20f63c5f3cd5`)
- **Players · 24 h** (owner pick 2): the Players tile draws the last 24 hours (one point an hour, extension v0.3
  player history) with the day's peak.
- **Uptime · last 7 days** (pick 17): the share of time running and a strip of 6-hour slots (green running, amber
  part, red stopped), from core `resources/history` `states`; shown for stopped servers too.
- **Bulk Update** (pick 14): with servers selected, the action bar shows "Update N servers" when any of them has a
  newer build (multi-instance servers; MCJars, the same check as the row badge). It asks, listing each server and
  build, then updates them two at a time in the progress tray, starting running ones again.
- **Alerts** (pick 16): a bell in the sheet's top bar: "Tell me when <server> crashes / uses more memory than 80, 90
  or 95 % of its limit". Extension **1.6** stores it (`h0_server_watches`) and checks once a minute; alerts land in
  the bell (new kind `memory_high`, its own "Server alerts" group in the bell's settings). Before 1.6 is deployed
  the bell button isn't shown. The memory share is of the memory set on the server (unlimited servers never alert),
  and only full admins can keep alerts (role-only admins get 403, so the bell stays hidden for them); both from the
  opus review.
- Checked: typecheck 0, lint 0 errors, web tests 418 passed, extension `cargo test` 163 passed; servers.mjs no
  overflow, no errors.

## 2026-11-25: All servers: drawer rebuilt around the graphs, proxies group their servers (deployed 2026-11-25 as `20f63c5f3cd5`)
- **Focus sheet** (owner: "redesign the drawer now that there are the 2 charts"): the server name is in Fraunces;
  under the sentence, CPU and Memory tiles with taller live graphs, then Disk and Players tiles with bars (players
  left the sentence); details are a bordered list. The "✓ Online" badge is gone (the Running badge says it); a
  running server that doesn't answer pings shows "Not answering" beside it.
- **First open slides in:** the drawer was mounted only once a server was open, so the first open had no closed
  state to animate from. It now stays mounted (`tools/visual/servers.mjs` logs the popup moving 1442 → 1024 px).
- **Colours:** in the sentence "running" is green, "stopped" red and "need you" amber, and the segment bar uses the
  same three colours. The page title "Servers" is in Fraunces too (`.h0-serif` in shad.css).
- **Proxies:** a Velocity/BungeeCord/Waterfall server (by egg name or ping version) has its `velocity.toml`
  `[servers]` or `config.yml` `servers.*.address` read from its game root (core file route, every 5 minutes); each
  address is matched to a panel server by port and host (loopback or unknown host = the proxy's node). The table
  lists those servers right under their proxy with a tree line; the proxy's sheet lists them ("Behind this
  proxy"), and theirs say "Players come in through <proxy>". [Unverified on a live proxy.]
- **Sidebar:** Servers is one item (no All servers / Install failed / Suspended / Transfers sub-tabs).
- Checked: typecheck 0, lint 0 errors, web tests 413 passed; servers.mjs no overflow, no errors.

## 2026-11-25: All servers: Restart works again, Update updates, copy address, live graphs (deployed 2026-11-25 as `20f63c5f3cd5`)
- **Fix (owner: "Restart gives an error… I think it's site wide"):** every admin power action (row menu, bulk bar,
  Focus sheet: Start, Restart, Stop, Kill) sent `servers` as a plain list, and Calagopus answered *invalid payload:
  unknown variant …, expected `uuids` or `all`*. It now sends the `ServerSelector` `{type: 'uuids', uuids}`
  [Verified: live openapi `ServerSelector`; upstream `routes/api/admin/nodes/_node_/servers/power.rs:17`]. The
  `as never` that hid this from the typecheck is gone. Client-side power (server pages) was not affected.
- **Update** (table badge and sheet): asks, then installs the newest stable MCJars build into the active instance
  with `installFromMcjars` (same path and arguments as Settings › Software, including the egg's Java images, so a
  build that needs another Java switches image instead of failing) and starts the server again if it was running.
- **Address** copies on click in the table and the sheet: the copy icon crossfades to a green check for 1.4 s
  (150 ms, ease-out; opacity only under reduced motion) and screen readers hear "Copied".
- **Focus sheet:** CPU and Memory are tiles with live area graphs like the server Overview's (DS `Spark`, chart
  slots 2 and 1), filled at once from `GET /api/client/servers/{server}/resources/history` (last 10 minutes).
- **Bar:** running segments are green; the selection pill is pinned to the bottom of the screen even when the list
  is short.
- Checked: typecheck 0, lint 0 errors, web tests 407 passed, build ok; verifier PASS; reviewer findings fixed
  (Update's Java check, a double-click on the address opening the server, silent copy failure, long-press); `tools/visual/servers.mjs` (new one-server shots)
  no overflow, no errors, axe clean.

## 2026-11-25: Dialogs animate out; closing dialogs ignore input; focus returns to the opener
- **Motion** (owner: "make animations for all"): every dialog now leaves the way it came. Desktop: 150ms fade and
  scale to .96 on `cubic-bezier(0.23,1,0.32,1)` (it still enters in 250ms). Phones: the sheet slides back down in
  200ms. The scrim fades out in 150ms. The shadcn Create wizard and Saved views use the same keyframes. Reduced
  motion: opacity only. New instance, New server and Publish preset slide between steps (glue's `h0-in-r/l`).
  Checked in real Chromium by `tools/visual/motion.mjs`.
- **Safety:** a closing dialog is `inert`, so a second Enter during the exit can't confirm again (kill, empty trash,
  remove add-on, software switch). Reopening during the exit remounts it, so Cancel gets focus again. The
  typed-confirm text clears on every open. Focus goes back to the button that opened the dialog (before, it always
  landed on the page body).
- **Server icon:** a missing icon is remembered for 60s instead of re-requested on every dialog. In a dialog tile it is
  decorative (`alt=""`), because the title already names the server.
- **Tidy-up:** danger text buttons have normal text with an amber icon (the spec: amber for icons only). Removed the dead
  `.h0-mtile` CSS and the last lint warning from the shell. The Kill/Stop confirm now animates out.
- **Deployed 2026-11-25** as `h0rizon/panel:f5912ab740a5` with the 2026-11-24 entry below (owner: "complate everything
  you need and depoly"); the deploy script's checks and smoke test passed (584 API paths, the new icon route answers
  401 without a session). Roll back with `deploy/rollback-panel.sh`.

## 2026-11-24: Every dialog wears the owner's dialog shell; extension 1.5
- **Dialogs** (D-040, owner-picked in `tools/prototypes/dialogs.html`: A · Plain, Neutral, Mono, Fraunces titles,
  Glow): `RichDialog` and `ConfirmDialog` render a new shell (`packages/ds/src/styles/dialog.css`), so all ~115
  dialogs change at once with no call-site change. Flat charcoal surface `#1a1c1e` (light `#f9f9fa`) with a faint
  lift at the bottom, radius 12, Fraunces title (self-hosted, latin), no icon tile, no footer band, one white
  primary. Phones keep the bottom sheet; reduced motion only fades.
- **No red in a dialog:** `--bad` is amber inside the shell, danger buttons look like the primary (focus still on
  Cancel, typed confirm unchanged), an error note's title keeps the text colour. The shadcn Create wizard and
  Saved views get the same surface and title, with `--destructive` turned amber.
- **Server icon:** dialogs on a server's pages (and Admin › a server) show the server's Minecraft icon, or coloured
  initials (`web/src/shell/ServerIcon.tsx`, `DialogTileProvider`); Copy to servers opts out.
- **Extension 1.5:** `GET /api/client/servers/{server}/h0rizon/minecraft/icon` (cached icon or 404, never pings,
  no new permission); the per-server status route and the player-history task now fill the icon cache.
- **Visual check** (real Chromium, mocked API): `tools/visual/ds.mjs` now opens both gallery dialogs in all three
  themes at desktop and phone width (axe, Fraunces title, Esc closes); `app.mjs` takes `THEME=` to re-run its
  dark-only dialog checks in light and charcoal. One fix from it: an error note's amber title failed axe in light
  (4.48:1), so it is in the text colour (as the spec says). Axe 0 serious/critical inside the dialogs in all three
  themes.
- Deployed 2026-11-25 with the entry above (`f5912ab740a5`).

## 2026-11-24: All servers: the Focus sheet is a drawer
- Clicking a server on Admin › All servers now opens the Focus sheet as a drawer that slides over the page from the
  right (owner: "it should be like a side-over/Drawer"), over a dimmed, blurred backdrop: 26rem wide, full width on
  phones. Before, it sat beside the table and the table gave up its Owner, Address and Players columns; now the table
  keeps them all. Esc, a click on the backdrop or a swipe to the right closes it; ↑/↓ and Enter work as before.
- The drawer is shadcn.io's registry component on Base UI's Drawer (`@base-ui/react` 1.9.0, already a dependency),
  placed as `web/src/features/admin/ui-shad/drawer.tsx` without the registry's own button. Reduced motion skips the
  slide. A confirm dialog opened from the sheet's ⋯ menu sits on top of it; Esc or a click there closes only that
  dialog (checked in a real browser, `tools/visual/servers.mjs` demo-sheet-dialog). The touch swipe left/right for the
  next/previous server is gone (a swipe right now closes the drawer; ↑/↓ and the arrow buttons remain).
  Not deployed yet at the time of this entry.

## 2026-11-24: All servers: design-system font, no Share, software logos in a Minecraft font
- The All servers page (and everything else under `.h0-shad`) now uses the design system's Open Sans instead of
  the system UI font (owner: "the font isn't right").
- **Share is gone** from the header (owner). Saving the current filters as a view moved into the Saved views
  dialog, reached from the views line under the sentence ("Save or manage", or "Save the current filters" when
  there are none yet). Copy link went with it: the address bar already holds the filters.
- Every software badge has a logo: the app's bundled `/logos` (no request to MCJars), vanilla's for a bare
  version ("1.21.4") or the plain Minecraft type. Software names are in Monocraft (OFL-1.1, Minecraft-style),
  a 6.8 KB Latin subset served from the panel itself (CSP `font-src 'self'`).
- The break-ui fixture (`tools/visual/servers.mjs`) gained realistic version strings, a no-views state and the
  Saved views dialog. Its three finds are fixed: § colour codes a plugin writes into the version
  ("§c§lMAINTENANCE") are dropped from the label; a software name the badge cuts off shows in full on hover; the
  views line never ends a line on a lone "·" at 320 px. **Deployed 2026-11-24** as `h0rizon/panel:544c145a69ab`
  (owner OK "Yes, deploy"); smoke test passed, the panel and the 6.8 KB font answer 200.

## 2026-11-24: All servers: the action bar shows only with a selection
- The pill bar on Admin › All servers appears only while servers are selected (owner). It rises from the bottom edge
  (280 ms) and sinks back when the selection clears (200 ms), with CSS transitions so quick select/clear turns it
  around mid-way; reduced motion fades it only. The count rolls; its buttons give press feedback.
- **Create server** (a primary button) and **Share** (save view, copy link) moved to the page header; Share is
  icon-only under 400 px. Search stays on `/` and the toolbar; Needs you stays a phrase in the sentence.
- Deployed with the entry above (`544c145a69ab`).

## 2026-11-23: Admin › All servers is the "Focus" page; extension 1.4
- **Admin › All servers** (D-039, owner-picked from mockups, on shadcn + ReUI under `.h0-shad`): sentence header
  whose phrases filter, segmented bar, restyled table (server logos, jar icons, new badges, Players column, owner
  hover card, right-click menu, instant power feedback, Update and Instances badges), the Focus sheet beside the
  table (sparklines, the one fix, power), a pill action bar with page and bulk modes, saved views, and filters in
  the URL. Phones keep Server and Status in the table; the sheet opens full screen. Code: `ServerList.tsx`,
  `features/admin/servers/`; shadcn parts moved from `create/ui/` to `features/admin/ui-shad/`. Old Triage CSS gone.
- **Extension 1.4:** `GET /api/admin/h0rizon/servers/status` (players, version, icon known; cached pings, nodes
  asked in parallel with a 2 s timeout, a 4 s batch deadline), `GET …/servers/{server}/icon` (last favicon, PNG,
  ≤ 64 KiB), `GET|POST /api/admin/h0rizon/views` and `PATCH|DELETE …/views/{view}` (saved views, 50 per admin,
  shared ones visible to all admins; migration `20261123000000_h0_server_views`).
- Light theme of the shadcn pages: success, warning, brand and destructive are darker so tinted badges pass axe.
- **Deployed 2026-11-24** as `h0rizon/panel:cb7ec9e990d1` (was `e61ab64aac83`; rollback `deploy/rollback-panel.sh`):
  smoke test passed, 583 API paths (4 new), 39 `h0_*` tables. Final review fixes: the table turns to the page of
  the server the sheet shows; status pings share one panel-wide limit and skip a server already being pinged.
  The temporary `ofekassiag.com` mockup block was removed from Caddy.

## 2026-11-22: Create server is the "Focus" wizard (shadcn + ReUI), with real proxy wiring
- **Deployed 2026-11-23** as `h0rizon/panel:e61ab64aac83` (was `0b42cebebd06`), owner-approved; migration
  `20261122000000_h0_wizard_style` applied, `/api/admin/h0rizon/settings/wizard` live (579 API paths).
- **Admin › Create server** (D-038, owner-picked from prototypes, deliberately outside the design system): one
  question per screen (name, game, owner, node and address, software, size, review) with a segmented progress bar;
  picking moves on, Enter continues. Code: `web/src/features/admin/create/` (`CreateWizard.tsx`; shadcn/ReUI parts in
  `create/ui/`, styles scoped under `.h0-shad` in `create/shad.css`, so no other page changes). The old
  `CreateServer.tsx` is gone; its node row moved to `NodeRow.tsx` for Transfer.
- **Software step in three styles**, Sentence, Map and Catalog, on live MCJars versions/builds and marketplace
  presets. Which one shows is panel-wide: Admin › Settings › **Wizards** (extension: `h0_settings.create_wizard_style`,
  `GET|PUT /api/admin/h0rizon/settings/wizard`, migration `20261122000000_h0_wizard_style`). Until deployed: Sentence.
- **Proxy wired for real** (`create/proxyWiring.ts`, `proxyConfig.ts`): after the first instance installs, a forwarding
  secret, `velocity.toml` / BungeeCord `config.yml` with the picked servers (lobby first), forwarding on in each
  server (`config/paper-global.yml` or `spigot.yml`, `online-mode=false`), running servers restarted one at a time,
  a row per server. Software that can't read forwarding is skipped and reported; Halevi is never touched. No
  firewall step. [Unverified on a live proxy.]
  Safeguards (review): each restart waits for the server to go down before waiting for it to come back; a config
  file that exists but can't be read is left alone (only a real 404 is written from scratch); Paper before 1.19
  (forwarding in `paper.yml`) is skipped and reported; changing the owner clears the picked servers.
- **Motion**: the Sentence kind switch has a sliding pill, a pick's check mark pops in before the wizard moves on,
  progress segments and install steps fade to their new colour, wiring rows ease in, the Map version line grows by
  transform. The Catalog detail pane switches instantly (arrow-key list). All of it falls back to a fade under
  reduced motion.
- Prototype surface deleted (`web/prototype-dialogs.html`, `web/src/prototypes/`, `tools/visual/proto-stages.mjs`,
  `web/components.json`); unused `next-themes` and `sonner` removed. New deps: radix-ui, @base-ui/react (ReUI stepper),
  cmdk, lucide-react, class-variance-authority, clsx, tailwind-merge, tw-animate-css.
- Checks: typecheck clean; biome errors 0 (vendored `create/ui/` has relaxed rules in `biome.json`); tests: 12
  proxy-config + 2 wiring (msw file tree) + the rewritten Create-server test; `cargo check` of the extension exit 0.
  Browser: `tools/visual/create.mjs` walks all three styles incl. a proxy (desktop, phone, light): axe 0 serious,
  no console errors, no overflow.

## 2026-11-22: Admin › All servers redesigned ("Triage"); admin sidebar fills the window
- Deployed 2026-11-22 as `h0rizon/panel:0b42cebebd06` (was `ab5145dc7bed`; backup 20261122-002652; smoke test
  passed). It also ships the row-menu fix below (ab9608f).
- **All servers** (`/manage/servers`, owner-led redesign, D-037): a **health bar** (running / stopped / needs you,
  as one stacked bar) whose legend filters the list; a **Needs you** card listing every server in a condition
  (install or restore failed, suspended, transferring, installing) with the one fix each needs (Unsuspend, See the
  log, Open); **Group by** (status, node, location, egg, owner; folding group rows with a select-the-group checkbox)
  and **Sort** (name, memory use, status) in the toolbar. Kept: `?state=` filters and chips (the sidebar's Install
  failed / Suspended / Transfers links), + Filter (status, node, egg), Import (disabled), the pager, the bulk bar
  with Move to H0rizon. Code: `features/admin/ServerList.tsx` (page), `serverFleet.tsx` (data and actions).
- Motion (CSS only): the bar's segments slide to new shares on refresh, the Needs you card eases in, groups fold,
  legend and group headers answer a press; filtering, search, sort and paging stay instant. Reduced motion keeps
  only fades.
- Worst-case data pass (`tools/visual/servers.mjs`: demo, worst, empty, one, 1,000 servers, API error; 1440, 1024,
  720, 390 and 320 px, light, RTL): long names no longer run into the Owner column (they truncate, full name in the
  title); Address steps aside below 1280 px so the header doesn't collide; tile initials work in any script
  (王秀英… → 王秀, not "?"); an empty panel says "No servers yet" rather than "No results for these filters"; an API
  failure shows "—" instead of a false 0; "1 groups" → "1 group"; Needs you reasons wrap to two lines on phones.
- **Admin sidebar** (every admin page, desktop): it now runs from the toolbar to the bottom of the window with the
  account pinned at the bottom. Before, it was only as tall as its contents: a gap under it on tall windows, and
  on short ones (720 px) the account button was cut off and unreachable. Its nav scrolls on its own when short.
- Tests: three new admin tests (legend filter + Needs you, group by node + fold + select group, empty panel); the
  existing list tests pass unchanged.
- Lint: the previous entry's regression test defined its component inside the test (`noComponentHookFactories`,
  the one lint error, which also stopped `deploy-panel.sh`); it now sits at module scope, same assertions.

## 2026-11-21: Row menus' Delete (and other items) work again
- Deployed 2026-11-22 with the All servers redesign (`h0rizon/panel:0b42cebebd06`). In lists whose rows open on click (Manage → Eggs and others), choosing a ⋯ menu item such as
  **Delete…** also "clicked" the row: React bubbles events from a portal up the component tree, so the row opened the
  egg page and the dialog the item had just opened was unmounted. The design system's Menu, ContextMenu, Select,
  Popover and dialogs (`packages/ds/src/components/overlays.tsx`) now stop clicks from leaving them. Regression test
  in `packages/ds/src/components.test.tsx` (fails without the fix).

## 2026-11-21: HTTP/3 off in Caddy (fast browser downloads)
- Owner OK. Browser downloads from the Files tab ran at ~2 Mbit/s while `curl` from the same PC got 95.6 MB/s: the
  browser used HTTP/3 (Caddy advertised `alt-svc: h3`, UDP 443 open), and Caddy's QUIC is slow for big transfers.
  `/etc/caddy/Caddyfile` has a global `servers { protocols h1 h2 }` block now (backup
  `Caddyfile.bak-20261121-224046`, copy in `deploy/caddy/Caddyfile.current`); validated, reloaded. Checked: no UDP 443
  listener, no `alt-svc`, panel. `HTTP/2 200`, `/api/settings` 200, old. 301. A browser that cached h3 falls back
  to TCP on its own (restart it if not).

## 2026-11-21: Folder downloads as uncompressed tar
- Owner OK. Files tab, Worlds and multi-file downloads now ask Wings for `archive_format=tar` instead of `zip`
  (`web/src/features/files/queries.ts`). Wings deflates each zip entry as it streams, which held a 3.57 GB
  whole-server download to 71.6 MB/s on this host (Wings 154% CPU, Caddy 100%); tar is a straight copy. No speed cap
  existed anywhere on the path (Wings `download_limit`/`upload_limit` 0, no Caddy or tc shaping). Single-file
  downloads were never archived and are unchanged. Archives are now `.tar` (bigger than the zip; Windows 10+ and
  macOS open them). Measured after the deploy, same server, same host: 4.43 GB tar in 26.9 s = 164.8 MB/s (2.3×),
  Wings 33% CPU; Caddy's TLS (~108%, one core) is now the ceiling.

## 2026-11-21: Marketplace genre filter (extension v1.3.0)
- Owner OK. Browse has the design system's CATEGORY column: genres per category (plugins: Admin tools, Economy,
  Chat, World tools, Minigames, Protection, Gameplay, Role-playing, Developer tools, Utility, Optimization; mods,
  data packs, modpacks and resource packs: Modrinth's own genres). Any ticked genre matches. Modrinth and Hangar
  filter server-side; a source that can't filter by any ticked genre isn't asked, and SpigotMC is left out while one
  is ticked. No counts per row (DESIGN_GAPS). Extension `genres` on `categories` and `genres=` on search
  (extension/README "What v1.3 adds"); version 1.3.0, no migration.

## 2026-11-21: Wings reports to panel.
- Owner OK. `/etc/calagopus-wings/config.yml` `remote` is now `https://panel.ofekassiag.com` (backup
  `config.yml.bak-20261121-151547`); Wings restarted, fetched 1 server from panel. and reattached Halevi (still running,
  no errors in its log). Caddy's old. block is a plain 301 now; its `/api/remote/*` proxy is gone (backup
  `Caddyfile.bak-20261121-151639`). Checked: old. `/api/remote/servers` → 301 to panel., panel. `/api/remote/servers`
  401, `/api/settings` 200, the CSRF guard 403. Left for the owner: delete the old. DNS record.

## 2026-11-21: Extension version reported correctly
- The admin sidebar showed "H0rizon 1.1.0" while 1.2.0 ran: the compiled-in registration
  (`upstream/backend-extensions/internal-list/src/lib.rs`) had the version and description as literals from v1.1.
  The crate now exports `VERSION` and `DESCRIPTION` from Cargo.toml (`env!("CARGO_PKG_*")`) and the registration
  reads them, so a version bump in Cargo.toml is all it takes. Listed in `docs/FORK_PATCHES.md`.
  Side effect: Admin › System › Updates › History gains a 1.2.0 entry dated at this deploy (start-up records the
  reported version, `upstream/shared/src/updates.rs:297-304`); 1.2.0 actually went live earlier the same day (C5).

## 2026-11-21: Extensions page fits the fork image
- Admin › System › Extensions reads `container_type` from `GET /api/admin/system/overview` and offers add, turn
  on/off, remove, build and restart only in the official heavy image (`official_heavy`, `official_heavy_aio`). Its
  `extensions/manage/*` routes answer 501 elsewhere [Verified: upstream/shared/src/lib.rs:187-203], and the fork
  image is `official` (`deploy/image/Dockerfile:54`). There the page lists the extensions and says changes go through
  a deploy; it makes no `manage/*` request. New test; the owner build test mocks a heavy image.
- `docs/CLASSIC_PARITY.md`: rows 10–13 (Extensions, System, Database agents, Backup policies) were already built
  (`6ca8f4d`, `db045bc`, `e116b51`, `8449b73`) and are now marked done; the classic admin is gone since the cutover.

## 2026-11-21: Extension v1.2.0 compiled in (C5), live
- Owner OK. `upstream/backend-extensions/com_ofekassiag_h0rizon` is now v1.2.0 (copied from `extension/`), with
  review fixes: file changes skip `.pteroignore`d files; the timed-unban tick tries failing rows last and records
  why (server unavailable, node unreachable); a run-once schedule is deleted only by a run at or after it was armed; a failed run notification
  no longer skips the follow-up step; pruning orphaned schedule rows uses literal SQL. `cargo test`: 147 passed,
  0 failed, 1 ignored. npm tests 358 + 6 + 315 passed.
- `deploy/deploy-panel.sh`: check.sh PASS (578 paths, 92 `/h0rizon`, 38 `h0_*` tables), backup `h0-backup`
  20261121-135826, `web` switched `h0rizon/panel:1c4f0a0e434c` → `h0rizon/panel:69e8acc7404d`. The log shows
  0 new core migrations and "successfully applied extension migration name=20261121000000_h0_v12", no errors.
  Live: 578 paths; `/h0rizon/bans/timed` and `/h0rizon/files/changes` answer 401 (they exist); old. still 301s.
  **Not tried:** the v1.2 screens signed in.
## 2026-11-21: Fork cutover (C3) and clean-up (C4), live
- Owner OK ("I give you the OK for everything"). `deploy/deploy-panel.sh` switched `web` from
  `calagopus/panel:1.2.9-heavy` to `h0rizon/panel:1c4f0a0e434c` (backup `h0-backup` 20261121-131115 first). The log
  shows 0 new core and 0 new extension migrations and "com.ofekassiag.h0rizon initialized"; Wings polling went on.
- The first run stopped at its own guard (`docker compose config --images web` lists every service's image) and put
  things back; both scripts now read `services.web.image` from `config --format json` (commit 1c4f0a0).
- Caddy (backup `Caddyfile.bak-20261121-131220`): panel. sends every path to :8000; the backend's CSP replaces
  Caddy's Turnstile-only one (other captcha providers can load now); `/_h0/*` immutable kept; `/oobe` no longer
  goes to old. old. is a 301 to the same path on panel., except `/api/remote/*` because Wings' `remote` is old.
- Checked live: `/` 200 with the backend CSP and HSTS/COOP/nosniff; entry script gzip + immutable; `/api/settings`,
  `/openapi.json`, classic links 200; foreign-Origin POST 403; extension route 401; old. `/server/abcd1234?x=1` → 301
  to panel. with the query; old. `/api/remote/servers` 401 (reaches the panel); `tools/visual/live.mjs` (signed-out
  sign-in page, desktop and phone, under the real CSP): axe ok, no errors, Turnstile renders. **Not tried:** anything
  signed in (console, files, a reset email); app.url is still old. (owner step).
- C4: `deploy-frontend.sh` and `rollback-frontend.sh` removed; `h0-backup.sh` (installed, backup kept) also tars
  `compose.override.yml`; `calagopus/panel:latest` deleted (unused); `web/src/app/routes.test.ts` checks the
  backend's own reserved paths instead of reading the Caddyfile. Docs: SOURCE_OF_TRUTH (D-036, infra log),
  HOW_IT_WORKS, PITFALLS, STATUS, REBUILD_PLAN, plan.md, CLAUDE.md, `deploy/caddy/README.md`.
## 2026-11-21: Fork, step C2: panel deploy and rollback scripts; docs say "fork"
- `deploy/deploy-panel.sh` runs these steps:
  1. Requires a clean tree for everything the image is built from.
  2. Runs typecheck, lint, tests, build, the secret scan and the 150 KB budget, as `deploy-frontend.sh` does.
  3. Builds or reuses `h0rizon/panel:<sha>` and runs `deploy/image/check.sh`.
  4. Runs `h0-backup.sh`.
  5. Writes only `/opt/calagopus-panel/compose.override.yml` with the new image and recreates `web`. Compose merges
     the override on its own, so `compose.yml`, which holds the secrets, is never edited. The previous override is
     kept as `.bak-<UTC>`.
  6. Smoke-tests the app and the API path count on :8000, the extension route, and the site through Caddy.
  7. If `compose up` or the smoke test fails, puts the previous override back and waits for `web` to answer again.
     It uses `up -d --no-deps web`, so db and cache are never recreated.

  `DRY_RUN=1` stops before the backup.
- `deploy/rollback-panel.sh` takes three forms:
  - No argument: the image before the last deploy. Run it again to step further back.
  - `stock`: the stock `calagopus/panel:1.2.9-heavy` with the bind-mounted extension zip.
  - `<image>`: a specific image.
- The image no longer ships source maps, the same as the static site. `check.sh` checks this. It fails the C1 image,
  which had them, and passes the new one.
- Checks:
  - `DRY_RUN=1 deploy/deploy-panel.sh` exit 0: entry script 124 KB gzip, image rebuilt in 60 s from cache, check
    PASS (558 paths, 72 `/h0rizon`, the same as live; 28 `h0_*` tables).
  - Compose override merge tried on a dummy compose file.
  - The live switch and the rollback scripts have not been run, because they need the cutover OK (C3).
- At the owner's request, CLAUDE.md, the extension rules, REBUILD_PLAN, HOW_IT_WORKS and ADRs 0001–0003 now say
  H0rizon is a fork. Rule 6: upstream changes go only in FORK_PATCHES. Rule 8: old. works until the cutover. Rule
  10: the deploy scripts. The new ADR is `docs/decisions/0009-fork.md`.
- Nothing live changed. Not deployed yet.

## 2026-11-21: Fork, step C1: the H0rizon panel image (Calagopus parity plan, Phase C)
- `upstream/` holds Calagopus panel release-1.2.9 (tag commit `550027d`, MIT, copied with `git archive`). The
  H0rizon extension is compiled in from `upstream/backend-extensions/com_ofekassiag_h0rizon`. It is v1.1.0, byte-identical
  to the installed zip. The only upstream changes are its registration, as the extension CLI would write them
  (`docs/FORK_PATCHES.md`).
- `deploy/image/Dockerfile` builds one image: the app (`web/dist`) embedded as the panel's frontend, with the stock
  translations kept for the language list, the extension migrations embedded, and `panel-rs` built with the same
  `heavy-release` profile the live heavy image uses. `deploy/image/build.sh` tags it `h0rizon/panel:<sha>` and uses
  2 compile jobs. The first build took 1760 s, and the image is 323 MB.
- `deploy/image/check.sh <image>` runs the image against its own throwaway Postgres and Valkey and then removes
  them. Its first run PASSED:
  - `/` and the classic email links get the app with the backend CSP, and `/_h0/` assets are served.
  - `/api/settings` answers and `/api/languages` lists `en`.
  - The image has 558 API paths (72 `/h0rizon`), the same set as the live panel.
  - Extension routes answer 401 without a session.
  - 28 `h0_*` tables are created, the same count as live.
- Nothing live changed: the live panel still runs `calagopus/panel:1.2.9-heavy`, and old.ofekassiag.com still
  works. Not deployed yet.

## 2026-11-21: Marketplace Worlds (Calagopus parity plan, Phase B)
- The Worlds pill opens when the extension lists a world catalog, which is CurseForge with its API key (Admin ›
  Marketplace › Sources); without a key it stays "soon" and nothing is asked of CurseForge. Browse Worlds searches
  CurseForge only, with Minecraft version and Only compatible; the pill shows the CurseForge total.
- Worlds can be installed (the extension's engine has done it since v0.7, the app never offered it): **Add as a new
  world** with an optional folder name (letters, digits, space, `_ - .`, at most 64, as the extension checks), or
  **Replace the current world** (backup first, old world kept in the restore point, the server's name typed to
  confirm, and the button stays off while the server runs; the dialog checks again every 5 s). World cards no longer
  say "Opens the preset": only the Minecraft version is compared.
- Item pages: "Worlds" in the breadcrumb, a globe for worlds without a picture.
- Checks: core `marketCompat.test.ts` (+1), `MarketPage.test.tsx` (+4: soon without a key, browse and add, replace
  with the typed name, wait for a running server). Not tried against a live CurseForge key.
- Deployed 2026-11-21 as release 20261121-092746 (`a384075`, owner-approved): deploy checks lint 136 warnings + 1
  info, tests 358 + 6 + 315, entry script 124 KB gzip; `/` and `/market?category=world` answer 200 with entry
  `index-DA9zLieQ.js`. Not clicked through in a browser.

## 2026-11-21: Phase A deployed (release 20261121-004823)
- Deployed main at `f6f3bc9` with `deploy/deploy-frontend.sh` (owner-approved): every frontend entry below marked "Not deployed
  yet", including parity A1–A10, is now live. Extension v1.2 (brief F) is still not installed. Checks in the deploy: typecheck, lint (136 warnings, 1 info), tests 357 + 6 + 311, build, entry
  script 124 KB gzip (budget 150). Smoke: `/` and `/admin/no-such-page` answer 200 and serve entry
  `index-CjYACmqH.js`. Not clicked through in a browser.

## 2026-11-21: no more hand-offs to the classic panel (Calagopus parity, plan Phase A10)
- Removed every link to old.ofekassiag.com: "Open in classic admin" on the admin Overview, servers, users, nodes
  and roles; "Open in classic panel" on a server's More menu; "Classic panel" in the Help menu, the account menu,
  the admin account menu and Ctrl K; "Open classic panel" when Calagopus doesn't answer; the sign-in and public
  pages' "Old panel" footer link. Deleted `app/handoff.ts`, `pages/ServerHandoff.tsx`, the `Handoff` page and the
  `handoff.*` / unused `home.*` strings.
- An address without an H0rizon page shows the 404 page: classic URLs with no match (they used to be sent on to
  old.), and `/servers/<id>/<anything else>` (it used to show "This page opens in the classic panel").
  Classic `/admin/database-agent-hosts`, `/admin/database-agent-templates` and `/admin/system-backup-policies` now
  go to Database agents and Backup policies.
- Sign-in with password sign-in turned off (`password_login_enabled: false`) no longer says "Sign in on the classic
  panel". Like the stock Login it offers the passkey (with the username it needs) and the sign-in providers only, and
  says so; with neither it says no way to sign in is on. Enter in the username field uses the passkey.
  Create account and Forgot password (`?mode=register|forgot`, classic `/auth/register`, `/auth/forgot-password`)
  fall back to sign-in then, as the stock routes are hidden without password sign-in. If the panel's settings can't
  be loaded, sign-in says the panel isn't answering with Try again, instead of guessing which methods are on.
- old.ofekassiag.com itself is untouched and keeps working (rule 8); `app.url` still points there, so emails and
  OAuth sign-in land on old. until it is changed (STATUS owner item). New decision D-034.
- Checks: core `classicRoutes.test.ts` (updated), `LoginPage.test.tsx` (+3: provider-only sign-in, no sign-up or
  reset without passwords plus settings retry, 404); a fresh opus review, its two findings fixed;
  `handoff.test.ts` removed (3). Not deployed yet.

## 2026-11-21: SQLite viewer and file changes (Calagopus parity, plan Phase A9)
- Files: a SQLite file (`.db`, `.db3`, `.sqlite`, `.sqlite3`, or a SQLite mime, the stock `isSqliteDatabase` rule)
  opens in the read-only table viewer from its row (double-click, Enter, or ⋯ › Browse tables): tables and views from
  `sqlite_master`, 50 rows a page, and the SQL tab. Everything goes through `POST …/files/sqlite-query` with
  `read_only: true`, which needs `files.read-content` and `files.query-raw` (backend files/sqlite_query.rs); without
  them the file downloads as before. Editing rows is left out, like the database viewer (stock allows it with
  `files.update`).
- The table viewer pages by the rows that came back: when Wings cuts a page of large values short (`truncated`,
  its 4 MiB result cap), Next still works and starts after the last row shown. This also applies to database tables.
- Advanced editor › History › **Changes since**: the picked version against what is in the editor now, drawn with the
  design system's CodeBlock diff lines (`.cl.add` / `.cl.rm`, + / − markers, line numbers, "+N −M" in the header),
  removed lines first, unchanged runs folded with 3 lines of context, screen readers hear "Added" / "Removed". At most
  1500 lines are drawn so a huge file can't freeze the dialog. Line-ending-only differences count as the same. New `@h0/core/lineDiff` (LCS after trimming common ends; past 2000 changed lines it shows the middle as
  removed then added).
- Checks: core `lineDiff.test.ts` (4), `files.test.ts` (+1), `FilesPage.test.tsx` (+1 SQLite, history test extended).
  Not deployed yet.

## 2026-11-20: assets past the first 100 (Calagopus parity, plan Phase A7)
- Admin › Assets pages through a folder 100 at a time ("Showing 101–200 of 250", Previous / Next), using the
  `page` of `GET /api/admin/assets`. Opening another folder starts on page 1. It no longer says "The classic admin
  pages through the rest". When a delete empties the last page, it moves back to the new last page.
- Checks: `Admin.test.tsx` (+1). Not deployed yet.

## 2026-11-20: unlimited swap (Calagopus parity, plan Phase A6)
- Admin › a server › Build & limits: Swap is Off / Up to … MiB / Unlimited. Unlimited sends `limits.swap: -1`
  (openapi `AdminApiServerLimits.swap` minimum -1, the stock form's `min: -1` and "-1 will not set a limit"), Off
  sends 0 (the stock overview shows 0 as "Disabled"). Read-only admins see "Unlimited", "Off" or the size. It no
  longer says "-1 for unlimited is set in the classic admin".
- Up to keeps its own mode while you type (an empty field or a leading 0 no longer flips it to Off) and refuses to
  save without a size. Switching away and back restores the last size typed. The hint says swap only applies with a
  Memory limit: Wings ignores it when Memory is 0 (calagopus-wings `server/configuration` memory_swap).
- Create server › Limits gets the same control; swap starts Off as before.
- Checks: `Admin.test.tsx` (+1, create-server flow sends `swap: -1`). Not deployed yet.

## 2026-11-20: nested sign-in role-mapping rules (Calagopus parity, plan Phase A5)
- Admin › Sign-in providers › a provider › Role mappings › When is now a rule builder for every Calagopus
  `OAuthProviderMappingMatcher`: Everyone, Nobody, All of these / Any of these / Not this groups nested up to three
  deep (the backend's `MAX_NESTING_DEPTH`, the stock builder's `maxDepth`), Scopes granted (all must be granted), and
  Field is present / is / contains / starts with / ends with on a JSONPath, read from the user info or one of the
  provider's extra info addresses. It looks and works like the schedule condition builder: changing a rule's kind
  keeps what still fits (a group's checks move with it, field checks keep their field, source and value), and the
  third level offers no groups.
- Rules built in the classic admin with nested groups no longer say "built in the classic admin"; they open in the
  builder and save back whole. The mapping list describes nested rules in words ("(… and …) or …") instead of
  "A custom rule".
- Save is refused with the reason where Calagopus would refuse it: groups past three levels, more than 255 scopes or
  one over 255 bytes, an empty field path, one over 255 characters or not starting with `$` (the backend parses the
  rest), a value over 255 bytes (Calagopus counts bytes there, so fewer accented or non-Latin letters fit) or a source
  name over 64 characters. An empty compare value and an empty scope list are allowed, as in Calagopus. "Not this"
  is only offered where wrapping stays within three levels. "Any of these" with nothing in it and "Not" around
  Everyone get a "never matches" hint, an empty scope list an "always matches" one.
- Checks: `MatcherBuilder.test.tsx` (9), `Admin.test.tsx` (+1 nested edit, 2 updated). Verified by a fresh opus
  review against the Calagopus source; its three findings (empty scopes, byte limits, "Not this" offered where it
  can't apply) are fixed. Not deployed yet.

## 2026-11-20: every schedule condition (Calagopus parity, plan Phase A4)
- Schedule editor › Only if keeps the "server is running" switch and adds **More checks**: the full Calagopus
  condition builder. Every condition type: server state, uptime, CPU / memory / disk usage (MiB, GiB, or % of the
  server's limit), file exists, variable exists / equals / contains / starts with / ends with (a value that is
  exactly `{{name}}` reads that variable), and All of these / Any of these / Not this groups nested up to three
  deep, like the stock builder. Changing a check's kind keeps what still fits (a group's checks move with it,
  variable checks keep their variable and value). Switching a unit converts: MiB ↔ GiB keeps the amount, and
  absolute ↔ % of limit goes through the server's limit. A valid condition that is never true (an empty "Any of
  these", "Not" around Always) gets a hint instead of saving silently.
  Schedules set up in the classic panel no longer say "Set in the classic panel"; they open in the builder.
- Units follow what Wings compares (calagopus-wings `server/schedule`): uptime in milliseconds, memory and disk in
  bytes, CPU in % where 100 is one core. Fixes uptime being shown as seconds (`uptime > 3600000s`) and the default
  uptime check meaning 3.6 seconds instead of an hour.
- Save is refused with the reason when a check can't work: empty file path or one over 255 characters, no variable
  name, a percentage over 100, or a memory/disk percentage on a server with no such limit (Wings never matches it).
- Checks: core `model.test.ts` (+5), `SchedulesPage.test.tsx` (+2), `ConditionBuilder.test.tsx` (6). Not deployed yet.

## 2026-11-20: every Calagopus captcha provider (Calagopus parity, plan Phase A3)
- Admin › Settings › Captcha offers all six Calagopus providers: Off, Cloudflare Turnstile, Google reCAPTCHA (v2, or
  v3 with the lowest score let in, default 0.5), hCaptcha, Friendly Captcha (site key + API key) and Cap (your own
  server's address, site key, secret). Save stays off until the fields pass Calagopus' own rules (every key 1–255
  characters, score 0–1, Cap address http(s) with no login, `?` or `#`, Cap site key `[A-Za-z0-9_-]`).
- Sign-in, sign-up and Forgot password render whichever provider is set, as the stock frontend does: reCAPTCHA and
  hCaptcha from their own scripts, reCAPTCHA v3 with a fresh token per submit, Friendly Captcha and Cap bundled
  (`@friendlycaptcha/sdk`, `cap-widget` with its WebAssembly solver; loaded only when used). A blocked script shows
  "try again" in the slot; it no longer sends people to the classic sign-in.
- Fix: inviting a user to a server sent no captcha, so with Turnstile on every invite failed with "captcha: required"
  (Calagopus checks it on `POST servers/{server}/subusers`). The invite dialog now shows the check and sends it.
- The invite dialog isn't modal while reCAPTCHA v2 or hCaptcha is on (new `RichDialog` `modal` prop): their picture
  puzzles open on `<body>`, where a modal dialog would block clicks and focus. A blocked reCAPTCHA v3 script shows
  "try again" too, and every provider call gives up after 15 s instead of leaving the button waiting.
- Until the fork cutover (plan Phase C) the live site's CSP comes from Caddy and only allows Turnstile
  (`challenges.cloudflare.com` in script-src and frame-src, a fixed connect-src). Every other provider needs a Caddy
  CSP change first (owner approval): reCAPTCHA and hCaptcha their script and frame hosts, Cap `'wasm-unsafe-eval'`
  and its own address in connect-src, Friendly Captcha its API host in connect-src (unverified which). After the
  cutover Calagopus writes the CSP itself (`CaptchaProvider::to_csp_script_src`, `connect-src *`).
- Not deployed yet.

## 2026-11-19: server Settings › Mounts and Devices (Calagopus parity, plan Phase A1)
- Server Settings has **Mounts** and **Devices** sections with a switch per row to attach or detach
  (`mounts.attach`/`.detach`, `devices.attach`/`.detach`). They list what core lets this server attach:
  user-mountable mounts and user-attachable devices that its node and egg allow. An entry shows only when that list
  isn't empty, and its count is how many are attached.
- Fix: the old read-only Mounts section listed every mount the server *could* attach as if it were attached (core
  marks attached ones with `created`).
- Stale headers fixed: egg Settings already edits config files, startup-done patterns, features and the deny list,
  and mount/device allow-lists are in "Nodes and eggs…" (not "the classic admin").
- Owner decision recorded: H0rizon becomes a real fork of calagopus/panel and the stock UI is replaced. The plan is in
  `~/.claude/plans/panel-project-i-want-crispy-feather.md`, and ADR 0009 follows in Phase C. Not deployed yet.

## 2026-11-19: how Claude sessions work (agents, hooks, rules)
- Sub-agents in `.claude/agents/` with the model pinned: `scout` (haiku, lookups), `researcher` (sonnet, sourced
  research), `verifier` (sonnet, typecheck/lint/test/build + plan check after long plans), `reviewer` (opus,
  correctness-only review of risky changes). Slash commands `/research` and `/verify`.
- Hooks in `.claude/settings.json`: edits to `design-system/` and `/srv/h0rizon-panel/` are blocked; the Stop hook
  runs typecheck when TypeScript changed and blocks finishing on errors. Tested: guard exit 2/2/0, stop exit 0
  (clean), 2 (broken TS), 0 (loop guard).
- CLAUDE.md gains "How Claude works here". UI and extension rules moved to `.claude/rules/` (load only for those
  folders). New [AGENT_WORKFLOW.md](AGENT_WORKFLOW.md). STATUS "Right now" cut from 80 to 25 lines (current state
  only). Changelog entries from 2026-11-13 and earlier moved to [archive/CHANGELOG-early.md](archive/CHANGELOG-early.md).
  Fixed the stale "installed v0.9" in CLAUDE.md's layout (v1.1 is installed). Docs and config only, no deploy.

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


## Older entries
2026-11-13 and earlier: [archive/CHANGELOG-early.md](archive/CHANGELOG-early.md).
