# H0rizon Panel: Technical Research & Implementation Plan

> **Historical (2026-11-15).** The original blueprint. Where it differs from reality, the ADRs, HOW_IT_WORKS, FEATURES
> and SOURCE_OF_TRUTH win. The frontend direction is now [REBUILD_PLAN.md](REBUILD_PLAN.md); the UI source is the design
> system artifact (D-022), not `design/`.

> Status: **Approved 2026-11-09** (living document) · Date: 2026-11-09 · Author: Claude (Opus 5.5) with the owner
> Basis: Calagopus panel **1.2.9** (`550027d1613d0f2d7c8abc48dd7f768bfed05c71`), Wings **1.2.9** (`e01f67145a46cc41d95004b7d9fd1ad9f6a590f6`).
> Tags: **[V]** = verified (the source is named next to it or in `research/`), **[P]** = proposed design, **[U]** = unverified or assumption, to be checked in the named phase.
> Start-here and rules: [CLAUDE.md](CLAUDE.md) · Facts register: [docs/SOURCE_OF_TRUTH.md](docs/SOURCE_OF_TRUTH.md)

---

## 1. Executive summary
H0rizon Panel is a new React/TypeScript single-page app at **panel.ofekassiag.com**. It is a custom frontend for the existing Calagopus deployment on this ARM64 Oracle host. The stock Calagopus UI moves to **old.ofekassiag.com** and stays as the fallback and admin console.

- **Calagopus stays the backend** for auth, users, servers, permissions, allocations, files, backups, databases, schedules and console. [V]
- **Almost every feature maps to an existing Calagopus client API** (486 routes in the live spec). [V]
- **What core lacks goes into one Rust Calagopus extension**, `com.ofekassiag.h0rizon`:
  - self-serve server creation
  - multi-instance management
  - the backend-enforced first-run gate
  - software/version catalogs
  - online-player queries
- **The extension is compiled into the panel** through the official `calagopus/panel:heavy` image. [V]
- **No fork, no second backend, no duplicated users or servers.**
- **The SPA is served same-origin with `/api`**, so Calagopus cookie sessions work unchanged. The panel API has no CORS. [V]

Biggest risks:
- the multi-instance layout (ADR 0004), which works against Calagopus' one-server-one-container model
- extension coupling to panel versions
- self-serve creation abuse while registration is open

## 2. Project goals and non-goals
**Goals**
- G1: A cohesive, polished panel that follows `design/Panel_Design_System.html` and the interaction model of `design/Minecraft_server_panel.html`.
- G2: Feature scope from the brief §6–§10. Full parity with daily-use Calagopus client features.
- G3: Multi-step instance creation with real provisioning progress, idempotent and recoverable.
- G4: A full-screen, backend-enforced first-run wizard.
- G5: Self-serve server creation with quotas.
- G6: Independent deploy and rollback for the SPA and the extension. The stock UI stays reachable.
- G7: Strong typing end-to-end, with types generated from `/openapi.json`, and automated tests.

**Non-goals**
- Replacing Calagopus or Wings, forking core, or altering core tables.
- A separate backend service (Node, Go, …) or a BFF.
- Billing and payments.
- Non-Minecraft games in v1. The architecture must not prevent them.
- Rewriting the Calagopus admin area. Admin tasks stay on old.ofekassiag.com in v1; selected admin screens may be added later.

## 3. Existing Calagopus architecture [V]
```mermaid
flowchart TB
  subgraph Panel["Calagopus Panel (Rust, single binary)"]
    AX[axum 0.8 router<br/>/api/auth /api/client /api/admin /api/remote] --> SH[shared: models, settings, auth, extensions]
    SH --> PG[(PostgreSQL via sqlx)]
    SH --> VK[(Valkey: rate limits, locks, cache)]
    AX --> FE[embedded React frontend<br/>fallback for non-/api paths]
    BG[BackgroundTaskBuilder tasks<br/>primary instance only]
  end
  Panel <-->|wings-api client, node token| WG[Wings daemon (Rust)]
  WG --> DK[Docker containers<br/>/home/container ← volumes/<uuid>]
  Browser -->|cookie calagopus_session| AX
  Browser -->|JWT from panel| WG
```
- **Backend:** Rust workspace with `backend/` (routes, startup, `backend/src/lib.rs`), `shared/` (models, `shared/src/extensions/mod.rs`), `database-migrator/`, `api-clients/wings-api`, `embedded-assets/`, `bins/{base,all-in-one,heavy-supervisor}`. axum 0.8, utoipa 5 (`/openapi.json`, Scalar at `/api`), sqlx 0.9, tower-cookies, webauthn-rs, totp-rs, oauth2.
- **Frontend:** React 19.3, react-router 8.5, Vite 8, TS 7, Mantine 9.7, Tailwind 4.3, Zustand 5, TanStack Query 5, axios, zod 4, xterm 6, Monaco, Biome.
- **Data:** PostgreSQL is authoritative. Valkey holds ephemeral data. Migrations run on start (`DATABASE_MIGRATE=true`).
- **Jobs:** in-process background tasks on the `APP_PRIMARY` instance (`backend/src/tasks.rs`).
- **Real-time:** the browser connects **directly to Wings** over WebSocket, using a JWT minted by the panel (`GET /api/client/servers/{s}/websocket`).
- **Server representation:** the `servers` row (`ApiServer`) holds egg, startup, image, limits, allocation(s), status (`installing | install_failed | restoring_backup | backup_restore_failed | null`), `is_suspended` and permissions.
- **Process management:** Wings creates the container from the egg's image and startup, as user 994:984, with read-only rootfs, dropped caps, seccomp, and the volume at `/home/container`.
- **Files:** a Wings filesystem API built on cap-std, confined to the server root. The panel proxies or signs URLs for it.

## 4. Repository and version inventory [V]
| Component | Repo | Version/commit | License |
|---|---|---|---|
| Panel | github.com/calagopus/panel | `release-1.2.9` = `550027d1613d0f2d7c8abc48dd7f768bfed05c71` (main HEAD at research time `490547a…`) | MIT |
| Wings | github.com/calagopus/wings | `release-1.2.9` = `e01f67145a46cc41d95004b7d9fd1ad9f6a590f6` | MIT |
| DB agent | github.com/calagopus/db-agent | not deployed here | MIT |
| Extension template | panel `.extension-templates/com_calagopus_template1.c7s.zip` | 1.2.9 | MIT |
| Running panel image | `calagopus/panel:latest` `sha256:62a2cec1…cd0` (arm64, built 2026-11-08) | 1.2.9 | |
| Running Wings | `/usr/local/bin/calagopus-wings` 1.2.9 aarch64-musl | | |
| Live API spec | `http://127.0.0.1:8000/openapi.json`, 486 paths, snapshot `research/openapi-routes-1.2.9.txt` | | |
| This project | `/home/ubuntu/h0rizon-panel` (git, no remote yet) | | owner's choice [U] |

## 5. Current infrastructure inventory [V]
Details: [research/infrastructure.md](research/infrastructure.md).
- **Host:** Ubuntu 24.04.5 aarch64, 4 vCPU, 23 GiB RAM, 193 G disk. Docker 29.9, Compose v5.6.
- **Panel:** compose project `/opt/calagopus-panel` (web, db Postgres 18, cache Valkey). Web on `127.0.0.1:8000`, `APP_ENABLE_WINGS_PROXY=true`, `APP_TRUSTED_PROXIES=172.18.0.1`.
- **Wings:** systemd service, config `/etc/calagopus-wings/config.yml`, API `127.0.0.1:8080` (public via Caddy as node.ofekassiag.com), SFTP :2022, data root `/var/lib/calagopus-wings`.
- **Caddy:** `panel.` → :8000 and `node.` → :8080, with auto TLS. `old.` resolves here but is not configured.
- **Servers:** one game server, `a4ed0a21-…` (yolks java_25, :25565), with Paper/Fabric files migrated from Pelican.
- **Backups:** none automated (see [research/security-findings.md](research/security-findings.md)).

## 6. Existing functionality and API inventory [V]
The full table is in [research/calagopus-api.md](research/calagopus-api.md). Every path there exists in the live spec. Summary per feature, all paths relative to `/api/client/servers/{server}` unless absolute:

| Feature | Endpoints | Auth / permission | Suitable? |
|---|---|---|---|
| Login, 2FA | `POST /api/auth/login`, `/login/checkpoint`, security-key, OAuth | public, then cookie | ✅ |
| Server list/detail | `GET /api/client/servers`, `GET /` | cookie | ✅ |
| Stats | `GET /resources`, WS `stats` | cookie / JWT | ✅ |
| Power | `POST /power {action}` | control.start/stop/restart | ✅ |
| Console | `GET /websocket`, `POST /command` | websocket, control.console | ✅ |
| Files | `files/{list,contents,write,rename,copy,delete,compress,decompress,create-directory,create-symlink,chmod,pull,upload,download}` | file.* | ✅ |
| Backups | `backups`, `backups/{b}/{restore,download}` | backup.* | ✅ (whole volume) |
| Databases | `databases`, `databases/{d}/rotate-password` | databases.*, database-instances.* | ✅ built (classic + managed list/power; instance internals via old.) |
| Schedules | `schedules`, `schedules/{schedule}/steps` | schedules.* | ✅ built (9 triggers, conditions, 33 step types) |
| Users | `subusers`, `GET /api/client/permissions` | subusers.* | ✅ built |
| Network | `allocations` | allocations.* | ✅ built |
| Startup | `startup/variables`, `startup/command`, `startup/docker-image` | startup.* | ✅ built. Permissions [Verified: panel-rs strings]: `startup.{read,update,command,docker-image}` |
| Settings | `settings/rename`, `settings/install` | settings.* | ✅ built: `truncate_directory:false` by default; `true` only after two confirmations, and must be forced to false on multi-instance servers (CLAUDE.md rule 7). Permission names [Verified: panel-rs 1.2.9 strings]: `settings.{rename,install,cancel-install,unlock-install,auto-start,auto-kill,timezone,trash}` |
| Activity | `GET /activity`, `GET /api/client/account/activity` | activity.read | ✅ |
| **Create server** | `POST /api/admin/servers` | **admin only** | ❌ for self-serve → extension |
| **Suspend/unsuspend** | `PATCH /api/admin/servers/{s}` `suspended` | admin | used by the extension internally |
| **Version lists** | none | n/a | ❌ → extension |
| **Online players** | none (console only) | n/a | ❌ → extension |
| **Instances** | none | n/a | ❌ → extension |

