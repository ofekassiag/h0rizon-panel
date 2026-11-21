# H0rizon rebuild plan: one new frontend for everything

Status: **Approved to implement 2026-11-15** (owner: "implement the plan"). **v1 retired the same day** (D-024): its
code is in `/home/ubuntu/h0rizon-v1/`. **Progress:** M0 done; **M1 done and live on panel.ofekassiag.com (2026-11-15)**; **M2 built (2026-11-16)**, its exit check (console live on Halevi, read only) still waits for the owner.

Tags: **[Verified: source]** checked in this session against the named source · **[Proposed]** a design choice in
this plan · **[Unverified]** believed true, must be checked in the milestone that needs it.

Sources read: `CLAUDE.md`, `docs/HOW_IT_WORKS.md`, `docs/STATUS.md`, `docs/FEATURES.md`, `docs/SOURCE_OF_TRUTH.md`,
`docs/PITFALLS.md`, `ADMIN_PLAN.md`, `MARKETPLACE_PLAN.md`, the design system (then the artifact version
1794769685-27c7; since 2026-11-15 the owner's zip in `design-system/`, same tokens and stylesheet, D-026), the live `/openapi.json` (547 paths on 2026-11-15), the Calagopus panel and Wings sources at
`release-1.2.9` (`/home/ubuntu/h0rizon-dev/`), and the Calagopus docs MCP server.

Owner answers given before writing (2026-11-15):
1. The **new app sits at the root of panel.ofekassiag.com**. (First answer: the current app moves to `/v1`. Later the
   same day the owner retired v1 instead, see 5.)
2. Local Windows nodes are for **any user, on their own PC**, run from the Tauri app. It is a **later, future phase**.
3. **Design-system extras are in phase 1** (health score, world map, notifications, creator follow, Hebrew and so on).
4. The desktop app is **for the owner only for now**. Sharing it with other people is a future step.
5. **v1 retires now** and moves to a different file space (`/home/ubuntu/h0rizon-v1/`); panel. redirects to old.
   until the new app ships. The new app is built **from zero**, but may **copy proven logic and tests** from v1.

Contents: [1 Goals](#1-goals-and-non-goals) · [2 Parity inventory](#2-parity-inventory) ·
[3 Architecture](#3-architecture-of-the-new-web-app) · [4 Phase 1: web](#4-phase-1-web) ·
[5 Phase 2: desktop](#5-phase-2-desktop-app-tauri-v2) · [6 Phase 3: nodes](#6-phase-3-nodes) · [7 Risks](#7-risks) ·
[8 Owner approvals](#8-every-point-that-needs-the-owners-approval) · [9 Open questions](#9-open-questions) ·
[10 Cross-cutting details](#10-cross-cutting-details) · [11 Docs](#11-docs-during-the-rebuild)

---

## 1. Goals and non-goals

### Goals
- **One new web app** replaces the retired H0rizon v1 and, for daily use, the stock Calagopus UI on
  old.ofekassiag.com. It covers the user side and the admin side. [Proposed]
- It looks and behaves like the design system artifact. Where `design/` in the repo disagrees, the artifact wins.
- Stack: TypeScript, React, Zustand (client state), TanStack Query (server state), Tailwind CSS, Vite, Biome.
  API types stay generated from `/openapi.json`.
- Calagopus panel and Wings stay the backend and the source of truth. H0rizon is a fork of the Calagopus panel
  (D-035, owner 2026-11-21): our app replaces the stock UI in the panel build, and our only backend code stays the
  extension `com.ofekassiag.h0rizon`, compiled in.
- Migration was gradual, section by section, with a rollback at every step; since the fork cutover (2026-11-21)
  every release is a panel image deployed by `deploy/deploy-panel.sh`.
- old.ofekassiag.com was retired at the fork cutover (2026-11-21): it redirects to panel. (CLAUDE.md rule 8).
- Phase 2: the same frontend as a Tauri v2 desktop app, Windows first.
- Phase 3: remote nodes onboarding in the UI now; user-owned local Windows nodes later.

### Non-goals
- No change to Wings source. Upstream panel files change only when there is no other way, each listed in
  `docs/FORK_PATCHES.md` (CLAUDE.md rule 6).
- No second backend, database or user system. New server-side logic goes into the extension only.
- No billing.
- No bundled local Calagopus panel on Windows (see [§5.1](#51-which-desktop-model)).
- No offline "local test server" outside Calagopus (see [§6.3 option D](#option-d-minecraft-as-a-plain-java-process)).
- The desktop app is not published to other people in this plan's first pass (owner answer 4).

---

## 2. Parity inventory

How to read the table:
- **Stock** = a page in the stock Calagopus UI (`frontend/src/routers/routes/*.ts` and `pages/` in panel
  `release-1.2.9`) [Verified: source].
- **v1** = the retired H0rizon SPA (`/home/ubuntu/h0rizon-v1/docs/FEATURES.md`) [Verified: that file].
- **DS** = the design-system screen or component that draws it [Verified: artifact README "Screens and flows" and
  component list].
- **Gap** says what is missing. "DS gap" means no DS screen exists yet, so it is assembled from DS templates and
  components (Table, Tabs, Dialog, EmptyState, AdminStates T1–T5) and the owner reviews it. "Backend gap" means the DS
  shows something no API offers today.
- Extension routes marked [Proposed] do not exist. Every other route named here is in the live `/openapi.json`
  [Verified: openapi.json 2026-11-15].

### 2.1 Signed out and account

| Feature | Stock | v1 | DS | Data | Gap |
|---|---|---|---|---|---|
| Sign in (password, TOTP, email code, recovery) | yes | yes | LoginPage, TwoFactorStep | `/api/auth/login*` | none |
| Passkey sign in | yes | yes (panel. only) | LoginPage ("passkey first") | `/api/auth/login/security-key*` | none |
| OAuth sign in | yes | hands off to old. | LoginPage | `/api/auth/oauth*` | build natively in new app [Proposed] |
| Register, forgot, reset password | yes | yes (reset on old.) | LoginPage, Captcha | `/api/auth/register`, `/api/auth/password/*` | reset page must move to new app before old. retires |
| Verify email link | yes | on old. via Caddy | none | `/api/auth/email` | DS gap (small page); needed before old. retires |
| Turnstile captcha | yes | yes | Captcha | `/api/settings` | none |
| Account gates (verify email, required 2FA) | yes | yes | none | client account | DS gap: build from EmptyState + Dialog |
| Profile, password, email, avatar | yes | yes `/me` | none | `/api/client/account*` | DS gap: settings form (AdminSettings pattern) |
| 2FA setup, recovery codes | yes | yes | TwoFactorStep (sign-in only) | account two-factor | DS gap for setup screen |
| Security keys | yes | yes | none | `account/security-keys*` | DS gap |
| API keys | yes | yes | none | `account/api-keys*` | DS gap |
| SSH keys | yes | yes | none | account ssh-keys | DS gap |
| Command snippets | yes | yes | none | account snippets | DS gap |
| OAuth links | yes | old. only | none | account oauth links [Unverified path] | v1 gap; DS gap |
| Sessions | yes | yes | none | account sessions | DS gap |
| Shortcuts page | yes | `?` overlay | Kbd, Menu footers | none | DS gap |
| Account activity | yes | yes `/activity` | Item rows, Table | account activity | none |
| Preferences: theme, privacy mode, notifications | partly | yes | ThemePicker (Dark, Light, **Charcoal**) | browser storage | Charcoal is new |
| Language (Hebrew, RTL) | stock has translations | no | Hebrew component | none | **extra**: i18n + Hebrew copy |

### 2.2 Home, global

| Feature | Stock | v1 | DS | Data | Gap |
|---|---|---|---|---|---|
| Server list, groups, search, bulk power | yes | yes | HomeOverview, ServerCard | `/api/client/servers`, groups | none |
| Other users' servers (admin) | yes | yes | HomeOverview "Shared with me" | `other=true` | none |
| Stat tiles, usage across servers | no | partly | HomeOverview, StatTiles, UsageChart | resources, `resources/history` | none |
| Needs attention, Updates, Picks, Coming up | no | no | HomeOverview | market engine (ext v0.7), schedules | **extra** |
| UptimeBar, ActivityHeatmap ("when people play") | no | no | UptimeBar, ActivityHeatmap | `resources/history` states; `h0_player_samples` (ext v0.3) | **extra** |
| First run "Get started" | no | yes | Questionnaire, EmptyState | quota (ext) | none |
| New server (self-serve) | admin only | yes (ext v0.2) | NewServerDialog, SetupProgress | `/api/client/h0rizon/servers` | DS adds a software step (see Instances) |
| Command palette | yes (quick actions) | yes | CommandPalette (scopes, preview, `>` console mode) | many | console mode is new |
| Notifications | no | browser notifications only | NotificationCenter | none | **extra, backend gap** |
| Announcements | yes | yes | Alert | `/api/announcements` | none |
| Marketplace v2 (home, category, item, creator, library, collections, compare, reviews, reports, publish, presets) | no | yes (ext v0.6–v0.9) | MarketplaceHome, MarketCard, MarketItemPage, CreatorProfile, InstallDialog, DetailDialog, PresetApplyDialog, PresetPublishWizard | `/api/client/h0rizon/market/*` | Creator **Follow** is an extra (backend gap) |
| Desktop notifications, offline banner, PWA manifest | no | yes | Toast | browser | none |

### 2.3 Server pages

DS NavBar for a server: Overview, Files (Browse · Backups · Trash), Players, Content, Instances, Schedules, Settings;
More holds Properties, Worlds, Databases, Network, Activity [Verified: NavBar README]. ServerSettings also holds
startup, databases, network, firewall, mounts, automation, trash, SFTP, users and reinstall [Verified: ServerSettings
README]. The new app follows that layout. Old URLs redirect to the new homes.

| Feature | Stock | v1 | DS | Data | Gap |
|---|---|---|---|---|---|
| Overview + console, power, stats, EULA/Java prompts | yes | yes | ServerOverview, Console, CommandInput, StatTiles, UsageChart, Marker | WS, `…/power`, `…/command`, `resources/history` | Marker events in the log are new |
| Pop-out console | yes | yes | none | WS | DS gap (chrome-less Console) |
| Resource history | yes | yes | UsageChart, NetworkChart, UptimeBar | `resources/history` | none |
| Console share (mclo.gs), level filter, completion | no | yes | ToggleGroup, Console | mclo.gs | none |
| Health score + dialog | no | no | HealthScore, HealthScoreDialog | crashes, memory, CPU, backups, updates; **TPS** | **extra**; TPS has no API (see §4.6) |
| Lock banner, setup gate, 409 handling | yes | yes | SetupProgress, Alert | WS + `settings/install/*` + ext v0.4 | none |
| Files: browse, ops, upload (resumable), editor, drafts, search, details, chmod, links, mass rename, drag-move, clipboard | yes | yes | FileManager | `files/*` | none |
| Files: VS Code-style editor (tree, tabs, minimap) | no | no | FileManagerAdvanced, FileTree, CodeBlock | `files/*` | **extra** (frontend only) |
| File history / diff | yes | yes (revisions) | none | file history | DS gap for diff view |
| SQLite browser, large-file viewer, image, gz logs | SQLite yes | yes | none | `files/sqlite-query`, `files/lines` | DS gap (viewer pages) |
| Trash | yes | yes | Files › Trash tab | trash routes | none |
| Backups, groups, system backups, browse, export | yes | yes | Backups (tab of Files) | `backups*` | "automatic backup settings" maps to schedules [Proposed] |
| Players (online, whitelist, ops, bans, known) | no | yes | Players | console + files + ext v0.1 | ping bars and world per player: **backend gap** (no source) |
| Properties editor, MOTD preview | no | yes | ServerSettings › Configuration, General (MOTD) | files | none |
| bukkit.yml, spigot.yml, paper-global.yml controls | no | no | ServerSettings › Configuration | files | **extra** (frontend parsing) |
| Worlds list, import, download, delete, server icon | no | yes | Worlds, ServerSettings › General | files | none |
| World map, dimensions, pre-generation, game rules | no | no | Worlds | region files, console | **extra** (see §4.6) |
| Content (installed plugins/mods, updates, enable/disable, load status) | no | yes (ext v0.7 Content tab) | Content | ext engine | enable/disable and boot-log load status are **extra** |
| Instances (create, switch, duplicate, backup, delete) | no | yes | Instances, InstanceWizard, ServerDialogs, SoftwarePicker | files + reinstall (ADR 0007) | switch history, Proxy "Connect servers" are **extra** |
| Schedules (9 triggers, 33 steps, conditions, templates, import/export) | yes | yes | Schedules (timeline, editor dialog) | `schedules*` | timeline, last 5 runs, "Best time to restart" are **extra** |
| Subusers, presets, ignored files | yes | yes | ServerSettings › Users, PermissionMatrix | `subusers*` | none |
| Network: allocations | yes | yes | ServerSettings › Network | `allocations*` | none |
| Network: firewall | yes | yes | ServerSettings › Network | `firewall*` | none |
| Network: connections (private network) | yes | yes (node not on it) | none | `…/tunnel*` | DS gap |
| Startup (command, image, variables) | yes | yes | ServerSettings › Startup, Java & image | `startup*` | JVM flags preset maps to egg variables only [Unverified per egg] |
| Software: current build, "Build N is out", keep builds updated | no | detection only | ServerSettings › Software | ext catalog | **extra** |
| Settings: rename, timezone, auto-start, auto-kill, trash, SFTP, reinstall, debug info | yes | yes | ServerSettings | `settings*` | none |
| Automation: "stop when empty for N minutes" | no | no | ServerSettings › Automation | none | **extra, backend gap** |
| Move to another node | admin | no | ServerSettings › Danger zone | admin transfer only | admins only; hidden for users |
| Databases (classic, managed, browse tables) | yes | yes | ServerSettings › Databases, ServerDialogs | `databases*` | none |
| Mounts, devices | yes | not built (0 here) | ServerSettings › Mounts | `mounts*`, `devices*` | v1 gap; devices: DS gap |
| Server activity, CSV export | yes | yes | Item, Table, Pagination | `activity` | none |
| Open in VS Code | yes | yes | none | `vscode://` | none |

### 2.4 Admin

DS covers admin with AdminSidebar, AdminOverview (T4), AdminServerList (T1), AdminServerDetail (T2), AdminSettings
(T3), AdminStates (T5), AdminCreateServer, AdminDialogs, AdminModeration, AdminSearch, AdminStatusBadges,
PermissionMatrix [Verified: artifact]. Sections without their own screen are built from those templates.

| Section | Stock admin | v1 | DS | Data | Gap |
|---|---|---|---|---|---|
| Overview dashboard, health, updates | yes (home) | no | AdminOverview | `/api/admin/stats/*`, `system/*` | players chart uses ext v0.3 samples |
| Alerts, global admin search | no | no | AdminSearch | many lists | **extra**; dashboard roll-ups may need ext [Proposed] |
| Servers: list, create, detail tabs, transfer, suspend, delete | yes | no | AdminServerList, AdminServerDetail, AdminCreateServer | `/api/admin/servers*` | "Impersonate" has **no core route** [Verified: openapi has no impersonate path]; drop it |
| Users, roles, OAuth links | yes | no | T1/T2, PermissionMatrix | `/api/admin/users*`, `roles*` | DS gap for user detail (template) |
| Nodes: overview, config, pairing, enrollment, allocations, servers, transfers, backups, mounts, devices, DB hosts, stats, logs, tunnel, upgrade | yes | no | T1/T2, AdminDialogs (reveal-once secret) | `/api/admin/nodes*` (52 paths) | node onboarding wizard is new (§6.2) |
| Locations | yes | no | T1 + Dialog | `/api/admin/locations*` | DS gap (template) |
| Nests, eggs, variables, install script, config files, import, egg repositories, egg configurations | yes | no | T1/T2, CodeBlock | `/api/admin/nests*`, `egg-repositories*`, `egg-configurations*` | "Import H0rizon egg" card is new |
| Database hosts, agent hosts, agent templates | yes | no | T1/T2 | `database-hosts*`, `database-agent-*` | DS gap (template) |
| Mounts, devices | yes | no | T1 + Dialog | `mounts*`, `devices*` | DS gap (template) |
| Backup configurations, system backup policies, runs | yes | no | T1/T2, BarChart | `backup-configurations*`, `system-backup-policies*` | DS gap (template) |
| Settings: application, metadata, users, servers, email + templates, captcha, passkeys, rate limits, storage, activity, updates, telemetry | yes | no | AdminSettings | `/api/admin/settings`, `system/email/*` | none |
| OAuth providers | yes | no | AdminSettings | `/api/admin/oauth-providers*` | none |
| Announcements | yes | no | AdminSettings (editor + preview) | `/api/admin/announcements` | none |
| Assets | yes | no | none | `/api/admin/assets*` | DS gap |
| Extensions (list, logs, rebuild, restart) | yes | no | System tab | `/api/admin/extensions*` | rebuild/restart stay owner-only actions; show, don't automate |
| Admin activity | yes | no | T1 | `/api/admin/activity` | none |
| Self-serve, CurseForge key | no | yes `/manage/selfserve` | AdminSettings | `/api/admin/h0rizon/*` | none |
| Marketplace moderation, featured, flags | no | yes (ext v0.9) | AdminModeration | `/api/admin/h0rizon/market/*` | none |
| First-time setup (OOBE) | yes | no | Questionnaire | settings routes | Low priority: OOBE is complete on this panel [Verified: SOURCE_OF_TRUTH]. Build last |

### 2.5 Gaps the other way (built today, not in the DS)
SQLite browser, line viewer, gz log viewer, image viewer, file diff, pop-out console, account pages (keys, sessions,
snippets, security keys, API keys), account gates, private-network connections, devices, locations, DB hosts,
mounts, assets, OOBE. Each gets a screen assembled from DS parts in the milestone that ships it. Before it ships,
the owner sees a screenshot and can ask for a DS screen first. [Proposed]

---

## 3. Architecture of the new web app

### 3.1 Repository layout [Proposed]
npm workspaces in this repo:
```
packages/core/   framework-free logic (parsers, socket client, permissions, API client), ported from v1 where proven
packages/ds/     the component library built from the artifact (tokens, CSS, React components, gallery)
web/             the new app (Vite)
desktop/         Tauri v2 shell (phase 2)
tools/visual/    Playwright + axe harness for the new app (setup ported from v1)
```
v1 is not in this repo. `/home/ubuntu/h0rizon-v1/` is read-only; code is copied from it and adapted, never imported.

### 3.2 What to copy from v1 and why
Paths below are in `/home/ubuntu/h0rizon-v1/frontend/src/`. Copy, adapt to the new structure, keep the tests.

| Copy | Why |
|---|---|
| `lib/api/client.ts`, `scripts/gen-api.mjs` (D-009 `$ref` fix-ups, TS 5.9 pin) | typed client from the live spec already works and handles the 1.2.9 spec gaps |
| `lib/ws/ServerSocket.ts`, `features/servers/socket.tsx` event parsing | generation-safe reconnect and token refresh took real debugging (PITFALLS) |
| `lib/minecraft/*` (properties, MOTD, players, software detection, commands) | pure logic with tests; software detection rules are subtle |
| `lib/console/*`, `lib/ansi.ts`, `lib/redact.ts`, `lib/mclogs.ts` | pure, tested |
| `lib/startup/rules.ts`, `lib/schedules/*`, `lib/firewall.ts`, cron helpers | mirror Calagopus validation exactly |
| `lib/permissions.ts` (`can()`, `*`, role permissions) | matches stock semantics |
| `features/files/uploads.ts`, drafts, mass rename, clipboard logic | resumable protocol verified against a faithful fake node |
| `features/instances/model.ts`, `api.ts`, `gameRoot.tsx` | rule 7 safety (`truncate_directory: false`) and game-root rules |
| `lib/market*.ts`, `lib/api/h0rizon.ts` (feature detection) | extension contracts and fallbacks |
| `lib/webauthn.ts`, Turnstile loader | verified in a real browser |
| About 100 test files | they pin exact API calls; they move with the code |
| `tools/visual/` and its fixtures | the only real-browser check; reused for the new app |
| `deploy/*` scripts | in this repo; rewritten for `web/` in M0 (rule 10) |

Not copied: every component, page, the shell and the CSS. They follow the old design, not the artifact.

### 3.3 Stack choices [Proposed]
| Need | Choice | Reason |
|---|---|---|
| Router | **TanStack Router** | typed path and search params (the file manager uses many: `?edit=`, `?lines=`, `?image=`); `beforeLoad` for permission gates; loaders that prefetch TanStack Query. Fallback: react-router 7 (known here) if the spike in M0 fails |
| Headless primitives | **Radix via shadcn/ui** | the DS maps every pattern to a shadcn counterpart [Verified: DS README "shadcn/ui counterparts"] |
| Styling | Tailwind 4 with DS tokens as CSS variables (`@theme`), plus the DS `bundle.css` class layer | exact fidelity to the artifact (class names match the Panel app) |
| Charts | **Recharts through shadcn Chart** | the DS says so: `Area type="natural"`, glass tooltip, ToggleGroup range [Verified: DS README "Charts"]. Lazy-loaded with chart pages |
| Editor | CodeMirror 6 (kept) | already themed with `syn-*` tokens; minimap for FileManagerAdvanced is an extension [Unverified which package] |
| Tests | Vitest + Testing Library + **MSW** | MSW handlers typed from the spec are shared by unit tests and `tools/visual` |
| Visual | Playwright + axe (`tools/visual`) | matrix of 3 themes × 2 widths, see §4.7 |
| i18n | a small message-catalog layer from M0 (for example `@lingui` or plain typed catalogs) [Proposed] | Hebrew is in phase 1; retrofitting strings later is costly |

### 3.4 Shell [Proposed, follows DS]
- **AppShell**: title strip (mark, back/forward, Menubar, centred search, bell, help) → **NavBar** (rail and bar
  fused in one `dock` shape) → page. No contextual sidebar. Container queries at 1100 px and 760 px.
- **Phone under 860 px**: top bar, 64 px bottom nav (Home, Servers, Market, Files, More), bottom sheets for menus
  and dialogs, stacked tables, 40 px controls, 16 px inputs, safe areas.
- **Admin `/manage`**: panel toolbar on top and **AdminSidebar** as the only navigation; no rail or NavBar.
- **RTL**: `lang="he" dir="rtl"` on `html`; logical CSS only; code, numbers and charts stay left to right.
- Pick-and-do flows are **RichDialog**; browsing is pages; tabs swap only the content below them.

### 3.5 Routes [Proposed]
- Reuse v1's URLs where they existed (`/`, `/servers/:id/...`, `/me`, `/market/...`, `/manage/...`, `/activity`,
  `/popout/:id`) so bookmarks keep working. New homes redirect: `/servers/:id/startup` → `/servers/:id/settings#startup`,
  `/servers/:id/backups` → `/servers/:id/files/backups`, and so on.
- Never use `/auth/*`, `/account*`, `/admin*`, `/server/*`, `/oobe*`, `/api/*`, `/assets/*`, `/avatars/*`,
  `/publicdata/*` or `/wings-proxy/*`: Caddy sends them elsewhere [Verified: deploy/caddy/Caddyfile.current].
  v1's `app/routes.test.ts` guard is ported to `web/`.
- Every route is declared in one route tree; a test fails on any NavBar link without a route (PITFALLS: History and
  Trash once shipped unrouted).

### 3.6 Permission gating [Proposed]
- `can(server, perm)` from `packages/core`, unchanged semantics (subuser ∪ role `server_permissions`, `*`, root admin).
- Route `beforeLoad` checks the section's read permission; the NavBar hides what the user can't open (hidden, not
  disabled, as in AdminSidebar).
- Admin area: shown to `admin` users and to roles with admin permissions; each section hidden per admin permission.
- Server layout owns the 409 lock gate (`lockReason()`), one banner, no per-page handling (PITFALLS).
- UI checks only hide; Calagopus checks every request (rule 4).

### 3.7 Data layer and query keys [Proposed]
- One key factory per area in `web/src/api/keys.ts`, for example:
  `['servers', 'list', filters]`, `['server', id]`, `['server', id, 'resources']`, `['server', id, 'files', 'list', dir, page]`,
  `['server', id, 'files', 'raw', path]`, `['server', id, 'files', 'derived', kind, path]`, `['admin', 'nodes', 'list', q]`,
  `['h0', 'market', ...]`. Raw text and parsed data never share a key (PITFALLS).
- WebSocket events write into the cache (`setQueryData` for stats and status; `invalidateQueries` for backups,
  file operations, schedules).
- Query data is never `NaN`; effects never depend on fresh objects (PITFALLS).
- Rate limits: keep `toApiError` and the `retryAfter` retry rule.
- Extension calls go through typed wrappers with feature detection; every extension feature has a fallback.
- **Zustand** holds only client state: theme, language, privacy mode, NavBar order, dialog stack, upload queue,
  file clipboard, socket connection state per server, job tray. No server data in Zustand.

### 3.8 Theming tokens [Proposed]
- `packages/ds/scripts/sync-ds.mjs` reads the artifact's `project/tokens.json` and `components/bundle.css` (saved
  copies, pinned to an artifact version) and writes `tokens.css` with `[data-theme=dark|light|charcoal]` blocks plus a
  Tailwind `@theme` map.
- shadcn variables map by value, not name: `--background` = `bg`, `--primary` = `text`, `--ring` = `accent`,
  shadcn `--accent` = `w2`, `--popover` = `pop`, `--destructive` = `bad`, `--border` = `line`, `--radius` = 10px
  [Verified: DS README "shadcn/ui mapping"].
- Charts use `chart-1`…`chart-5` (memory 1, CPU 2, players 3, network in 4, out 5), never status colours.
- Known contrast deviations (`--mute` dark `#969da7`, light `--bad` `#b91c1c`) [Verified: SOURCE_OF_TRUTH] are
  re-measured with axe in M0. If still needed, they are proposed back into the artifact, not silently overridden.
- A token lint (exists today) fails on hard-coded colours.

### 3.9 Component library [Proposed]
- `packages/ds` has one React component per DS component (about 100 in the artifact), each wrapping the DS markup and
  classes, with props from the component README's "Consumer provides".
- A gallery route `/ds` (behind admin) renders each component in all three themes, like `features/ds` today.
- `tools/visual/ds-compare.mjs` screenshots the gallery next to the artifact's `preview.html` for each component, so
  drift is visible.
- Order: primitives first (Button, IconButton, Field, Select, Checkbox, Toggles, Segmented, ToggleGroup, Tabs, Menu,
  Popover, Tooltip, Dialog, RichDialog, Toast, Alert, EmptyState, Skeleton, Spinner, ProgressBar, Table, Pagination,
  Item, Kbd, CodeBlock), then shell, then charts, then screens.

---

## 4. Phase 1: web

### 4.1 Where things live [Proposed, from owner answers 1 and 5]
- **Now (since 2026-11-15):** panel.ofekassiag.com serves no web app. Calagopus paths (`/api` and the rest) still
  answer; everything else redirects to `https://old.ofekassiag.com/` [Verified: curl 2026-11-15].
- **From M1:** the new app is served at `/` on panel.ofekassiag.com, from `/srv/h0rizon-panel/current` through
  `deploy/deploy-frontend.sh`, same origin as `/api`. So the session cookie, passkeys (RP ID `panel.ofekassiag.com`),
  CSP and Wings origins need no change.
- **Sections not built yet hand off to old.ofekassiag.com** (the stock page that does the same job, for example a
  server's schedules → `https://old.ofekassiag.com/server/<uuidShort>/schedules`) with a note "Opens in the classic
  panel". The hand-off table is `web/src/app/handoff.ts`.
- **M1 needs one Caddy change** (owner approval): put back a static-site block in place of today's redirect (root,
  CSP, cache headers, `try_files {path} /index.html`, `file_server`), like v1's block in
  `/etc/caddy/Caddyfile.bak-20261115-202405`. Backup first, `caddy validate`, reload, sync
  `deploy/caddy/Caddyfile.current`.

### 4.2 Cut-over and rollback
- **Go-live (M1)**: the first deploy of the new app. Before it, the new app is checked locally (`vite preview` and
  `tools/visual` against a mocked API). Rollback: restore the redirect Caddyfile (one command, see
  `deploy/caddy/README.md`); between new-app releases, `deploy/rollback-frontend.sh`.
- **Per-section rollback**: the hand-off table can send any section back to old. in the next deploy.
- **Cut-over point (M9)**: the hand-off table is empty, all checks in §4.7 pass, and two weeks of owner use show no
  blocking bug.
- **old. retirement** (owner decision, final step, M11): see §4.5.

### 4.3 Milestones

Each milestone ships through `deploy/deploy-panel.sh` (before 2026-11-21: `deploy-frontend.sh`) and ends with a commit and push (rule 9) and updates to
FEATURES, CHANGELOG, STATUS and SOURCE_OF_TRUTH (rule 11).

| # | Milestone | Content | Done means |
|---|---|---|---|
| M0 | Foundations | workspaces; `packages/core` with the proven v1 logic and its tests; `packages/ds` with token sync, primitives and the `/ds` gallery; `web/` with TanStack Router, Query, Zustand, MSW, i18n; deploy scripts rewritten for `web/`; visual matrix | `npm test`, typecheck and Biome pass in every package; gallery renders every primitive in 3 themes with 0 serious axe issues |
| M1 | Shell, sign-in, go-live | AppShell, NavBar, Menubar, CommandPalette, ThemePicker, Mobile shell; LoginPage, TwoFactorStep, passkeys, Turnstile, register/forgot, account gates; Home (server list, groups, bulk power, stat tiles); hand-off to old. for everything else; Caddy block back | owner signs in at `/` with password+TOTP and with a passkey; unbuilt pages open on old.; rollback rehearsed once |
| M2 | Server overview and console | server layout, lock gate, setup gate, ServerOverview, Console with Markers, power, history, pop-out, share, EULA/Java prompts | console streams live on the real server "Halevi" (read only: no power action without the owner); WS reconnect test passes |
| M3 | Files | FileManager, FileManagerAdvanced, uploads, editor, drafts, viewers, trash, backups tab; platform adapter and storage helper (DESKTOP_AND_NODES §2); announcements shown to users and branding icon/banner applied (ADMIN_CUSTOMISATION §3) | every FEATURES.md file behaviour has a test; resumable upload passes against the fake node |
| M4 | Minecraft | Players, Worlds (list, import, icon), Configuration (properties, MOTD, yml controls), Instances + InstanceWizard + SoftwarePicker, Content, Marketplace v2 | all v0.6–v0.9 extension flows work against mocks and on a test server; rule 7 tests still pass |
| M5 | Settings and the rest | ServerSettings (startup, Java, network, firewall, connections, databases, mounts, devices, automation, users, trash, SFTP, reinstall), Schedules, Activity, account pages (`/me`) | no server or account page hands off to old. |
| M6 | Admin area | AdminSidebar shell and every §2.4 section, Self-serve, Moderation, all customisation per docs/ADMIN_CUSTOMISATION.md (D-031), Home hosting → Relay limits (D-030) | an admin can do daily work without old.; every page has "Open in classic admin" |
| M7 | Extras (backend) | extension v1.0 (see §4.6) and their screens: Health score, NotificationCenter, Follow, Automation, Software builds, schedule insights, world map, pre-generation | each extra works with the extension and degrades to a clear empty state without it |
| M8 | Hebrew | full Hebrew catalog (written copy, not machine-mirrored), RTL checks | every page passes the RTL visual check; owner signs off the copy |
| M9 | Cut-over | hand-off table empty; full visual + axe matrix green; 2-week owner soak | owner says "cut over" |
| M10 | Clean up v1 leftovers | delete old v1 releases from `/srv/h0rizon-panel/releases/`; decide whether to keep `/home/ubuntu/h0rizon-v1/` | owner approval |
| M11 | Retire old. | §4.5 | owner approval, final step |

Order inside M2–M6 can change. Each section leaves the hand-off table only when it reaches parity with v1 and the
stock page for that section.

### 4.4 Feature parity rule
A section is "done" when every behaviour listed for it in `docs/FEATURES.md` and every PITFALLS entry for its area has
a test in `web/`, and its stock Calagopus counterpart has no action missing (checked against the stock page's
components listed in §2). [Proposed]

### 4.5 Retiring old.ofekassiag.com (owner decision, final step)
**Status 2026-11-21:** done by plan Phase C3 (owner OK): steps 1 and 2 are done, old. is a 301 to panel. (its
`/api/remote/*` kept for Wings), the stock UI is gone. Open: step 3 (owner sets `app.url`), step 4, and step 5's
Wings and DNS parts. The original steps, for the record:
1. The new app serves `/auth/verify-email` and `/auth/reset-password` itself (email links use these paths).
2. Caddy: drop the `@stock` redirects on panel. for those paths (keep the others until step 5).
3. Calagopus Settings → Application: `app.url` becomes `https://panel.ofekassiag.com`, so emails link to panel.
   [Verified: today app.url is old. with panel. as Additional URL].
4. OAuth providers: redirect URIs point at panel. [Unverified: depends on providers configured].
5. Caddy: remove the old. site block. Wings `allowed_origins`: remove old. DNS: remove the old. record.
6. Break-glass: since the fork the panel binary carries the H0rizon app, not the stock UI. To get the stock UI
   back, run `deploy/rollback-panel.sh stock` (the stock `calagopus/panel:1.2.9-heavy` image). Plan Phase C replaces
   this section's steps.
Rollback: restore the Caddyfile, Wings config and settings from their backups; re-add DNS.

### 4.6 Extras: what each needs [Proposed unless marked]
All new server code is in the extension. Each item lists the smallest backend it needs. These go into one or more
extension versions (v1.0+), each an owner-approved install.

| Extra | Needs | Notes |
|---|---|---|
| Health score | ext route `GET …/servers/{server}/h0rizon/health` computing from `resources/history`, crash count (state history), backups list, market updates, Java check | **TPS has no API.** Options: send `tps` on Paper/Purpur and parse (pollutes the log), or a Spark-based reading. Proposed: TPS only when a supported plugin answers; otherwise the factor is left out and said so |
| Notifications | ext table `h0_notifications` + routes (list, mark read); producers: extension background task polling server states and backup results, plus existing activity logs | whether extensions get core event hooks is **[Unverified]**; polling is the fallback |
| Creator Follow | ext table `h0_market_follows` + routes | fits the v0.9 community tables |
| Stop when empty | ext background task: SLP player count (v0.1 code) → after N minutes empty, core stop through the same path the client power route uses | needs `control.stop` of the user who set it [Unverified how an extension acts as a user] |
| Software builds ("Build 233 is out") | ext catalog cache of PaperMC/Purpur/Fabric build APIs | CSP unaffected (server side) |
| Schedule insights (last 5 runs, Best time to restart) | schedule run data from core [Unverified fields]; player samples from `h0_player_samples` | frontend only if core has runs |
| World map | browser: read `region/*.mca` via core `files/contents`, decode in a Web Worker, cache tiles in IndexedDB | large worlds are slow; cap the area; no extension at first |
| Pre-generation | Chunky plugin installed through the marketplace; commands `chunky start/pause/cancel`; progress parsed from console | only offered when Chunky is present |
| Game rules | running: `gamerule` commands; stopped: read `level.dat` (gzip NBT) read-only | no writes to `level.dat` |
| Content enable/disable | core `files/rename` to `plugins/.disabled/` | frontend only |
| Load status | boot-log parsing (`packages/core`) | frontend only |
| Player ping and world | **no source** without a plugin; dropped unless one is chosen | open question |
| NavBar "Edit this bar…" | per-user preference: ext `h0_settings`-style user row, or browser storage | browser storage first |
| Admin alerts and search | list endpoints exist; roll-ups may need an ext route | build on core lists first |

### 4.7 Testing
- **Unit and component**: Vitest + Testing Library + MSW. Moved tests keep pinning exact API calls. Target: every
  FEATURES.md behaviour and every PITFALLS rule has a test.
- **Type and lint**: `tsc -b --noEmit` (tests included), Biome, token lint, permission-name test, route-vs-Caddy test.
- **Visual and axe** (`tools/visual`, Playwright Chromium, mocked API, never the owner's account):
  - Every page × **Dark, Light, Charcoal** × **1440 px and 390 px**, plus a **320 px** reflow pass.
  - axe with real colour contrast: 0 serious or critical.
  - Keyboard focus walk, forced-colors (Windows high contrast), text-leak scan (`undefined`, `NaN`).
  - RTL pass in Hebrew from M8.
  - `ds-compare` for components.
- **Live checks** with the owner only: sign-in, passkey, console on a test server. The server "Halevi" is never
  changed by checks. Anything that touches it needs the owner, and a backup first.
- Deploy runs typecheck, lint and all tests; it refuses secret-shaped strings in the bundle (v1 had this; ported in M0).

---

## 5. Phase 2: desktop app (Tauri v2)

Readiness plan, phase-1 rules and the code audit: [docs/DESKTOP_AND_NODES.md](docs/DESKTOP_AND_NODES.md).
**Owner decision 2026-11-16 (D-028): build D2 (bundled, offline start) from the start, Discord-level polish; local node setup must be easy enough for a 14-year-old. Where §5–6 below disagree, DESKTOP_AND_NODES.md wins.**

### 5.1 Which desktop model
| | A) UI-only client, any panel URL | B) Bundled local panel (Calagopus + Postgres + Redis sidecars) | C) A now, B later |
|---|---|---|---|
| Effort | small | very large | small now, large later |
| Fits "Calagopus is the source of truth" | yes, one panel | no: a second panel with its own users and servers | partly |
| Works on Windows | yes | no Windows panel build seen; the docs list Docker, Linux packages and Linux appliances [Unverified for Windows]; would likely need WSL2 | — |
| Value for the owner | the panel as an app, tray, notifications | offline panel nobody asked for | — |

**Recommendation: A.** B is not needed for the user goal: the local-node goal (phase 3) needs **Wings** on the PC,
not a second panel. The desktop app later becomes the manager for that node (§6.4). [Proposed]

### 5.2 One codebase [Proposed]
Two ways to load the UI in Tauri:

| Mode | How | Auth | Infra changes |
|---|---|---|---|
| **D1 remote origin** (recommended first) | the window loads `https://<panel URL>/` (user picks the URL on first run); a narrow Tauri capability allows a few commands for that origin only | the normal `calagopus_session` cookie; passkeys work because the origin is panel. | none |
| D2 bundled assets | `web/` built into the app; calls go to a runtime API base URL | cookies don't cross from `tauri://` origins (SameSite=Lax, host-only); Caddy's CSRF guard rejects foreign `Origin` on writes [Verified: HOW_IT_WORKS §2]; Wings checks origins. So: an **account API key** (`Authorization` header [Verified: openapi securitySchemes]) kept in the OS keychain, created by a deep-link sign-in | Caddy CSRF allowance or Rust-side HTTP; Wings `allowed_origins`; an extension "desktop link" route |

D1 meets "done means" with no infra change. D2 stays a later option (offline shell, faster start). [Proposed]

- **Runtime API base URL**: `packages/core` reads it from `platform.apiBase()`; on the web it is `location.origin`.
- **Deep-link sign-in (D2 only)**: app registers `h0rizon://`; it opens the panel's `/desktop/link?challenge=…` in
  the system browser; the signed-in page creates a scoped API key and stores it in the extension under the challenge
  [Proposed ext route]; the app redeems it with its verifier (PKCE-style), so the key never travels in a URL.
- **Platform adapter** in `packages/core/platform`: `files.save/open`, `notify`, `tray`, `autostart`, `updates`,
  `secrets` (keychain), `openExternal`. Web implementations use browser APIs; desktop ones use Tauri plugins
  (dialog, notification, tray, autostart, updater, stronghold or keyring [Unverified plugin choice]).
- **Security in D1**: the remote origin gets only allowlisted commands; no shell, no file system beyond dialogs. An
  XSS on the panel must not reach native code beyond those commands.

### 5.3 Packaging [Proposed]
- Windows first: NSIS installer (per-user, no admin rights), WebView2 bootstrapper. Then macOS (dmg) and Linux
  (AppImage/deb).
- Size: a Tauri shell is a few MB [Unverified exact size for this app]; D1 has no bundled UI.
- Code signing: **none for now** (owner-only use; SmartScreen warns). Before anyone else installs it: an OV
  certificate or Azure Trusted Signing (owner cost decision).
- Updates: Tauri updater with its own signing key; manifest on GitHub Releases or a path on panel. (Caddy change).
  Channels: `stable` only for now.
- **Future** (owner answer 4): signing, a public update channel and installer for other people. Not in this pass.

### 5.4 Milestones
| # | Milestone | Done means |
|---|---|---|
| D-M1 | Shell in D1 mode, Windows | the app opens panel.ofekassiag.com, the owner signs in (password, TOTP, passkey) and **every page works like the website** |
| D-M2 | Adapters | tray with server status, native notifications, file save dialog for downloads, auto-start, updater from a private channel |
| D-M3 | macOS and Linux builds | same checks on each |
| D-M4 | ~~D2 bundled mode~~ moved into D-M1 (D-028) | see DESKTOP_AND_NODES §1a |

---

## 6. Phase 3: nodes

### 6.1 What Calagopus already does [Verified: source and docs]
- A node is a Wings host. The panel calls it at **URL**; browsers use **Public URL** or the panel's Wings proxy
  (`/wings-proxy/<node uuid>`, enabled here with `APP_ENABLE_WINGS_PROXY=true`).
- Onboarding: **pair a waiting node** (fresh Wings prints a pairing code; `POST /api/admin/nodes/{node}/pair`), an
  **enrollment command** (`POST /api/admin/nodes/{node}/enrollment` → code, 30 min, single use, rotates the token), or
  manual YAML / join data. Both need admin permission `nodes.reset-token`.
- `POST /api/admin/nodes/probe`, `GET …/capacity`, `…/system/overview`, `…/system/logs`, `…/upgrade`, `…/tunnel`
  (private network between nodes) exist.
- Wings needs Linux and Docker (or Podman). Official builds are Linux only [Verified: docs /docs/wings/overview].
- Players and SFTP always connect to the node directly; the Wings proxy only carries API, console and file traffic
  [Verified: docs "Exposing Wings in a Homelab"].
- Remote API calls are scoped to the calling node's servers (`Server::by_node_uuid_uuid`) [Verified: remote
  servers `_server_/mod.rs`].

### 6.2 Remote nodes: UI and onboarding (part of M6) [Proposed]
- **Add node** wizard (RichDialog stepper): name and location → how to connect (Pair a waiting node / Enrollment
  command / Manual) → address and Public URL or "Use Wings proxy" → memory and disk (prefilled 90 % from the probe) →
  allocations (IP, port ranges, alias) → summary → result (reveal-once secret dialog for the enrollment command).
- **Verify connection** step: backend → Wings and browser → Wings, with the homelab fixes in words (mixed content,
  missing port forward, WebSocket headers).
- Node list and detail per §2.4, with health in the AdminSidebar header.
- No extension work. All core admin routes.

### 6.3 Local Windows nodes: options (future phase, owner answer 2)

#### Option A: WSL2 with Docker Engine inside it
- The Tauri app installs a small custom WSL distro (`wsl --import` of a rootfs with Docker Engine and the official
  Linux Wings build). Wings runs unmodified.
- Pros: real Wings, real containers, every feature (eggs, installs, backups, SFTP, file sandbox). Docker Engine is
  open source and can be bundled.
- Cons: needs Windows 10 2004+ or 11 and virtualization on; WSL install may need admin once; memory is capped by
  `.wslconfig`; WSL's default NAT network hides game ports from the LAN unless mirrored networking (Windows 11) or a
  port proxy is set [Unverified per Windows build].
- Needs from Calagopus core: nothing. From the extension: user-owned nodes (§6.5).

#### Option B: Docker Desktop
- Wings runs as a Linux container with the Docker socket mounted (the Docker Wings install).
- Pros: familiar installer.
- Cons: still WSL2 underneath; heavy; Docker Desktop's licence limits large-company use and it can't be bundled;
  bind-mount paths between the Wings container and game containers must match [Unverified on Windows]; less
  control from our app.

#### Option C: a Windows-native daemon that speaks the Wings API
- Either a new daemon re-implementing the Wings API, or Wings compiled for Windows with a new executor.
- Wings has a `ServerExecutor` trait (Docker and a no-op executor) and some `cfg(windows)` paths, and the docs list
  Windows default paths [Verified: wings `server/executor/mod.rs`, `config.rs`; docs overview]. Official builds are
  still Linux only.
- Pros: no VM, light.
- Cons: a re-implementation duplicates Wings (API, WebSocket, SFTP, backups, transfers, file sandbox) and must follow
  every release, against "no second backend". A new executor is a **change to Wings source**, which this project must
  not do (rule 6), unless it is contributed upstream and released by Calagopus. No container isolation for game code.

#### Option D: Minecraft as a plain Java process
- No containers, no Wings. The app runs `java -jar` itself.
- Pros: simplest.
- Cons: not a Calagopus server at all (no panel, permissions, backups or files API); plugin code runs with the user's
  rights on their PC; egg install scripts (shell in containers) can't run. Only fits an offline test tool, which is a
  non-goal.

#### Comparison
| | A WSL2 + Docker | B Docker Desktop | C native daemon | D plain Java |
|---|---|---|---|---|
| Unmodified Wings | yes | yes | no | no |
| Core changes | none | none | none (re-impl) / Wings change (executor) | n/a |
| Isolation | containers | containers | none | none |
| Install weight | medium | heavy | light | light |
| Bundling | yes | no (licence) | yes | yes |
| Maintenance | low | medium | very high | medium |

**Recommendation: Option A.** [Proposed]

### 6.4 Networking and NAT for a home PC [Proposed]
Four kinds of traffic reach a node: panel → Wings API, browsers → Wings (console, files), SFTP, players
[Verified: docs]. For a PC behind a home router:
- **Panel → PC and browsers → PC**: the PC dials out to a **WireGuard hub on the panel host**. The node's URL is its
  WireGuard address; browsers go through the existing Wings proxy. The PC needs no public hostname, certificate or open
  port. Alternatives: Tailscale or Headscale (third-party account or another service), Cloudflare Tunnel (HTTP only,
  no game ports).
- **TLS**: inside WireGuard, Wings can stay on plain HTTP; browsers only see the panel's HTTPS through the proxy.
- **Wings token**: written by the enrollment command into the WSL distro; never shown in the app; rotated with
  `reset-token` when the user removes the node.
- **Players**: either the user forwards ports on their router (allocation IP alias = their public name), or the hub
  relays chosen game ports over WireGuard (TCP and UDP) from the panel host's public IP. The relay costs the panel
  host's bandwidth. Owner decision.
- **SFTP**: off for user-owned nodes at first (see risk below).
- **Panel container routing** to the WireGuard network needs host routing or a Docker network change
  [Unverified]. Infra change, owner approval.

### 6.5 User-owned nodes: what the extension needs [Proposed]
Calagopus has no per-user node; nodes are admin objects. The extension would add:
- table `h0_user_nodes` (node uuid → owner user, created, state);
- `POST /api/client/h0rizon/nodes` (create a node in a dedicated location with `deployment_enabled: false` so admin
  auto-placement skips it [Verified: node model has `deployment_enabled`], then an enrollment code with a `remote`
  override), `GET` list, `DELETE` (reset token, remove node after its servers are gone);
- self-serve server creation onto **the user's own node only**, reusing the v0.2 path;
- limits: nodes per user, ports per node.

**Security risk found**: `POST /api/remote/sftp/auth` checks a username and password **before** it checks that the
server belongs to the calling node [Verified: remote `sftp/auth.rs`, rate-limited per node]. A user who holds a node
token could test passwords of any account. Mitigation without changing core: user-owned nodes enroll with a
`remote` URL on a separate hostname whose Caddy block only allows the remote routes those nodes need and blocks
`/api/remote/sftp/auth` [Proposed]; SFTP is then off on those nodes. Needs DNS and Caddy approval.

Other trust limits: a node controls what it reports for its own servers (status, activity, backups). That only
affects the owner's own servers.

### 6.6 Proof of concept before building [Proposed]
On a spare Windows 11 PC (not the server "Halevi", not the production node):
1. Import a WSL distro with Docker Engine and Wings 1.2.9; start Wings without config; read the pairing code.
2. Bring up WireGuard from the PC to a **test** hub (a throwaway VM, not the production host) and a test Calagopus
   panel there.
3. Pair the node; create a Paper server; check console, files, upload, backup, install, stop/start across a PC reboot.
4. Measure: idle RAM of the WSL VM, install time, console latency through the proxy, game join through the relay.
5. Try the SFTP-auth block on the remote hostname.
Done means: all of 3 works, numbers recorded in `research/windows-node-poc.md`, and a go/no-go for the owner.

### 6.7 Desktop app as the node manager (after the PoC)
- Install / repair the WSL distro, start and stop Wings, show Wings logs, update Wings (download the release, swap,
  restart), auto-start with Windows, a tray status. All through the platform adapter.
- Milestones: N-M1 remote nodes UI (in M6) · N-M2 PoC · N-M3 extension user-owned nodes · N-M4 desktop node manager ·
  N-M5 relay or port-forward guide. Each "done means" is the PoC checklist on a real user PC.

---

## 7. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| Scope: phase 1 is very large, with extras | long time before cut-over | hand-off keeps every page usable; extras in M7 after parity sections |
| No H0rizon UI until M1 (v1 retired early) | users only have the classic panel | M1 first: shell, sign-in, Home; unbuilt pages hand off to old. |
| Regressions on subtle behaviour (instances, uploads, 409 gate) | data loss | move logic and tests unchanged into `packages/core`; PITFALLS tests first |
| Rule 7 broken by a new reinstall or restore UI | wipes instances | keep `installInstance` and the hidden clean-restore rule; test both |
| DS changes during the build | drift | pin the artifact version in `sync-ds.mjs`; `ds-compare` shows drift |
| DS contrast deviations | axe failures | re-measure; propose fixes back to the artifact |
| Recharts bundle size | slower first load | lazy-load chart pages |
| TanStack Router unfamiliar | slower M0 | spike; react-router fallback |
| Extras need extension features not proven (event hooks, acting as a user) | extras slip | [Unverified] items checked in M7 design; polling fallbacks |
| World map on big worlds | slow, heavy downloads | cap area, cache, Worker |
| Hebrew copy quality | wrong tone | written by a person; owner signs off |
| Desktop D1 trusts a remote origin | XSS reaches native commands | minimal allowlist, no shell or fs |
| Windows node: WSL availability and networking differ by Windows build | support load | PoC on real PCs; clear requirements screen |
| SFTP-auth oracle on user-owned nodes | account password guessing | separate remote hostname with a blocked route; SFTP off |
| Relay bandwidth on the Oracle host | cost, load | owner decides relay vs port-forward |
| old. retirement breaks email links or OAuth | users locked out | §4.5 order, backups, break-glass tunnel |
| Touching the server "Halevi" | the owner's only real server | never changed by tests; any action on it needs the owner, a backup first, and moving it out of the way |

---

## 8. Every point that needs the owner's approval

| When | What | Kind |
|---|---|---|
| Before M1 | this plan | decision |
| done 2026-11-15 | Caddy: panel. redirects to old. (v1 retired, D-024) | Caddy (approved) |
| M1 | Caddy: static-site block for the new app (§4.1) | Caddy |
| M1 | go-live deploy of the new app | deploy decision |
| M2+ | any live check on the server "Halevi" (backup first) | server |
| M7 | extension v1.0+ installs (health, notifications, follow, automation, builds); each restarts the panel | extension rebuild |
| M7 | any new third-party host in the CSP (none planned) | Caddy |
| M8 | Hebrew copy sign-off | decision |
| M9 | cut-over | decision |
| M10 | delete old v1 releases and decide on `/home/ubuntu/h0rizon-v1/` | decision |
| M11 | retire old.: app.url, Caddy `@stock` and old. block, Wings `allowed_origins`, OAuth redirect URIs, DNS | Calagopus settings, Caddy, Wings, DNS |
| D-M2 | update manifest hosting (if on panel.: Caddy path) | Caddy |
| D-M4 | bundled mode: Caddy CSRF allowance, Wings origins, extension desktop-link route | Caddy, Wings, extension |
| Future | code-signing certificate and public distribution | cost, decision |
| N-M2 | PoC hardware and a throwaway test panel/hub | decision |
| N-M3 | extension user-owned nodes | extension rebuild |
| N-M3 | separate remote hostname for user nodes | DNS, Caddy |
| N-M5 | WireGuard hub on the panel host (UDP port in the firewall, routing for the panel container), game-port relay | firewall, Docker, host network |

---

## 9. Open questions

1. Go-live timing: is M1 (shell, sign-in, Home, everything else handed to old.) enough to put the new app live, or
   should it wait until M2 (console) is done?
2. Hebrew: who writes the Hebrew copy, and which pages first?
3. TPS for the health score: allow sending a `tps` command on Paper (it shows in the console), require a plugin, or
   leave TPS out?
4. Player ping and world per player (Players page): drop, or rely on a plugin?
5. Notifications: which events matter most (crash, backup failed, install done, invite, marketplace update)?
6. Should "Stop when empty" act with the owner's permissions or only for servers where the setting's author has
   `control.stop`?
7. Admin "Impersonate" has no core route: drop it, or link to classic admin?
8. OOBE: build it in the new app, or leave first-time setup to the stock UI forever (this panel's OOBE is done)?
9. Desktop D1: should the app also accept other panel URLs (any Calagopus panel), or panel.ofekassiag.com only?
10. User-owned nodes: game ports by router port-forward, or a relay on the panel host?
11. User-owned nodes: limit of nodes per user, and can their servers be shared with subusers?

---

## 10. Cross-cutting details

- **Browser storage**: v1 used these keys on the same origin; the new app keeps the names
  (`h0:draft:*`, `h0:draft-owner`, `h0:redact-addresses`, `h0:console-font`, `h0.players.*`, `h0.market.*`,
  `h0:announcement:*`, `h0:upload:*`), so drafts, privacy mode and dismissals left from v1 carry over. New keys get the same
  prefixes. Every read and write stays in try/catch. [Proposed]
- **Pop-out console** keeps the window name `h0-console-<id>` (one window per server).
- **PWA manifest** scope `/` (v1 installs on phones point at the same origin and pick up the new app). [Proposed]
- **Stale chunks**: keep the stale-chunk reload. Since the fork (2026-11-21) the image holds only the current build's hashed assets (no 2-day retention any more, unlike `deploy-frontend.sh`), so an open tab that loads an old chunk after a deploy relies on that reload.
- **Performance budget**: entry script under 150 KB compressed; every page lazy-loaded; charts and the editor only
  on pages that need them. Checked in the deploy script. [Proposed]
- **Browsers**: current Chrome, Edge, Firefox and Safari, plus WebView2 for the desktop app. [Proposed]
- **CSP**: no change planned. No inline scripts, no `blob:` images, no inlined assets (`assetsInlineLimit: 0`)
  (PITFALLS). Fonts are self-hosted.
- **Extension detection**: keep the `profiles/_` probe (400 = installed, 404 = not) and per-feature probes, so the
  new app works with or without each extension version.
- **Accessibility**: skip link, route-change live region, focus return from menus to dialogs, forced-colors block;
  all exist in v1 and move over.
- **Security**: no privileged credentials in the bundle (rule 4); `safeNext` for post-login redirects; secrets are
  write-only in every admin form; the deploy secret scan runs on every build.

## 11. Docs during the rebuild

- `docs/FEATURES.md` describes only the new app; each milestone adds its sections.
- HOW_IT_WORKS §4 grows as the new app's pieces land.
- PITFALLS stays one file; when a v1 lesson is ported, its entry gets the new file names.
- Finished plans leave this repo (they go to `/home/ubuntu/h0rizon-v1/` or are deleted), so nothing stale stays here.
