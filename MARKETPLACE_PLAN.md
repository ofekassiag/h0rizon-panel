# Marketplace plan (v2): catalog, install engine, presets, library, creators

Status: **Approved by the owner 2026-11-13 ("implement it all"), with the recommended decisions and the extra features in §13.** Supersedes the sketch in [plan.md §29](plan.md#29-marketplace-architecture-p-phase-8);
the v0.5 marketplace that is live today (D-020) is the starting point, not something to replace.
Tags: **[V: source]** verified in Calagopus `release-1.2.9` source, the live API or a provider's live API on 2026-11-13 ·
**[P]** proposed · **[U]** unverified, to check in the phase that needs it.

Tracker (kept current as work lands):

| Phase | What | Ships as | State |
|---|---|---|---|
| 0 | Search + install of plugins/mods from Modrinth, Hangar, CurseForge | ext v0.5 + SPA | ✅ live |
| 1 | Foundation: category + game registry, normalized listing/detail API, marketplace home | ext v0.6 + SPA | ✅ built 2026-11-13, not installed |
| 2 | Discovery: filters, sorting, item pages, gallery, versions, compatibility badges | ext v0.6 + SPA | ✅ built 2026-11-13, not installed |
| 3 | Install engine: plans, dependency resolver, jobs, progress, rollback, install records | ext v0.7 + SPA | ✅ built 2026-11-13, not installed |
| 4 | Instance integration: per-instance content tab, updates, removal, adopting existing files | ext v0.7 + SPA | ✅ built 2026-11-13, not installed |
| 5 | Server presets: manifest, validation, replace / create-new flows, restore points, preset updates | ext v0.8 + SPA | planned |
| 6 | My Library: everything installed, history, updates across servers | ext v0.8 + SPA | planned |
| 7 | Creator ecosystem: reviews, reports, publisher profiles, preset publishing, moderation; uploads last | ext v0.9+ | planned |

Each extension version is one owner-approved install (panel restart, backup first, runbook), as before.

---

## 1. Repository architecture analysis

What exists today, and what the marketplace has to fit into.

**Calagopus (backend, never forked).**
- One Rust binary (axum 0.8, sqlx/Postgres, Valkey) plus the Wings daemon per node. The browser talks to the panel
  with a session cookie and to Wings directly over WebSocket with a short JWT. [V: plan.md §3]
- Servers are Calagopus servers (egg, image, limits, allocations, backups, permissions). Status `installing |
  install_failed | restoring_backup | …` locks client routes with 409. [V: plan.md §3, ADR 0006]
- The file API is confined to the server root by cap-std. Archive extraction rejects `..`, absolute and prefix
  components and resolves every entry under the destination. [V: wings `filesystem/archive/extract/mod.rs:51`]
- `files/decompress` takes `{root, file}` and extracts **into `root`** (there's no separate destination), as a
  background operation with an identifier. [V: panel `files/decompress.rs`]
- `files/pull {url, root, name}` makes Wings download a file itself. [V]
- Other file ops: `files/fingerprint`, `stat`, `copy`, `copy-many`, `copy-remote` (to another server), `write`,
  `rename`, `delete`, the trash, and `directory-sizes`. [V: research/openapi-routes-1.2.9.txt]
- Backups: create (with `ignored_files`), restore (with `truncate_directory`), lock, and a per-server limit
  (`feature_limits.backups`). [V: plan.md §18, §23]
- Extensions are compiled in. They can:
  - add routes under `/api/client`, `/api/client/servers/{server}` and `/api/admin`
  - add migrations, background tasks and permissions
  - call Wings through `Node::api_client()`, which is a `WingsClient` with the node token. It has `files/pull`,
    `fingerprints`, `contents`, `write`, `decompress` and `delete`. [V: shared `models/node/mod.rs:737`,
    wings-api `client.rs`]
  - create backups through `ServerBackup::create_raw`, which needs a backup configuration and refuses during
    maintenance. [V: shared `models/server_backup/mod.rs:356`]
  - check a user's server permissions with `PermissionManager::has_server_permission`. [V: shared
    `models/user/auth.rs:291`]
- Shared object storage `state.storage` (filesystem or S3, `store/list/remove`, rejects `..`). Filesystem URLs are
  `{app.url}/{path}`. [V: shared `storage.rs`]

**Our extension `com.ofekassiag.h0rizon` (Rust, v0.5 installed).**
- Self-serve servers with quotas and the setup gate (ADR 0005/0006).
- Player status and history.
- `src/market.rs`: a provider enum (Modrinth, Hangar, CurseForge) with pure parse functions and normalized
  `Hit/Version/VersionFile/Dependency` types. Every request has a timeout, a body cap, caching and rate limits.
- File vetting: HTTPS, a CDN allowlist, a safe filename, a size cap, and a hash is required.
- Routes: `GET /api/client/h0rizon/market/{providers | {p}/search | {p}/projects/{id}/versions}`.
- The CurseForge key is stored encrypted.
- Tables: `h0_settings`, `h0_selfserve_config`, `h0_quotas`, `h0_player_samples`.

**Instances (ADR 0007): what "instance" means here.** A *server* (Calagopus) holds several *instances*. Each one is a
folder `instances/<slug>/` with `.h0/instance.json` (`{name, software, version, build, java, installed}`). Only one
runs at a time:
- `.h0/active` names the instance the launcher starts.
- `.h0/install` queues one instance for the next **non-truncating** reinstall. The egg installer downloads Paper,
  Purpur, Vanilla or Fabric into that folder only.
- Switching = stop, write `.h0/active`, set the Java image, start.
- Duplicate = `files/copy`. Instance backup = a core backup that ignores the other instances.

All of it runs in the SPA on core APIs (`features/instances/{model,api}.ts`). Servers that don't use the egg have
one game root (`features/instances/gameRoot.tsx`).

**SPA.**
- React 19, Vite, TypeScript, TanStack Query (server state), Zustand (UI stores in `src/stores/`), Tailwind 4 +
  design-system tokens, shadcn/Radix restyled, Biome, Vitest.
- Types are generated from `/openapi.json`.
- Existing marketplace UI:
  - `features/addons/AddonsPage.tsx`: per-server Add-ons with a source switch.
  - `features/market/MarketPage.tsx`: the global `/market` page with a server picker.
  - `features/addons/install.ts`: browser installer (pull → stat poll → fingerprint → delete on mismatch).
  - `lib/market.ts` and `lib/modrinth.ts`.
- Deploys go through `deploy/deploy-frontend.sh` (atomic, smoke test, rollback).
- `tools/visual/local.mjs` gives real-browser checks with axe.

**Gaps the marketplace must fill (none exist in core).**
- A catalog across providers.
- Item details.
- Compatibility rules.
- Dependency resolution.
- Install records and history.
- Durable multi-step jobs.
- Presets.
- Reviews.
- Moderation.
- Package storage for first-party uploads.

## 2. What we reuse (and don't rebuild)

| Need | Reuse | Notes |
|---|---|---|
| Who may do what | core permissions (`files.*`, `backups.*`, `settings.install`, `control.*`, `startup.*`) | the engine checks the **same** permission core would for each op; new `h0rizon.market.*` permissions only for marketplace-only actions (review, publish, moderate) |
| Downloads | Wings `files/pull` | Wings fetches from the CDN; files never pass through the panel or browser |
| Integrity | Wings `files/fingerprint(s)` | after every download, before activation |
| Archives (worlds, modpack overrides) | Wings `files/decompress` into a staging folder | traversal-safe by Wings [V]; we add our own pre-inspection (§9) |
| Restore points | core backups (`ServerBackup::create_raw`, `ignored_files`) + `files/copy` snapshots | see §8.4 |
| New instance | the existing instance install flow (instance.json + `.h0/install` + non-truncating reinstall) | one implementation, used by the Instances page and presets |
| New server | self-serve `POST /api/client/h0rizon/servers` (ext v0.2) | only when self-serve is enabled and the user has quota |
| Providers | `src/market.rs` (parse/vet functions, limits, cache, CurseForge key) | extended, not rewritten |
| Background work | extension background tasks (`initialize_background_tasks`) | job runner and update checks, primary instance only |
| Package storage (Phase 7) | `state.storage` under a `h0market/` prefix | private files served through an extension route, not a public URL |
| UI | design tokens, `components/ui/*`, `Dialog`, `Select`, `States`, `Skeleton`, toasts | no new visual language |

## 3. Proposed architecture

```mermaid
flowchart LR
  subgraph SPA["SPA (browser)"]
    MH[Marketplace home / category / item pages] --> MQ[market query layer<br/>TanStack Query]
    IC[Instance Content tab] --> MQ
    LB[My Library] --> MQ
    JS[jobs store (Zustand)<br/>progress panel] --> MQ
  end
  MQ -->|cookie| EXT
  subgraph EXT["Extension com.ofekassiag.h0rizon"]
    CAT[catalog<br/>providers + local listings] --> CMP[compat engine<br/>pure]
    CMP --> RES[dependency resolver<br/>pure]
    RES --> PLN[plan builder<br/>whitelisted ops]
    PRE[preset engine<br/>manifest validate/diff] --> PLN
    PLN --> RUN[job runner<br/>background task]
    RUN --> LIB[(h0_market_* tables<br/>installs, jobs, events)]
    MOD[reviews / reports / publishing / moderation] --> LIB
  end
  RUN -->|Node::api_client| WG[Wings: pull, fingerprint, decompress, copy, write, delete]
  RUN -->|ServerBackup::create_raw| BK[core backups]
  CAT -->|HTTPS, allowlisted| PROV[Modrinth · Hangar · CurseForge]
```

Module boundaries (Rust modules in `extension/.../src/market/`, TS modules in `frontend/src/features/market/`):

| Boundary | Owns | Doesn't |
|---|---|---|
| `catalog` | provider adapters, normalized `Listing`, `ListingDetail`, `ListingVersion`, category + game registry, featured lists | install anything |
| `meta` (in catalog) | gallery, body (sanitized markdown), authors, license, links | |
| `compat` | `fn check(target: &TargetProfile, v: &ListingVersion) -> Compat` (pure) | network |
| `resolve` | dependency graph → ordered set of versions or a conflict report (pure, bounded) | network beyond what catalog gives it |
| `packages` | mrpack/preset/world archive inspection before anything touches a server | extraction (Wings does it) |
| `plan` | turns a request into an `InstallPlan` of whitelisted ops with hashes and target paths | executing it |
| `engine` (runner) | executes plans as jobs: permissions per op, journal, progress, cancel, rollback | decide what to install |
| `presets` | manifest schema, validation, diff against a target, update diffs | |
| `library` | install records, history/audit events, update checks | |
| `community` | reviews, ratings, reports, publishers, moderation queue | |

**The key decision (D-M1, needs your OK): the install engine runs in the extension, not the browser.**
Today a single jar installs from the browser. Presets, modpacks and worlds are many dependent steps that start with a
backup. The browser can't do those reliably:
- a closed tab leaves half an instance
- history recorded by the browser can't be trusted
- rollback depends on the tab staying open

The extension already does privileged work (self-serve creates servers). It can call Wings and core backups
directly [V], so it can run durable, resumable jobs.

Security doesn't loosen. Before every op the engine checks the permission core would require for the equivalent
client route (for example `files.create` for a pull and `backups.create` for a backup). It writes only inside the
target root. It never takes a URL or path from the client: plans are built server-side from catalog data.

Single-file installs move to the engine too, so there's one path and one record. The v0.5 browser installer stays
as the fallback while the extension is older than v0.7.

## 4. Data model (extension migrations, `h0_market_*`)

No foreign keys into core tables (same as the existing `h0_*` tables). A cleanup task drops rows for deleted
servers and users. Every table is in the panel Postgres, so the existing DB backups cover it.

```sql
-- v0.6  catalog extras
CREATE TABLE h0_market_featured (            -- admin-curated rows on the marketplace home
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section text NOT NULL,                      -- 'featured' | 'staff-picks' | category id
  provider text NOT NULL, project_id text NOT NULL,
  position int NOT NULL DEFAULT 0, note text, until timestamptz,
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (section, provider, project_id));

-- v0.7  engine + records
CREATE TABLE h0_market_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uuid uuid NOT NULL, server_uuid uuid NOT NULL, instance_slug text NOT NULL DEFAULT '', -- '' = game root
  kind text NOT NULL,          -- install | update | remove | modpack | world | preset_apply | preset_create | rollback
  idempotency_key text NOT NULL,
  plan jsonb NOT NULL, plan_sha256 text NOT NULL,   -- exactly what the user confirmed
  state text NOT NULL,         -- queued | running | cancelling | rolling_back | succeeded | failed | rolled_back | cancelled
  step int NOT NULL DEFAULT 0, total int NOT NULL,
  journal jsonb NOT NULL DEFAULT '[]',              -- per-op result, undo info
  restore_point jsonb,                              -- {backup_uuid?, snapshot_dir?}
  error jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_uuid, idempotency_key));
CREATE UNIQUE INDEX h0_market_jobs_one_active ON h0_market_jobs (server_uuid, instance_slug)
  WHERE state IN ('queued','running','cancelling','rolling_back');   -- one job per target

CREATE TABLE h0_market_installs (            -- index of what is installed where (rebuilt from disk, §6)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  server_uuid uuid NOT NULL, instance_slug text NOT NULL DEFAULT '',
  category text NOT NULL, provider text NOT NULL, project_id text NOT NULL,
  version_id text NOT NULL, version_number text NOT NULL,
  path text NOT NULL, sha512 text, sha1 text, size bigint NOT NULL,
  origin text NOT NULL,        -- marketplace | preset | adopted (matched an existing file by hash)
  preset_ref uuid,             -- h0_market_preset_applications.id when installed by a preset
  required_by text[] NOT NULL DEFAULT '{}',       -- dependency edges (project ids)
  installed_by uuid NOT NULL, installed_at timestamptz NOT NULL DEFAULT now(),
  latest_version_id text, checked_at timestamptz, -- update check cache
  UNIQUE (server_uuid, instance_slug, path));

CREATE TABLE h0_market_events (              -- append-only history + audit (retention 365 days)
  id bigserial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(),
  user_uuid uuid NOT NULL, server_uuid uuid, instance_slug text, job_id uuid,
  action text NOT NULL,        -- install | update | remove | preset_apply | rollback | review | report | moderate …
  subject jsonb NOT NULL, outcome text NOT NULL, detail jsonb);
CREATE INDEX ON h0_market_events (user_uuid, at DESC);
CREATE INDEX ON h0_market_events (server_uuid, at DESC);

-- v0.8  presets
CREATE TABLE h0_market_presets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text UNIQUE NOT NULL,
  publisher_uuid uuid NOT NULL, name text NOT NULL, summary text NOT NULL, body text NOT NULL DEFAULT '',
  game text NOT NULL DEFAULT 'minecraft-java', tags text[] NOT NULL DEFAULT '{}',
  visibility text NOT NULL DEFAULT 'private',   -- private | unlisted | public (public needs approval)
  status text NOT NULL DEFAULT 'draft',         -- draft | pending | published | rejected | removed
  current_version uuid, downloads bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE h0_market_preset_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), preset_id uuid NOT NULL REFERENCES h0_market_presets ON DELETE CASCADE,
  version text NOT NULL, manifest jsonb NOT NULL, manifest_sha256 text NOT NULL,   -- ≤ 256 KiB, validated
  changelog text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (preset_id, version));
CREATE TABLE h0_market_preset_applications (  -- which preset version an instance carries
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  server_uuid uuid NOT NULL, instance_slug text NOT NULL, preset_id uuid NOT NULL, preset_version uuid NOT NULL,
  applied_files jsonb NOT NULL,                 -- path → sha256 as written (to detect user edits on update)
  job_id uuid, applied_by uuid NOT NULL, applied_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (server_uuid, instance_slug));

-- v0.9  community
CREATE TABLE h0_market_publishers (user_uuid uuid PRIMARY KEY, display_name text NOT NULL, bio text NOT NULL DEFAULT '',
  verified boolean NOT NULL DEFAULT false, suspended_at timestamptz, suspended_reason text,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE h0_market_reviews (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL, project_id text NOT NULL, user_uuid uuid NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5), body text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  verified_install boolean NOT NULL, hidden_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (provider, project_id, user_uuid));
CREATE TABLE h0_market_reports (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_kind text NOT NULL, target_ref text NOT NULL, reporter uuid NOT NULL,
  reason text NOT NULL, body text NOT NULL DEFAULT '', state text NOT NULL DEFAULT 'open',
  handled_by uuid, handled_at timestamptz, resolution text, created_at timestamptz NOT NULL DEFAULT now());
```

- **Categories and games are a code registry, not a table.** Each category needs an install strategy that's code
  anyway. Admins can toggle and order them via `h0_settings` jsonb. Adding a category = one registry entry + one
  strategy. Adding a game = a `Game` entry (target detection, folders, version scheme) + provider mappings.
- **Monetization is out of scope.** The model leaves room for it: listings are keyed `(provider, project_id)`, and
  a later `h0_market_offers` table could attach prices without changing anything above.

## 5. API design

All routes go under the existing extension mounts. They return JSON, with errors as core's `{"errors":[…]}`.
Calls that change something take an `Idempotency-Key`. Rate limits match v0.5.

**Catalog (client, any signed-in user)**: `/api/client/h0rizon/market/…`
| Method | Path | Purpose |
|---|---|---|
| GET | `categories` | registry: id, label, game, kinds, enabled providers per category |
| GET | `home?game=` | featured, trending (Modrinth `follows`), new (`newest`), popular (`downloads`), recently updated, per category |
| GET | `search?category&provider&q&loader&version&sort&env=server&page` | unified search; `provider=all` merges providers with per-provider paging |
| GET | `{provider}/projects/{id}` | `ListingDetail`: body (sanitized), gallery, authors, license, links, categories, downloads, followers, server/client side |
| GET | `{provider}/projects/{id}/versions?loader&version` | exists (v0.5), adds changelog + dependency types |
| GET | `{provider}/authors/{id}` | creator profile (provider data + local publisher data if any) |
| GET | `presets`, `presets/{slug}`, `presets/{slug}/versions/{v}` | preset catalog (v0.8) |
| GET/PUT/DELETE | `{provider}/projects/{id}/reviews[/mine]` | reviews (v0.9) |
| POST | `reports` | report a listing, review, preset or publisher (v0.9) |

**Target-aware (server routes)**: `/api/client/servers/{server}/h0rizon/market/…`. Each checks core permissions.
| Method | Path | Purpose | Permission |
|---|---|---|---|
| GET | `targets` | instances (or game root) with detected profile: game, software, version, loader, java, level-name | files.read-content |
| POST | `compat` `{target, items:[{provider,project_id,version_id?}]}` | compatibility + best version per item | files.read |
| POST | `plan` `{target, request}` | resolve deps, build `InstallPlan` (ops, sizes, what is replaced, warnings) — read-only | files.read |
| POST | `jobs` `{plan_sha256, confirm:{…}}` | start a job for a plan built a moment ago (cached 10 min server-side); refuses a changed plan | per op |
| GET | `jobs`, `jobs/{id}` | progress, journal summary | files.read |
| POST | `jobs/{id}/cancel`, `jobs/{id}/rollback` | cancel when safe / roll back a finished job from its restore point | same as job |
| GET | `installed?target=` | installed content, with update + compat state | files.read |
| POST | `installed/reconcile?target=` | re-index from disk (§6), adopt files that match a known hash | files.read-content |
| POST | `updates/check?target=` | Modrinth `POST /v2/version_files/update` by hash [V live 2026-11-13], Hangar/CurseForge per project | files.read |

**Library (client)**: `GET /api/client/h0rizon/market/library?category&server&has_update` and
`GET …/library/history?cursor`. Every row links to its server and instance. Only servers the user can still access
are returned, filtered through core server access.

**Admin**: `/api/admin/h0rizon/market/…` (permission `h0rizon.market.moderate`):
- `featured`
- `categories` (toggle and order)
- `queue` (pending presets and versions, reports)
- `presets/{id}/{approve|reject|remove}`
- `reviews/{id}/hide`
- `publishers/{id}/{verify|suspend}`

**The plan object** is the contract between "what will happen" and "what happened". Excerpt:

```jsonc
{ "target": {"server":"…","instance":"survival","root":"/instances/survival",
             "profile":{"game":"minecraft-java","software":"paper","version":"1.21.4","java":21}},
  "summary": {"download_bytes": 18234112, "adds": 4, "replaces": 1, "removes": 0, "needs_restart": true},
  "restore_point": {"kind":"snapshot","paths":["plugins/EssentialsX-2.20.1.jar"]},
  "ops": [
    {"op":"pull","url":"https://cdn.modrinth.com/…/EssentialsX-2.21.0.jar","to":"plugins/EssentialsX-2.21.0.jar",
     "size":1234567,"hash":{"sha512":"…"},"item":{"provider":"modrinth","project":"hXiIvTyT","version":"…"}},
    {"op":"remove","path":"plugins/EssentialsX-2.20.1.jar","reason":"replaced by update"},
    {"op":"record"} ],
  "warnings": [{"code":"needs_restart","text":"Restart the server to load the new plugin."}] }
```

**Whitelisted ops:**
- `mkdir`
- `pull` (allowlisted URL, size and hash required)
- `verify`
- `write_text` (only from a validated preset or properties edit, ≤ 1 MiB, text only)
- `properties_set` (merges keys into `server.properties`; never rewrites unknown keys)
- `extract` (into a fresh staging dir, archive pre-inspected)
- `move` (staging → target, within the root)
- `snapshot` / `restore` (copy)
- `remove` (to the core trash, not permanent, except unverified downloads)
- `backup` (core)
- `instance_create` (existing flow)
- `set_java` (startup docker image)
- `record`

There's no exec op. Nothing in a plan runs code on the host or in the container.

## 6. Frontend structure

> **Note (2026-11-15):** this section describes the current `frontend/` app. The new app follows
> [REBUILD_PLAN.md](REBUILD_PLAN.md) and the design system artifact. The backend parts of this plan are unchanged.

Routes (react-router, under the existing shell):

| Route | Page | Notes |
|---|---|---|
| `/market` | Marketplace home | hero search, category chips, Featured / Trending / New / Popular rails, "Continue: updates available (3)" |
| `/market/c/:category` | Category browse | filters (provider, loader, game version, server-side only), sort (relevance, downloads, follows, newest, updated), "Install into" target picker sticky at top |
| `/market/p/:provider/:id` | Item page | header (icon, name, author, downloads, rating), Install button with target picker, tabs: Overview (sanitized body), Gallery, Versions (+ changelog), Dependencies, Reviews; side panel: compatibility for the chosen target, supported versions/software, file size, license, links |
| `/market/presets/:slug` | Preset page | contents (required vs optional), requirements, changelog, "Install" → choice dialog (§8) |
| `/market/creators/:provider/:id` | Creator profile | projects, totals, verified badge (local publishers) |
| `/market/library` | My Library | tabs: Installed · Updates · Presets · History; grouped by server → instance; links to each |
| `/market/publish/*` | Creator area (v0.9) | my presets, versions, stats |
| `/servers/:id/content` | Instance content tab | replaces today's Add-ons tab (old path redirects): installed list for the selected instance, "Browse compatible" (marketplace filtered to this instance), updates, remove, compatibility problems, import world |
| `/manage/market` | Moderation (admin) | queue, reports, featured, categories, publishers |

Components (`features/market/components/`):
- `ListingCard`, `ListingRow`
- `CompatBadge` (compatible / incompatible / outdated / needs dependencies, always with a text label)
- `TargetPicker` (server → instance, remembers the last one)
- `FilterBar`, `SortSelect`
- `Gallery` (keyboard-navigable lightbox)
- `VersionTable`, `DependencyList`
- `PlanReview` (adds / replaces / removes, sizes, warnings, restore point)
- `JobProgress` (stepper + log)
- `PresetChoiceDialog`, `PresetDiff`
- `ReviewList`, `StarRating`

**State:**
- TanStack Query for everything from the API, with keys `['market', …]` and `['server', id, 'market', …]` per
  PITFALLS.
- One Zustand store, `stores/marketJobs.ts`, for running jobs. It drives a small global progress tray, so a job
  survives navigation. After a reload, state is re-read from `GET jobs`.
- No other client state.

**Design.**
- Design-system tokens only. Cards and rails reuse the dashboard card grammar.
- Desktop first: a 3–4 column grid at 1440 px and 1 column at 390 px.
- Every async view has loading (Skeleton), empty, error and success states.
- axe-clean in both themes via `tools/visual/local.mjs`.
- Provider bodies are markdown rendered to HTML. They're sanitized with an allowlist: no raw HTML, links get
  `rel="noopener nofollow ugc"`, and images use https only.

## 7. Installation engine

**Strategies per category** (registry entries; each turns a resolved version into ops):

| Category | Strategy | Target | Notes |
|---|---|---|---|
| plugin | `jar_into_dir` | `plugins/` | loaders paper/purpur/spigot/bukkit/folia; velocity/waterfall/bungeecord only on proxy software |
| mod | `jar_into_dir` | `mods/` | Modrinth `server_side != unsupported` [V field exists]; client-only mods hidden |
| datapack | `file_into_world` | `<level-name>/datapacks/` | `level-name` read from `server.properties` |
| resourcepack | `properties_set` | `server.properties` `resource-pack`, `resource-pack-sha1` | nothing is downloaded to the server; clients fetch from the CDN |
| world | `archive_to_world` | new `<name>/` (default) or replace `world/` | extract to staging, find `level.dat`, move; replace is a destructive op (§8.4 rules) |
| modpack | `mrpack` | instance root | Modrinth `.mrpack` [P format check in v0.7]: `modrinth.index.json` server files (`env.server != unsupported`), `overrides/` + `server-overrides/`; needs the loader the pack declares |
| preset | `preset` | instance (replace) or new instance | §8 |
| behavior-pack, Bedrock addons | — | — | registry slot only; no Bedrock egg exists |

**Pipeline** (one job, the same for every category):
1. **Detect the target profile.** Read `instance.json` (or detect the jar/software on a classic server), the Java
   image, and `level-name`.
2. **Check compatibility** (`compat`). Game, software family (plugin vs mod loader), game version, server-side
   support, and Java. Each result is one of:
   - `compatible`
   - `compatible_with_deps`
   - `outdated` (a newer compatible version exists)
   - `incompatible{reasons[], resolution?}`. For example, "needs Fabric, this instance runs Paper: install into a
     new Fabric instance instead".
3. **Resolve dependencies** (`resolve`). Required deps are added recursively, picking the newest compatible
   version each time. Optional deps are offered and off by default. Then it checks:
   - Already-installed deps (from the index) are kept if compatible, otherwise flagged.
   - `incompatible` relations and two versions of one project are reported as conflicts with both sides named.
   - Cycles are detected.
   - It's bounded at 64 nodes, depth 8 and 3 s total.
4. **Validate** sizes against free disk (`directory-sizes` and the server disk limit), filenames, hashes, the URL
   allowlist and existing files.
5. **Show the plan** (`PlanReview`). The user confirms. The confirmation is bound to `plan_sha256`.
6. **Run the job** (background task):
   - It takes the per-target lock, so there's one job per instance.
   - For each op it checks permissions, runs the op, and journals the result plus the undo info.
   - Pulls run in parallel (up to 3). Every pull is fingerprinted before it counts; a mismatch deletes the file and
     fails the job.
   - Progress shows the op index, bytes and the current item, via `GET jobs/{id}` polled every 1.5 s.
7. **Record.** Write the disk manifest, index rows and events.
8. **Report.** A summary, plus "Restart to apply" when the instance is running. The engine never restarts on its
   own.

**Cancellation:** allowed until the first destructive op (`remove`, `move` over existing, `extract` into target,
`properties_set`). After that, "cancel" means "stop and roll back".

**Failure and rollback:**
- Any failed op stops the job. The engine then undoes the journal in reverse:
  - pulled files are deleted
  - moved files are moved back
  - snapshots are restored
  - properties are restored from the snapshot
- If an undo fails, the job ends `failed` with the restore point named (backup uuid or snapshot dir), so you can
  recover manually or with one click.

**Resume:** jobs survive panel restarts. On start, the runner resumes `running` jobs from their journal, because ops
are idempotent: a pull checks the hash first.

**Source of truth for "installed".** The disk is authoritative: each target has a manifest at
`<root>/.h0/content.json`, written by the engine. The DB index is rebuilt from it plus a fingerprint pass on
reconcile. So backups, duplicates and restores stay consistent without extra logic: a restored backup brings its
manifest back. Files present without a manifest entry are matched by hash against Modrinth `POST /v2/version_files`
and shown as "adopted" or "unknown".

## 8. Server presets and instance integration

### 8.1 Manifest (`h0preset/1`, JSON, validated server-side, ≤ 256 KiB)

```jsonc
{ "schema": "h0preset/1", "name": "Survival+ (Paper)", "version": "1.2.0", "game": "minecraft-java",
  "software": {"id": "paper", "version": "1.21.4", "required": true},        // also: purpur | vanilla | fabric
  "java": {"min": 21},
  "resources": {"memory_mb": {"min": 3072, "recommended": 6144}, "disk_mb": {"min": 2048}},
  "startup": {"jvm_flags_profile": "aikar"},                                  // named, vetted profiles only
  "properties": {"difficulty": "hard", "view-distance": "10", "simulation-distance": "8"},   // allowlisted keys
  "components": [
    {"category":"plugin","provider":"modrinth","project":"hXiIvTyT","version":"…","required":true},
    {"category":"plugin","provider":"hangar","project":"ViaVersion","version":"5.2.1","required":false},
    {"category":"datapack","provider":"modrinth","project":"…","version":"…","required":false}],
  "files": [                                                                  // text only, each ≤ 64 KiB
    {"path":"plugins/Essentials/config.yml","mode":"replace","content":"…","sha256":"…"},
    {"path":"bukkit.yml","mode":"merge-yaml","content":"…"}],
  "world": {"provider":"curseforge","project":"…","version":"…","mode":"new-only"},   // optional
  "env": {} }                                                                 // egg variables: none today (ADR 0007 egg has none)
```

**Validation rules:**
- The schema is known.
- Each component resolves to a vetted file.
- `files[].path` is relative, has no `..`, no `.h0/`, no `.jar`/`.sh`/`.so`/`.dll`/`.exe`, and isn't inside
  `world*/`.
- `properties` keys come from an allowlist. `server-port`, `rcon.*`, `query.port`, `enable-rcon` and
  `management-server-*` are refused, because ports belong to the server's allocations.
- `merge-yaml`/`merge-json` only on yaml/json.
- The software comes from the egg's list.
- There are no scripts. "Installation scripts" from the brief aren't offered in v1; see §9 for why and what a safe
  version would need.

### 8.2 Install → choice dialog
On a preset's **Install**, a dialog offers two options. The one that can't run is disabled, with the reason:
- **Replace current instance**
- **Create new instance**

### 8.3 Create new instance (non-destructive)
1. The user picks a server (multi-instance servers they can install on). If self-serve is enabled, "a new server"
   is offered too, prefilled with the preset's resource recommendation.
2. The existing **New instance** form opens, prefilled with the name, slug (free-slug rule), software and version.
   You can edit the name, description, version (only versions the preset allows, if it pins a range) and the
   optional components.
3. Resource checks:
   - The preset's memory minimum is compared against the server limit (a warning if it's below the recommendation;
     blocked if it's below the minimum).
   - The disk estimate is compared against free disk.
   - Ports are the server's allocations; a preset never sets ports.
4. A job runs `instance_create` (the existing flow: `instance.json` + `.h0/install` + **non-truncating** reinstall),
   then waits for `installed`, then applies the components, files, properties and world into `instances/<new>/`
   only.
5. When it's done, the instance appears in the normal Instances list as Ready, with **Switch to it** offered (never
   automatic).