**Example: power** (from `backend/src/routes/api/client/servers/_server_/power.rs`) [V]
```http
POST /api/client/servers/a4ed0a21-1109-40ff-bce3-88609a33ca0b/power
Content-Type: application/json
Cookie: calagopus_session=…

{"action":"restart"}
```
Response: `200 {}`. Errors come back as `{"errors":["…"]}` with 400/403/404/409.

**Example: console token** [V]
```http
GET /api/client/servers/{uuid}/websocket
→ 200 {"token":"<jwt, 600s>","url":"wss://node.ofekassiag.com/api/servers/<uuid>/ws"}
```

## 7. Extension system analysis [V unless tagged]
Details: [research/extension-system.md](research/extension-system.md).
- **Backend:** `trait Extension` with `initialize`, `initialize_router(ExtensionRouteBuilder)`, `initialize_background_tasks`, `initialize_permissions`, `initialize_shutdown_handlers`, `initialize_cli`, `settings_deserializer`, `check_for_updates` and `process_call`.
  - **Routers:**

    | Method | Mounted at | Auth layer |
    |---|---|---|
    | `add_client_api_router` | `/api/client` | client auth |
    | `add_client_server_api_router` | `/api/client/servers/{server}` | server + client auth |
    | `add_admin_api_router` | `/api/admin` | |
    | `add_auth_api_router` | | |
    | `add_remote_*` | | |
    | `add_global_router` | | |

  - **Data:** migrations in `migrations/<ts>_<name>/{up,down}.sql`.
  - **Hooks:** model before/after hooks in the same transaction, which can cancel. `EventEmittingModel` events, e.g. `ServerEvent::InstallCompleted{successful}`.
- **Frontend:** `Extension` class, route registry, page slots, `defineOverride` file overrides. Not used for the new UI; see §8 D-001.
- **Lifecycle:** compiled in, so it needs the heavy image or a source build. Disable takes effect after a restart. Uninstall keeps the data. `panel_version` semver must match.
- **Security:** fully trusted, no sandbox. Keep the extension small and audited.
- **Can do:** new routes, pages (front), tables, background jobs, permissions, changes to existing workflows through model hooks.
- **Cannot do / limits:**
  - It can't change core route handlers, except through hooks or overrides.
  - Every change needs a rebuild.
  - [U] Whether a before-hook fires for the client reinstall action. To verify in Phase 3.
  - [U] The Rust-level function to create a server from an extension (expected: the same model call as the admin POST handler). To verify in Phase 3.

## 8. Architectural decisions
Full ADRs are in [docs/decisions/](docs/decisions/).

| ID | Decision | Why | Trade-off |
|---|---|---|---|
| D-001 | Standalone Vite SPA, same-origin with `/api` via Caddy | No CORS on the API, host-only Lax cookie; avoids overriding core files (a de-facto fork) | We re-implement UI on top of the APIs |
| D-002 | Stock UI on old., new UI on panel. (Additional URL) | Owner requirement; `url_for_host` supports multiple hosts | Separate sessions per host; email links use the primary URL |
| D-003 | One Rust extension on `:heavy` | Officially supported way to add backend logic | Rebuild on every change; version coupling |
| D-004 | Multi-instance per server via `instances/<slug>` + `active` symlink | Owner requirement | One running instance per server; shared limits and backups |
| D-005 | Self-serve creation through the extension | Owner requirement; the admin API is admin-only | Abuse surface → quotas, rate limits, audit |
| D-006 | Setup gate = core's install lock (installing/install_failed → 409), no suspension; extension v0.4 adds setup state + retry (revised 2026-11-12, ADR 0006) | Backend-enforced by core, also respected by the old UI and the API | A failed first install needs the retry route (core's unlock is itself refused while locked) |
| D-007 | Types generated from `/openapi.json` (openapi-typescript + openapi-fetch) | No invented endpoints; one source of truth | Regenerate on every panel upgrade |
| D-008 | CodeMirror 6 instead of Monaco | Smaller bundle, easy theming with `--syn-*` | No Monaco/yjs collaboration in v1 |

## 9. Proposed system architecture [P]
```mermaid
flowchart LR
  subgraph Client
    SPA[H0rizon SPA<br/>React + TanStack Query + Zustand]
  end
  subgraph Host["Oracle ARM64 host"]
    CADDY[Caddy :443]
    subgraph Compose["/opt/calagopus-panel"]
      PANEL["Calagopus panel :heavy :8000<br/>+ com.ofekassiag.h0rizon"]
      PG[(Postgres 18<br/>core + h0_* tables)]
      VK[(Valkey)]
    end
    WINGS[Wings :8080 / SFTP :2022]
    C1[(container srv A<br/>/home/container/instances/*<br/>active → instances/x)]
    STATIC[/srv/h0rizon-panel/current/]
  end
  SPA -->|GET / (static)| CADDY --> STATIC
  SPA -->|/api/* cookie| CADDY --> PANEL
  SPA -->|wss console, upload/download JWT| CADDY -->|node.ofekassiag.com| WINGS
  PANEL --> PG & VK
  PANEL <-->|node token| WINGS --> C1
  EXT[Upstream catalogs<br/>PaperMC, Mojang, Fabric, Forge, BungeeCord] <-.cached.- PANEL
```

**Request lifecycle** (normal client call):
```mermaid
sequenceDiagram
  participant B as Browser (panel.ofekassiag.com)
  participant C as Caddy
  participant P as Calagopus (+ext)
  participant W as Wings
  B->>C: POST /api/client/servers/{s}/power (cookie)
  C->>P: proxy (X-Forwarded-Host=panel.ofekassiag.com)
  P->>P: client::auth → server auth → permission control.restart
  P->>W: POST /api/servers/{s}/power (node token)
  W-->>P: 204
  P-->>B: 200 {}
  W-->>B: WS "status" running (separate socket)
```

