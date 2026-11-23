# Admin › All servers "Focus" view Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the look of Admin › All servers (`/manage/servers`) with the owner-approved "Focus" design: sentence header, segmented bar, restyled table, Focus sheet, pill action bar, plus extension routes for fleet status, server icons and saved views.

**Architecture:** Data and actions stay in `serverFleet.tsx`/`api.ts`; pure view logic goes in a tested `fleetView.ts`; presentation is split into small components under `web/src/features/admin/servers/`, all inside the `.h0-shad` scope using a shared shadcn folder `web/src/features/admin/ui-shad/`. The extension (source of truth `extension/com_ofekassiag_h0rizon/`, copied to `upstream/backend-extensions/`) gains three admin routes and one table, shipped with `deploy/deploy-panel.sh`.

**Tech Stack:** React 19, TypeScript, Tailwind 4 (shadcn tokens in `shad.css`), radix-ui, lucide-react, TanStack Query/Router, Vitest + Testing Library + MSW; Rust (axum, sqlx, utoipa) in the Calagopus extension.

**Spec:** `docs/superpowers/specs/2026-11-23-admin-all-servers-focus-design.md` (commit eae2127). Mockups: `.superpowers/brainstorm/1874092-1795470065/content/final-v2.html`, `sheet-v1.html`, `pill-v1.html` (not committed; read them for exact look).

## Global Constraints

- Every visible element of the page lives under an element with class `h0-shad`; portaled pop-ups (sheet, menus, tooltips, hover cards) get `h0-shad` on their content too.
- Nothing today's page does may be lost: Group (none/status/node/location/egg/owner), Sort (name/memory/status), Filter (Status/Node/Egg) + chips + Clear, search placeholder "Name, id, owner, node, egg or IP", select all / group select, collapsible groups, pager 10/25/50/100, URL `state` and `create=1`, Esc clears selection, row menu entries and permissions (`serverFleet.tsx:170-209`), bulk actions (`ServerList.tsx:629-690`), confirm dialogs, transfer, move to H0rizon, progress tray.
- Missing data renders `—` or the line is omitted; never `NaN`, `undefined`, empty badges.
- Anti-goal: no extra boxes/cards/bands around the page. The page is the sentence, the bar, the table, the sheet and the pill.
- Badges: rounded-full, `text-xs` (11.5 px), `px-2 py-0.5`, 12 px icons. Variants: `success` (soft green fill + pulsing dot only while running), `destructive` (soft red + icon), `warning` (soft amber + icon), `info` (soft blue, spinner for in-progress), `secondary` (software + jar logo), `outline` (facts).
- `prefers-reduced-motion: reduce` disables the pulse, the number roll, the row flash and the pill width animation.
- No new npm dependency unless a task says so. `motion` is not added (number roll and swipe are done with CSS + pointer events).
- Halevi (`a4ed0a21…`) is never touched; tests and visual scripts use mocked `/api` only.
- Extension: version 1.4.0; permission `servers.read` on all new routes; table name prefix `h0_`; routes under `/api/admin/h0rizon/`.
- Browser storage keys start with `h0:`.
- Copy is plain English, sentence case; numbers use tabular figures.

## Review Focus

1. A fleet with 0 servers, 1 server, and 1,000 servers (sentence grammar "1 server", "nothing needs you"; bar switches to proportional buckets above 120). → tests in Task 2, visual states in Task 10.
2. The new extension routes return 404 (not deployed yet) or 403 (role-only admin): players show `—`, logos fall back to monograms, Views are hidden, no error toast. → test in Task 5.
3. A server disappears or changes order while its sheet is open (deleted, filtered out, page changed): the sheet closes or keeps the server, never shows stale `n of N` or crashes on ↑/↓ at the ends. → test in Task 8.
4. Power action fails after the optimistic badge: badge reverts and an error toast appears. → test in Task 7.
5. Hostile strings: very long server/owner names, RTL names, a favicon that is not PNG or is over 64 KiB, a saved view with unknown keys or > 4 KiB. → tests in Tasks 3, 4 and 7.

---

### Task 1: Shared shadcn folder and new primitives