**Guarantees:**
- Every op's path is under `instances/<new>/`, and the runner asserts this per op.
- The source and active instances are never written.
- Tests prove it (§12).

**Honest limitation:** the reinstall that installs the new instance's server jar stops the running instance for the
duration (ADR 0007). The dialog says so and offers to wait until you choose "Start install". A later improvement:
download the jar with `files/pull` from the same verified sources and skip the reinstall (D-M5).

### 8.4 Replace current instance (destructive, guarded)
1. The user picks the target instance from their instances (or the game root of a classic server).
2. **Diff** (`presets` engine):
   - Software change (for example Paper 1.21.1 → 1.21.4) and whether it's compatible.
   - Each component: add, update, keep, or conflicts.
   - Each file: added, replaced (with "you edited this file" when its hash differs from what a previous preset
     wrote), or merged.
   - Properties: old → new.
   - World: untouched unless the preset says `replace` **and** you tick it.
   - Everything not in the preset is listed as **kept**: worlds, player data, other plugins and their configs.
3. **Compatibility gate:**
   - Incompatible software (Fabric preset on a Paper instance) blocks Replace, with a resolution: "Create a new
     instance instead".
   - Installed plugins that conflict with the new version are listed. You can keep them, disabled, or remove them.
4. **Restore point** (mandatory, chosen automatically, both when possible):
   - **Snapshot**: `files/copy` of exactly the paths the plan will replace or remove, into
     `<root>/.h0/restore/<job>/`. It's cheap, precise and doesn't use backup slots. One-click rollback.
   - **Core backup** of this instance (other instances ignored). Required when the software or world changes, and
     when the snapshot would exceed 2 GiB.
   - If no backup slot is free and a core backup is required, Replace is **blocked**. The dialog says why and links
     to Backups.
