# Admin › All servers, "Focus" view — design

Date: 2026-11-23 · Status: approved by the owner 2026-11-23 ("add 6 7 4 8 and start coding") · Page: `/manage/servers` (`web/src/features/admin/ServerList.tsx`)

## Intent

The owner wants Admin › All servers to present the fleet "in a way that is creative yet usable", in the visual language of
the Create-server "Focus" wizard (D-038), which the owner loves. The previous redesign (dropped 2026-11-23, kept on
`backup/admin-servers-redesign-dropped`) failed because its containers (overview band, ring charts, side cards) "looked
like slop" and the layout was bad. The owner said **the table as it is now is OK**: the redesign is about what surrounds
the table and how a single server's details are shown, not about replacing the table.

Picked in the visual companion (mockups `b-sentence-v1..v3.html` and `sheet-v1.html`, in `.superpowers/brainstorm/`, not committed):
direction **B "Focus sheet"** with direction A's **sentence header**, plus server logos, the software's jar logo, and
shadcn badges.

## Goals

1. **Sentence header** (owner): "Servers", then one sentence: "**24 servers** on **3 nodes**. **18 are running**, **4 are
   stopped** and **2 need you**." Each bold phrase has a dashed underline and is a filter (Claude's call: click toggles,
   active phrase gets a solid underline; "on 3 nodes" opens a node picker). "2 need you" is in the destructive colour
   when non-zero; when zero the clause reads "and nothing needs you" and isn't clickable.
