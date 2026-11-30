# com.ofekassiag.h0rizon (Calagopus backend extension)

Status (2026-11-21): **v1.2 compiled into the fork panel image** (plan C5; see "What v1.2 adds"; fixes from the 2026-11-21 review listed there). Since the fork there is no zip install: the crate is copied to `upstream/backend-extensions/` and ships with `deploy/deploy-panel.sh` (docs/FORK_PATCHES.md). Older: (2026-11-17) **v0.9 installed** (per docs/STATUS.md and SOURCE_OF_TRUTH; the line below is older),
**v1.1 installed 2026-11-18** (round 4), v1.0 installed 2026-11-17 (see "What v1.0 adds"; the v0.9 zip is backed up in /home/ubuntu/h0rizon-backups/). Older status: **v0.5 installed (2026-11-13 06:19, includes v0.2-v0.4)** (marketplace: Modrinth, Hangar, CurseForge; `docs/runbooks/extension-v0.5-marketplace.md`; zip `dist/com_ofekassiag_h0rizon-v0.5.c7s.zip`). v0.4 (setup gate, ADR 0006,
`docs/runbooks/extension-v0.4-setup-gate.md`: two client routes `…/servers/{server}/setup` and `…/setup/retry`, no
migration) includes v0.3 (player history, ADR 0008) and v0.2 (self-serve, `docs/runbooks/extension-v0.2-selfserve.md`).
Zips in `dist/`: `-v0.1-installed` (rollback), `-v0.2`, `-v0.3` (installed), `-v0.4` = the candidate. `package.py`
writes `com_ofekassiag_h0rizon.c7s.zip`; rename it.

v0.1: **compiled and installed** (2026-11-11 20:15 UTC, owner approval). Built in
`/home/ubuntu/h0rizon-dev/calagopus-panel` @ 550027d with `SQLX_OFFLINE=true cargo check -j 2 -p com_ofekassiag_h0rizon`
(0 errors, 0 warnings) and `cargo test` (5 passed); clippy not run (component not installed). Installed as
`/opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip` on `calagopus/panel:1.2.9-heavy`; the log shows
"com.ofekassiag.h0rizon initialized". Host build prerequisites added: gcc, libc6-dev, pkg-config.
Rollback (extension only): delete that zip, `docker compose restart web`.

## What v0.1 adds (read-only, no DB tables)
| Route | Purpose | Auth |
|---|---|---|
| `GET /api/client/servers/{server}/h0rizon/minecraft/status` | Server List Ping via the Wings query tunnel, pinned to the server's primary allocation (no SSRF), 4 s timeout, cached 10 s | session or API key + server access + `control.read-console` |
| `GET /api/client/h0rizon/minecraft/profiles/{name}` | Mojang name → dashed UUID for offline whitelist/op adds; cached 1 h; 30/min per user and 500 Mojang calls per 10 min panel-wide | session or API key (any user) |

The SPA feature-detects both (404 → fallback), so it works with or without the extension.

## What v0.3 adds (installed 2026-11-12)
Background task `h0_player_history` (once a minute, peak players per 5-minute bucket into `h0_player_samples`, 30 days),
`GET /api/client/servers/{server}/h0rizon/minecraft/players/history?start&end&points` and
`GET|PUT /api/admin/h0rizon/player-history` (`{"enabled":bool}`). Code: `src/playerhistory.rs` (task, SQL, pure
bucket/retention/downsample functions with tests), `src/mcstatus.rs` (the ping, shared with the status route).

## What v0.5 adds (installed 2026-11-13)
`src/market.rs`: providers Modrinth, Hangar, CurseForge (key needed) behind one Modrinth-shaped result.
`GET /api/client/h0rizon/market/providers`, `GET …/market/{provider}/search?q&kind&loaders&game_version&offset`,
`GET …/market/{provider}/projects/{project}/versions?kind&loaders&game_version`, admin
`GET|PUT /api/admin/h0rizon/market/curseforge` (`settings.read`/`settings.update`; key stored encrypted, never returned).
Migration `20261114000000_h0_market` adds `h0_settings.curseforge_api_key`. Provider URLs are built server-side, 8 s
timeout, 4 MiB cap, download-host allowlist per provider, 60 req/min per user, panel-wide caps, 5-minute cache.
Live-response check: `H0_MARKET_FIXTURES=<dir with saved replies> cargo test -p com_ofekassiag_h0rizon -- --ignored live_fixtures`.