5. **Explicit confirmation:** you type the instance name, with a checkbox list of every destructive item. The plan
   hash is bound to the confirmation.
6. Run: stop the instance if it's running (asked first), back up and snapshot, apply, record, offer to start.
7. **Result:** a summary with **Roll back** available for 14 days (the snapshot is kept that long, the core backup
   per your retention).

Data is never silently overwritten:
- the runner refuses any `replace` op whose target hash differs from what the diff showed (the file changed since
  you confirmed)
- `world/` is only touched by an explicit, separately ticked op

### 8.5 Preset updates
- A new preset version shows **Update available** on instances that carry it (`h0_market_preset_applications`).
- **Update diff = three-way.** It compares what the old version wrote, what's on disk now, and what the new version
  wants:
  - files you didn't touch are updated
  - files you edited are **kept**, with "Preset changed this too: view both / take theirs"
  - components are bumped only if still compatible
- The same restore point, confirmation and rollback as Replace. Nothing is updated automatically.

### 8.6 Where presets come from
- **v0.8:**
  - Admin-published presets.
  - **"Save as preset"** from your own instance. It records software, version, components that match known
    marketplace versions by hash, the allowlisted properties, and the text configs you tick. Secrets are refused
    (any value matching key/token/password patterns is flagged and must be removed).
  - Private presets are usable at once (on any of your servers).