2. **Segmented bar** under the sentence (Claude's call): one segment per server in the current filter, coloured by state
   (running = foreground, stopped = muted, needs-you = destructive). Hover shows the name (tooltip), click opens the
   sheet. Above ~120 servers the segments become proportional buckets (like today's health bar) so it never turns into
   noise.
3. **Table** keeps today's behaviour: select all, columns, collapsible groups, Group (none/status/node/location/egg/owner),
   Sort (name/memory/status), filter chips and Filter menu (Status/Node/Egg), search, row menu, bulk bar, pager
   (10/25/50/100), URL params `state` and `create=1`, Esc clears selection, empty/loading/error states. **Restyled into
   the Focus look** (owner, 2026-11-23: "Yes, restyle it"), so the table and the sheet read as one product. Changes inside the table:
   - **Server** cell: the server's **logo** (32 px, rounded, pixelated rendering) + name + `uuid_short · node`.
   - **Status** as a shadcn badge (below).
   - **Software** column: secondary badge with the **jar logo** from MCJars + name and version (e.g. Paper 1.21.4), plus
     an outline **Update** badge when a newer version/build exists.
   - **Players** column (owner picked): `12 / 40`, `—` when not running or unknown.
   - **Instances** outline badge ("3 instances") for multi-instance (H0rizon egg) servers, linking to the server's
     Instances page.
   - Owner and Address columns hide while the sheet is open (Claude's call, room).
4. **Focus sheet** (owner picked B): clicking a row opens a right-side sheet instead of navigating (row click today opens
   the server; that moves to the sheet's **Open** button, Enter, and double-click — Claude's call). Contents, top to
   bottom: `n of N` + close; logo (44 px), name, owner and id; badges (status, software + jar, location); a sentence
   ("Running for **3 d 4 h** with **12 of 40** players on **node1**."); label/value list: CPU with a **sparkline**
   (owner picked), Memory with a sparkline, Disk meter, Address with copy; check badges (Online, last backup when
   known); Instances badge; actions Restart, Stop (Start when stopped), ⋯ (the existing row menu) and primary **Open**;
   footer key hints. ↑/↓ move to the previous/next server in the current table order without closing; Enter opens; Esc
   closes. The selected row is highlighted. Phones: the sheet is full screen, swipe left/right for next/previous,
   swipe down closes, big Restart/Stop/Open buttons.
   Layout as in mockup `sheet-v1.html` (shown to the owner): ~400 px, slides in over a dimmed table; header bar with
   ↑/↓ buttons, "3 of 24", close; body sections "Usage · last 10 min" (sparklines with a soft fill, value right-aligned)
   and "Details" (address, node + location, egg, limits); a fixed footer with the actions and key hints. State
   variants:
   - **Stopped / offline:** no sparklines; disk meter only; **Start** is the primary button. "Stopped N ago" and
     "last seen with N players" appear only if a source exists (builder: check the extension's player history and the
     activity log; otherwise leave the line out).
   - **Needs you** (install failed, suspended, restore failed, transferring/installing): a tinted fix block with the
     one-line reason and the fix buttons from today's `fix()` (`ServerList.tsx:74-98`) replaces the stats. This is
     where the old "Needs you" card's content lives now.
5. **Sparklines** (owner picked): CPU and memory for the selected server, about the last 10 minutes, built in the browser
   from the resource samples the page already receives (no backend history). Empty until two samples exist; the sheet
   polls that one server's resources every 10 s while open.
6. **Animated sentence** (owner picked): numbers in the sentence roll to their new value when a server changes state
   (number-flow style, ~300 ms, `prefers-reduced-motion` → instant).
7. **Saved views** (owner picked, stored by the extension — approach B): save the current filters, search, group and sort
   under a name. Saved views appear as extra clickable phrases at the end of the sentence ("Views: **node2 Paper**,
   **Big ones**"), with a ⋯ to rename/delete, and can be shared with other admins.
8. **shadcn badges** (owner): https://ui.shadcn.com/docs/components/base/badge — rounded-full, xs, 12 px icons. Set:
   - Running: soft success fill + small pulsing dot (pulse only while running; off under reduced motion).
   - Offline/Stopped: outline, muted dot. Starting/Stopping: info fill.
   - Install failed: soft destructive fill + alert icon. Suspended: soft warning fill + ban icon.
   - Transferring / Installing: info fill + spinner; percentage inside the badge when known.
   - Software: secondary + jar logo. Facts (Update, N instances, location): outline.
9. **Pill action bar** (owner, from a reference screenshot, mockup `pill-v1.html`; both modes picked): one floating
   pill at the bottom centre of the page: an outer ring (≈4 px padding, faint border) around a dark pill, 40 px round
   icon buttons (20 px Lucide icons), white count bubble overlapping the icon's top-right (Claude's call: white, as in
   the reference). Two modes, with the pill's width animating between them (one control changing, not two bars):
   - **Page mode** (nothing selected): **+** Create server (opens the Focus wizard, as `create=1`), **Search** (focuses
     the search box; `/` does the same), **Share** (save the current filters as a view, or copy a link to it — a
     popover with the two choices), **Bell** with the needs-you count (filters the table to needs-you; no bubble at
     zero). These replace the header's Import, Save view and Create server buttons, so the header is only the title
     and the sentence. Import (disabled today: Calagopus has no import) is dropped from the page (Claude's call).
   - **Bulk mode** (rows selected): "N selected", separator, Start, Restart, Stop, Suspend, Transfer, Delete (danger
     colour), separator, ✕ (clears selection; Esc too). Kill and Move to H0rizon go into a ⋯ button. Same permission
     rules as today's bulk bar (`ServerList.tsx:629-690`), progress tray unchanged, Delete still confirms. This
     replaces the `.selpop` bar.
   - Every icon button has an `aria-label` and a tooltip with its name and shortcut. On phones the pill sits above the
     bottom nav and keeps the same two modes. When the sheet is open on desktop, the pill centres on the table area.
10. **Extras** (owner picked 4, 6, 7, 8 from Claude's list on 2026-11-23):
    - **Instant power feedback:** after Start/Restart/Stop/Kill (row menu, sheet, or pill bulk mode) the status badge
      switches at once to "Starting…/Restarting…/Stopping…" with a spinner (info fill) until the next resources sample
      shows the new state or the action fails (then the badge reverts and an error toast explains). When a server's
      state changes between two samples, its row background brightens briefly (~600 ms fade; none under reduced
      motion).
    - **Right-click a row:** opens the same menu as the row's ⋯ (`serverFleet.tsx:170-209` entries and permission
      rules) at the pointer. Keyboard users keep ⋯ and the Menu key / Shift+F10 on the focused row.
    - **Owner hover card:** hovering (or focusing) the owner opens a card: avatar, username, email, how many servers
      they own (counted from the fleet list already loaded, no extra request), link to the admin user page. Owner shows
      in the table's Owner column and the sheet's subtitle.
    - **Sentence-style empty states:** when filters match nothing, a sentence built from the active filters ("No
      servers on **node2** are **stopped**.") with "Clear filters"; "Nothing needs you." when the needs-you filter is
      empty; first-run "No servers yet." keeps a Create server button. Loading uses skeleton rows; errors keep today's
      message and retry.
11. Responsive: desktop and laptop as above; tablet: sheet overlays the table instead of pushing it; phone: the table
   becomes the existing phone list (name, status badge, ⋯) under the sentence, the sheet goes full screen.

## Non-goals

- No change to the admin shell or sidebar (the owner dropped the shadcn shell; it stays on the design system).
- No change to Home › Servers, Overview, or the Create wizard (except moving its `ui/` folder, below).
- Not picked, so not built: stars/favourites, MOTD, live console tab, activity tab.
- No new data grid library (approach C rejected); no column resize or virtualisation.

## Anti-goals (failure even if it works)

- Containers for their own sake: no overview band, stat cards, ring charts, or boxed "Needs you" card. The sentence, the
  bar, the table and the sheet are the whole page.
- Two looks on one page (design-system table beside a shadcn sheet).
- Losing anything today's page does (every item in Goal 3 must still work).
- Blank or "NaN" cells when data is missing: missing values read `—` or the line is left out.

## Constraints

- **Design-system exception**: like D-038, this page is built on shadcn + ReUI under the `.h0-shad` scope
  (`web/src/features/admin/create/shad.css`). Record it in `docs/DESIGN_GAPS.md` and as a new decision row in
  `docs/SOURCE_OF_TRUTH.md` (next free D-number; D-037 Triage is superseded for this page). Update FEATURES, CHANGELOG
  and STATUS (CLAUDE.md rule 11).
- **Shared UI**: move `web/src/features/admin/create/ui/` and `shad.css` to `web/src/features/admin/ui-shad/` (Claude's
  call) so the wizard and this page use one set; add shadcn **Sheet**, **Tooltip** and **Badge** (badge restyled to the
  set above) via the shadcn CLI (pre-approved). Check `docs/DESIGN_SYSTEM_CATALOG.md` first.
- Keep data and actions in `serverFleet.tsx` (`useFleet`, `useServerActions`, bulk power) and `api.ts`
  (`useAdminServers` → `GET /api/admin/servers`, staleTime 30 s; `useNodesLive` → `GET /api/admin/nodes` + per-node
  `/system/stats` and `/servers/resources`, refetch 60 s) [Verified: scout report, api.ts:62-115]. New view code is
  presentation only.
- Admins can call client server routes for any server: `servers.read` gates access; `admin: true` holds every server
  permission, a role-only admin only what the role grants [Verified: upstream shared/src/models/server/mod.rs:642-666,
  shared/src/models/user/auth.rs:207-212, 291-301]. A role-only admin without `control.read-console` or
  `files.read-content` gets 403s on per-server calls: degrade to `—`.
- Motion: CSS transitions and the existing `tw-animate-css` first. `motion` is not a dependency today (checked
  `web/package.json`); add it only if the sheet's swipe or the number roll can't be done well without it, and say so.
- Halevi (`a4ed0a21…`) is never started, stopped or written to by tests or visual scripts (all mocked).
- Extension changes go into `upstream/backend-extensions/com_ofekassiag_h0rizon/` (compiled in) and the `extension/`
  working copy, and ship only through `deploy/deploy-panel.sh` **with the owner's OK at deploy time** (rule 2/10).
  `docs/FORK_PATCHES.md:10` still says v1.2.0 while the crate is 1.3.0 [scout]; fix that line in the same change.

## Data per feature

| Feature | Source |
|---|---|
| Sentence counts, bar, table | existing `useFleet` (admin servers + node resources) |
| Players `12 / 40`, logo | **new** extension fleet route (below); today the status route is per server, needs `control.read-console`, 4 s timeout, 10 s cache, and the background player-history task already pings servers and writes the same cache key [Verified: routes/server.rs:18-55, mcstatus.rs:14-81, playerhistory.rs:215-216] |
| Logo | Minecraft's SLP `favicon` (base64 PNG), which `mcstatus.rs` currently drops; fallback monogram (initials + `hue()` colour, as today) |
| Jar logo | MCJars type `icon` URL, already modelled (`packages/core/src/mcjars.ts:24`); `https://s3.mcjars.app/icons/<type>.png` serve 200 [checked 2026-11-23] |
| Software name/version | **Claude's call:** name from `serverTypeLabel(s.egg?.name)` (as Home, `HomePage.tsx:202`) for every row, no extra request; version from the fleet route's SLP `version` while running (free text, shown as-is, e.g. "Paper 1.21.4"), last-known while the fleet entry lives, otherwise name only. For H0rizon-egg (multi-instance) servers the **open sheet** additionally reads `.h0/active` to name the active instance's software and version; rows don't. |
| Update badge | reuse Home's "Updates across servers" logic (`web/src/features/home/sections.tsx:31-40`, `.h0/active` + extension installed view); **Claude's call:** only for the open sheet and the first 10 running rows of the current page (Home's cap), staleTime 10 min; needs file read permission, so role-only admins without it simply see no Update badge |
| Instances | `web/src/features/instances/api.ts` (`listInstanceDirs` via `files/list`, `instancesKey`); only for H0rizon-egg servers, only visible rows + sheet, staleTime ≥ 5 min |
| Sparklines | client ring buffer of `resources` samples for the open server |
| Saved views | **new** extension table + routes (below) |

## Extension addition (approach B)

1. **Fleet status route** `GET /api/admin/h0rizon/servers/status` (permission `servers.read`): for every server,
   `{ uuid, reachable, players_online, players_max, version, has_icon, checked_at }`. The existing status cache can't
   serve this: the player-history task writes it with a 10 s TTL, only every 60 s, and not at all when history is off
   [Verified: builder check, playerhistory.rs:30, :36, :196-198]. **Claude's call:** a separate fleet cache key per
   server with a 120 s TTL. On request, servers whose fleet entry is missing or older than 60 s and whose node reports
   them running are pinged (concurrency 8, 3 s timeout, reusing `slp.rs`); the rest answer from cache, stopped servers
   answer `reachable: false` without a ping. The route returns within ~4 s at worst; the page refetches every 30 s.
   The existing per-server status route and `StatusResponse` don't change. A role-only admin with `servers.read` sees
   player counts through this route without `control.read-console`; that's accepted (counts only, no names: owner
   decision "no player names").
2. **Icon route** `GET /api/admin/h0rizon/servers/{uuid}/icon` (permission `servers.read`): the last SLP favicon as
   `image/png`, `Cache-Control: private, max-age=300`; 404 when none. **Claude's call:** the fleet ping parses
   `favicon` (only `data:image/png;base64,`, decoded size ≤ 64 KiB) into its own in-memory cache key per server with a
   24 h TTL, separate from any status struct; `has_icon` reflects it. Not persisted: after a panel restart icons come
   back on the first ping of each running server; the monogram covers the rest.
3. **Saved views**: migration `h0_server_views (id uuid pk, user_uuid uuid not null, name text not null check
   (length 1..60), query jsonb not null, shared bool not null default false, created timestamptz default now())`;
   routes `GET /api/admin/h0rizon/views` (own + shared by others), `POST` (create), `PATCH /{id}` (rename, share on/off)
   and `DELETE /{id}`, both **creator only**; permission `servers.read`; `query` is validated to the known keys
   (search, states, nodes, eggs, group, sort) and capped at 4 KiB; at most 50 views per user. **Claude's call:** the
   sentence lists only your own views (at most 5 inline, the rest under "more"); views others shared appear in that
   "more" menu under "Shared by admins", read-only, and can be copied into your own.
4. Pattern to follow: the wizard-style setting (migration `migrations/20261122000000_h0_wizard_style/up.sql`, routes in
   `routes/admin.rs:189-246`, nested at `:444-446`, registered via `lib.rs:104`, `GetPermissionManager`)
   [Verified: scout]. Bump the extension version; regenerate API types with `npm run gen:api` after deploy.
5. Until the new extension is deployed the page must still work: fleet status / icon / views 404 → players `—`,
   monograms, Views hidden.

## Approaches considered

- **A · Restyle in place, browser-only**: everything above except saved views live in localStorage (`h0:` key, as
  `h0:admin-open` in `AdminSidebar.tsx:235`), players per server via the client status route, no icon route. No deploy
  needed; views don't follow the admin across devices.
- **B · A plus a small extension addition** — **picked by the owner**: shared, cross-device saved views, one fleet
  status request, server logos from the SLP favicon. Costs Rust work, a migration and a deploy with owner OK.
- **C · Rebuild as a full data grid** (TanStack Table / ReUI Data Grid): rejected — new dependency, rewrites a table the
  owner says works.

## Left to the builder

- Exact spacing and type scale, within the wizard's tokens in `shad.css`.
- Sheet width (mockup: 330 px) and breakpoint where it overlays (suggest < 1100 px) or goes full screen (< 640 px).
- Whether the number roll and swipe need `motion` (see Constraints).
- Tests: keep the 5 All-servers cases in `web/src/features/admin/Admin.test.tsx` (:728–:788) passing or updated to the
  new markup; add cases for sentence filters, sheet open/↑↓/Esc, saved views (MSW), missing-data fallbacks. Update
  `tools/visual/servers.mjs` (demo, worst, empty, one, huge, error; phone, light, RTL, zoom 200) with axe clean.
- Rust tests for the views query validation and the favicon cap.