## What v0.6 adds (built 2026-11-13, not installed)
Marketplace catalog (`docs/runbooks/extension-v0.6-catalog.md`, zip `dist/com_ofekassiag_h0rizon-v0.6.c7s.zip`).
`src/market/categories.rs` (category registry + sort mapping), `src/market/detail.rs` (project detail, authors),
`src/market/curation.rs` (featured rows, security flags). New client routes under `/api/client/h0rizon/market/`:
`categories`, `home?category`, `{provider}/projects/{project}`, `{provider}/authors/{author}`, `POST flags/check`;
search and versions accept `category`, `sort`, `server_side` and return extra fields (hits: provider, category,
follows, dates, server side, gallery thumbnail, license; versions: changelog, downloads). Admin
`GET|PUT /api/admin/h0rizon/market/featured` and `…/market/flags` (`settings.read`/`settings.update`). Migration
`20261115000000_h0_market_featured` adds `h0_market_featured` and `h0_market_flags`. v0.5 shapes unchanged.

Round 4 = **v1.1.0** (built 2026-11-18, **installed 2026-11-18 13:37 UTC**, owner approval; zip `dist/com_ofekassiag_h0rizon-v1.1.c7s.zip`, v1.0 zip saved in /home/ubuntu/h0rizon-backups/): `GET|PUT /api/admin/h0rizon/market/badges` ({badges: [{slug?, name, color,
icon, items: [{provider, project_id}]}]}; PUT replaces all, ≤30 badges, ≤500 placements, built-ins stay) and
`…/market/layout` ({shelves: [{kind, title?, hidden}], hero: {off}}), `settings.read`/`settings.update`; client
`GET /api/client/h0rizon/market/badges` ({badges, on: {"provider:id": [slug]}}) and `…/market/layout`. Presets get
`official` (card field; admin moderate actions `official` / `unofficial`). Migration `20261120000000_h0_round4` adds
`h0_market_badges` (seeded with staff-pick, verified, new, popular), `h0_market_badge_items` and `h0_market_layout`.

Marketplace phase 2 (D-046, 2026-11-30, in the compiled copy `upstream/backend-extensions/`, live as `dcd11d677124`): the
layout (`src/market/showcase.rs`) also takes custom shelves `{kind: "custom", id, title, sub?, display: shelf|grid|list,
source: pick|rule, items: [Pick], rule: {category, genres, loaders, sort, limit}}` (≤30 shelves, ≤24 picks; a Pick
carries provider, project_id, category, slug, title, author, description, https icon_url, downloads, note ≤140),
`hero.picks` ([{item: Pick, kicker ≤40, why ≤200}], ≤6) and `trending` ({mode: auto|manual|mix, window: week|month,
pins ≤10, manual ≤24}); every addition defaults, so older layouts read as before. `GET …/market/home` now reads 40
each of the most followed, most downloaded and recently updated as trending candidates, ranks them by downloads gained
since the oldest daily snapshot in the window divided by √(start, at least 1000) (`src/market/trend.rs`; ranks are
stored only once they come from real gains) and returns `trending` (week) and `trending-month`, each with
`moves: {since, places: {project_id: n}}`. Migration `20261130000000_h0_market_trend` adds `h0_market_trend_days`
(one row per day per candidate, pruned after 45 days).