- **Publishing to the marketplace (owner requirement, 2026-11-13): every user can submit their preset.**
  - **Publish** on a saved preset sets it to `pending`. It gets a name, summary, description, tags, cover image and
    screenshots, a version number and a changelog.
  - Before it can be submitted, the validator checks the preset again, plus:
    - a secret scan
    - a check that every component still resolves
    - a size cap
  - **Moderation queue** (`/manage/market`): approve → `published` (listed, searchable, installable by anyone);
    reject with a reason the author sees; remove later if reported.
  - **Approved publishers skip the queue:** their new *versions* of an already-approved preset publish directly,
    still validated, and still removable.
  - Authors get a "My presets" page with their presets, status, versions, installs count, ratings and reports.
  - **New versions** go through the same queue. Instances using the preset see "Update available" (§8.5).
  - Limits per user: 10 presets, 5 pending submissions, 1 submission per minute. Suspended publishers can't
    submit, and their listings are hidden.
- **What a published preset can contain:** marketplace components (by provider + version + hash), allowlisted
  properties and text config files.
  - Its **own binary files** (custom jars, a world) need upload storage. That's decision D-M6: until then, a world
    can only come from a provider listing.
- **Modpacks** are presets of a special kind. A `.mrpack` is converted into a plan, not a stored preset.