**Files:**
- Move: `web/src/features/admin/create/ui/*` → `web/src/features/admin/ui-shad/*`; `web/src/features/admin/create/shad.css` → `web/src/features/admin/ui-shad/shad.css`
- Modify: imports in `web/src/features/admin/create/**/*.tsx` (`./ui/` → `../ui-shad/`, `../ui/` → `../../ui-shad/`); `web/src/index.css:8` import path
- Create: `web/src/features/admin/ui-shad/{sheet,tooltip,context-menu,hover-card,dropdown-menu}.tsx` (shadcn new-york sources on `radix-ui`, same file style as the existing `dialog.tsx`)
- Modify: `web/src/features/admin/ui-shad/badge.tsx` (add variants)
- Test: `web/src/features/admin/ui-shad/badge.test.tsx`

**Interfaces:**
- Produces: `Badge` with `variant: 'default'|'secondary'|'destructive'|'outline'|'ghost'|'link'|'success'|'warning'|'info'`; `Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter` (SheetContent prop `side`, renders `h0-shad` on its content); `Tooltip, TooltipTrigger, TooltipContent, TooltipProvider`; `ContextMenu*`, `HoverCard*`, `DropdownMenu*` (standard shadcn exports).

- [ ] **Step 1:** Write `badge.test.tsx`: renders `<Badge variant="success">Running</Badge>` and expects `data-variant="success"` and the text; same for `warning`, `info`.
- [ ] **Step 2:** Run `npm test -w web -- badge` → FAIL (unknown variant renders `default`).
- [ ] **Step 3:** Move the folder with `git mv`, fix imports, add the five primitives and the three badge variants (soft fills from the spec's badge set: success `bg-success/12 text-success`, warning `bg-warning/13 text-warning`, info `bg-brand/13 text-brand`).
- [ ] **Step 4:** Run `npm run typecheck && npm test -w web` → PASS, including the existing Create-wizard tests (unchanged count).
- [ ] **Step 5:** Commit `Admin: shared shadcn folder (ui-shad) with sheet, tooltip, context menu, hover card, dropdown; badge variants`.

### Task 2: Pure view logic (`fleetView.ts`)

**Files:**
- Create: `web/src/features/admin/servers/fleetView.ts`, `web/src/features/admin/servers/fleetView.test.ts`

**Interfaces:**
- Consumes: `Row`, `ATTENTION`, `matches` from `serverFleet.tsx`.
- Produces:
  - `type ViewQuery = { search: string; states: string[]; nodes: string[]; eggs: string[]; group: 'none'|'status'|'node'|'location'|'egg'|'owner'; sort: 'name'|'memory'|'status' }`
  - `const EMPTY_QUERY: ViewQuery`
  - `function bucketOf(r: Row): 'running'|'stopped'|'attention'`
  - `function summary(rows: Row[]): { servers: number; nodes: number; running: number; stopped: number; attention: number }`
  - `function sentenceParts(s: ReturnType<typeof summary>): { key: 'servers'|'nodes'|'running'|'stopped'|'attention'; text: string; n: number }[]` (text without the number, e.g. "servers", "are running"; singular forms "server", "node", "is running", "is stopped", "needs you"; attention 0 → `{key:'attention', n:0, text:'nothing needs you'}`)
  - `function applyQuery(rows: Row[], q: ViewQuery): Row[]` (filter + sort; attention rows first when `sort==='status'`)
  - `function groupRows(rows: Row[], g: ViewQuery['group']): { key: string; label: string; rows: Row[] }[]`
  - `function segments(rows: Row[], max = 120): { kind: 'server'; row: Row }[] | { kind: 'bucket'; bucket: 'running'|'stopped'|'attention'; count: number }[]`
  - `function emptySentence(q: ViewQuery, nodeName: (id: string) => string): string` (e.g. "No servers on node2 are stopped.")
  - `function validateQuery(x: unknown): ViewQuery | null` (unknown keys dropped, wrong types → null)

- [ ] **Step 1:** Write tests with the spec's values: `summary` of the demo fleet (24/3/18/4/2) gives those numbers; `sentenceParts` for 1 server/1 node gives "server", "node", "is running"; attention 0 gives "nothing needs you"; `segments` returns 24 `server` entries for 24 rows and 3 `bucket` entries for 121 rows; `applyQuery` with `states:['running'], nodes:['n2']` keeps only running rows on n2; `emptySentence({…states:['stopped'], nodes:['n2']})` === "No servers on node2 are stopped."; `validateQuery({search:'x', evil:1, sort:'name'})` keeps search and sort and drops `evil`; `validateQuery({sort:'nope'})` === null.
- [ ] **Step 2:** Run `npm test -w web -- fleetView` → FAIL (module missing).
- [ ] **Step 3:** Implement the functions in `fleetView.ts`. Move the filter/sort/group logic out of `ServerList.tsx` rather than writing it twice.
- [ ] **Step 4:** Run `npm test -w web -- fleetView` → PASS.
- [ ] **Step 5:** Commit `Admin › All servers: view logic (sentence, segments, query, empty sentences)`.

### Task 3: Extension — fleet status and server icons

**Files:**
- Modify: `extension/com_ofekassiag_h0rizon/src/mcstatus.rs` (favicon parsing, fleet cache keys), `src/playerhistory.rs` (make `Target` and `targets()` `pub(crate)`), `src/routes/admin.rs` (new `mod fleet`, nested at `/servers`)
- Test: unit tests in `src/mcstatus.rs` `mod tests`

**Interfaces:**
- Produces (Rust):
  - `pub fn favicon_png(v: &serde_json::Value) -> Option<Vec<u8>>` — only `data:image/png;base64,` prefix, decoded length ≤ 65_536, PNG magic `\x89PNG` checked; else `None`.
  - `pub async fn ping_with_icon(client, server_uuid, host, port, timeout) -> (StatusResponse, Option<Vec<u8>>)`; `ping` becomes a wrapper returning `.0` (per-server route and `StatusResponse` unchanged).
  - `pub fn fleet_key(server: Uuid) -> String` = `"h0rizon::fleet-status::{server}"`, TTL 120 s, value `FleetEntry { status: StatusResponse, checked_at: i64, has_icon: bool }`.
  - `pub fn icon_key(server: Uuid) -> String` = `"h0rizon::server-icon::{server}"`, TTL 86_400 s, value base64 `String`.
- Produces (HTTP):
  - `GET /api/admin/h0rizon/servers/status` → `{ servers: [{ uuid, reachable, players_online, players_max, version, has_icon, checked_at }] }`. For each target from `targets()`: use the fleet entry if `checked_at` is < 60 s old; else ping (Semaphore 8, timeout 3 s) only if Wings reports it running (skip: `reachable:false` without ping when the node's resources say not running or the node is unreachable). Writes `fleet_key` and, when present, `icon_key`.
  - `GET /api/admin/h0rizon/servers/{uuid}/icon` → `image/png` body, header `Cache-Control: private, max-age=300`; 404 when `icon_key` is empty.
  - Both: `permissions.has_admin_permission("servers.read")?`.

- [ ] **Step 1:** Write tests `favicon_ok`, `favicon_rejects_jpeg_prefix`, `favicon_rejects_oversize` (65_537 bytes), `favicon_rejects_non_png_magic`, `fleet_key_format`.
- [ ] **Step 2:** Run in `upstream/` after copying (see Task 4 step 5 for the copy) or directly with `cd extension/com_ofekassiag_h0rizon && SQLX_OFFLINE=true cargo test favicon` → FAIL.
- [ ] **Step 3:** Implement the functions and the `mod fleet` routes following the `mod wizard` pattern (`routes/admin.rs:189-246`, nesting at `:444-446`). Read the node's running state from the same per-node resources call `useNodesLive` uses on the web side (Wings `/api/servers` resources via the node's `api_client`); if that call fails, ping anyway.
- [ ] **Step 4:** Run the tests → PASS; `cargo check` with 0 warnings.
- [ ] **Step 5:** Commit `Extension 1.4: fleet status and server icon admin routes`.

### Task 4: Extension — saved views, version bump, copy into the fork

**Files:**
- Create: `extension/com_ofekassiag_h0rizon/migrations/20261123000000_h0_server_views/{up.sql,down.sql}`
- Modify: `src/routes/admin.rs` (new `mod views`, nested at `/views`), `Cargo.toml` (version `1.4.0`), `upstream/Cargo.lock` (same version), `extension/README.md` ("What v1.4 adds"), `docs/FORK_PATCHES.md:10` (v1.4.0)
- Copy: `rsync -a --delete --exclude target extension/com_ofekassiag_h0rizon/ upstream/backend-extensions/com_ofekassiag_h0rizon/`

**Interfaces:**
- Table: `h0_server_views (id uuid primary key default gen_random_uuid(), user_uuid uuid not null references users(uuid) on delete cascade, name text not null check (char_length(name) between 1 and 60), query jsonb not null, shared boolean not null default false, created timestamptz not null default now())`, index on `user_uuid`.
- Routes (all `servers.read`; activity log `h0rizon:views.create|update|delete`):
  - `GET /api/admin/h0rizon/views` → `{ views: [{ id, name, query, shared, mine, owner_username }] }` (own + `shared = true` of others).
  - `POST /api/admin/h0rizon/views` body `{ name, query, shared? }` → the view; 400 when the query JSON > 4096 bytes, has keys outside `search,states,nodes,eggs,group,sort`, or the user already has 50 views.
  - `PATCH /api/admin/h0rizon/views/{id}` body `{ name?, shared? }` and `DELETE /api/admin/h0rizon/views/{id}` → 404 unless `user_uuid` is the caller.
- Rust: `fn validate_query(v: &serde_json::Value) -> Result<(), &'static str>`.

- [ ] **Step 1:** Write tests `validate_query_ok`, `validate_query_unknown_key`, `validate_query_too_big`, `validate_query_not_object`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement migration, `mod views`, version bump, docs lines.
- [ ] **Step 4:** Copy into `upstream/` with the rsync above, then `cd upstream && SQLX_OFFLINE=true ~/.cargo/bin/cargo test --locked -j 2 -p com_ofekassiag_h0rizon` → all pass (paste the `test result:` line). If sqlx offline data is needed for new queries, use `sqlx::query` (unchecked), as the wizard module does.
- [ ] **Step 5:** Commit `Extension 1.4: saved server views`.

### Task 5: Web data hooks

**Files:**
- Create: `web/src/features/admin/servers/data.ts`, `web/src/features/admin/servers/data.test.tsx`
- Modify: `web/src/test/msw.ts` (default handlers: status → `{servers:[]}`, views → `{views:[]}`, icon → 404)

**Interfaces:**
- Consumes: `h0json` from `api.ts:215`.
- Produces:
  - `type FleetStatus = { uuid: string; reachable: boolean; players_online: number|null; players_max: number|null; version: string|null; has_icon: boolean }`
  - `useFleetStatus(): Map<string, FleetStatus>` (key `['admin','servers','status']`, refetch 30 s, `retry:false`; 404/403 → empty map, no toast)
  - `iconUrl(uuid: string): string` = `/api/admin/h0rizon/servers/${uuid}/icon`
  - `type SavedView = { id: string; name: string; query: ViewQuery; shared: boolean; mine: boolean; owner_username: string }`
  - `useSavedViews(): { views: SavedView[]; available: boolean; create(name: string, q: ViewQuery, shared: boolean): Promise<void>; rename(id: string, name: string): Promise<void>; share(id: string, on: boolean): Promise<void>; remove(id: string): Promise<void> }` (`available` false on 404/403)
  - `useSamples(uuidShort: string | null): { cpu: number[]; mem: number[] }` — polls `GET /api/client/servers/{server}/resources` every 10 s while non-null, keeps the last 60 samples in a ref (10 min), resets when the id changes.
  - `useServerSoftware(uuidShort: string, enabled: boolean): { label: string|null; update: string|null }` — fetches `GET /api/client/servers/{server}` and its startup variables, then reuses `useSoftwareUpdate` (`web/src/features/settings/sectionsServer.tsx:409`); `update` is e.g. "Build 233" or "1.21.4"; disabled → both null.

- [ ] **Step 1:** Tests: status 404 → empty map and `useSavedViews().available === false`; status 200 → map has the uuid with `players_online: 12`; `useSamples` keeps at most 60 values (feed 61 mocked responses with fake timers).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `Admin › All servers: data hooks for fleet status, icons, saved views, samples, software`.

### Task 6: Sentence header and segmented bar

**Files:**
- Create: `web/src/features/admin/servers/Sentence.tsx`, `SegmentBar.tsx`, `RollingNumber.tsx`; tests in `web/src/features/admin/servers/Sentence.test.tsx`

**Interfaces:**
- Consumes: `summary`, `sentenceParts`, `segments`, `ViewQuery` (Task 2); `SavedView`, `useSavedViews` (Task 5).
- Produces: `<Sentence rows={Row[]} query={ViewQuery} onQuery={(q: ViewQuery) => void} views={SavedView[]} viewsAvailable={boolean} onApplyView={(v: SavedView) => void} />`, `<SegmentBar rows={Row[]} selected={string|null} onOpen={(uuid: string) => void} />`, `<RollingNumber value={number} />`.

Behaviour: each phrase is a `button` with `aria-pressed`; dashed underline, solid when active; "N nodes" opens a DropdownMenu of nodes (checkboxes); "need you" phrase uses destructive colour when > 0. Up to 5 own views inline after "Views:", the rest plus "Shared by admins" (read-only, "Copy to my views") under "more". RollingNumber animates digit columns with `transform: translateY` over 300 ms. SegmentBar: 4 px segments, 3 px gap, Tooltip with server name, click opens the sheet; buckets above 120.

- [ ] **Step 1:** Tests: clicking "18 are running" calls `onQuery` with `states:['running']`; clicking it again clears it; with 0 attention the text "nothing needs you" is not a button; views hidden when `viewsAvailable` false; 6 own views → 5 inline + "more".
- [ ] **Step 2–4:** fail → implement → pass (`npm test -w web -- Sentence`).
- [ ] **Step 5:** Commit `Admin › All servers: sentence header, segmented bar, rolling numbers`.

### Task 7: The table, restyled

**Files:**
- Create: `web/src/features/admin/servers/FleetTable.tsx`, `ServerCell.tsx` (logo + name + id·node), `StatusBadge.tsx`, `SoftwareBadge.tsx`, `OwnerCard.tsx`, `ShadMenu.tsx` (renders DS `MenuEntry[]` as shadcn DropdownMenu or ContextMenu items with lucide icons), `usePendingPower.ts`; tests `FleetTable.test.tsx`

**Interfaces:**
- Consumes: Task 1 primitives; `Row`, `useServerActions` (`menu`, `bulkPower`); `FleetStatus`, `iconUrl`, `useServerSoftware` (Task 5); `groupRows`, `emptySentence` (Task 2).
- Produces:
  - `<FleetTable rows={Row[]} query={ViewQuery} onQuery selected={Set<string>} onSelect={(next: Set<string>) => void} openId={string|null} onOpen={(uuid: string) => void} sheetOpen={boolean} status={Map<string, FleetStatus>} actions={ReturnType<typeof useServerActions>} pending={PendingPower} />`
  - `usePendingPower(): { pending: Map<string, 'starting'|'restarting'|'stopping'|'killing'>; run(list: AdminServer[], action: Power): Promise<void> }` — sets pending, calls `power()`, clears when the row's state changes or after 60 s; on error clears and toasts.
  - `<StatusBadge row={Row} pending?={…} />`, `<SoftwareBadge eggName={string} version={string|null} jarIcon={string|null} />`, `<OwnerCard owner={AdminServer['owner']} count={number}>{trigger}</OwnerCard>`.

Behaviour: columns Select · Server · Status · Software (+ Update / N instances badges) · Players · Owner · Address · Memory · ⋯; Owner and Address hidden while `sheetOpen`. Logo: `<img src={iconUrl(uuid)}>` only when `status.get(uuid)?.has_icon`, else monogram (`ini()` + `hue()` background). Jar icon: MCJars type icon by `serverTypeLabel(egg.name)` slug via `useMcTypes`. Update badge only on the first 10 running rows of the page (`useServerSoftware(..., true)`). Instances badge when `isMultiInstance(s)` (`@h0/core/minecraft/gameRoot`, reads `startup`), count from `loadInstances(uuid_short)` (`web/src/features/instances/api.ts:47`, query key `instancesKey`, staleTime 5 min) only on the first 10 such rows of the page, links to `/servers/$id/instances`. Below 640 px the table renders as a list (logo, name, one line "12 / 40 players · Paper 1.21.4" or the status badge, ⋯); long-press is not added (not picked). Right-click a row → ContextMenu with `actions.menu(s)`. Row flash: when a row's `st.key` differs from the previous render, add `data-flash` for 600 ms. Single click opens the sheet; double-click and Enter open the server. Empty state uses `emptySentence` + "Clear filters"; first run "No servers yet." + Create server. Long names truncate with `title`.

- [ ] **Step 1:** Tests: right-click a row shows "Restart"; after choosing Restart the badge reads "Restarting…" until the mocked resources return `running`; when the mocked power POST fails the badge reverts and a toast "Couldn't restart survival" appears; hovering the owner shows the email and "2 servers"; filters matching nothing show "No servers on node2 are stopped."; a 300-character name renders with `title` and the row height is unchanged (class check).
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5:** Commit `Admin › All servers: restyled table with logos, badges, players, owner card, context menu, instant power feedback`.

### Task 8: The Focus sheet

**Files:**
- Create: `web/src/features/admin/servers/FocusSheet.tsx`, `Sparkline.tsx`; tests `FocusSheet.test.tsx`

**Interfaces:**
- Consumes: Task 1 `Sheet`; `useSamples`, `useServerSoftware`, `FleetStatus` (Task 5); `StatusBadge`, `SoftwareBadge`, `ShadMenu`, `usePendingPower` (Task 7); `fix()` logic from `ServerList.tsx:74-98` (move it to `serverFleet.tsx` as `export function fixFor(s: AdminServer, a: Actions): { why: string; label: string; on: () => void } | null`).
- Produces: `<FocusSheet rows={Row[]} openId={string|null} onOpenId={(id: string|null) => void} status={Map<string, FleetStatus>} actions={…} pending={…} />`, `<Sparkline values={number[]} max?={number} />`.

Behaviour per spec Goal 4 and mockup `sheet-v1.html`: header ↑ ↓, "n of N" (position in `rows` = the current table order), close; logo 52 px, name, owner · id; badges; the sentence ("Running for X with A of B players on node."; omit the players clause when unknown); "Usage · last 10 min" (CPU, Memory sparklines; Disk meter); "Details" (Address with copy, Node · location, Egg, Limits); checks (Online; last backup only if known); footer Restart, Stop, ⋯, Open server →; hints. Stopped → no sparklines, Start primary (success colour). Needs-you → fix block from `fixFor`. Keyboard ↑/↓ (clamped at the ends), Enter opens, Esc closes. Width 400 px ≥ 1100 px viewport (pushes the table); overlay below 1100 px; full screen below 640 px with horizontal swipe (pointer events, 60 px threshold) for next/previous and swipe-down to close. If `openId` leaves `rows`, call `onOpenId(null)`.

- [ ] **Step 1:** Tests: opening survival shows "3 of 24"-style position and "12 of 40"; ↓ on the last row stays put; removing the open row from `rows` closes the sheet; stopped server shows "Start" and no "Usage"; install-failed shows "See the log"; Esc closes.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5:** Commit `Admin › All servers: Focus sheet`.

### Task 9: Pill action bar

**Files:**
- Create: `web/src/features/admin/servers/PillBar.tsx`; tests `PillBar.test.tsx`

**Interfaces:**
- Consumes: Tooltip, DropdownMenu, Popover (Task 1); `useServerActions` (`bulkPower`, `ask`-backed entries, `transfer`, `moveToH0`); `useSavedViews().create`.
- Produces: `<PillBar selected={AdminServer[]} onClear={() => void} attention={number} onCreate={() => void} onSearch={() => void} onShowAttention={() => void} onSaveView={(name: string, shared: boolean) => Promise<void>} onCopyLink={() => void} actions={…} />`

Look (mockup `pill-v1.html`): fixed, bottom 22 px, centred on the table area; outer ring `p-1 rounded-full border border-white/8 bg-white/3 shadow`; inner `rounded-full bg-[#161618] border border-white/7 p-1`; buttons 40 px round, 20 px lucide icons (`Plus, Search, Share2, Bell`; bulk: `Play, RotateCcw, Square, Ban, ArrowRight, Trash2, X, Ellipsis`); count bubble 19 px white with 2 px ring. Page mode ↔ bulk mode when `selected.length > 0`; width transition 200 ms `--ease-out`. Every button `aria-label` + Tooltip with shortcut. Share opens a Popover: "Save as a view" (name field, Share with admins switch) and "Copy link". "Copy link" copies `location.href` (the URL carries `state`). `/` key focuses search. Phone: `bottom: calc(env(safe-area-inset-bottom) + 72px)` to clear the bottom nav.

- [ ] **Step 1:** Tests: with nothing selected the toolbar has buttons "Create server", "Search", "Share", "Needs you (2)"; selecting 3 rows shows "3 selected" and "Delete"; Delete opens the existing confirm dialog; ✕ clears selection; bell hidden count at 0.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5:** Commit `Admin › All servers: pill action bar (page and bulk modes)`.

### Task 10: Assemble the page, tests, visuals, docs

**Files:**
- Modify: `web/src/features/admin/ServerList.tsx` (becomes the composition: `<div className="h0-shad">` Sentence, SegmentBar, toolbar, FleetTable, FocusSheet, PillBar, `a.dialogs`; header buttons removed; `create=1` kept); delete the now-unused Triage CSS block "Admin › All servers" in `web/src/index.css` only if no other page uses its classes (grep first)
- Modify: `web/src/features/admin/Admin.test.tsx:728-800` (rewrite the 5 All-servers cases against the new markup: sentence filter replaces the legend; Needs-you rows found in the group "Needs you"; group by node folds; empty panel "No servers yet."; plus `:401` "filters servers by state and suspends one" via the sentence)
- Modify: `tools/visual/servers.mjs` (open the sheet in `demo`; select 3 rows in one shot; mock the three new routes; keep states demo, worst, empty, one, huge, error, phone, light, RTL, zoom 200; axe must be clean)
- Modify: `docs/DESIGN_GAPS.md` (new section "Admin › All servers (Focus)"), `docs/SOURCE_OF_TRUTH.md` (D-039 row: this page on shadcn + ReUI under `.h0-shad`, supersedes D-037 for its look; extension 1.4 routes), `docs/FEATURES.md`, `docs/CHANGELOG.md` (top entry), `docs/STATUS.md`, `docs/DESIGN_SYSTEM_CATALOG.md` (ui-shad folder)

- [ ] **Step 1:** Rewrite the Admin.test cases; run `npm test -w web -- Admin` → FAIL against the old page.
- [ ] **Step 2:** Compose `ServerList.tsx`; run `npm run typecheck && npm run lint && npm test` → PASS (paste the Vitest summary line).
- [ ] **Step 3:** `npm run build && (cd tools/visual && ./run.sh servers.mjs out/servers/)` → exit 0, axe "0 serious/critical"; look at `demo.png`, `worst-phone.png`, `worst-1024.png` and compare with the mockups.
- [ ] **Step 4:** Update the docs listed above.
- [ ] **Step 5:** Run the `verifier` agent (typecheck, lint, tests, build, cargo test, plan-vs-diff) and the `reviewer` agent (opus) on the extension and the page; fix and re-run until both pass.
- [ ] **Step 6:** Commit `Admin › All servers: the Focus view` and push the branch.

### Task 11: Deploy and clean up (owner OK given 2026-11-23: "you got OK to all")

- [ ] **Step 1:** Merge the branch into `main` (fast-forward or merge commit), push.
- [ ] **Step 2:** `deploy/deploy-panel.sh` from the main checkout → it runs its checks, smoke test and auto-rollback; paste its final status line and the new image tag. Confirm `GET /api/admin/h0rizon/servers/status` answers 200 for an admin session (or 401 unauthenticated, not 404) and `npm run gen:api` adds the new paths.
- [ ] **Step 3:** Remove the temporary `ofekassiag.com` Caddy block: restore `/etc/caddy/Caddyfile.bak-20261123-214316`, `caddy validate`, `systemctl reload caddy`, check `https://panel.ofekassiag.com/` = 200. Stop the brainstorm server (`stop-server.sh .superpowers/brainstorm/1874092-1795470065`).
- [ ] **Step 4:** Record the deploy in `docs/CHANGELOG.md` and `docs/SOURCE_OF_TRUTH.md` (owner action table: image tag, rollback `deploy/rollback-panel.sh`); commit and push.