Marketplace phase 3 (D-046, 2026-11-30, compiled copy, live as `dcd11d677124`): moderation (`src/market/moderation.rs`,
`src/routes/moderation.rs`; migration `20261201000000_h0_market_moderation`). Review rules in `h0_market_mod_rules`
(one row: `hold_links` default on, `word_filter` + `words` ≤200, `installed_only`, `import_spigot` default on).
`PUT …/reviews/mine` refuses people in `h0_market_review_bans` (403) and, with `installed_only`, people without a
marketplace install (403); a review with a link or a filtered word is saved with `held_at`/`held_reason` and only its
author sees it (`held: true` in the reply) until a moderator publishes it. Admin routes under `/api/admin/h0rizon/market/`
(`settings.read` to look, `settings.update` to act; each writes an `h0_market_events` "moderate" row and an activity-log
entry): `GET moderation` (held, bans, blocked, rules), `PUT moderation/rules`, `GET audit?before=<id>` (moderation and
Discover publishes, 100 a page), `POST reviews/{id}/publish`, `POST reviews/{id}/ban {reason}` (hides it and stops its
author), `DELETE review-bans/{uuid}`, `POST blocked {provider, project_id, title, reason}` and `DELETE
blocked/{provider}/{project}` (a whole-project `malicious` flag with a title, which the install engine already refuses;
a `vulnerable`/`deprecated` whole-project flag it replaces is kept in `blocked_from_level/_note` and put back on unblock,
and saving Admin › Marketplace › Flags keeps titles). Held ratings count nowhere (reviews panel, preset cards, rating
sort), and an author held by the word filter is told "Word filter", never the word.
Client `GET /api/client/h0rizon/market/review-rules` (the rules without the word list). The queue's reports now carry
the reported review (`review: {provider, project_id, rating, body, user_name, hidden}`), and a Discover publish writes
a "layout" event for the audit feed. SpigotMC reviews are read by the browser from Spiget, like the rest of the
SpigotMC pages; nothing in the extension calls Spiget.

## What v0.7 adds (built 2026-11-13, not installed)
Marketplace install engine (`docs/runbooks/extension-v0.7-engine.md`, zip `dist/com_ofekassiag_h0rizon-v0.7.c7s.zip`).
`src/market/engine/`: pure `paths` (path guard), `compat` (port of the SPA's compat.ts), `resolve` (dependencies:
64 nodes, depth 8, 3 s), `archive` (zip central-directory inspection, mrpack index), `plan` (whitelisted ops,
strategies, restore points, sha over canonical JSON), `manifest` (`<root>/.h0/content.json`), `runner` (journal,
undo, ≤3 parallel pulls, fingerprint check, resume; generic over an `Ops` trait so tests use an in-memory fake),
`updates`, `diagnose`; panel side `wings` (Ops on Wings + core backups, per-op permission re-check), `store`,
`catalog`, `target`, `service`, `task` (background task `h0_market_engine`). Routes under
`/api/client/servers/{server}/h0rizon/market/`: `targets`, `plan`, `plan/remove`, `plan/update`, `jobs`,
`jobs/{id}`, `jobs/{id}/cancel`, `jobs/{id}/rollback`, `installed`, `installed/reconcile`, `updates/check`,
`settings` (PUT), `diagnose`; client `market/library` and `market/library/history`. Migration
`20261116000000_h0_market_engine` adds `h0_market_jobs`, `h0_market_installs`, `h0_market_events`. `categories`
now reports `install: supported` for every category except `preset`. New dependencies (no new crates): workspace
`sha2`, `hex`, `tempfile`, `futures-util`; pinned `zip =9.2.2` and `sha1 =0.11.0` (the versions in the 1.2.9 lock).

## What v0.8/v0.9 add (built 2026-11-13, not installed)
Server presets (v0.8) and community features (v0.9). See `docs/runbooks/extension-v0.9-presets-community.md` and
the contract `docs/marketplace-api-presets-community.md`. Zips: `dist/com_ofekassiag_h0rizon-v0.8.c7s.zip`
(presets only) and `dist/com_ofekassiag_h0rizon-v0.9.c7s.zip` (both).

**v0.8 presets**
- `src/market/presets/` modules:
  - `manifest`: strict `h0preset/1` validation and secret detection and redaction
  - `merge`: JSON/YAML/properties merges and the 3-way decision
  - `applied`: `.h0/preset.json`
  - `build`: create, replace and update plans plus the `PresetDiff`, on top of the v0.7 plan
  - `capture`: save a server as a preset, text files only, secrets stripped
  - `access`: view, edit, submit and moderation gates
  - `health`: health score and resource estimate
  - `store` and `service`
- Preset plans run as `preset_create` and `preset_apply` jobs of the v0.7 runner. New ops: `instance_create`
  (core `install_with_options` with `truncate_directory: false`), `write_text` and `preset_record`.
- Routes:
  - client `market/presets…`
  - server `market/presets/{capture,applied,plan}`
  - admin `market/queue` and `market/presets/{id}/{approve|reject|remove|verify-build}`