## 9. Security

| Threat | Control |
|---|---|
| Malicious download URL / SSRF | URLs come only from provider APIs, parsed server-side; HTTPS, no userinfo/port, per-provider CDN allowlist (v0.5), mrpack downloads restricted to Modrinth's documented hosts [U: confirm list in v0.7]; Wings does the fetch |
| Tampered or truncated file | size + sha512/sha256/sha1 required; Wings fingerprint after pull; mismatch → permanent delete, job fails |
| Archive traversal / zip bombs | the extension pre-reads the archive's central directory (from the CDN, ≤ 512 MiB) and refuses: `..`, absolute, backslash or drive paths, symlink entries, > 20 000 entries, > 4 GiB uncompressed, ratio > 100:1, duplicate paths, `.h0/` paths; Wings' own `resolve_entry_path` is a second layer [V]; extraction only into a fresh staging dir |
| Writing outside the target | every op path is normalized and must stay under the target root; `.h0/` (except our manifest/restore dirs) and other `instances/*` are refused; asserted per op in the runner |
| Arbitrary code execution | no exec op, no scripts in presets, no egg/startup command edits (only vetted Java image + named JVM-flag profiles). Note honestly: plugins and mods **are** code that runs inside the game container when the server starts; that is the product. Mitigations: container isolation by Wings (rootless user, read-only rootfs, dropped caps, seccomp) [V plan.md §3], provider reputation + hashes, publisher verification, moderation, reports |
| Privilege escalation via the engine | per-op core permission check for the job's user, re-checked at run time (a subuser losing access mid-job stops it); jobs are per user; API keys follow core's rules |
| Untrusted text (descriptions, reviews, preset configs) | markdown sanitized to an allowlist; reviews plain text; preset files text-only, size-capped, secret-pattern scan on publish |
| Abuse of providers | existing per-user and panel-wide rate limits, caching, User-Agent |
| Data loss | restore points (§8.4), trash instead of permanent delete, one job per target, plan-hash-bound confirmation, stale-diff refusal |
| Audit | every job, rollback, review, report and moderation action is an `h0_market_events` row; installs also show in the core activity log where core does the op [U: whether Wings ops from the extension appear in core activity; if not, our events are the record] |
| First-party uploads (Phase 7, last) | private storage prefix, served via an authenticated extension route, never a public URL; type/size checks; hash; moderation before public; [P] optional ClamAV scan as an owner infra decision |