## 10. Frontend architecture [P]
**Stack** (each item matches Calagopus' own choice unless noted):

| Tech | Why | Used by Calagopus? |
|---|---|---|
| React 19 + TS strict | brief requirement; component model | yes |
| Vite 8 | fast builds; static output for Caddy | yes |
| Tailwind 4 | utility classes mapped to DS tokens (`@theme`) | yes |
| Zustand | UI state (theme, sidebar, palette, wizard draft cache, console buffers) | yes |
| TanStack Query | server state, caching, retries, invalidation | yes |
| react-router 7/8 (data router) | URL routing (the prototype had none) | yes |
| openapi-typescript + openapi-fetch | typed client generated from the live spec | no (they hand-write `api/*.ts`) |
| zod | form and response validation for extension payloads | yes |
| CodeMirror 6 | file editor | no (Monaco) |
| xterm.js 6 or a custom virtualized log view | console; custom view matches the DS `.term` better | xterm yes |
| Biome, Vitest, React Testing Library, MSW, Playwright | lint/format, unit, component, API mocks, e2e | Biome yes |

**Layout**
```
frontend/
  index.html  vite.config.ts  biome.json  tsconfig.json
  src/
    main.tsx  app/router.tsx  app/providers.tsx
    styles/tokens.css            # DS tokens (dark + light), copied verbatim from design/
    styles/base.css              # reset, focus ring, reduced-motion
    lib/api/schema.d.ts          # generated: openapi-typescript http://127.0.0.1:8000/openapi.json
    lib/api/client.ts            # openapi-fetch, credentials:'same-origin', error normalisation
    lib/ws/ServerSocket.ts       # Wings WS: auth, re-auth on 'token expiring', backoff reconnect
    lib/hue.ts  lib/format.ts  lib/minecraft/{properties,whitelist}.ts
    components/ui/               # Button, IconButton, Chip, StatusDot, Switch, Segmented, Select, Tabs,
                                 # Stepper, Card, Stat, List, DataTable, Menu, Dialog, Wizard, Toaster,
                                 # Skeleton, EmptyState, CheckRow, Field, SearchPill, Composer, Icon
    components/shell/            # MenuBar, ServerRail, Sidebar, TopBar, BottomNav, CommandPalette
    features/<feature>/          # auth, dashboard, servers, instances, console, files, players,
                                 # properties, backups, databases, schedules, users, network,
                                 # startup, settings, activity, setup, marketplace
    stores/                      # ui.ts, console.ts, setup.ts
```

**Routes** (URL-addressable versions of the prototype views):

| Route | Purpose |
|---|---|
| `/login`, `/login/2fa`, `/auth/reset-password/*` | Calagopus paths, mirrored for email links [U: exact paths to copy from the stock router in Phase 2] |
| `/` | dashboard |
| `/activity` | global activity |
| `/market` | marketplace |
| `/setup` | locked first-run wizard |
| `/servers/:id` | overview |
| `/servers/:id/{console,instances,files/*,players,properties,backups,databases,schedules,users,network,startup,settings,activity}` | per-server sections |

**Patterns**
- **Route guards:** `RequireAuth` → `RequireSetupComplete` (reads `GET /api/client/h0rizon/setup`), then server guards on `ApiServer.permissions` to hide what the user can't use. The backend still enforces everything.
- **Data:** queries keyed `['server', id, 'files', dir]`. Mutations invalidate the affected keys. WS events patch the query cache (status, stats).
- **States:** every async view renders through one component, `<AsyncView>`, covering loading (skeleton), empty, error (retry plus message from `ApiError`) and success.
- **Keyboard:** keep the prototype shortcuts (Ctrl+K, Alt+1..9, Alt+N/M/O, Ctrl+B).
- **i18n:** strings live in a `t()` table from day one (English only in v1).

## 11. Rust backend architecture (extension) [P]
```
extension/com.ofekassiag.h0rizon/
  Metadata.toml            # package_name="com.ofekassiag.h0rizon", panel_version="~1.2.9"
  Cargo.toml
  src/lib.rs               # ExtensionStruct + Extension impl
  src/routes/{setup,servers,instances,software,players}.rs
  src/provision/{job.rs,reconciler.rs,egg.rs}
  src/catalog/{paper.rs,mojang.rs,fabric.rs,forge.rs,velocity.rs,bungee.rs,cache.rs}
  src/mcping.rs            # Server List Ping (protocol handshake + status JSON)
  src/quota.rs  src/permissions.rs  src/error.rs
  migrations/20261110000000_init/{up.sql,down.sql}
  eggs/h0rizon-minecraft-multi.json   # egg imported via admin API
```
Interface sketch. Trait and builder names are [V]; exact signatures are [U] until checked against the template:
```rust
#[derive(Default)]
pub struct ExtensionStruct { state: OnceCell<Arc<H0State>> }

#[async_trait::async_trait]
impl Extension for ExtensionStruct {
    async fn initialize(&mut self, state: State) { /* store state, build reqwest client, catalog cache */ }

    async fn initialize_router(&mut self, state: State, b: ExtensionRouteBuilder) -> ExtensionRouteBuilder {
        b.add_client_api_router(|r| r
              .nest("/h0rizon/setup",    routes::setup::router(&state))
              .nest("/h0rizon/servers",  routes::servers::router(&state))
              .nest("/h0rizon/software", routes::software::router(&state)))
         .add_client_server_api_router(|r| r
              .nest("/h0rizon/instances", routes::instances::router(&state))
              .nest("/h0rizon/players",   routes::players::router(&state)))
         .add_admin_api_router(|r| r.nest("/h0rizon/quotas", routes::quotas::router(&state)))
    }

    async fn initialize_background_tasks(&mut self, _s: State, b: BackgroundTaskBuilder) -> BackgroundTaskBuilder {
        b.add_task("h0rizon_provision_reconciler", provision::reconciler::run)   // every 10 s
         .add_cron_task("h0rizon_catalog_refresh", "0 */30 * * * *", catalog::refresh)
    }

    async fn initialize_permissions(&mut self, _s: State, p: ExtensionPermissionsBuilder) -> ExtensionPermissionsBuilder {
        permissions::register(p) // h0rizon.servers.create, h0rizon.instances.{read,create,update,delete,activate}
    }
}
```
Event hook: subscribe to `ServerEvent::InstallCompleted { successful }` and pass it to `provision::job::on_install_completed`. The reconciler is the fallback if an event is missed: it polls `servers.status` for jobs in `installing`.

## 12. API integration specification [P]
Extension endpoints. These are new; we own the contract, and all of them appear in `/openapi.json` automatically.

| Method | Path | Permission | Body → Response |
|---|---|---|---|
| GET | `/api/client/h0rizon/setup` | authenticated | → `SetupState` |
| PUT | `/api/client/h0rizon/setup` | authenticated | `{step, draft}` → `SetupState` (draft persisted) |
| GET | `/api/client/h0rizon/software` | authenticated | → `SoftwareCatalog` |
| GET | `/api/client/h0rizon/software/{id}/versions` | authenticated | → `Version[]` (cached) |
| GET | `/api/client/h0rizon/quota` | authenticated | → `{max_servers, used_servers, max_memory_mb, …}` |
| POST | `/api/client/h0rizon/servers` | `h0rizon.servers.create` + quota | header `Idempotency-Key`; `CreateServerRequest` → `202 ProvisionJob` |
| GET | `/api/client/h0rizon/jobs/{id}` | job owner | → `ProvisionJob` |
| POST | `/api/client/h0rizon/jobs/{id}/retry` | job owner | → `ProvisionJob` |
| GET | `{s}/h0rizon/instances` | `h0rizon.instances.read` | → `Instance[]` (+ `active`) |
| POST | `{s}/h0rizon/instances` | `h0rizon.instances.create` | `Idempotency-Key`; `CreateInstanceRequest` → `202 ProvisionJob` |
| PATCH | `{s}/h0rizon/instances/{slug}` | `.update` | `{name?}` → `Instance` |
| DELETE | `{s}/h0rizon/instances/{slug}` | `.delete` | → `204` (not allowed for the active instance) |
| POST | `{s}/h0rizon/instances/{slug}/activate` | `.activate` + control.start/stop | `{restart:boolean}` → `ProvisionJob` |
| GET | `{s}/h0rizon/players/online` | control.read-console | → `{online, max, players:[{name,id}], motd, version}` |
| GET/PUT | `/api/admin/h0rizon/quotas[/{user}]` | admin | quota CRUD |

TypeScript contract (mirrored by the Rust `serde` structs):
```ts
type InstanceType = 'vanilla' | 'modded' | 'proxy';
type SoftwareId = 'vanilla' | 'paper' | 'spigot' | 'fabric' | 'forge' | 'sponge' | 'velocity' | 'bungeecord';
interface Software { id: SoftwareId; type: InstanceType; name: string; available: boolean; reason?: string }
interface Version { id: string; stable: boolean; java: 8 | 11 | 17 | 21 | 25; image: string; released?: string; warnings?: string[] }
interface Gameplay { gamemode: 'survival'|'creative'|'adventure'|'spectator'; difficulty?: 'peaceful'|'easy'|'normal'|'hard';
  spawnProtection: number; whitelist: { enabled: boolean; players: string[] }; motd?: string }
interface CreateInstanceRequest { slug: string; name: string; software: SoftwareId; version: string; gameplay?: Gameplay; activate: boolean; startAfter: boolean }
interface CreateServerRequest { name: string; memoryMb: number; firstInstance: CreateInstanceRequest; acceptEula: true }
type JobState = 'queued'|'creating_server'|'installing'|'configuring'|'starting'|'succeeded'|'failed'|'cancelled';
interface ProvisionJob { id: string; kind: 'server'|'instance'|'activate'; state: JobState; step: number; steps: number;
  serverUuid?: string; instanceSlug?: string; error?: { code: string; message: string; retryable: boolean }; updatedAt: string }
interface Instance { slug: string; name: string; type: InstanceType; software: SoftwareId; version: string;
  image: string; state: 'installing'|'ready'|'failed'; active: boolean; createdAt: string }
interface SetupState { required: boolean; step: 'type'|'software'|'version'|'gameplay'|'review'|'provisioning'|'done';
  draft?: Partial<CreateServerRequest>; jobId?: string }
```
Example:
```http
POST /api/client/h0rizon/servers
Idempotency-Key: 7c1e8b8e-3c71-4a0e-9a8a-0e7b2f1c9d11
{"name":"survival","memoryMb":4096,"acceptEula":true,
 "firstInstance":{"slug":"main","name":"Survival","software":"paper","version":"1.21.4","activate":true,"startAfter":true,
   "gameplay":{"gamemode":"survival","spawnProtection":16,"whitelist":{"enabled":true,"players":["Notch"]}}}}
→ 202 {"id":"…","kind":"server","state":"queued","step":0,"steps":5}
```
Error contract: Calagopus `ApiError` shape `{"errors":[…]}`, plus `code` for extension errors: `setup_required`, `quota_exceeded`, `no_capacity`, `version_unavailable`, `slug_taken`, `instance_active`, `idempotency_conflict`, `upstream_unavailable`.

## 13. Authentication and authorization [V core, P ext]
```mermaid
sequenceDiagram
  participant B as SPA
  participant P as Calagopus
  B->>P: POST /api/auth/login {user,password,captcha?}
  alt 2FA
    P-->>B: {type:two_factor_required, token, methods}
    B->>P: POST /api/auth/login/checkpoint {code, confirmation_token}
  end
  P-->>B: Set-Cookie calagopus_session (HttpOnly, Lax, host-only, Secure)
  B->>P: GET /api/client/account (cookie)
  B->>P: GET /api/client/h0rizon/setup
  Note over B,P: every request: client::auth → (server auth) → permission check → ext check
```
- **Sessions:** cookie only in the browser. API keys never go in the SPA. Logout via `POST /api/client/account/logout`. Session list and revocation from `/api/client/account/sessions`.
- **CSRF:**
  - Lax cookie plus non-simple content types (`application/json`) [V].
  - Caddy adds an Origin/Sec-Fetch-Site check for state-changing `/api/` requests on panel. (`files/write` takes text/plain; see research/security-findings S7.) [P]
- **Authorization:**
  - Core permission strings (`control.*`, `file.*`, …) come from `ApiServer.permissions`.
  - Extension permissions `h0rizon.*` are registered through `initialize_permissions`, so subusers can be granted them in the existing subuser UI.
  - Ownership: only the owner or an admin may create instances on a server [P].
- **WebSocket:** a short-lived JWT (600 s) that carries the permissions. Wings closes revoked sessions [V].
- **Captcha and 2FA:** reuse the Calagopus settings. The SPA renders the captcha widget configured in `/api/settings` [U: provider types].

## 14. Database and data ownership [P]
Calagopus stays authoritative for users, servers, permissions, state, allocations, eggs, backups and schedules. The extension stores **only**:
```sql
-- migrations/20261110000000_init/up.sql
CREATE TABLE h0_quotas (
  user_uuid      uuid PRIMARY KEY NULL,          -- NULL row = default quota
  max_servers    int  NOT NULL DEFAULT 0 CHECK (max_servers >= 0),
  max_memory_mb  int  NOT NULL DEFAULT 0,
  max_disk_mb    int  NOT NULL DEFAULT 0,
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX h0_quotas_default ON h0_quotas ((user_uuid IS NULL)) WHERE user_uuid IS NULL;

CREATE TABLE h0_provision_jobs (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key  text NOT NULL,
  user_uuid        uuid NOT NULL,
  server_uuid      uuid NULL,
  kind             text NOT NULL CHECK (kind IN ('server','instance','activate')),
  state            text NOT NULL,
  step             int  NOT NULL DEFAULT 0,
  request          jsonb NOT NULL,
  error            jsonb NULL,
  attempts         int  NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_uuid, idempotency_key)
);
CREATE INDEX h0_jobs_active ON h0_provision_jobs (state) WHERE state NOT IN ('succeeded','failed','cancelled');

CREATE TABLE h0_instances (
  server_uuid  uuid NOT NULL,
  slug         text NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,30}$'),
  name         text NOT NULL,
  type         text NOT NULL,
  software     text NOT NULL,
  version      text NOT NULL,
  image        text NOT NULL,
  state        text NOT NULL DEFAULT 'installing',
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (server_uuid, slug)
);

CREATE TABLE h0_setup_state (
  user_uuid   uuid PRIMARY KEY,
  step        text NOT NULL,
  draft       jsonb NOT NULL DEFAULT '{}',
  job_id      uuid NULL REFERENCES h0_provision_jobs(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
-- down.sql drops the four tables.
```
- **Foreign keys to core tables:** deliberately omitted, so core migrations aren't coupled to ours. A cleanup job removes rows for deleted servers and users. [P; alternative: FKs to `servers(uuid)` ON DELETE CASCADE if the core PK is stable. U]
- **The active instance is *not* stored here.** The egg variable `H0_ACTIVE` is authoritative; `Instance.active` is derived from it.
- **Retention:** jobs older than 90 days in a final state are deleted by a cron task.
- **Backup:** these tables are in the same Postgres, so they are covered by the DB backup plan (§35).

## 15. Instance management [P]
- **Purpose:** manage the instances inside a server (list, create, rename, delete, activate) and manage servers themselves (list, create, power, delete).
- **Workflows:**
  - Instance manager table (prototype "Instances"): Name, Type chip, Software+version, Status (Active/Ready/Installing/Failed), and actions (Activate, Copy settings, Delete).
  - "Create instance" opens the instance wizard (§16).
  - Activate: confirm dialog ("Server will restart") → job.
- **Dashboard servers:** `GET /api/client/servers`, with resources per running server (WS for the selected one, polling `resources` every 10 s for the grid).
- **Mapping:**
  - A Calagopus server is the container, limits, allocation and backups.
  - An H0rizon instance is a directory plus metadata, with no duplicate server abstraction.
  - Server groups (`/api/client/servers/groups`) can power rail ordering.
- **Permissions:** `h0rizon.instances.*`; power permissions are needed for activation.
- **Validation:**
  - Slugs are unique per server.
  - The software must exist in the catalog.
  - Memory for the instance fits the server limit.
  - The disk estimate fits the free disk (`resources.disk_bytes` against `limits.disk`).
- **Errors:** `instance_active` (can't delete the active one), `slug_taken`, `install_failed` (logs link), `server_busy` (409 from core while installing).
- **Security:**
  - Slugs are validated, so no path injection into `instances/<slug>`.
  - The extension writes only egg variables and triggers core reinstall; it never touches the host filesystem directly.
- **Tests:**
  - Rust: unit tests for slug validation, job state machine and idempotency; integration tests against a test DB (sqlx test).
  - Frontend: wizard and table component tests; Playwright creating an instance on a staging server.
- **Acceptance:**
  - Create, activate and delete work on a real server.
  - The active instance survives a panel restart.
  - A broken `active` symlink self-heals on the next start.

## 16. Instance provisioning lifecycle [P, built on V mechanics]
```mermaid
stateDiagram-v2
  [*] --> queued: POST (Idempotency-Key)
  queued --> creating_server: kind=server
  queued --> installing: kind=instance
  creating_server --> installing: core server created (suspended, skip_installer=false)
  installing --> configuring: ServerEvent::InstallCompleted{successful:true}
  installing --> failed: InstallCompleted{false} / timeout 30 min
  configuring --> starting: write server.properties, whitelist.json, eula.txt; set H0_ACTIVE (if activate)
  configuring --> succeeded: startAfter=false
  starting --> succeeded: WS status=running or resources.state=running (≤5 min)
  starting --> failed: crash / timeout (logs attached)
  failed --> queued: retry (same job id)
  succeeded --> [*]
```
**Steps for kind=instance** (all through core mechanisms):
1. Validate (quota, slug, software/version from the catalog, compatibility: Java image per version).
2. `PUT startup/variables`:

   | Variable | Value |
   |---|---|
   | `H0_INSTANCE` | slug |
   | `H0_SOFTWARE` | software id |
   | `H0_VERSION` | version |
   | `H0_BUILD` | `latest` |

   Plus `PUT startup/docker-image` if the instance is being activated [V endpoints].
3. `POST settings/install {truncate_directory:false, start_on_completion:false}` [V]. Wings runs the H0rizon egg install script, which writes **only** into `/mnt/server/instances/$H0_INSTANCE` and reports progress via `$INSTALL_PROGRESS_FILE` [V mechanism].
4. Progress reaches the browser over the console WS (`install started/progress/output/completed`) [V]. The job row mirrors coarse states for refresh-safe recovery.
5. On success, write the config files through the core files API. `eula.txt` is written only if the user accepted.
6. Optionally activate and start.

**Idempotency and recovery:**
- `(user, Idempotency-Key)` is unique. A repeated POST returns the existing job, and a different body with the same key gets 409 `idempotency_conflict`.
- Server creation stores `server_uuid` on the job **before** it calls core create, in one transaction with a core-side `external_id = job.id` [V field `external_id` on admin create]. A crash mid-create is then detected by looking up `external_id`, so no duplicate servers are created.
- The reconciler resumes jobs left in non-final states after a restart.

**Egg** "H0rizon Minecraft (multi-instance)" [P], imported once via `POST /api/admin/nests/{nest}/eggs/import`:
- startup:
  `sh -c 'ln -sfn "instances/${H0_ACTIVE}" .active.tmp && mv -Tf .active.tmp active && cd active && exec sh ./.h0/start.sh'`
- install script: dispatches on `H0_SOFTWARE`:
  - paper/velocity: PaperMC Fill API v3 download with sha256 check
  - vanilla: Mojang piston-meta
  - fabric: meta.fabricmc.net server launcher
  - forge: maven installer `--installServer`
  - spigot: BuildTools; slow, so it is flagged
  - bungeecord: Jenkins lastSuccessfulBuild
  - sponge: unavailable until verified

  It writes `.h0/start.sh` with the right java/proxy command, using `SERVER_MEMORY` and `SERVER_PORT`.
- variables: `H0_ACTIVE`, `H0_INSTANCE`, `H0_SOFTWARE`, `H0_VERSION`, `H0_BUILD`. They are user-viewable but **not user-editable** (only the extension sets them).
- images: yolks `java_8/11/17/21/25`, chosen per version by the catalog's Java mapping.

[U] Verify in Phase 3:
- the installer container gets the server's current variables at reinstall time
- `install_failed` keeps 409 semantics
- yolks images exist for arm64 (the current server already runs `java_25` on arm64 [V])

## 17. First-time setup wizard [P]
```mermaid
stateDiagram-v2
  [*] --> type: GET /setup → required=true
  type --> software
  software --> version
  version --> gameplay: not proxy
  version --> review: proxy
  gameplay --> review
  review --> provisioning: POST /h0rizon/servers (Idempotency-Key = draft id)
  provisioning --> done: job succeeded → server unsuspended
  provisioning --> failed: job failed
  failed --> review: edit & retry (same job)
  failed --> provisioning: retry
  done --> [*]: unlock panel
```
- **Purpose:** first experience for a user with no ready server. The UI is the prototype `#iw` in `startup` mode: full-screen, opaque lock scrim, "🔒 Server setup" chip, no Cancel, and global shortcuts blocked.
- **When `required=true`:** the user owns no server with a `succeeded` creation job and no pre-existing non-H0rizon server (existing servers such as `a4ed0a21` count as set up).
- **Persistence:** every step `PUT /setup {step, draft}`, debounced. A refresh resumes at the saved step, and while a job is running it re-attaches to the job and the WS install events.
- **Backend enforcement:**
  1. The SPA routes everything to `/setup`.
  2. The extension returns 403 `setup_required` on all extension routes except setup, software and quota.
  3. **The new server is created `suspended`.** Core then rejects power, console, files and all other client server routes [V suspension blocks client server routes; exact code 409/403 is U], including from old.ofekassiag.com and from API keys.
  4. The extension unsuspends only after `succeeded`.
- **Failure:** the server stays suspended. The job error is shown with Retry or Back to review. Retry reuses the same server (no duplicate). "Start over" deletes the half-created server through the extension (owner-only, suspended servers only).
- **Same pipeline:** the wizard posts to the same `POST /h0rizon/servers` as "New server". There is one provisioning implementation.
- **Tests:** a Playwright flow covers refresh mid-provisioning, a forced failure (an invalid version injected in a test build), and checks that a direct `POST /power` on the suspended server is rejected.
- **Acceptance:**
  - A new user can't reach the console or files until success.
  - A refresh at any step resumes.
  - A failure doesn't unlock.

## 18. Filesystem architecture [P on V constraints]
```
/var/lib/calagopus-wings/volumes/<server-uuid>/      (host)  ==  /home/container (container)
├── active -> instances/survival          # relative symlink, rebuilt at every start from $H0_ACTIVE
├── .active.tmp                           # transient during swap
├── instances/
│   ├── survival/                         # Paper 1.21.4
│   │   ├── .h0/start.sh  .h0/instance.json
│   │   ├── server.jar  server.properties  eula.txt  whitelist.json  ops.json  banned-players.json
│   │   ├── plugins/  world/  logs/
│   └── lobby/                            # Velocity 3.4
│       ├── .h0/start.sh  velocity.toml  plugins/
├── .backups/   (wings backup mount, if enabled)
└── .trash/     (tmpfs, wings)
```
- **Why it's safe:**
  - The symlink is *relative* and inside the root, so it never crosses the host/container boundary.
  - Wings' cap-std filesystem resolves it within the root [V]. An escaping link (`../..`) would be denied [V].
  - The container runs as 994:984 with read-only rootfs outside `/home/container` [V].
- **Atomicity:** `ln -sfn` to a temporary link, then `mv -T` (rename(2)) replaces `active` atomically. It runs only at container start, while nothing else uses it.
- **Switching:** stop → set `H0_ACTIVE` (+ docker image) → start. Files in the panel default to `/active` but show all instances.
- **Recovery:**
  - `H0_ACTIVE` is authoritative, so a missing or wrong symlink is fixed on the next start.
  - If `instances/$H0_ACTIVE` is missing, the start script prints a clear error and exits non-zero, and the job is marked failed.
- **Backups:**
  - Core backups cover the whole volume.
  - "Backup this instance" = core backup with `ignored_files` listing the other `instances/*`.
  - Restoring a single-instance backup must not truncate the others. [V 2026-11-09: `POST …/backups/{b}/restore` takes `truncate_directory` (bool) and `restore_startup`, so a non-truncating restore is supported.]
- **Security:**
  - The slug regex prevents traversal.
  - The UI never offers to create symlinks pointing outside `instances/`.
  - `files/create-symlink` is hidden from the H0rizon file manager.
- **Conflicts with Calagopus' design (owner accepted):**
  - Limits, port and backups are per server.
  - Only one instance runs at a time.
  - A truncating reinstall from the old UI destroys all instances; the H0rizon UI never sends it. Phase 3 checks whether a before-hook can block it.
- **Existing server `a4ed0a21`:** stays on its Paper egg. An optional "Convert to multi-instance" action:
  1. requires a fresh backup
  2. moves the root contents into `instances/main/` via `files/rename`
  3. switches the egg (admin PATCH `egg_uuid`)
  4. sets `H0_ACTIVE=main`

  It is never automatic.

---
**Per-feature template.** Sections 19–29 each list: Purpose · Workflows · UI · Frontend · Backend/APIs · DB · Permissions · Validation · Errors · Security · Tests · Acceptance.

## 19. Console implementation
- **Purpose:** live console, command input, power, and live stats.
- **Workflows:**
  1. Open Console. Fetch `GET {s}/websocket` → connect → `auth`. On `auth success`, send `send logs` (history) and `send stats`.
  2. Typing in the composer sends `send command`. ↑/↓ cycles through local history.
- **UI** (prototype Console):
  - `.hdr`: status chip and dot, an address copy button, and power buttons enabled by state (Start only offline, Kill unless offline).
  - 4 stats: CPU, Memory, Disk, Network.
  - `.term` log with `w`/`e`/`m` line classes.
  - Dock `.cmd` composer.
  - Connection badge: Connecting, Live, Reconnecting (n), Offline.
- **Frontend:**
  - `ServerSocket` class:
    - Exponential backoff 1 s → 30 s with jitter.
    - On `token expiring`, re-fetch the token and re-`auth` without dropping the socket. On `token expired` or `jwt error`, re-fetch and reconnect.
    - Pauses when the tab is hidden for more than 5 minutes.
  - The log is a ring buffer of 5,000 lines in Zustand, rendered with virtualization.
  - ANSI colours are parsed into DS colour classes.
  - Auto-scroll only when the view is already at the bottom.
- **Backend/APIs:** core only [V]:
  - `GET {s}/websocket`
  - WS events: `console output`, `stats`, `status`, `install output`, `daemon message`
  - `POST {s}/power`, plus `POST {s}/command` as a fallback when the WS is down
- **DB:** none.
- **Permissions:**
  - `control.console` to send.
  - `control.read-console` for history.
  - `control.start`/`stop`/`restart` for power.
  - Buttons are hidden or disabled from `ApiServer.permissions`, and Wings enforces them [V].
- **Validation:** commands 1–1024 chars [V]; trimmed, with no newline injection.
- **Errors:**
  - 409 while installing: show the install progress view instead.
  - Suspended: show the setup or suspended banner.
  - WS 4xx: show a re-auth prompt.
- **Security:**
  - Console text is rendered as text, never as HTML (XSS).
  - The JWT is held in memory only and never stored.
- **Tests:**
  - `ServerSocket` unit tests with a mock WS (re-auth, backoff).
  - Component tests for state-dependent buttons.
  - e2e on staging: start, see output, run `list`.
- **Acceptance:**
  - Output appears in under 1 s.
  - Reconnect after a Wings restart needs no reload.
  - The token refresh at 10 min is seamless.

## 20. File manager implementation
- **Purpose:** browse, edit, upload, download, create, rename, move, delete, archive and chmod files.
- **UI** (prototype Files):
  - breadcrumb, filter field, New file, New folder, and Upload (`wh`)
  - selection bar (Rename, Download, Move, Archive, Delete)
  - sortable table (Name, Size, Modified), with folders first
  - drag-and-drop upload zone and right-click menu
  - editor: CodeMirror with find/replace, go to line, the DS status bar, and an "Unsaved changes" guard
- **Frontend:**
  - Routes use `/servers/:id/files/*path`.
  - Uploads take the URL from `GET files/upload` and send a multipart POST directly to Wings with progress (XHR `upload.onprogress`), several files in parallel.
  - Downloads take `GET files/download` and navigate to the signed URL.
  - Large files (over 5 MB, or binary detected) open as download-only.
  - The editor's language comes from the extension (properties, yml, json, toml, log, cfg).
- **Backend/APIs** (core [V]):

  | Action | Endpoint |
  |---|---|
  | List | `files/list?directory=` |
  | Read / write | `files/contents?file=`, `files/write?file=` |
  | Rename | `files/rename` |
  | Copy / delete | `files/copy`, `files/delete` (trash supported) |
  | Archive | `files/compress`, `files/decompress` |
  | Folders, permissions, fetch from URL | `files/create-directory`, `files/chmod`, `files/pull` |
  | Transfer | `files/upload`, `files/download` |
  | Long-running work | WS `operation progress/completed/error` |

- **Wings CORS:** uploads and downloads go to node.ofekassiag.com, so `https://panel.ofekassiag.com` must be in `allowed_origins`. It already is [V]. Add old. for the stock UI.
- **DB:** none.
- **Permissions:** `files.read`, `files.read-content`, `files.create`, `files.update`, `files.delete`, `files.archive`. `ignored_files` per subuser is honoured by core.
- **Validation:**
  - Names must not contain `/`, NUL, `..`.
  - Uploads are size-checked against `api.upload_limit` and free disk.
- **Errors:**
  - 404 path: go to the parent.
  - 413: "File too large".
  - Disk full: show it.
  - Conflicts on rename: offer overwrite or keep both.
- **Security:**
  - Path traversal is confined by Wings cap-std [V].
  - The editor never evaluates content.
  - SVG and HTML open as text only, never rendered.
  - Downloads use `Content-Disposition` from Wings.
- **Tests:**
  - Path utils.
  - Upload queue with a mocked XHR.
  - Editor dirty-guard.
  - e2e: create, edit, save, reload.
- **Acceptance:**
  - 500 MB upload with progress.
  - Edit `server.properties` and the change persists.
  - Multi-select delete.
  - Paths outside the root are impossible.

## 21. Player management
- **Purpose:** online players, count, whitelist, operators and bans.
- **UI** (prototype Players):
  - tabs: Online, Whitelist, Banned, Operators (with counts)
  - row menus: Kick, Op/Deop, Whitelist, Ban (with confirm)
  - operator level `.seg` 1–4
  - warning when `white-list=false` in properties
- **Frontend:** lists are read from `active/whitelist.json`, `ops.json`, `banned-players.json` and `banned-ips.json`, and parsed with zod.
- **Mutations:**
  - **While running:** console commands (`whitelist add X`, `op X`, `ban X reason`, `pardon X`, `kick X`, `whitelist reload`). Then re-read the files.
  - **While stopped:** edit the JSON directly via `files/write`. Whitelist and ops entries need a UUID; it is resolved server-side (see below).
- **Backend:**
  - `GET {s}/h0rizon/players/online` [P]: the extension does a Server List Ping to the server's allocation (ip:port from core) with a 2 s timeout and returns the sample players and counts. Results are cached for 5 s.
  - Full player lists beyond the ping sample (above 12) are parsed from console join/leave lines as a fallback [U].
  - Name → UUID lookup [P]: `GET /api/client/h0rizon/players/lookup?name=`, proxied to the Mojang profile API with caching. It is needed for offline whitelist edits.
  - Proxy instances (Velocity, Bungee) have no whitelist files; their tab shows online players only.
- **DB:** none.
- **Permissions:**
  - read: `control.read-console` plus `files.read-content`
  - write: `control.console` (running) or `files.update` (stopped)
- **Validation:** names match `^[A-Za-z0-9_]{3,16}$`; op level 1–4.
- **Errors:**
  - The ping fails while starting: show "Server not reachable yet".
  - Mojang lookup fails: show it and block the offline add.
- **Security:**
  - Names are validated before they go into a console command (no command injection: the strict regex, no spaces or newlines).
- **Tests:** JSON parsers, command builder escaping, and the SLP client against a fixture.
- **Acceptance:**
  - Online list within 5 s of a join.
  - Whitelist add works both online and offline.

## 22. Server properties
- **Purpose:** a structured `server.properties` editor.
- **UI** (prototype Properties): groups General, World, Access, Network. Controls are a switch, seg, text or number per key; each shows its raw `<code>` key and inline errors, with a search filter, Discard, and Save (`wh`, disabled unless the form is dirty and valid). Unknown keys are listed under "Advanced" as raw text.
- **Frontend:**
  - A lossless parser keeps comments, order and unknown keys, and escapes `\:`, `\=` and unicode.
  - A schema table (key, type, range, default, `restartRequired`) is versioned per Minecraft version range.
- **Backend:** core `files/contents` and `files/write` on `active/server.properties` [V].
- **Save behaviour:**
  1. Write the file.
  2. If any changed key is `restartRequired`, show the "Restart to apply" banner with a Restart action.
  3. A backup copy goes to `active/.h0/server.properties.bak` through `files/copy` before writing. [P; a full core backup is optional.]
- **Validation:**
  - ranges: `max-players` 1–10000, `view-distance` 2–32, `server-port` 1–65535
  - `motd` max 59 chars recommended
  - `server-port` must equal the allocation port; show a warning and lock it to the allocation by default
- **Errors:** parse failure falls back to raw-editor mode.
- **Security:** text is never executed.
- **Tests:** a round-trip parser property test (parse → serialize is identical for unchanged files).
- **Acceptance:** the edited file is byte-identical apart from the changed lines.

## 23. Backups
- **Purpose:** create, restore, delete, lock and download backups, with storage usage and scheduling.
- **UI:** prototype Backups list: "x of N backups used", Create backup (`wh`, disabled at the limit), and row actions download, restore (dialog), lock, delete (blocked when locked). Progress comes from WS `backup started/progress/completed`.
- **Backend:** core [V]:
  - `GET/POST {s}/backups`
  - `PATCH/DELETE {s}/backups/{b}`
  - `POST {s}/backups/{b}/restore`
  - `GET {s}/backups/{b}/download`
  - `GET {s}/backups/usage`
  - Limit from `ApiServer.feature_limits`.
  - Scheduling goes through Schedules (§25), using the backup step type [U: exact step action names, from `GET /schedules/...` schemas].
- **Multi-instance:**
  - "This instance only" sets `ignored_files` to the other instances.
  - The restore dialog warns that a whole-volume restore also overwrites the other instances [U truncate semantics].
- **DB:** none.
- **Permissions:** `backups.read`, `backups.create`, `backups.restore`, `backups.delete`, `backups.download`.
- **Validation:** name up to 191 chars [U]; no create at the limit.
- **Errors:** restore while running offers to stop first; a failed backup state is shown.
- **Security:** download URLs are short-lived JWTs [V].
- **Tests:** list and dialog components; e2e create → restore on staging.
- **Acceptance:** create and restore round-trip on a test server; locked backups can't be deleted.

## 24. Databases
- **Purpose:** MySQL/Postgres databases for plugins.
- **UI:** prototype list: Name, Host, Connections; New database; copy connection string; rotate password; delete.
- **Backend:** core [V]:
  - `GET/POST {s}/databases` (`{database_host_uuid, name}`)
  - `GET {s}/databases/hosts`
  - `PATCH/DELETE {s}/databases/{d}`
  - `POST …/rotate-password`
- **Prerequisite [U]:** a database host must be configured in Calagopus admin. None appears to exist yet. The leftover MariaDB on :3306 could serve, but it must not stay publicly exposed (S1). This is an owner decision.
- **Permissions:** `database.read`, `database.create`, `database.update`, `database.delete`, `database.view-password`.
- **Security:**
  - Passwords show only on explicit reveal.
  - The copy action puts them on the clipboard and nothing is logged.
  - The connection host shown is the internal docker gateway, not a public IP.
- **Tests and acceptance:** create a DB, connect from a plugin, rotate the password.

## 25. Schedules
- **Purpose:** cron-like automation (restart, backup, command, power).
- **UI:** list (Name, Cron, Active switch, Run now, delete) plus an editor: triggers (cron with a human preview and the next 5 runs), condition, and ordered steps with drag-to-reorder. Execution status comes from WS `schedule started/step status/completed` and `GET …/status`.
- **Backend:** core [V]:
  - `GET/POST {s}/schedules` `{name, enabled, triggers[], condition}`
  - `PATCH/DELETE {s}/schedules/{id}`
  - `POST …/trigger`, `…/abort`, `…/duplicate`
  - steps CRUD: `…/steps`, `PUT steps/order`
  - [U] Trigger and step JSON shapes are taken from the generated types; no hand-written enums.
- **Permissions:** `schedule.*`.
- **Validation:** the cron expression is validated client-side (croner-compatible) and server-side by core.
- **Acceptance:** a "restart daily 04:00" schedule runs and shows its history.

## 26. Users and permissions
- **Purpose:** invite subusers per server, assign permissions, and audit them.
- **UI:** list (User, Permission chips, Added) and an invite dialog (email plus a permission matrix grouped from `GET /api/client/permissions`, which includes the `h0rizon.*` groups registered by the extension).
- **Backend:** core `GET/POST {s}/subusers` `{email, permissions[], ignored_files[], captcha?}` and `PATCH/DELETE {s}/subusers/{user_uuid}` [V: stock UI].
- **Roles:** global roles are admin-only (old. UI) in v1.
- **Audit:** core activity (`GET {s}/activity`). Extension actions log through the core activity logger with `h0rizon:*` event names [U API].
- **Security:**
  - A user can't grant permissions they don't have; core enforces this [V per security docs].
  - Some actions refuse API keys [V].
- **Acceptance:** an invited subuser sees only the permitted sections, and the backend rejects the rest.

## 27. Network and allocations
- **Purpose:** view and add allocations, set the primary, add notes.
- **UI:** prototype Network table: Address, Primary chip, Note, and actions (make primary, delete).
- **Backend:** core `GET/POST {s}/allocations` and `PATCH/DELETE {s}/allocations/{id}` [V]. The allocation limit comes from `feature_limits`. Firewall rules (`{s}/firewall`) are optional for v2.
- **Multi-instance note:** every instance shares the server's primary allocation. A proxy instance needs the backend on a *different server*, reachable through the docker network `calagopus_nw` IP.
- **Validation:** the primary can't be deleted.
- **Acceptance:** add an allocation, make it primary, and the port follows in the properties warning.

## 28. Startup configuration
- **Purpose:** the startup command, variables and docker image.
- **UI** (prototype Startup):
  - The startup command is read-only for H0rizon-egg servers (managed by the egg).
  - Variables come from the core list, editable where `user_editable`. `H0_*` variables are hidden or read-only.
  - The Java/docker image dropdown lists the images the egg allows.
- **Backend:** core `GET/PUT {s}/startup/variables`, `PUT {s}/startup/command`, `PUT {s}/startup/docker-image` [V]. Core validation rules (Laravel-style) apply.
- **Security:**
  - The extension refuses edits to `H0_*` from users through a before-hook on the variable model, if available [U]. Otherwise the egg marks them non-editable [V capability].
  - Startup commands aren't concatenated in the browser.
- **Acceptance:** a changed variable takes effect on the next start; an invalid value shows the core error.

## 29. Marketplace architecture [P, Phase 8]
> **Superseded by [MARKETPLACE_PLAN.md](MARKETPLACE_PLAN.md)** (2026-11-13, proposed): catalog, install engine, presets, library, creators.
> **Built 2026-11-13 as extension v0.5, not installed** ([runbook](docs/runbooks/extension-v0.5-marketplace.md), D-020). Reality differs from the sketch below: the provider layer is an enum with pure parse functions (`src/market.rs`), routes are `GET /api/client/h0rizon/market/{providers | {provider}/search | {provider}/projects/{id}/versions}`, and **installing stays in the SPA** (core `files/pull` + `files/fingerprint` with the user's own permissions), so there is no extension install route and no `h0_market_installs` table yet. [Verified 2026-11-13, live APIs]: Modrinth v2 search/versions with sha1+sha512 on `cdn.modrinth.com`; Hangar v1 `projects?query&platform&version`, `projects/{slug}/versions?platform&platformVersion`, sha256 + `downloadUrl` on `hangarcdn.papermc.io`, `externalUrl` for files hosted elsewhere. CurseForge stays [Unverified] (needs a key; built from the documented v1 API, off until an admin stores a key). Spiget and modpacks were not built.
- **Purpose:** install compatible plugins, mods, modpacks and software into the active instance.
- **Provider abstraction** (extension, Rust):
  ```rust
  #[async_trait] trait MarketProvider {
      fn id(&self) -> &'static str;
      async fn search(&self, q: &SearchQuery) -> Result<Page<Project>>;
      async fn project(&self, id: &str) -> Result<ProjectDetail>;
      async fn versions(&self, id: &str, filter: &Compat) -> Result<Vec<ProjectVersion>>; // loader + game version
      async fn resolve_download(&self, version_id: &str) -> Result<Download>;           // url + sha
  }
  ```
- **Install:** `POST {s}/h0rizon/market/install {provider, versionId}`. The extension resolves a URL on the allowlist and calls core `files/pull` into `active/plugins` or `active/mods`, then verifies the hash where the provider gives one.
- **Records:** installed items go in `h0_market_installs(server_uuid, instance_slug, provider, project_id, version_id, file_path)`.
- **Candidate providers** (licensing, rate limits and terms reviewed in Phase 8; all [U]):

  | Provider | API key? | Notes |
  |---|---|---|
  | Modrinth API v2 | none | User-Agent required, ~300 req/min |
  | Hangar (PaperMC) | none for read | |
  | CurseForge | key required | ToS restricts redistribution; downloads only where the author allows |
  | SpigotMC via Spiget | none | unofficial |

- **Presets** (prototype "Publish preset"): v2.
- **Security:**
  - Download allowlist of provider CDN domains only.
  - Size cap.
  - Hash check.
  - No arbitrary URL from the client.

## 30. Design system and component architecture [V tokens]
- **Source:** [research/design-tokens.md](research/design-tokens.md). `design/Panel_Design_System.html` wins over the prototype.
- **Tokens:** `src/styles/tokens.css` copies the DS `:root` and `:root[data-theme="light"]` blocks verbatim, plus the shared scales (`--space-*`, `--radius-*`, `--text-*`, `--dur-*`, `--blur-menu`).
- **Tailwind 4:** `@theme` maps them (for example `--color-card: var(--card)`, `--radius-lg: 14px`). Lint rule: no hex or rgba literals in components (Biome `noRestrictedSyntax` or a grep check in CI).
- **Fonts:** Open Sans 400/600, self-hosted (fontsource) to avoid the Google Fonts dependency [P], with the same family stack.
- **Icons:** port the inline `IC` path set into `<Icon name>` (stroke 1.6, `vector-effect: non-scaling-stroke`). No icon library.
- **Components:** the list in research/design-tokens.md, with variants mirroring the DS class names (for example `<Button variant="wh|pri|ol|dng">`).
- **Accessibility:**
  - ARIA roles as in the DS (menu, tablist, switch, radiogroup, dialog).
  - Focus ring.
  - Dots always paired with text.
  - `prefers-reduced-motion`.
  - Contrast checked with axe in CI.
- **Fix list:** the 14 prototype↔DS inconsistencies (research/design-tokens.md §inconsistencies).
- **Storybook-lite:** a `/__ds` dev-only route renders every component in both themes for visual review [P].

## 31. Responsive behavior [V prototype, P implementation]
- **Breakpoint:** a single `max-width: 860px` (`useMediaQuery` plus CSS).
- **Desktop:** menubar, rail (52), sidebar (282), and content (max 980).
- **Mobile layout:**
  - The rail and menubar are hidden.
  - The sidebar is a slide-over: menu button, left-edge swipe, scrim.
  - A bottom nav replaces global navigation: Dashboard, Servers sheet, Marketplace, More.
  - The top bar is 50 px with 40 px buttons.
- **Mobile sizing:**
  - Touch targets are 40 px.
  - List rows are 48 px.
  - Inputs use 16 px text.
- **Mobile overlays and content:**
  - Menus, dialogs and wizards become bottom sheets.
  - The locked wizard goes full screen at `100dvh`.
  - Tables become stacked rows.
- **Tablet (861–1200 px):** the sidebar can be collapsed (Ctrl+B) [P].
- **Verification:** Playwright visual snapshots at 390, 768, 1280 and 1920 widths, in both themes.

## 32. Security threat model
| # | Threat | Vector | Mitigation |
|---|---|---|---|
| T1 | Account takeover | credential stuffing on `/api/auth/login` | core rate limits, captcha, 2FA available [V]; SPA surfaces 2FA setup |
| T2 | CSRF | Lax cookie + `text/plain` `files/write` from a sibling subdomain | Caddy Origin check for unsafe methods on panel.; keep the subdomain set trusted |
| T3 | XSS | console output, file names, MOTD, marketplace descriptions | React escaping, no `dangerouslySetInnerHTML`, sanitized markdown (DOMPurify) for marketplace, strict CSP on the SPA (`default-src 'self'; connect-src 'self' wss://node.ofekassiag.com https://node.ofekassiag.com`) |
| T4 | Privilege escalation through self-serve | crafted `POST /h0rizon/servers` (node, limits, egg) | server chooses the node, egg and limits; client sends only software, version, memory tier; quota check inside a DB transaction with `SELECT … FOR UPDATE` |
| T5 | Duplicate or DoS creation | replayed or rapid requests | Idempotency-Key, per-user rate limit (Valkey), max concurrent jobs = 1 per user |
| T6 | Path traversal | instance slug, file paths | slug regex; Wings cap-std confinement [V] |
| T7 | Command injection | player names, console | strict regex before building commands; startup from the egg only |
| T8 | Cross-instance or cross-server access | guessing server UUIDs | core server auth on every `{server}` route [V]; extension server routes mounted under `add_client_server_api_router` (server auth applied) [V] |
| T9 | Secrets leakage | admin keys or Wings token in the bundle | none in the frontend; the extension uses in-process state, never the HTTP admin API with a key |
| T10 | Malicious marketplace download | compromised URL | provider allowlist, hash check, size cap, files land in the container only |
| T11 | Setup-gate bypass | calling core routes directly | native suspension [V field], verified by an e2e negative test |
| T12 | Extension bug takes down the panel | panics | axum catch-panic layer [V]; extension endpoints are isolated and feature-flagged; rollback in §35 |
| T13 | Exposed infra | MariaDB :3306, ufw 8080/8443 | owner decision (S1/S2) before go-live |

## 33. Error handling and recovery
- **Error normalisation:** `ApiError {errors[]}` plus an optional `code` becomes `AppError {status, code, messages[], retryable}`.
  - Toasts for mutations.
  - Inline errors for forms.
  - A full-page error with Retry for queries.
- **Retries:** TanStack Query retries GETs (3, backoff) and never retries mutations, except idempotent extension POSTs that carry their key.
- **Status handling:**

  | Status | Behaviour |
  |---|---|
  | 401 | redirect to `/login?next=` |
  | 403 `setup_required` | `/setup` |
  | 409 installing | install progress view |
  | 429 | countdown |
  | 5xx | "Calagopus unavailable" banner, with old. as a fallback link |
- **Jobs:** durable in the DB, reconciled after restarts, retry with the same id, cancel where safe.
- **WebSocket:** auto reconnect with a connection badge; commands queued while reconnecting are dropped with a toast (never replayed silently).
- **Error boundary:** per route, with a "Report" button that copies diagnostics (route, request id, versions; no secrets).

## 34. Deployment architecture
```mermaid
flowchart TB
  subgraph Internet
    U[Users]
  end
  U -->|443| CADDY
  subgraph Host["panel (129.159.139.222) Ubuntu 24.04 arm64"]
    CADDY[Caddy 2.11]
    CADDY -->|panel. /| ST[/srv/h0rizon-panel/current → releases/<sha>/]
    CADDY -->|panel. /api,/openapi.json,/avatars,/assets,/wings-proxy| WEB
    CADDY -->|old. *| WEB
    CADDY -->|node.| WINGS[wings.service :8080]
    subgraph DC["docker compose /opt/calagopus-panel"]
      WEB[web: calagopus/panel:heavy<br/>+ extension] --> DB[(db)] & CACHE[(cache)]
    end
    WINGS --> GAME[game containers on calagopus_nw]
  end
```
Target Caddyfile (Phase 3 and 10). The existing blocks are kept, and a backup goes to `/etc/caddy/Caddyfile.bak-<date>`:
```caddyfile
old.ofekassiag.com {
    request_body { max_size 128MiB }
    reverse_proxy 127.0.0.1:8000
}

panel.ofekassiag.com {
    @api path /api/* /openapi.json /avatars/* /assets/* /wings-proxy/*
    handle @api {
        reverse_proxy 127.0.0.1:8000
    }
    handle {
        root * /srv/h0rizon-panel/current
        header /_h0/* Cache-Control "public, max-age=31536000, immutable"
        header /index.html Cache-Control "no-cache"
        try_files {path} /index.html
        file_server
    }
    header Referrer-Policy same-origin
}
```
The existing `request_body` limit and its `/api/remote/backups/*` exception are carried over unchanged.

- **SPA build and deploy:**
  1. `pnpm build` → `dist/`
  2. rsync to `/srv/h0rizon-panel/releases/<sha>/`
  3. swap the `current` symlink with `ln -sfn` + `mv -T`
- **Extension build and deploy:**
  1. `panel-rs extensions export` → `.c7s.zip`
  2. place it in the heavy image's extensions dir
  3. `POST /api/admin/extensions/manage/rebuild`, or restart the container
  4. watch `manage/status` and `manage/logs` [V endpoints]
- **Calagopus config changes (each needs owner approval):**
  - image `:latest` → `:heavy` (and an `extensions/` + `build/` bind mount, per the heavy docs [U exact paths])
  - Additional URL `https://old.ofekassiag.com`
  - Wings `allowed_origins += https://old.ofekassiag.com`, then restart Wings (game servers keep running) [U: verify Wings restart doesn't stop containers]

## 35. Migration and rollback
**Pre-flight** (before any infrastructure change):
1. `pg_dump` of the panel DB to `/srv/backups/`.
2. Copy `compose.yml` (with the encryption key) to a separate secure location.
3. Copy `/etc/calagopus-wings/config.yml` and the Caddyfile.
4. Fresh Wings backup of `a4ed0a21`.

**Sequence:**

| Step | Change | Rollback |
|---|---|---|
| M1 | Caddy `old.` site + Additional URL + Wings allowed_origins | remove the block or the setting |
| M2 | Image `:heavy` with no extension (identical behaviour) | revert the image tag |
| M3 | Install the extension (migrations add `h0_*` only) | disable the extension → restart; uninstall keeps tables; `down.sql` drops them |
| M4 | Import the H0rizon egg (new egg; existing servers untouched) | delete the egg (if unused) |
| M5 | Deploy the SPA to `/srv/h0rizon-panel` and preview it via `beta.panel` or a local port | none needed |
| M6 | **Cutover:** switch the `panel.` block to SPA + API | restore the Caddyfile backup and `caddy reload` (seconds) |
| M7 | Optional per-server "convert to multi-instance" | the reverse moves documented in ADR 0004 |

**Other guarantees:**
- **Upgrades:** each Calagopus upgrade runs `extension compatibility CI`:
  1. bump `panel_version`
  2. build against the new tag
  3. regenerate the OpenAPI types and type-check the SPA
  4. then upgrade the panel first and Wings after it [V upgrade order]
- **Never:** reset the DB, delete servers, or reinstall Calagopus.

## 36. Testing strategy
| Layer | Tool | Scope |
|---|---|---|
| Lint, format, type | Biome, `tsc --noEmit`, `cargo clippy -D warnings`, `cargo fmt --check` | every commit |
| Unit (FE) | Vitest | parsers (properties, whitelist), ServerSocket, stores, utils |
| Component | React Testing Library + MSW (handlers typed from the OpenAPI schema) | all components and feature views; a11y via `vitest-axe` |
| Unit (Rust) | `cargo test` | slug/quota/idempotency, job state machine, catalog parsers (fixtures), SLP client |
| Integration (Rust) | `sqlx::test` against a throwaway Postgres, wiremock for upstream catalogs | routes, migrations up and down |
| Contract | script: every route the SPA calls exists in `/openapi.json` | CI and before deploy |
| e2e | Playwright against a **staging** Calagopus (separate compose project on other ports, its own DB, a test node or the same Wings with test servers [U owner decision]) | login, 2FA, setup wizard (incl. refresh and failure), create instance, console, files, backups, gate bypass attempts |
| Visual | Playwright screenshots at 4 widths × 2 themes | shell and key screens |
| Security | OWASP ZAP baseline on staging, manual threat-model checklist, `cargo audit`, `pnpm audit` | Phase 9 |
| Recovery | kill the panel mid-provisioning, restart Wings, Caddy rollback drill | Phase 9 |

## 37. Logging and monitoring
- **Extension logging:** `tracing` spans with `job_id`, `server_uuid`, `user_uuid`. It goes to the existing panel log (`/opt/calagopus-panel/logs`). Secrets are never logged.
- **Audit:** extension actions are written to core activity (`h0rizon:server.create`, `h0rizon:instance.activate`, …) [U API].
- **SPA:** an error boundary posts to `POST /api/client/h0rizon/client-errors` (rate limited, optional) [P]. There is no third-party telemetry by default.
- **Health:**
  - Caddy and uptime check: `GET /api/settings` and `GET /` on panel. and old.
  - Wings: `systemctl is-active wings`.
  - Job backlog: an admin endpoint plus a log warning when a job is stuck for more than 30 minutes.
- **Metrics (optional v2):** expose job counts and catalog cache age on an admin endpoint.

## 38. Performance considerations
- **SPA budget:** under 250 kB gzip initial JS. Routes are code-split; CodeMirror and marketplace are lazy. Fonts are self-hosted with `font-display: swap`.
- **Polling:** the dashboard polls `resources` every 10 s only for visible servers. The selected server uses the WS. No polling in hidden tabs.
- **Console:** ring buffer with virtualized rendering, and messages batched per animation frame.
- **Files:** paginated `files/list` (core supports `page`/`per_page` [V]) and virtualized tables.
- **Catalog:** version lists are cached in Valkey or memory for 30 minutes, with stale-while-revalidate. Upstream outages serve the stale data.
- **Builds:** heavy-image rebuilds are CPU and RAM heavy on 4 vCPU, so schedule them off-peak [U: measure in Phase 3].

## 39. Implementation roadmap
Each phase ends with a demo and owner sign-off. Phases 2 and 3 can run in parallel.

| Phase | Objectives | Depends | Main modules / files | APIs | Tasks | Tests | Deliverables / exit criteria |
|---|---|---|---|---|---|---|---|
| **0 Discovery** | understand Calagopus, infra | none | `research/*`, `docs/*` | live spec | done | n/a | ✅ this repo |
| **1 Spec** | approve plan.md, close §41 questions | 0 | `plan.md`, ADRs | none | owner review | n/a | plan approved |
| **2 Frontend foundation** | repo tooling, tokens, components, shell, routing, auth, API client | 1 | `frontend/*` | `/api/auth/*`, `/api/client/account`, `/api/client/servers` | Vite+TS+Biome+Vitest setup; `tokens.css`; Icon set; UI kit (§30); shell (rail, sidebar, topbar, bottom nav, palette); login + 2FA; generated types | unit, component, a11y, visual | log in on a local dev proxy (`vite --proxy /api → 127.0.0.1:8000`), see the real server list in the DS look; `/__ds` complete |
| **3 Calagopus integration** | extension skeleton, `:heavy`, old. domain | 1 (owner approves infra) | `extension/*`, `deploy/*` | `/api/admin/extensions/manage/*` | M1–M4; extension `GET /h0rizon/setup` + permissions; verify all [U] items in §7/§16/§18 | `cargo test`, migration up/down | extension shows "running" in admin; old. serves the stock UI; stock panel unaffected |
| **4 Core management** | dashboard, server overview, console, power, stats | 2, 3 | `features/{dashboard,console}` | resources, power, websocket, command | ServerSocket, console view, stats cards, rail status | ServerSocket unit, e2e console | live console + power on a real server |
| **5 Instance manager** | catalogs, egg, instances, provisioning jobs, self-serve create | 3, 4 | ext `provision/*`, `catalog/*`, `routes/instances.rs`; FE `features/instances`, wizard | startup/variables, settings/install, files, admin create (in-process) | egg + install script per software; job reconciler; wizard UI with real progress | Rust integration, wizard e2e | create Paper + Velocity instances; activate switches; duplicate POSTs produce no duplicates |
| **6 Setup wizard** | locked first-run flow + gate | 5 | `features/setup`, ext `routes/setup.rs` | suspension via the model | lock UI, persistence, failure and retry | e2e incl. bypass attempts | a new user can only use the wizard until success |
| **7 Management modules** | files, players, properties, backups, databases, schedules, users, network, startup, settings, activity | 4 (5 for instance-aware bits) | `features/*`, ext `players` | per §20–§28 | in priority order: files → properties → players → backups → startup → settings → users → schedules → network → databases → activity | per feature | feature acceptance criteria met |
| **8 Marketplace** | provider abstraction + Modrinth/Hangar | 5, 7 | ext `market/*`, FE `features/marketplace` | files/pull | provider trait, search UI, install/uninstall/update | wiremock providers | install a plugin into the active instance |
| **9 Hardening** | security, perf, recovery | 4–8 | all | n/a | threat-model checklist, ZAP, audits, chaos drills, a11y | §36 | no high findings; rollback drill passes |
| **10 Cutover** | panel. → SPA | 9 | Caddyfile | n/a | M5–M6, announce, monitor 48 h | smoke e2e on prod | new UI live; old. available; rollback measured under 1 min |
| **11 Player history** (added 2026-11-12, **planned, not started**: owner said "add it to the plan but don't do it yet") | record player counts on the server so the console chart's players line is complete and shared ([ADR 0008](docs/decisions/0008-server-side-player-history.md)) | 3; ships as extension v0.3 (includes v0.2) | ext migration `h0_player_samples` + `h0_settings`, shared ping fn, background task `h0_player_history`, `routes/server.rs` history route; FE `features/console/Overview.tsx` (route first, browser recording as fallback) | Wings tunnel + SLP (as the status route), new `GET {s}/h0rizon/minecraft/players/history` | answer ADR 0008's four questions; build; runbook `extension-v0.3-player-history.md`; owner approves install | `cargo test` (bucketing, retention, stopped server), migration up/down on throwaway Postgres, FE fallback tests, mocked browser check | chart shows players for times no tab was open; switch off stops the pings; rollback to v0.2/v0.1 works |

**Recommended order:** 2 ∥ 3 → 4 → 5 → 6 → 7 (files and properties first) → 9 (partial) → 10 → 8 → 9 (final).
The marketplace comes after cutover because it isn't needed to replace the stock UI. Phase 11 waits for the
owner's go-ahead and can follow whenever the extension is next rebuilt.

## 40. Acceptance criteria (product level)
1. panel.ofekassiag.com serves H0rizon. old.ofekassiag.com serves the stock Calagopus UI, and both work against the same data.
2. Every screen matches the DS tokens, with no hard-coded colours outside `tokens.css`, in dark and light, at 390 to 1920 px.
3. Login, 2FA, logout and session list work.
4. A new user is locked into the setup wizard, and the backend rejects power, console and files on the unfinished server (an automated negative test).
5. Server and instance creation show real install progress, survive a refresh, and never create duplicates on repeated submits.
6. Console: live output, commands, power, auto-reconnect and token refresh.
7. Files: browse, edit, upload (500 MB), download and archive operations; traversal is impossible.
8. Players, properties, backups, databases, schedules, users, network, startup and settings each meet the acceptance line in §19–§28.
9. Subuser permissions are respected in both the UI and the backend.
10. No secrets in the frontend bundle (CI grep), CSP enforced, and the security checklist passes.
11. The documented rollback for the SPA and the extension is tested.
12. `CLAUDE.md` and `docs/SOURCE_OF_TRUTH.md` reflect the final state.

## 41. Risks and unresolved questions
**Risks**

| Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|
| R1 Multi-instance fights the Calagopus model (a truncating reinstall from the old UI, per-server backups) | data loss across instances | M | before-hook if available; UI warnings; backup before switches; documented in ADR 0004 |
| R2 Extension API churn across Calagopus releases | upgrade blocked | M | pin the panel version; compatibility CI; small extension surface |
| R3 Heavy rebuild fails or is slow on ARM | deploy delays | M | test in Phase 3; keep the `:latest` rollback |
| R4 Self-serve abuse with open registration | resource exhaustion | H | default quota 0, captcha, email verification, admin approval option |
| R5 Install-event miss | stuck wizard | L | reconciler polling `servers.status` |
| R6 Upstream catalog APIs change or rate-limit | wizard breaks | M | caching, stale fallback, provider tests |
| R7 Email links point to SPA routes that don't exist | broken resets | M | mirror the stock auth routes in Phase 2, or keep old. as primary until done |

**Owner answers (2026-11-09):** Q1: default quota 0 until approved; registration stays open. Q3: yes, harden. MariaDB, ufw and backups are done; see SOURCE_OF_TRUTH §2. Q6: leave `a4ed0a21` single-instance. Phase 3 infra: add the old. domain now, switch to `:heavy` later with a new confirmation.

**Unresolved questions** (owner or Phase 3 verification):
1. **[Owner]** Keep registration open with self-serve, or approval or invite only? What is the default quota (servers, RAM, disk)?
2. **[Owner]** Which node or capacity limits apply to self-serve servers (the host has 23 GiB; the current server uses 5.25 GiB)?
3. **[Owner]** Fix S1–S6 (MariaDB exposure, ufw rules, backups) before go-live? Recommended: yes.
4. **[Owner]** Staging environment for e2e: a separate compose project on this host, or another machine?
5. **[Owner]** A database host for the Databases feature: use local MariaDB bound to the docker network, or deploy the Calagopus DB agent?
6. **[Owner]** Convert the existing server `a4ed0a21` to multi-instance, or leave it single?
7. **[Owner]** Git remote (GitHub repo name and visibility)?
8. ~~[Verify P3] Extension signatures; in-process server create~~ **[V source @550027d]** `shared/src/extensions/mod.rs` trait (initialize, initialize_router, initialize_permissions, initialize_background_tasks, …); servers are created with `Server::create(&state, CreateServerOptions{..})` (`shared/src/models/server/mod.rs`, used by `POST /api/admin/servers`).
9. **[V partial]** Models have `register_{create,update,delete}_handler` plus `register_after_*` hooks, and `Server` emits `ServerEvent::{InstallStarted{installation_script}, InstallCompleted{successful}, StateReset, Transfer*}`. There is no reinstall-specific before-hook. The guard has to rely on events and update handlers ([U] whether a variable update goes through `Server`'s update handler).
10. **[V source]** The client-server middleware returns **409** for suspended, transferring, installing, install_failed, restoring_backup and backup_restore_failed. The only exempt paths are GET server, websocket, `settings/install/cancel` and `backups/unlock`. Admins with `servers.update` are exempt only while suspended. Correction 2026-11-10: the exempt `settings/install/cancel` also *acknowledges* a failed install (clears the lock) when the admin flag `allow_acknowledging_installation_failure` is on or for admins (`cancel.rs`). The `settings/install/unlock` route itself is unreachable for clients. For D-006 the setup gate can rely on this flag or the extension.
11. **[Verify P3]** The installer container uses current variables on reinstall; yolks arm64 availability for java 8/11/17.
12. **[V docs]** The four mounts are `./build/{binaries,translations,extensions,extension-migrations}`; the pinned tag `1.2.9-heavy` exists (Docker Hub, 2026-11-08); runbook `docs/runbooks/heavy-image-and-extension.md`. Build time is still [U].
13. **[Verify P7]** Backup restore truncation semantics.
14. **[Mitigated]** Caddy sends `/auth/*` on panel. to old., so reset and verify links keep working in the stock UI. This instance has no captcha (`captcha_provider.type = none`). The Users page refuses to invite when one is configured.

## 42. Future extensibility
- **Other games:** the egg/software catalog is data-driven. Add a provider for any Pterodactyl-compatible egg; instance types get a generic "custom egg" mode.
- **Admin area in H0rizon:** nodes, users and quotas screens built on the `/api/admin/*` routes, once v1 has shipped.
- **Presets:** publish and apply presets (prototype `#pub`), stored as `h0_presets` with instance-config snapshots.
- **More marketplace providers:** CurseForge (with a key), modpack installers (mrpack).
- **Multi-node:** the self-serve node picker becomes capacity-based (`/api/admin/nodes/capacities` [V route]).
- **Billing hooks:** Calagopus has WHMCS, Paymenter and Blesta modules [V repos]. Quotas could later come from billing.
- **i18n**, PWA install, push notifications for crashes (WS `daemon error`).