- The engine task also runs a daily update check.
- Migration `20261117000000_h0_market_presets` adds `h0_market_presets`, `h0_market_preset_versions` and
  `h0_market_preset_applications`.

**v0.9 community**
- `src/market/community/`: `validate` (pure checks) and `store`.
- Client routes:
  - `market/{provider}/projects/{project}/reviews[/mine]`
  - `market/reports`
  - `market/publishers/{me|uuid}`
  - `market/collections[/{id}[/follow]]`
- Admin routes, each needing `settings.update` and writing an event plus an activity-log entry:
  - `market/reviews/{id}/hide`
  - `market/publishers/{uuid}/{verify|unverify|suspend|unsuspend}`
  - `market/reports/{id}/resolve`
- Open reports appear in `market/queue`.
- Migration `20261118000000_h0_market_community` adds publishers, reviews, reports, collections, collection items
  and follows.

New dependencies, both already in the 1.2.9 lock: workspace `regex` and `serde-saphyr`.

## What v1.0 adds (built and installed 2026-11-17)
The M7 extras (REBUILD_PLAN §4.6), version `1.0.0`, on top of v0.9 (all earlier routes and shapes unchanged).
- `src/extras/`: `health` (design-system score rules, log-tail plugin errors, Java check, hourly samples),
  `notify` (store, recipients, crash / backup / update producers), `follow`, `automation` (stop when empty),
  `schedruns` (run history), `builds` (MCJars latest build, `build` notifications), `task` (background task
  `h0_extras`: every minute automation + producers, every 5 min health, every 6 h builds, hourly pruning).
- Routes (`src/routes/extras.rs`):
  - server `GET …/servers/{server}/h0rizon/health` (`control.read-console`), `GET|PUT …/automation` (PUT
    `{stop_when_empty_minutes: 5..1440 | null}`, needs `control.stop`; stores the caller's credential scope and later
    stops as that user after re-checking access and `control.stop`), `GET …/schedules/runs` (`schedules.read`).
  - client `GET /api/client/h0rizon/notifications?unread&before&limit`, `POST …/notifications/read`
    `{ids: [..≤200]} | {all: true}`, `GET …/market/follows`, `GET|PUT|DELETE
    …/market/{provider}/authors/{author}/follow` (`modrinth|hangar|curseforge|spigot|h0rizon`).
- Migration `20261119000000_h0_extras` (additive): `h0_health_samples`, `h0_notifications`, `h0_notify_cursors`,
  `h0_market_follows`, `h0_automation`, `h0_schedule_runs`, `h0_software_builds`. No core table is altered.
- No new dependencies (workspace `regex` and the v0.7 market fetcher are reused).
- Built and tested 2026-11-17 in a scratch copy of the release-1.2.9 workspace (the dev checkout's symlink still points
  at the main repo): `SQLX_OFFLINE=true cargo test -j 3 -p com_ofekassiag_h0rizon` → 126 passed, 1 ignored, 0 warnings.
  Clippy is not installed; `cargo fmt` not run. The SQL has not run against a database [Unverified].
- Packaged: `python3 extension/package.py`, renamed to `dist/com_ofekassiag_h0rizon-v1.0.c7s.zip`.

**Install (owner approval needed: restarts the panel, rule 2)**
1. Back up: `sudo cp /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
   /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip.bak-$(date +%Y%m%d-%H%M%S)` (keep it outside
   that folder if Calagopus picks up every zip there [Unverified]).
2. Rebuild the zip from the commit (`python3 extension/package.py`), copy it over the installed one, then
   `cd /opt/calagopus-panel && sudo docker compose restart web`; watch Admin → Extensions → build logs (the heavy
   image compiles it; the migration runs on start).