## 10. Phased implementation (each phase ships on its own)

| Phase | Extension | SPA | Done when |
|---|---|---|---|
| **1 Foundation** (v0.6) | `market/` module split; category + game registry; `categories`, `home`, unified `search`, `projects/{id}` detail with sanitizable body + gallery; `h0_market_featured`; admin featured CRUD | `/market` home with rails + category nav; listing cards; target picker; route `/market/c/:category`; falls back to v0.5 when routes 404 | home renders real data from 3 providers; axe clean |
| **2 Discovery** (v0.6) | filters (loader, version, env), sorts per provider, author route, versions with changelogs and dep types | item page (all tabs), gallery lightbox, creator page, compat badges (client-side profile until v0.7) | item page parity with the brief §3 except reviews |
| **3 Engine** (v0.7) | `compat`, `resolve`, `plan`, `packages` (mrpack inspection), jobs + runner, manifests, installs index, events | `PlanReview`, `JobProgress`, jobs tray; installs go through jobs (v0.5 installer kept as fallback) | install with deps, failure → rollback, resume after panel restart (all tested) |
| **4 Instance** (v0.7) | `targets`, `installed`, `reconcile`, `updates/check`, remove | `/servers/:id/content` (installed, browse compatible, updates, remove, problems, import world) | Add-ons tab replaced; updates detected by hash |
| **5 Presets** (v0.8) | manifest schema + validator, user submissions + moderation queue for presets, diff (3-way), preset routes, `preset_apply` / `preset_create` jobs, snapshots + backups, save-as-preset | preset pages, choice dialog, both workflows, diff view, rollback | §12 preset tests pass, incl. "source untouched" and "replace needs confirmation + restore point" |
| **6 Library** (v0.8) | `library`, `library/history`, background update checker (daily) | `/market/library` | every installed item links to its instance |
| **7 Creators** (v0.9+) | publishers, reviews, reports, moderation queue, public preset publishing; uploads only after a separate owner decision | review UI, report dialog, `/market/publish`, `/manage/market` | moderation round-trip tested |

Each phase updates this file's tracker, `FEATURES`, `CHANGELOG`, `STATUS`, `SOURCE_OF_TRUTH` (new D-0xx entries)
and gets a runbook for the extension install.

## 11. Dependencies and infrastructure changes

- **Extension installs** v0.6, v0.7, v0.8 and v0.9: each one is a panel restart with your approval and a backup
  first. There are 3 new migrations, all additive.
- **New Rust crates (small, audited):**
  - `zip`, reading the central directory only, for archive inspection
  - `pulldown-cmark` + `ammonia` for server-side markdown sanitizing (or the same on the client; D-M4)
  - `serde_yaml`/`json-patch` for preset merges
- **Frontend:** no new framework. Possibly a small markdown renderer + DOMPurify if sanitizing happens client-side.
- **Egg** (owner import): needed only for modpacks/presets on **Forge/NeoForge/Quilt**. Today's egg covers Paper,
  Purpur, Vanilla and Fabric. Until then those packs show "needs software this panel can't install yet".
- **CSP:** no change. Images are already `https:`, and API calls go to our own origin.
- **No** Caddy, Wings, firewall or DNS changes. Phase 7 uploads may need a storage decision (local disk vs S3) and
  optionally a ClamAV container: owner decisions, not part of v0.6–v0.8.

## 12. Testing strategy

- **Rust unit (pure, fast):**
  - compat matrix (software × loader × version × env × Java)
  - resolver: chains, optional, conflicts, cycles, bounds, already installed
  - plan builder per strategy
  - path guard (traversal, `.h0/`, other instances, absolute, unicode tricks)
  - archive inspector (zip-slip, symlinks, bombs, duplicates, oversized)
  - preset validator (every refusal rule) and the 3-way diff
  - provider parsers against recorded fixtures
- **Rust integration (fake Wings + test DB, sqlx test):**
  - job runner happy path
  - failure at each op → rollback to the exact prior state
  - a hash mismatch deletes the file
  - resume after restart
  - one job per target
  - permission loss mid-job
  - plan hash mismatch is refused
  - stale-diff refusal
- **Data-loss guarantees (named tests):**
  - `create_from_preset_never_writes_outside_new_instance`: the runner gets a recorder Wings, and every write path
    is asserted under `instances/<new>/`. The source instance hash tree is the same before and after.
  - `replace_requires_confirmation_and_restore_point`: a job without a confirmation, or without a successful
    snapshot/backup, is refused before any destructive op.
  - `replace_keeps_unlisted_files`, `update_keeps_user_edited_files`, `world_untouched_unless_ticked`.
- **Frontend (Vitest + Testing Library):**
  - query keys, filters/sorts → request params
  - compat badge states
  - `PlanReview` rendering of adds, replaces and removes
  - choice dialog disabled states and reasons
  - typed-name confirmation
  - jobs store resume after reload
  - library grouping and links
  - permission-gated buttons
  - 404 fallback to v0.5
- **Real browser:** `tools/visual/local.mjs` extended with home, item page, content tab, plan review, preset dialog
  and diff, both themes, 1440 and 390 px, axe serious/critical = 0.
- **Live smoke after each extension install** (runbook): routes 401 unauthenticated, providers answer, and one real
  install plus rollback on a throwaway instance.

## 13. Extra features (owner-approved 2026-11-13) and where they land