3. Check: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/client/h0rizon/notifications`
   → 401 (route there) instead of 404, and the new paths appear in `/openapi.json`.
4. Deploy the web build (`deploy/deploy-frontend.sh`), which works with or without v1.0.
- Rollback: restore the saved zip and restart `web`. The new tables can stay (nothing reads them without v1.0).

## What v1.3 adds (2026-11-21)
Version `1.3.0`, on top of v1.2 (no migration; additive). Marketplace genres: `GET …/market/categories` gives each
category `genres: [{id, label, providers}]` (`market/categories.rs`, `Category::genres`), and
`GET …/market/{provider}/search` takes `genres=<id,id>` (ids from that category's list, at most 20, else 400), OR-ed:
Modrinth one `categories:<tag>` facet group, Hangar one `category=<tag>` per genre [Verified 2026-11-21 live:
Modrinth `/v2/tag/category`; Hangar `/v3/api-docs` Category schema and counts]. A provider with no tag for any picked
genre answers an empty page instead of an unfiltered one. Tests: `categories::tests::genres`,
`market::tests::v13_genre_search_urls`.

Later the same version (2026-11-22, not deployed yet) adds the Create-server wizard style: migration
`20261122000000_h0_wizard_style` (`h0_settings.create_wizard_style text NOT NULL DEFAULT 'sentence'`, CHECK in
sentence/map/catalog) and `GET|PUT /api/admin/h0rizon/settings/wizard` (`{"software_style": …}`; GET needs
`servers.read`, PUT `settings.update`, logs `h0rizon:wizard.update`). Code: `routes/admin.rs` `mod wizard`.
`cargo check --locked -p com_ofekassiag_h0rizon` passes in `upstream/`; the SQL has not run against a database.

## Added 2026-11-30 (Marketplace social, D-046; not deployed)
Migration `20261202000000_h0_market_social` (additive: `h0_market_votes`, `h0_market_watches`,
`h0_market_watch_latest`, notification kind `watch`). `src/market/social.rs` + `src/routes/social.rs`: votes, watches
(a round of up to 25 checks spawned every 30 minutes by the `h0_extras` task, each project every 6 hours, half of
each provider's limit left free, `watch` notifications), "installed together" from `h0_market_installs` (the caller's
servers; the whole panel for full admins),
and one-at-a-time collection items (`community::store::add_item/remove_item/mine_with_item`, `validate::item`; collection
items may be `spigot`). Routes and shapes: [docs/marketplace-api-presets-community.md](../docs/marketplace-api-presets-community.md)
"Social". The SQL has not run against a database [Unverified].

## Added 2026-11-29 (Home layout and recommendations, D-045; live as `dcd11d677124` since 2026-11-30)
Compiled copy only (`upstream/backend-extensions/com_ofekassiag_h0rizon/`, see FORK_PATCHES on the drift); the
crate version stays 1.7.0. Migration `20261129000000_h0_home_layout` adds `h0_settings.home_layout jsonb` (NULL =
the app's default).
- `GET /api/client/h0rizon/home/layout` (any signed-in user) → `{layout}`; `PUT /api/admin/h0rizon/home/layout`
  `{layout|null}` (`settings.update`, logs `h0rizon:home-layout.update`). The layout is `{wide, main, side, hidden}`
  of section ids (lower-case letters and dashes, at most 32 per list); the app drops ids it doesn't know.
  Code: `src/routes/home.rs`.
- `GET /api/client/servers/{server}/h0rizon/market/recommendations?target=<instance>` (`files.read` and
  `files.read-content`, like `installed`) → `{software, version, category, items: [{provider, project_id, slug,
  title, description, icon_url, downloads, category, score, signal, headline, reason, reasons}]}`, at most 8,
  cached 5 minutes per target. Engine: `src/market/recommend.rs` (signals: software and version, installed content
  from the manifest, unknown files and the index, 24-hour memory from Wings' utilization history, crashes and OOM in
  7 days, peak players in 7 days, co-installs in `h0_market_installs` from 2 distinct other servers up; candidates resolved with
  one cached Modrinth `/v2/projects?ids=[…]` call, `catalog::modrinth_projects`; the top 12 are kept only when
  `catalog::versions` has a release that fits the target, `compat::version_fits`). The cache key includes a hash
  of the manifest's project ids.

## What v1.7 adds (deployed 2026-11-28 as `h0rizon/panel:d7c5e3f552f0`: networking, D-043)
Port pools, single-port exceptions and an OCI network security group kept in line with them. Design:
`docs/design/port-allocator-oci.md`; owner steps: `docs/runbooks/oci-networking.md`. Code: `src/networking/`
(`mod.rs`, `provider.rs`, `reconcile.rs`, `task.rs`, `oci/{sign,principal,nsg}.rs`), routes `src/routes/networking.rs`,
migration `20261128000000_h0_networking` (tables `h0_port_pools`, `h0_port_exceptions`, `h0_firewall_rules`,
`h0_network_events`; `h0_settings` columns `net_firewall`, `oci_auth`, `oci_region`, `oci_nsg_id`, `net_source_cidr`,
`net_last_sync`, `net_last_error`, `net_external_rules`). New dependencies, all at versions already in Cargo.lock:
`rsa 0.9.10` (feature `sha2`), `rand_core 0.6.4`, `x509-parser 0.18.1`, `pem 3.0.6`, `httpdate 1.0.3`.
- Admin routes under `/api/admin/h0rizon/networking`: `GET /` (`nodes.read`), `PUT /settings` (`settings.update`),
  `POST /test` and `POST /sync` (`nodes.allocations`, 6 a minute), `POST /pools`, `PATCH|DELETE /pools/{pool}`,
  `POST /exceptions`, `DELETE /exceptions/{exception}` (`nodes.allocations`, 30 a minute), `GET /activity?before=`
  and `GET /nodes/{node}/pick` (`nodes.read`). Admin actions log `h0rizon:networking.*`.
- Task `h0_networking`: a sync 30 s after boot, then every 10 minutes or 3 s after a change. No OCI call while the
  firewall setting is `none` (the default).
- Self-serve (`routes/servers.rs`) takes its port from the node's enabled pools; a node without pools keeps the
  self-serve range.
- This version was written in `upstream/backend-extensions/com_ofekassiag_h0rizon/` (the compiled copy), like 1.6's
  modpack work: `extension/com_ofekassiag_h0rizon/` is behind it, so don't rsync it over the compiled copy.

## What v1.6 adds (built and deployed 2026-11-25 as `h0rizon/panel:20f63c5f3cd5`: server alerts for admins)
- Migration `20261125000000_h0_server_watches`: table `h0_server_watches (user_uuid, server_uuid, crash, memory_pct)`
  and notification kind `memory_high`.
- `GET|PUT /api/admin/h0rizon/servers/{server}/watch` `{crash, memory_pct}` (admin `servers.read`; memory_pct 50–100
  or null; a watch with nothing on is deleted; PUT logs `h0rizon:servers.watch`).
- `h0_extras` (once a minute): crash notifications also go to admins watching that server's crashes; memory watches
  ask each node once for `GET /api/servers/utilization` and tell the watcher when a running server is at or over
  their share of the memory set on the server (`servers.memory`; unlimited never; dedupe per hour). Only full
  admins (`users.admin`) keep watches: the routes answer 403 to role-only admins. `src/watches.rs`.
- `cargo test --locked -p com_ofekassiag_h0rizon --lib` in `upstream/`: 163 passed. The migration applied on the live
  database at deploy (2026-11-25).

## What v1.5 adds (built 2026-11-24, for the dialog shell's server icon)
- `GET /api/client/servers/{server}/h0rizon/minecraft/icon` (the parent router's server access, no extra permission):
  `image/png` with `Cache-Control: private, max-age=300`, or 404 `{"errors":["no icon"]}`. It never pings. The
  per-server status route and the player-history task now use `mcstatus::ping_with_icon` and fill the icon cache
  (`mcstatus::store_icon`, same key and 24 h TTL as the admin route), so a server whose page was opened once has its
  icon. Code: `routes/server.rs` `mod minecraft_icon`.

## What v1.4 adds (built 2026-11-23, for Admin › All servers "Focus" view)
- `GET /api/admin/h0rizon/servers/status` (`servers.read`): `{servers: [{uuid, reachable, players_online,
  players_max, version, has_icon, checked_at}]}` for every pingable server (the player-history targets). Each server
  has a fleet cache entry (`h0rizon::fleet-status::<uuid>`, 120 s); entries under 60 s old are reused, older ones are
  pinged again (8 at a time, 3 s timeout) only when the node's `/api/servers/utilization` says running or starting.
  Code: `src/fleet.rs`, `routes/admin.rs` `mod fleet` (registered flat, because v12 already serves
  `/servers/{server}/backup-quota`).
- `GET /api/admin/h0rizon/servers/{uuid}/icon` (`servers.read`): the last Minecraft favicon as `image/png`
  (`Cache-Control: private, max-age=300`), 404 when none. `mcstatus::favicon_png` keeps only
  `data:image/png;base64,` with the PNG signature, ≤ 64 KiB; stored apart (`h0rizon::server-icon::<uuid>`, 24 h),
  so the per-server status route and `StatusResponse` are unchanged.
- Saved views: migration `20261123000000_h0_server_views` (`h0_server_views`: id, user_uuid → users ON DELETE
  CASCADE, name 1–60, query jsonb, shared, created). `GET /api/admin/h0rizon/views` (own + shared), `POST` (≤ 50 per
  admin; query an object of ≤ 4 KiB with only search, bucket, states, nodes, eggs, group, sort), `PATCH /{view}` and
  `DELETE /{view}` (creator only, else 404); all `servers.read`; activity `h0rizon:views.create|update|delete`.
  Code: `src/views.rs`, `routes/admin.rs` `mod views`. New dependency: `base64` (workspace, already in Cargo.lock).
- `SQLX_OFFLINE=true cargo test -j 3 -p com_ofekassiag_h0rizon --lib` in `upstream/` → 159 passed, 1 ignored.

## What v1.2 adds (built 2026-11-18; compiled in and deployed 2026-11-21)
Review fixes (2026-11-21, opus review: no must-fix): `files/changes` hides paths in a subuser's ignored files; timed
unbans that fail (setter lost access, server offline or node unreachable) get `last_error` and sort after the rest,
so they can't block other servers; Repeats: Once counts only runs at or after arming; one failing run notification
no longer stops the other runs or their run-once cleanup; run-once and player-condition rows of schedules deleted in
core are pruned. Not changed (nits): setup-ready notices don't re-check access; a timed ban is sent before its row
is stored; `nodes/online` has no rate limit; player-condition ticks don't re-check `set_by`.
Version `1.2.0`, on top of v1.1 (every earlier route and shape unchanged; new fields are additive). The plan.md §3/§4
[ext] items except plugins (§4b). Migration `20261121000000_h0_v12` (additive): tables `h0_health_latest`,
`h0_schedule_notify`, `h0_schedule_once`, `h0_schedule_player_conditions`, `h0_setup_watch`, `h0_backup_quotas`,
`h0_file_changes`, `h0_timed_bans`, `h0_firewall_notes`, `h0_maintenance`; columns `h0_market_installs.compat`,
`compat_reason`, `h0_schedule_runs.players`, `errors`, `h0_settings.backup_quota_default_bytes`,
`h0_market_publishers.links`, `location`, `languages`, `team`; notification kinds `setup_ready`, `setup_failed`,
`schedule_ran`, `maintenance`. No core table is altered. Code: `src/extras/{attention,setupwatch,schedx,bans,
filechanges,backups,firewall,maintenance,people,nodes}.rs`, `src/market/engine/activity.rs`, routes `src/routes/v12.rs`.
- Server (`/api/client/servers/{server}/h0rizon/…`): `GET schedules/extras` (Tell me modes, run-once, player
  conditions; `schedules.read`), `PUT schedules/{schedule}/tell` `{mode: failure|always|never}`, `PUT|DELETE
  schedules/{schedule}/once` (`schedules.update` + `schedules.delete`; deleted after its first run as the user who set
  it, permission re-checked), `PUT|DELETE schedules/{schedule}/players-condition` `{max_players}` (`schedules.update`;
  the extension keeps `.h0/players-below-N` while fewer than N are online; the schedule needs the returned
  `file_exists` condition, set through core), `GET|PUT|DELETE setup/notify` (PUT only while installing),
  `GET subusers/activity` (`subusers.read`), `GET backups/storage`, `GET backups/{backup}/failure` (`backups.read`;
  reads only the Wings log lines naming that backup), `GET files/changes?file&limit` (`files.read`), `GET|POST
  bans/timed` `{player, reason, minutes}`, `DELETE bans/timed/{id}` (`control.console`), `GET|PUT firewall/notes`
  `{index, note}` (`firewall.read`/`firewall.update`).
- Client (`/api/client/h0rizon/…`): `GET attention`, `GET maintenance`, `GET shared/owners`. Existing routes gain
  fields: installed items `compat`, `compat_reason`, `checked_at`; `updates/check` returns `compat` and `checked_at`;
  schedule runs `players`, `errors`; publisher `links`, `location`, `languages`, `team` (PUT `market/publishers/me`),
  `releases` and `on_your_servers`; author pages `on_your_servers {servers, installs}`.
- Admin (`/api/admin/h0rizon/…`): `GET|PUT backup-quota` (`settings.*`), `GET|PUT servers/{server}/backup-quota`
  (`servers.read`/`servers.update`), `GET|POST maintenance`, `PUT|DELETE maintenance/{id}` (`nodes.read`/
  `nodes.update`; POST sends one bell notification to the affected users).
- Public (`/api/auth/h0rizon/…`): `GET nodes/online` → `{online}` (Wings `GET /api/system` per node, 3 s timeout,
  cached 60 s).
- Activity: a succeeded install job writes `h0rizon:market.install|update|remove` per item (≤20 per job; one for a
  modpack, world or preset), data `{title, version, kind, action, provider, project_id, job, count}`.
- Task `h0_extras` gains: setup watch, player markers, timed unbans, file line counts (each minute).
- Not built: unique players / first join / player history by name (privacy, owner question); uploading a backup
  archive (Wings 1.2.9 has no import route).
- Built and tested 2026-11-18 in the scratch copy of the release-1.2.9 workspace: `SQLX_OFFLINE=true cargo test -j 3
  -p com_ofekassiag_h0rizon` → 147 passed, 1 ignored, 0 warnings. Clippy not installed; `cargo fmt` not run. The SQL
  has not run against a database [Unverified]; nothing was tried against a live server.
- Packaged: `python3 extension/package.py`, renamed to `dist/com_ofekassiag_h0rizon-v1.2.c7s.zip` (rebuild it from the
  merged commit before installing).
- Install is the same as v1.0's steps below with the v1.2 zip; rollback restores the v1.1 zip (the new tables can stay).

## Verify (owner, on this host)
```bash
# one-time: dev checkout at the deployed tag (already present)
cd /home/ubuntu/h0rizon-dev/calagopus-panel   # release-1.2.9 = 550027d
ln -sfn /home/ubuntu/h0rizon-panel/extension/com_ofekassiag_h0rizon backend-extensions/com_ofekassiag_h0rizon
SQLX_OFFLINE=true nice -n 19 cargo check -j 2 -p com_ofekassiag_h0rizon
SQLX_OFFLINE=true nice -n 19 cargo test  -j 2 -p com_ofekassiag_h0rizon
```
`cargo check`/`test` only prove the crate compiles **as a workspace member**. The symlink is not *registered*:
`panel-rs extensions resync` skips symlinks (`DirEntry::file_type()` doesn't follow them, distr.rs
`resync_extension_list`), and `export` also wants `frontend/extensions/com_ofekassiag_h0rizon`. For a wiring test,
copy the folder in (no symlink) or use `panel-rs extensions add`, then `resync`. Or install the `.c7s.zip`, which
extracts real directories. Remove the symlink afterwards (it adds a `Cargo.lock` entry in the dev checkout).
Run `cargo fmt` and `cargo clippy -p com_ofekassiag_h0rizon` before exporting (export offers both).

Package with `python3 extension/package.py` and install per `docs/runbooks/heavy-image-and-extension.md` step 4
(owner approval; it restarts the panel). How the extension fits into the system: `docs/HOW_IT_WORKS.md` §6.

## Layout
`Cargo.toml`, `Metadata.toml` (`panel_version >=1.2.9`; owner choice: `~1.2.9` would refuse a 2.x panel whose API may differ), `src/lib.rs` (routers), `src/mcstatus.rs`, `src/playerhistory.rs`, `src/selfserve.rs`, `src/slp.rs` (protocol +
unit tests with a fake server), `src/routes/{server,client}.rs`, `frontend/` (no-op; required by Calagopus),
`migrations/` (empty).

## Static review (2026-11-11, no compile)
Every Calagopus item used was checked against the 1.2.9 source (Extension trait and router builder, extractors,
`has_server_permission`, models, `open_tunnel_tcp`, `Cache::cached`/`ratelimit`, workspace deps, packaging layout).
Hardening applied after it: one WebSocket frame per ping and a clean tunnel shutdown, packet-length checks, host
clamped to 255 bytes, MOTD ≤1024 and version ≤128 characters, a panel-wide Mojang cap counted on cache misses only.
[Unverified until compiled] type inference in the async blocks; what Wings dials for `ws/query?protocol=tcp`.