| # | Feature | Phase | How |
|---|---|---|---|
| 1 | Test-boot before applying | 5 | the job duplicates the instance into `instances/<slug>-trial` (core `files/copy`), applies the plan there, boots it as the active instance (it reuses the switch flow, so it needs the server stopped and asks first), watches the console for `Done (` or a crash for ≤ 3 min, switches back and deletes the trial; result attached to the plan review |
| 2 | Crash detective | 4 | on a crash or failed start after a marketplace job, read the latest log (`files/contents`), match known patterns (`UnsupportedClassVersionError`, `Could not load 'plugins/X.jar'`, `requires … version`, missing dependency, mixin failures) against the job's items; offer "Roll back the last install" |
| 3 | "Verified on H0rizon" badge | 7 | admin flag on a preset version after a moderator test-boots it (#1) |
| 4 | Starter bundles | 5 | presets with only components (tag `bundle`), admin-curated; shown on the home page |
| 5 | Fix-it helper | 3 | `compat` returns `resolution` options: other version, new instance with the right software, install missing dependency, update the instance's Minecraft version |
| 6 | Alternatives | 2 | same-category search by the item's categories for the target's loader/version, excluding the item |
| 7 | Update channels + pins | 4 | per instance `channel: release|beta` and per item `pinned` in `.h0/content.json`; update checks honor both |
| 8 | Scheduled updates | 4 | "Apply at next restart": a pending job flagged `on_restart`; the runner starts it when the server is next seen offline after a stop (it never stops the server itself) |
| 9 | Remix a preset | 7 | "Remix" copies a published preset into a private draft with `based_on` (credited on the page) |
| 10 | Preset comparison | 5 | side-by-side of two manifests (software, components, properties, resources) |
| 11 | Preset health score | 7 | install success rate (jobs), crash-after-install rate (#2), days since update, rating; shown as a 0–100 with its parts |
| 12 | Collections | 7 | `h0_market_collections` (+ items, follows); public or private lists; "Install all compatible" builds one plan |
| 13 | Config suggestions | 7 | when opening a plugin config in Files, show values used by published presets that ship that file |
| 14 | Resource estimate | 6 | from player-history peaks and memory (core `resources`) of instances carrying the preset; shown once ≥ 3 samples |
| 15 | Drift report | 5 | 3-way diff (§8.5) shown on its own: "changed since the preset was applied" + "Save as new version" |
| 16 | What's new | 6 | dashboard card: updates for your content + trending for your instances' software |
| 17 | Security alerts | 4 | admin can flag a provider version (`h0_market_flags`: malicious / vulnerable, with a note); update checks and the library show a red banner on affected instances with one-click update or remove; checked daily and on every content view |

**Instance page: "New instance" asks blank or preset.** The Instances page's New instance button opens a first
step with two cards:
- **Blank server** (today's form).
- **From a preset**: a searchable list of presets and starter bundles compatible with this server, then the same
  form, prefilled (§8.3).

Until presets exist (extension older than v0.8), the second card says "Presets need the marketplace update" and is
disabled.

## Decisions (approved 2026-11-13 with the recommendations)

| # | Question | Recommendation |
|---|---|---|
| D-M1 | Where does the install engine run? | **In the extension** as durable jobs (reliable presets/rollback, trustworthy history), with per-op core permission checks. Alternative: keep it in the browser (no new privilege, but multi-step installs break if the tab closes). |
| D-M2 | "Create new instance" targets | **A new instance in an existing server** (default), plus **a new server** via self-serve when it's enabled and you have quota. |
| D-M3 | Who can publish presets to the marketplace? | **Decided by the owner (2026-11-13): every user can submit.** Submissions are moderated before they're public; approved publishers' new versions skip the queue (§8.6). |
| D-M4 | Markdown sanitizing | **Changed during build:** the workspace has no `ammonia`/markdown crate, and a new crate would have to download inside the heavy image. So the SPA renders it instead: markdown → HTML string → inert `DOMParser` document → allowlist walker → React elements. There's no `dangerouslySetInnerHTML`, so scripts, handlers and styles can't get through. |
| D-M5 | Downtime when creating an instance | Accept the reinstall stop in v0.8, then add the jar download without a reinstall later. |
| D-M6 | Binary uploads in presets (custom jars, worlds) | **Defer.** Not in v0.6–v0.8; needs a storage and malware-scanning decision. Presets can still be published without them. |

## Completed / outstanding (update as work lands)

- [x] Repository inspection and this plan (2026-11-13)
- [x] Owner approval of the plan and D-M1…D-M6 (2026-11-13); uploads (D-M6) stay deferred
- [x] Phase 1–2 built (ext v0.6 zip + SPA; also §13 #5 fix-it helper, #6 alternatives, #17 flags admin + item banner, instance-page choice)
- [ ] Install v0.6 + deploy SPA (owner)
- [x] SPA for Phases 3–7 built against the v0.7 contract and docs/marketplace-api-presets-community.md (2026-11-13)
- [x] Extension v0.7 engine built 2026-11-13 (75 tests; zip + runbook `docs/runbooks/extension-v0.7-engine.md`). As-built deviations: cancel returns `{job}`; plan/job gain `kind, optional, incompatible, target.name, instance, on_restart, rollback_of`; `installed` gains `modpack`; plan/installed/updates need `files.read` + `files.read-content`, settings `files.create`; 410 = plan expired/changed (10 min), 422 = archive refused or resolver bounds; backups via `ServerBackup::create` (`create_raw` never starts the Wings backup); archives downloaded whole (≤1 GiB); mrpack hosts verified: cdn.modrinth.com, github.com, raw.githubusercontent.com, gitlab.com; CurseForge modpacks (.zip) refused. Not done: re-fingerprint at job start, daily update check (v0.8), DB integration tests.
- [x] Extension v0.8 (presets) and v0.9 (community) built 2026-11-13 (97 tests; zips v0.8 and v0.9, runbook `docs/runbooks/extension-v0.9-presets-community.md`). Not built: test-boot (plan warns `test_boot_unavailable`; SPA option hidden), binary uploads (D-M6). Deviations listed in docs/marketplace-api-presets-community.md "As built".
- [x] Installed v0.9 (includes v0.6–v0.8) and deployed the SPA 2026-11-13; signed-out route checks pass
- [ ] Signed-in live test (runbook step 4: create / replace / rollback on a stopped test server)
