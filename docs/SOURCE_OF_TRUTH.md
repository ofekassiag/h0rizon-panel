# Source of Truth: H0rizon Panel

This is the authoritative register of **facts**, **decisions** and **conventions** for this project.
If something here conflicts with your assumptions, this file wins. If it conflicts with a
higher-priority source (the live instance, then the Calagopus source; see the hierarchy below), fix this file.

- Last verified: **2026-11-15** (D-022…D-024, panel. domain row; extension v0.9 routes in `/openapi.json`); before that **2026-11-12** (environment rows re-checked: image, settings, Wings origins, extension, backup timer).
- Update rule: any change to a fact or decision updates this file in the same change (nothing is committed, D-010),
  bumping the "Last verified" date of the touched section.
- How the pieces fit together is explained in [HOW_IT_WORKS.md](HOW_IT_WORKS.md).

---

## 1. Information-source hierarchy
1. **Live instance**: `GET http://127.0.0.1:8000/openapi.json` (486 paths on 1.2.9; snapshot at
   [research/openapi-routes-1.2.9.txt](../research/openapi-routes-1.2.9.txt)), plus the running config (read with redaction).
2. **Calagopus source**: panel tag `release-1.2.9` = `550027d1613d0f2d7c8abc48dd7f768bfed05c71`;
   wings tag `release-1.2.9` = `e01f67145a46cc41d95004b7d9fd1ad9f6a590f6`. MIT license.
3. **Calagopus docs**: docs MCP server, https://calagopus.com/docs.
4. This file → [REBUILD_PLAN.md](../REBUILD_PLAN.md) → [ADRs](decisions/) → the design system artifact (UI) → [research/](../research/). The retired `/home/ubuntu/h0rizon-v1/` is never a source of truth.
5. General knowledge of other panels is never sufficient on its own.

### How to re-verify (read-only commands)
```bash
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}'
docker logs calagopus-panel-web-1 2>&1 | grep -m1 -i version
calagopus-wings version
curl -s http://127.0.0.1:8000/api/settings | python3 -m json.tool
curl -s http://127.0.0.1:8000/openapi.json -o /tmp/openapi.json
sudo cat /etc/caddy/Caddyfile
sudo grep -vE 'token|password|key' /etc/calagopus-wings/config.yml
```

---

## 2. Environment facts [Verified 2026-11-09; rows marked 2026-11-12 re-checked]

### Host
| Item | Value |
|---|---|
| OS / arch | Ubuntu 24.04.5 LTS, kernel 7.0.0-1013-oracle, **aarch64** (Oracle, Neoverse-N1, 4 vCPU) |
| RAM / disk | 23 GiB, no swap / 193 G root, 16 % used |
| Public IP | 129.159.139.222 |
| Docker / Compose | 29.9.0 / v5.6.0 |
| Reverse proxy | Caddy 2.11.9, `/etc/caddy/Caddyfile`, automatic HTTPS, HTTP/3, admin on 127.0.0.1:2019 |

### Domains
| Domain | DNS | Serves today | Target |
|---|---|---|---|
| panel.ofekassiag.com | → this host | **New H0rizon app** (`/srv/h0rizon-panel/current`, since 2026-11-15 M1) + Calagopus paths proxied; classic `/auth/* /account/* /admin/* /server/*` answered by H0rizon, only `/oobe` 302 → old. [Verified 2026-11-18: curl; owner approved removing `@stock`] | same |
| old.ofekassiag.com | → this host | **Stock Calagopus UI** (Caddy → :8000, added 2026-11-09) | Stock Calagopus UI |
| node.ofekassiag.com | → this host | Wings API (Caddy → 127.0.0.1:8080) | unchanged |
| ofekassiag.com (apex) | → this host | Nothing | out of scope |

### Calagopus Panel
| Item | Value |
|---|---|
| Version | **1.2.9**, commit `550027d` (log banner) |
| Image | **`calagopus/panel:1.2.9-heavy`** since 2026-11-11 [Verified 2026-11-12: `docker ps`]. Before: `calagopus/panel:latest`, digest `sha256:62a2cec11718a686351397567aa483855748557dce1713a9182aa4454e775cd0`, arm64 (rollback target) |
| Compose | `/opt/calagopus-panel/compose.yml` (root, 600, inline env, **contains secrets**) |
| Services | `web` (127.0.0.1:8000), `db` `calagopus/pgautoupgrade:18-alpine`, `cache` `calagopus/valkey` |
| Data mounts | `./data`→`/var/lib/calagopus`, `./logs`, `./postgres`, `./cache` |
| Key env | `APP_PRIMARY=true`, `APP_ENABLE_WINGS_PROXY=true`, `APP_TRUSTED_PROXIES=172.18.0.1`, `DATABASE_MIGRATE=true`, `APP_USE_INTERNAL_CACHE=true`; since 2026-11-11 `CARGO_BUILD_JOBS=2` and the `./build/{binaries,translations,extensions,extension-migrations}` mounts [Verified 2026-11-12: redacted grep] |
| Settings | app name "H0rizon", `app.url=https://old.ofekassiag.com` with Additional URL `https://panel.ofekassiag.com` [Verified: `/api/settings`, 2026-11-10; was panel. on 2026-11-09], registration enabled, OOBE complete. [Verified 2026-11-12: `/api/settings`] captcha **Turnstile** (site key `0x4AAAAAAF9RLV4R0PtDeabh`, on since 2026-11-11), `email_verification_required=false` (needs SMTP first), extension `com.ofekassiag.h0rizon` installed |
| Public settings (`GET /api/settings`, re-checked 2026-11-10) | `app.email_two_factor_enabled=false`, `app.two_factor_accepted_methods=[totp, security_key]`, `app.two_factor_requirement=null`, `app.password_login_enabled=true`, `user.allow_changing_avatar=true`, `server.max_file_manager_view_size=10 MiB`, `server.max_file_manager_content_search_size=5 MiB` [Verified: live /api/settings] |
| Files and backups facts (checked 2026-11-18, brief D) | `files/contents` passes `max_file_manager_view_size` to Wings as `max_size`, so bigger files fail there; a single-file `files/download` gives a `/download/file` Wings URL with no cap (Range supported). `files/write` streams the raw body (binary works) but needs the parent folder to exist. `activity?search=` matches event name or username (ILIKE); `per_page` max 100. Wings `backup progress` = `{bytes_processed, bytes_total, files_processed}`, no path. [Verified: calagopus-panel and -wings 1.2.9 source] |
| Limits from source @550027d | SQLite file query: ≤65535 chars, 1–1000 rows (default 100), 10 s statement timeout; `read_only:false` also needs `files.update`. Avatar: image ≤4096×4096, transcoded server-side. `files/copy-remote`: source needs `files.read-content`, destination `files.create`, not the same server. `backups/{b}/export`: `backups.download` + `files.create`. [Verified: backend routes + shared/models] |
| File uploads | Resumable, as the stock panel does [Verified 2026-11-16: stock `api/server/files/resumableUpload.ts`, `lib/files/uploadManager.ts`]: `GET /api/client/servers/{s}/files/upload` → signed Wings URL; `&directory=<dir>&file=<path>`; `HEAD` gives `upload-offset`; `PATCH` with `Content-Type: application/offset+octet-stream`, `Upload-Offset`, `Upload-Length`, `Upload-Complete: ?1` on the last chunk; 409 carries the real offset; `DELETE` discards. Wings CORS already allows panel.ofekassiag.com (row below) |
| File permissions | list/stat/directory-sizes/trash list `files.read`; contents/download/lines `files.read-content`; create-directory/write/upload/copy/pull `files.create`; rename/chmod `files.update`; delete and trash restore/purge `files.delete`; compress/decompress `files.archive`; SFTP `files.sftp` [Verified 2026-11-16: backend routes/api/client/servers/_server_/files/*.rs] |
| Wings `api.max_jwt_uses` | **5** (each signed upload/download URL works 5 times) [Verified: grep of /etc/calagopus-wings/config.yml, 2026-11-10] |
| Session cookie | `calagopus_session` (HttpOnly, SameSite=Lax, host-only) |
| API docs | `/openapi.json`, Scalar UI at `/api` |

### Calagopus Wings
| Item | Value |
|---|---|
| Version | **1.2.9** (aarch64-musl), native systemd `wings.service`, binary `/usr/local/bin/calagopus-wings` |
| Config | `/etc/calagopus-wings/config.yml` (600, contains token) |
| API / SFTP | 127.0.0.1:8080 (public via node.ofekassiag.com) / 0.0.0.0:2022 |
| remote / allowed_origins | `https://panel.ofekassiag.com` / `[https://old.ofekassiag.com, https://panel.ofekassiag.com]` [Verified 2026-11-12] |
| Data root | `/var/lib/calagopus-wings` (`volumes/<server-uuid>` → container `/home/container`) |
| Container user | `calagopus` 994:984; read-only rootfs; network `calagopus_nw` 172.19.0.0/16 |
| Backups | wings `tar_gz` in `/var/lib/calagopus-wings/backups` (currently empty) |

### Existing game servers
| UUID | Image | Port | Notes |
|---|---|---|---|
| `a4ed0a21-1109-40ff-bce3-88609a33ca0b` ("Halevi", never delete) | `ghcr.io/ptero-eggs/yolks:java_25` | 25565 | Paper/Fabric files migrated from Pelican; no `instances/` layout, not on the H0rizon egg (D-008) |

### Security posture (updated 2026-11-09, owner: "make it as secure as possible")
- ✅ MariaDB **purged** 2026-11-14 (it held no databases, only old Pelican users). Nothing listens on 3306.
- ✅ ufw rules for 8080, 8080/tcp and 8443/tcp removed (v4+v6). Allowed now: 22, 80, 443, 2022. Docker-published 25565 bypasses ufw by design.
- ✅ PHP 8.3, redis-server and ModemManager purged 2026-11-14 (unused Pelican leftovers; Calagopus uses Postgres + Valkey in Docker).
- ✅ **Nightly backups**: `h0-backup.timer` (04:30 UTC ±15m) runs `/usr/local/sbin/h0-backup.sh` (source `deploy/backup/`). It writes:
  - `pg_dump -Fc` → `/srv/backups/calagopus/db/`
  - compose + wings + Caddy config tarball → `/srv/backups/calagopus/config/`

  Files are root-only and kept 14 days. The first run was verified restorable (73 tables).
- Done since (2026-11-11, owner approval): Postgres password rotated (#7), certbot removed and rpcbind off (#9),
  compression + COOP (#14), Modrinth and Turnstile in the CSP (#12, #13), Turnstile captcha on (#13).
- ⏳ **Not done yet:**
  - off-host copy of backups: owner decision, via a Calagopus backup configuration when the owner sets one up (#8)
  - game-server backup schedules: per server, from the Backups/Schedules pages (owner's choice)
  - email verification on sign-up (needs SMTP, #13)
  - SFTP key-only (S5; skipped until the owner has an SSH key)
- Config backups taken before changes: `/srv/backups/config-20261109-171558/`.

- **Server permission names** [Verified: stock UI bundle `/assets/*.js` + `panel-rs` strings, 1.2.9]: groups are plural: `control`, `files`, `backups`, `backup-groups`, `allocations`, `subusers`, `schedules`, `databases`, `database-instances`, `startup`, `settings`, `activity`, `mounts`, `devices`, `connections`, `firewall`. Startup: `startup.{read,update,command,docker-image}`. Settings: `settings.{rename,install,cancel-install,unlock-install,auto-start,auto-kill,timezone,trash}`. The permission catalog `GET /api/client/permissions` returns `Record<group,{description,permissions:Record<name,description>}>`. The subuser path id is the user UUID. The SFTP username is `<username>.<uuid_short>`.
- **Effective permissions** [Verified: stock bundle]: `server.permissions` ∪ account `role.server_permissions`; `*` = all; root admins (`admin`) bypass roles.
- **Subusers** [Verified: docs /docs/panel/features/server/subusers + stock bundle]: invite by email (account auto-created + set-password email when password login is on; 404 `user not found, they must sign in…` / `…an administrator…` otherwise); limit = `/api/settings` `server.max_subuser_count` (25 here); subusers can't edit their own access; ignored files are gitignore globs counted by `POST files/ignore-matches` (≤32 patterns/call, `null` = invalid).
- **Schedules** [Verified: 1.2.9 spec + docs]: 9 trigger types, conditions nest AND/OR/NOT ≤3 deep, 33 step types; cron is seconds-first (5–7 fields); step limit = `server.max_schedule_step_count`; WS events `schedule started(sched)`, `schedule step status(sched, step)`, `schedule step error(sched, step, err)`, `schedule completed(sched, ok, ts)`. Export is JSON from the API (YAML in the stock UI is client-side).
- **Databases** [Verified: DB counts 2026-11-09, read-only]: 0 `database_hosts`, 0 `database_agent_hosts`, 0 templates, 0 databases. Classic and managed share `feature_limits.databases`.
- **409 gate** [Verified: source `backend/src/routes/api/client/servers/_server_/mod.rs` @550027d]: every client server route returns 409 while the server is suspended, transferring, installing, install_failed, restoring_backup or backup_restore_failed. The exceptions are GET server, websocket, install/cancel and backups/unlock. `settings/install/unlock` is unreachable for clients in that state, but the exempt `settings/install/cancel` (`settings.cancel-install`) acknowledges a failed install when `/api/settings` `server.allow_acknowledging_installation_failure` is true (true here) or for admins. Other admin flags: `allow_overwriting_custom_docker_image` (true), `allow_changing_trash_settings` (true).
- **Exact server permission keys**: `research/server-permissions-1.2.9.txt` (88 keys from `shared/src/permissions.rs`), enforced by `frontend/src/lib/permissionNames.test.ts`. Rotating a classic database password needs `databases.update` + `databases.read-password`; reinstall needs `settings.install` (+ `control.start` with start_on_completion).
- **Name validation** [Verified: garde rules in backend routes @550027d]: username 3–15 `[A-Za-z0-9_]`; name_first/last 1–255 (send only when changed); classic database 3–31 `[A-Za-z0-9_]`; server group 2–31; SSH key 3–31; API key 3–31; command snippet 1–31 (command 1–1024); schedule 1–255; backup group 1–255; server rename name 1–255, description 1–1024. Admin flags in `/api/settings` `server.*` (`allow_overwriting_custom_docker_image`, `allow_acknowledging_installation_failure`, `allow_changing_trash_settings`) and limits (`max_*_count`) drive the UI.
- **Extension facts** [Verified: docs /docs/panel/extensions/* + source @ 550027d]: package names are `<tld>.<author>.<name>`; ours `com.ofekassiag.h0rizon` / crate `com_ofekassiag_h0rizon`. Extensions live in `backend-extensions/<identifier>/` and are compiled in through the generated `internal-list` crate. Client-server routes inherit session + server-access checks and the 409 install/suspend gate. Game sockets go through the Wings query tunnel (`WingsClient::open_tunnel_tcp(server, port)`). `state.cache.cached(key, ttl, f)` and `state.cache.ratelimit(id, limit, window, client)` exist. An unknown `/api/client/*` route returns 404 even without a session.
- **Dev environment**: `/home/ubuntu/h0rizon-dev/calagopus-panel` (shallow clone of `release-1.2.9`) and, since 2026-11-12, `/home/ubuntu/h0rizon-dev/calagopus-wings` (shallow clone of wings `release-1.2.9`, read-only reference), Rust 1.99.1 user-local in `~/.cargo`. `target/` was deleted on 2026-11-14 to free 9.2G, so the next `cargo check` rebuilds from scratch (a few minutes). Nothing in it is deployed. Used since 2026-11-11 (owner approval) to `cargo check`/`cargo test` the extension; the host got gcc, libc6-dev and pkg-config for it.
- **Extension installed** [Verified 2026-11-12]: `/opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip` is byte-identical (sha256 `bf22e474…`) to `extension/dist/`, and its `.rs` files match `extension/com_ofekassiag_h0rizon/src/`; `GET /api/client/h0rizon/minecraft/profiles/_` answers 401 without a session. What it does: [HOW_IT_WORKS.md §6](HOW_IT_WORKS.md#6-the-h0rizon-extension).
- **Extension v1.0 (M7, built and installed 2026-11-17)**: version 1.0.0, migration `20261119000000_h0_extras` (tables `h0_health_samples`, `h0_notifications`, `h0_notify_cursors`, `h0_market_follows`, `h0_automation`, `h0_schedule_runs`, `h0_software_builds`), task `h0_extras`. Built with `SQLX_OFFLINE=true cargo test -p com_ofekassiag_h0rizon` in a scratch **copy** of the release-1.2.9 workspace with `backend-extensions/com_ofekassiag_h0rizon` symlinked to the worktree (the dev checkout was not touched): 126 passed, 1 ignored, 0 warnings. Its SQL has not run against a database [Unverified]. Facts it relies on: Calagopus 1.2.9 gives extensions **no core event hooks** (initialize, CLI, routers, email templates, background tasks, shutdown handlers, index.html, permissions, settings, update checks, calls between extensions) [Verified: shared/src/extensions/mod.rs], so notifications poll; **Wings logs crashes** as server activity `server:crash.detected` with `exit_code` and `oom_killed` [Verified: wings application/src/server/mod.rs] (corrects DESIGN_GAPS "no crash record"); core sets `last_run` per schedule run and also `last_failure` on a failed one [Verified: backend/src/routes/api/remote/schedule.rs]; Wings serves `utilization/history` with memory/CPU averages and `logs?lines=` [Verified: api-clients/wings-api]; core's client power route calls Wings `post_servers_server_power` after `control.stop` and logs `server:power.action` [Verified: backend/src/routes/api/client/servers/_server_/power.rs]. The scratch workspace lives in the session scratchpad (`calws`) and can be deleted.
- **Extension v1.2 (brief F, built 2026-11-18, not installed)**: version 1.2.0, migration `20261121000000_h0_v12`. Facts it relies on: core models do emit events (`ServerEvent::InstallCompleted`, `ServerBackupEvent::CreationCompleted`, … through `EventEmittingModel`) and models have create/update/delete handler lists [Verified: shared/src/models/{server,server_backup,node}/events.rs, shared/src/models/mod.rs] — this narrows "no core event hooks" above to the `Extension` trait; v1.2 still polls, like v1.0. Core logs editor saves as `server:file.write` with Wings' `revision_id`, and a Wings revision holds the content after the write [Verified: backend/src/routes/api/client/servers/_server_/files/write.rs; wings application/src/server/diff/manager.rs]. Wings returns a schedule's step errors (`ScheduleStatus.errors`, step uuid → message) and has a `file_exists` schedule condition [Verified: api-clients/wings-api]. Wings logs `failed to create backup <uuid> (adapter = …) for <server>: <error>` and serves its own log through `GET /api/system/logs[/{file}?lines=]` [Verified: wings application/src/routes/api/servers/_server_/backup/mod.rs, routes/api/system/logs]. Wings 1.2.9 has **no route to import a backup archive** [Verified: wings-api client function list], so "Upload a backup archive" stays blocked. Firewall rules are one jsonb array per server with no rule id (`server_firewalls.rules`) [Verified: database migration 20260825074847_server_firewalls]. A subuser added by an unknown email gets an account with no password and an email link [Verified: shared/src/models/server_subuser.rs]. `/api/auth` extension routers have no auth middleware [Verified: shared/src/extensions/mod.rs]. Built with `cargo check`/`cargo test` in the scratch copy; its SQL has not run against a database [Unverified].
- **Database servers and private links need host setup (2026-11-19, brief H)**: no database agent host and no node tunnel exist on this panel, so `databases/instances/templates` is empty and `GET /tunnel` answers `supported: false` or 417 [Verified: source 1.2.9 `tunnel/mod.rs`, models `server_database_instance.rs`]. The UI is built against those routes and shows "Not available on this panel yet"; setting either up is infrastructure and waits on the owner. Deleting a backup group leaves its backups (FK `ON DELETE SET NULL`), optionally locking them first [Verified: migration `20260714105655_reflective_swarm`, `server_backup_group.rs`].

---

## 3. Locked decisions
| ID | Decision | Date | ADR |
|---|---|---|---|
| D-001 | New UI is a **standalone React SPA**, served **same-origin** with `/api` on panel.ofekassiag.com (Caddy). Not a Calagopus frontend override. | 2026-11-09 | [0001](decisions/0001-standalone-spa-same-origin.md) |
| D-002 | Stock UI moves to **old.ofekassiag.com** (Calagopus Additional URL). It stays available as a fallback and admin tool. | 2026-11-09 | [0002](decisions/0002-domain-split.md) |
| D-003 | Server-side features go into **one Rust Calagopus extension** `com.ofekassiag.h0rizon`, deployed via `calagopus/panel:heavy`. | 2026-11-09 | [0003](decisions/0003-rust-extension-heavy-image.md) |
| D-004 | **Multiple instances per Calagopus server**: `/home/container/instances/<slug>` + relative symlink `active`. | 2026-11-09 | [0004](decisions/0004-multi-instance-symlink.md) |
| D-014 | Instances use **marker files + core APIs** (`.h0/active`, `.h0/install`, `instances/<slug>/.h0/instance.json`, egg without variables), not egg variables or extension tables: startup changes reach Wings in a 5 s batch and a power start doesn't re-sync (only a reinstall does), so a variable-driven switch could boot the previous instance [Verified: shared/src/models/server/mod.rs `batch_sync`, shared/src/database.rs; wings reinstall.rs `sync_configuration(true)`, files/write.rs; corrected 2026-11-12]. Revises D-004's authority/install parts. | 2026-11-12 | [0007](decisions/0007-instances-on-core-files.md) |
| D-005 | **Self-serve server creation** by regular users, quota-limited and idempotent, through the extension. | 2026-11-09 | [0005](decisions/0005-self-serve-creation.md) |
| D-007 | Default self-serve quota is **0 servers** until the owner approves a user. Implemented in v0.2: no `h0_quotas` row = 0, and the whole feature is off until switched on. | 2026-11-09 | [0005](decisions/0005-self-serve-creation.md) |
| D-015 | Self-serve idempotency uses `servers.external_id = h0rizon:<user>:<key>` plus a per-user in-process lock (core's `external_id` isn't unique); the quota counts only those servers. No `h0_provision_jobs` table. | 2026-11-12 | [0005](decisions/0005-self-serve-creation.md) |
| D-016 | **shadcn/ui (Radix primitives) for interactive widgets**: menus, selects, dialogs, checkboxes, labels and buttons live in `frontend/src/components/shadcn/` (owner request 2026-11-12). They are restyled with the design-system classes (`.pop`/`.r`, `.pbox.dlg`, `.sel`, `.cb`, `.pbtn`), not shadcn's colour variables (the DS `--card`/`--accent`/`--input` names collide). Icons stay the DS set (no lucide). No native `<select>` remains (DS rule 5). **[v1 only, retired 2026-11-15: re-decide for the new app; the design system artifact (D-022) decides the UI]** | 2026-11-12 | n/a |
| D-028 | **Server software comes from MCJars** (owner request 2026-11-17): types, versions (releases and snapshots, dates, Java) and builds are read from `https://mcjars.app/api` in the browser; installing runs the build's own steps (download → core `files/pull`, unzip → `files/decompress`, remove → `files/delete`) inside `instances/<slug>/`, then writes `.h0/start.sh` and `instance.json`. No reinstall, so nothing can truncate the other instances; the egg's installer is only used for the first-time `.h0/boot.sh` setup. Steps are checked before use (https only, relative paths without `..`, unknown step kinds refuse the build) [Verified: live API 2026-11-17]. | 2026-11-17 | n/a |
| D-017 | **Console log sharing goes to mclo.gs straight from the browser** (owner request 2026-11-12): `POST https://api.mclo.gs/1/log` form-encoded (no CORS preflight; the API answers `Access-Control-Allow-Origin: *`), then `GET /1/log/{id}?insights` for detected problems. IP literals are masked by default and the dialog says the link is public. No delete from the panel: the API's preflight for `DELETE` (Authorization header) has no CORS headers [Verified 2026-11-12 with curl]. **[Decided for v1; the new app keeps it unless the owner says otherwise]** | 2026-11-12 | n/a |
| D-018 | **Layout uses wide screens and shows player skins** (owner request 2026-11-12, moving away from the DS's narrow column): content max 1400 px, console page 1600 px (2200 px briefly; owner found it too stretched); player heads load from `https://mc-heads.net/avatar/<uuid or name>/<px>` (CSP `img-src https:` already allows it; no referrer is sent; player names reach that service). **[v1 only, retired 2026-11-15: re-decide for the new app; the design system artifact (D-022) decides the UI]** | 2026-11-12 | n/a |
| D-019 | **Player counts over time are recorded in the browser** (owner request 2026-11-12, "add players to the graph"): Calagopus `resources/history` has no player data and the extension stores none, so `lib/minecraft/playerHistory.ts` keeps one sample a minute from the extension status checks in localStorage for 7 days and the chart shows gaps elsewhere. Moving this into the extension is ADR 0008 (**Accepted 2026-11-12, extension v0.3 installed 2026-11-12 22:33**). **[v1 only, retired 2026-11-15: re-decide for the new app; the design system artifact (D-022) decides the UI]** | 2026-11-12 | n/a |
| D-020 | **Marketplace providers live in the extension** (plan §29, extension v0.5, installed 2026-11-13): Modrinth, Hangar and CurseForge are fetched server-side and normalized to the Modrinth shape; downloads stay core `files/pull` + `files/fingerprint` from the browser with the user's own file permissions (no extension install route, no `h0_market_installs` yet). Download hosts: `cdn.modrinth.com`, `hangarcdn.papermc.io`, `edge.forgecdn.net`, `mediafilez.forgecdn.net` [Verified 2026-11-13 live for Modrinth and Hangar; CurseForge Unverified, no key]. The CurseForge key is stored encrypted (core `Database::encrypt_base64`, panel key) in `h0_settings.curseforge_api_key` and never returned. Fingerprint algorithms md5/crc32/sha1/sha224/sha256/sha384/sha512/curseforge [Verified: wings `files/fingerprints.rs` @ 1.2.9]. | 2026-11-13 | n/a |
| D-021 | **Marketplace v2** follows MARKETPLACE_PLAN.md (now in `/home/ubuntu/h0rizon-v1/`, reference for the extension design) (owner-approved 2026-11-13 with D-M1…D-M6; D-M3 every user may submit presets, moderated). Install engine moves into the extension as durable jobs (v0.7); provider markdown is sanitized in the SPA by an allowlist walk (no workspace crate for it). Extension v0.6 adds catalog/detail/home/featured/flags (built, not installed). Modrinth facts [Verified 2026-11-13 live]: `version_files/update`, `server_side` on projects, datapack loader `datapack`, resourcepack loader `minecraft`, modpack files `.mrpack`; Hangar main page via `/api/v1/pages/main/{slug}` (text/plain). v0.7 engine built: `ServerBackup::create` (not `create_raw`, which only inserts the row) [Verified: 1.2.9 source]; mrpack download hosts cdn.modrinth.com, github.com, raw.githubusercontent.com, gitlab.com [Verified 2026-11-13: Modrinth docs + real pack]. v0.8/v0.9 built (presets, community); preset create uses `Server::install_with_options` with `truncate_directory:false` [Verified: 1.2.9 source]; test-boot not built. | 2026-11-13 | n/a |
| D-022 | **The design system artifact is the UI source of truth** (https://claude.ai/artifact/QnwzGpiLHG5VjC4oiofQQ4, read with the Artifact tool). `design/` and `research/design-tokens.md` are older references and lose where they disagree (owner, 2026-11-15). Conflict recorded: CLAUDE.md said `design/Panel_Design_System.html` wins; changed the same day. Known deviations below still apply until re-measured against the artifact. | 2026-11-15 | n/a |
| D-023 | **Rebuild from zero** ([REBUILD_PLAN.md](../REBUILD_PLAN.md)): one new web app replacing v1 and, for daily use, the stock UI; then a Tauri desktop app and nodes. Owner answers 2026-11-15: new app at the root of panel.; local Windows nodes for any user, later, from the desktop app; design-system extras in phase 1; desktop for the owner only for now. Owner: "implement the plan" (2026-11-15). Supersedes the `/v1` hand-off idea: v1 is retired instead (D-024). | 2026-11-15 | n/a |
| D-008 | Existing server `a4ed0a21` **stays single-instance**; conversion only through an explicit, backed-up action. | 2026-11-09 | [0004](decisions/0004-multi-instance-symlink.md) |
| D-010 | **Commit and push to the private GitHub repo `ofekassiag/h0rizon-panel` when a task is complete.** Supersedes the 2026-11-09 "no commits" instruction. | 2026-11-12 | n/a |
| D-011 | Cutover to the SPA happened early (owner: "I want it to be on the domain"), before Phase 10. Unbuilt sections link to old. **[v1 only, retired 2026-11-15: re-decide for the new app; the design system artifact (D-022) decides the UI]** | 2026-11-09 | [0002](decisions/0002-domain-split.md) |
| D-012 | Server **Overview and Console merged** into one page (owner request). **[v1 only, retired 2026-11-15: re-decide for the new app; the design system artifact (D-022) decides the UI]** | 2026-11-09 | n/a |
| D-013 | Uploads use Wings multipart `POST <signed url>&directory=…&total_size=…`, one fresh URL per file (JWT reuse limit). The stock UI uses the resumable PATCH protocol; we may adopt it later for >1 GB files. **[v1 only, retired 2026-11-15: re-decide for the new app; the design system artifact (D-022) decides the UI]** | 2026-11-09 | n/a |
| D-009 | TypeScript pinned to **5.9** (TS 7 has no JS API; openapi-typescript needs it). API types generated through a gen-api script (v1: `frontend/scripts/gen-api.mjs`; the new app ports it), which replaces 10 dangling `$ref`s in the Calagopus 1.2.9 spec with `unknown`. | 2026-11-09 | n/a |
| D-024 | **v1 retired immediately** (owner, 2026-11-15, "retiring effective NOW"): the v1 SPA left panel. (Caddy: everything except Calagopus paths redirects to `https://old.ofekassiag.com/`, backup `/etc/caddy/Caddyfile.bak-20261115-202405`); its code, docs and plans moved to `/home/ubuntu/h0rizon-v1/` (git clone with history, no remote). The new app may copy proven logic and tests from it (owner: "copy proven logic, new UI"). | 2026-11-15 | n/a |
| D-026 | **The design system lives in the repo: `design-system/`** (owner, 2026-11-15: "this is the design system, this is the source of truth", uploaded as a zip). It replaces the artifact link of D-022 and the `packages/ds/vendor/` copy. Its `tokens.json`, `components/bundle.css` and `bundle.js` are byte-identical to the artifact version used for M0/M1 (sha256 checked), so the CSS did not change; Login and Home were rebuilt to the previews' markup (brand-panel cards, Captcha `.cft.inv`, OTP boxes, Home `.ov-g` side column, Cards/List). Screens are now compared against `tools/visual/ref.mjs` renders of the previews (at first with JS off; scripts on since 2026-11-16, D-027). Left out because Calagopus has no such feature: "Remember me for 30 days", "Trust this browser"; left out because there is no data yet: players, uptime, usage chart, schedules, updates, picks, the sign-in status line. Noted for the design system: in Light the sign-in brand-panel cards use dark text on a dark glass card (decorative, aria-hidden). | 2026-11-15 | n/a |
| D-028 | **Desktop and local node goals** (owner, 2026-11-16): a Discord-level Tauri app that **starts offline** (bundled UI, D2, from the start; replaces "D1 first"); a local node a 14-year-old can set up (one "Host on this PC" wizard, no terminal, relay by default). Plan: `docs/DESKTOP_AND_NODES.md` §0–1b. Infra and extension steps still need approval when they come. | 2026-11-16 | n/a |
| D-031 | **Admin customisation at Calagopus level, all from Admin → Settings** (owner, 2026-11-16): branding, metadata, sign-in rules, passkeys, captcha, OAuth, email + templates, announcements (targeted, scheduled), assets, user/server limits, activity, rate limits, storage, updates; plus H0rizon sections (self-serve, marketplace, relay, panel look, public pages). Nothing Calagopus can set is hard-coded in the app. `docs/ADMIN_CUSTOMISATION.md`. | 2026-11-16 | n/a |
| D-030 | **Friends join home-PC servers by an automatic hybrid** (owner, 2026-11-16): UPnP direct first, checked from outside; relay through the panel host when direct fails or "Hide my home address" is on. Relay limits are admin settings (global defaults plus per-user overrides, Settings → Home hosting → Relay), extension tables `h0_relay_*` [Proposed]. DESKTOP_AND_NODES §1c. | 2026-11-16 | n/a |
| D-029 | **Desktop app looks exactly like the panel** (same `web/` code and design system; desktop-only parts from DS components) and **owner approvals** (2026-11-16, "I approve all"): D2 offline start, WSL2 + Docker local node, desktop sign-in route + Caddy header-auth rule, WireGuard hub + separate remote hostname, code signing. The relay is still open (DESKTOP_AND_NODES §1c). | 2026-11-16 | n/a |
| D-032 | **Account pages and account Activity are app routes** (`/me`, `/activity`), composed from DS components because the design system has no preview for them (DESIGN_GAPS "Pages without a preview"). They use only core `/api/client/account/*` routes [Verified: openapi 1.2.9]; the required two-step gate sets up the second step in place (core allows the two-factor and security-key routes during remediation [Verified: client/mod.rs IGNORED_REMEDIABLE_PATHS, 1.2.9]). The QR code uses `qrcode-generator` 2.0.4 (MIT, no network). | 2026-11-16 | n/a |
| D-033 | **Every Minecraft server uses the H0rizon egg** (owner, 2026-11-18; plan §1): new servers preselect it (admin Create server, self-serve config) and pick software from MCJars; existing ones move with Admin › Servers › **Move to H0rizon** (one server or in bulk): stop, full backup (waited for), undo record `instances/main/.h0/moved.json`, core `files/rename` of the root into `instances/main/` (the jar becomes `server.jar`), `instance.json` + `start.sh` + `.h0/active`, admin PATCH `egg_uuid` + `startup` + `image` (PATCH changes only what is sent; switching the egg alone keeps the old startup and image [Verified: panel shared/src/models/server/mod.rs `UpdateServerOptions`, routes/api/admin/servers/_server_/mod.rs]), one reinstall with `truncate_directory: false`. Move back: old egg/startup/image, every recorded rename reversed; nothing deleted. Stock eggs stay for non-Minecraft games. Users never see the word "egg". Halevi is never moved by the panel (`NEVER_MOVE`). [Unverified on Wings: needs the egg imported (plan 1.1).] | 2026-11-18 | n/a |
| D-027 | **Previews are drawn by their scripts.** Charts, sparklines, player heads and block icons in `design-system/` previews come from `components/bundle.js`; a screen is only one-to-one when it draws them too. The app uses the React port in `packages/ds/src/components/charts.tsx` (same geometry and classes). `tools/visual/ref.mjs` runs the previews' scripts with the network blocked (owner approved 2026-11-16) and serves Open Sans locally (bundle.css loads it from Google Fonts). What a screen still leaves out is listed in `docs/DESIGN_GAPS.md` (owner rule 2026-11-16). | 2026-11-16 | n/a |
| D-025 | **New app live at M1** (owner, 2026-11-15, "Yes, at M1"): panel. serves the new app from milestone M1; pages not built yet hand off to the classic panel on old. | 2026-11-15 | n/a |
| D-006 | First-run setup gate is **backend-enforced by core's own install lock** (`status` installing/install_failed → 409 on every client server route) [Verified: source 1.2.9]; **no suspension** (revised 2026-11-12). Extension v0.4 adds the setup-state and retry routes for self-serve servers only; the SPA shows a setup screen. Installed and deployed 2026-11-12. | 2026-11-09, revised 2026-11-12 | [0006](decisions/0006-setup-gate.md) |

Decisions not yet made are listed in [REBUILD_PLAN.md §9](../REBUILD_PLAN.md#9-open-questions).

---

## 3a. Infrastructure change log
| Date | Change | Rollback |
|---|---|---|
| 2026-11-15 | Caddy (owner approved "Yes, at M1"): panel. static-site block back (same CSP as v1), serving the new app | `sudo cp /etc/caddy/Caddyfile.bak-20261115-211353 /etc/caddy/Caddyfile && sudo systemctl reload caddy` (back to the redirect) |
| 2026-11-15 | Caddy (owner approved, D-024): panel. SPA `handle` replaced by `redir https://old.ofekassiag.com/ 302`; Calagopus paths unchanged | `sudo cp /etc/caddy/Caddyfile.bak-20261115-202405 /etc/caddy/Caddyfile && sudo systemctl reload caddy` |
| 2026-11-09 | MariaDB bind 0.0.0.0 → 127.0.0.1 | restore `50-server.cnf` from `/srv/backups/config-20261109-171558/`, then restart mariadb |
| 2026-11-09 | ufw: deleted allow 3306, 8080, 8080/tcp, 8443/tcp | `ufw allow <port>` |
| 2026-11-09 | php8.3-fpm disabled | `systemctl enable --now php8.3-fpm` |
| 2026-11-09 | Installed `h0-backup.{service,timer}` + `/usr/local/sbin/h0-backup.sh` | `systemctl disable --now h0-backup.timer` |
| 2026-11-09 | Caddy: added `old.ofekassiag.com` → 127.0.0.1:8000 (copy in `deploy/caddy/Caddyfile.current`) | restore the Caddyfile from the config backup, then `systemctl reload caddy` |

| 2026-11-11 | Postgres password rotated (#7) | `compose.yml.bak-20261111-193600` |
| 2026-11-11 | certbot purged, rpcbind disabled (#9) | `/root/letsencrypt.bak-20261111`; `systemctl enable --now rpcbind` |
| 2026-11-14 | Server cleanup (owner approved): purged mariadb-*, php8.3*, redis-server/tools, modemmanager + autoremove; deleted Docker build cache, `node:22-alpine`, 3 dangling Postgres volumes, `~/pelican`, `/var/log/pterodactyl`, `/var/www/html`, `/root/panel.tar.gz`, `/root/.bun`, `~/.cursor*`, npm caches, `h0rizon-dev/.../target`, Nov 9 Pelican migration backups in `/srv/backups` (Minecraft tarball, sqlite, settings json); journal capped at 300M (`/etc/systemd/journald.conf.d/size.conf`). Disk 52G → 24G | packages: `apt install` again; deleted files are gone |
| 2026-11-17 | Caddy: `https://mcjars.app` and `https://api.spiget.org` added to `connect-src` (MCJars software lists for the SoftwarePicker and wizards; Spigot plugins in the marketplace; owner approved in the conversation) | `/etc/caddy/Caddyfile.bak-20261117-172826` |
| 2026-11-12 | Caddy: `https://api.mclo.gs` added to `connect-src` (console log sharing; owner approved in the conversation) | `/etc/caddy/Caddyfile.bak-20261112-203109` |
| 2026-11-11 | Caddy: `encode zstd gzip` + COOP (#14); Modrinth in `connect-src` (#12); Turnstile in `script-src`/`frame-src` (#13) | `/etc/caddy/Caddyfile.bak-20261111-193438`, `-193656`, `-201522` |
| 2026-11-11 | Panel image → `calagopus/panel:1.2.9-heavy`, `CARGO_BUILD_JOBS=2`, `./build/*` mounts (#4) | `compose.yml.bak-20261111-194539` |
| 2026-11-11 | Extension `com.ofekassiag.h0rizon` v0.1 installed (#3, #4) | delete the zip in `build/extensions/`, `docker compose restart web` |
| 2026-11-11 | Classic admin (by the owner): captcha → Turnstile | classic admin → Settings → Captcha → None |
| 2026-11-09 | **Cutover:** panel. → SPA + `/api`, `/openapi.json`, `/assets`, `/avatars`, `/publicdata`, `/wings-proxy` proxied; `/auth/*`, `/account*`, `/admin*`, `/server/*`, `/oobe*` → 302 old.; strict CSP, HSTS, XFO DENY; Origin check returns 403 for cross-origin POST/PUT/PATCH/DELETE on `/api/*` | restore `/srv/backups/config-20261109-171558/Caddyfile.before-cutover-*`, then `systemctl reload caddy` |

**Owner actions and decisions** (updated 2026-11-12; open: #5, #10, #13 email part; #8 is an owner choice in the classic admin; the rest are done or decided):

| # | Item | Why | How |
|---|---|---|---|
| 1 | ~~Settings → Application → **Additional URLs** += `https://old.ofekassiag.com`~~ **Done**: `app.url` is `https://old.ofekassiag.com` with `https://panel.ofekassiag.com` as an Additional URL [Verified: `/api/settings`, 2026-11-10]. Emails (resets, verification) therefore link to old. | old. links and emails fall back to the primary URL | — |
| 2 | ~~Wings `allowed_origins` += `https://old.ofekassiag.com`~~ **Done**: `allowed_origins` lists old. and panel. [Verified: `grep allowed_origins` of the Wings config, 2026-11-10] | browser uploads/downloads from the classic UI | — |
| 3 | **Done 2026-11-11**: extension compiled and tested | was blocked by the session safety policy | `cargo check` 0 errors/0 warnings, `cargo test` 5 passed (fork session, owner approval). Host got gcc, libc6-dev, pkg-config. See `extension/README.md`. |
| 4 | Switch to `calagopus/panel:1.2.9-heavy` **(done 2026-11-11)** and install `com.ofekassiag.h0rizon` **(done 2026-11-11 20:15 UTC)** | unlocks Minecraft status, offline whitelist/op, then Phases 5/6/8 | Image switched by the fork session with the owner's approval [Verified 2026-11-11: `docker ps` shows `calagopus/panel:1.2.9-heavy`, panel. and old. 200]; `CARGO_BUILD_JOBS=2` and the `./build/*` mounts added; `APP_ENCRYPTION_KEY` unchanged. Rollback: `compose.yml.bak-20261111-194539` (previous image by digest). Extension installed: zip in `/opt/calagopus-panel/build/extensions/`, "com.ofekassiag.h0rizon initialized", both routes in `/openapi.json` and 401 unauthenticated [Verified 2026-11-11]; previous binary cache `build/binaries/1.2.9/765f2ea2…` kept. Rollback: delete the zip, `docker compose restart web`. Runbook `docs/runbooks/heavy-image-and-extension.md`. |
| 5 | Private network (`tundra.enabled: true`, node Private Network tab) | proxy ↔ backend servers (Velocity/Bungee) without public ports | Wings config + admin node setting; then H0rizon builds Network → Connections |
| 6 | Marketplace CSP/allowlist | Superseded for Modrinth by #12 (browser search). Hangar/CurseForge would run through the extension (plan §29) | not started |
| 7 | ~~Rotate the Postgres password~~ **Done 2026-11-11** | it appeared once in an agent's tool output on 2026-11-09 | Rotated by the fork session (`ALTER ROLE` + `DATABASE_URL`/`POSTGRES_PASSWORD`, never printed); panel healthy and `h0-backup.service` ran OK after [reported by that session; panel up verified]. Backup `compose.yml.bak-20261111-193600`. |
| 8 | Off-site backups: **owner decision 2026-11-11: no hard-coded host job.** Game-server backups go wherever a Calagopus backup configuration points; the owner creates and attaches one in the classic admin (Storage → Backup Configurations) when ready | Until then server backups and the nightly panel dump stay on this disk only | Calagopus supports Local, DdupBak, Btrfs, ZFS, S3, Restic, Proxmox Backup Server and Kopia, with a Test button [Verified: Calagopus docs `/docs/panel/features/admin/backup-configurations`; admin API `/api/admin/backup-configurations*` in the live openapi]. The host restic steps in `docs/runbooks/offsite-backups.md` are **not** to be applied. The local `h0-backup.timer` (panel DB dump + config) stays as is. |
| 9 | Remove leftover certbot **(done 2026-11-11)**; SFTP key-only **(skipped)** | hardening (security-findings.md) | certbot + timer purged, `/etc/letsencrypt` copied to `/root/letsencrypt.bak-20261111`; rpcbind service/socket disabled, port 111 closed [Verified 2026-11-11: certbot.timer not-found, rpcbind disabled, nothing on :111]. SFTP key-only was skipped: the owner has no SSH keys yet, it would lock them out. Runbook: `docs/runbooks/remove-certbot-sftp-keys.md`. |
| 10 | Database host or DB Agent | Databases page is empty until one exists | admin UI (plan §41 Q5) |
| 11 | **Done** (found set, 2026-11-11): WebAuthn RP ID is `panel.ofekassiag.com` | Passkeys work on panel. only; old. would need RP ID `ofekassiag.com` | [Verified 2026-11-11: `GET /api/auth/login/security-key/discoverable` returns `rpId: panel.ofekassiag.com`]. Owner decided 2026-11-11 to keep it (passkeys on the new panel only). Widening it later invalidates existing passkeys: `docs/runbooks/enable-passkeys-webauthn.md`. |
| 12 | **Done 2026-11-11**: `connect-src https://api.modrinth.com` in the panel. CSP | Turns on the Add-ons search (browser searches Modrinth, Wings downloads via `files/pull`, sha512 checked) | [Verified 2026-11-11: CSP header live; Add-ons lists real Modrinth results in a real browser]. Caddy backup `/etc/caddy/Caddyfile.bak-20261111-193656`; `deploy/caddy/Caddyfile.current` synced. |
| 13 | Sign-up protection: **owner decision 2026-11-11: email verification + captcha (Turnstile).** H0rizon side done (deploy 20261111-201111) | Registration is open (security finding S4). Since 2026-11-11 the **Turnstile captcha is on** (owner, classic admin); email verification is still off because no SMTP is set [Verified 2026-11-12 via public `/api/settings`] | **Left for the owner:** SMTP, verify own email, then Require email verification; rotate the Turnstile secret (it was pasted in an agent chat). Done: Turnstile keys and captcha switch; CSP `script-src`/`frame-src https://challenges.cloudflare.com` **done 2026-11-11** (owner go-ahead; backup `/etc/caddy/Caddyfile.bak-20261111-201522`; `deploy/caddy/Caddyfile.current` synced) [Verified: header live, widget renders]. Steps: [runbooks/signup-protection.md](runbooks/signup-protection.md). |
| 15 | ~~Install extension v0.2 or v0.3~~ **Done 2026-11-12 (v0.3 installed, includes v0.2)**; original text:  (v0.3 = v0.2 + player history, ADR 0008; adds tables `h0_selfserve_config`, `h0_quotas`, `h0_player_samples`, `h0_settings`) — both built and tested 2026-11-12, not installed; v0.3 runbook: [runbooks/extension-v0.3-player-history.md](runbooks/extension-v0.3-player-history.md) | lets chosen users create their own servers within a quota (ADR 0005); self-serve stays off until an admin switches it on | Owner go-ahead, then [runbooks/extension-v0.2-selfserve.md](runbooks/extension-v0.2-selfserve.md) (backup, copy the v0.2 zip, restart web; rollback to the saved v0.1 zip) |
| 18 | ~~Install extension v1.0~~ **Done 2026-11-17; v1.1 (round 4) installed 2026-11-18 13:37 UTC**, rollback = restore `/home/ubuntu/h0rizon-backups/com_ofekassiag_h0rizon-v1.0-installed.c7s.zip.bak-20261118-133545` and restart `web`. Original text: (M7 extras; built and tested 2026-11-17, not installed) | notifications, full health score, Follow, Stop when empty, schedule run history | Owner go-ahead (rule 2: restarts the panel). Back up the installed zip, copy `extension/dist/com_ofekassiag_h0rizon-v1.0.c7s.zip` over it, `docker compose restart web`, watch the build log; rollback = restore the saved zip and restart (the new `h0_*` tables can stay). Steps: `extension/README.md` "What v1.0 adds" |
| 14 | **Done 2026-11-11**: `encode zstd gzip` in the panel. SPA `handle`, plus `Cross-Origin-Opener-Policy: same-origin` | Entry script 350 KB → 112 KB (zstd) | [Verified 2026-11-11: `content-encoding: zstd`, COOP header live, old. still 200]. Note: `/api` responses were already compressed by Calagopus (axum) before this change. Caddy backup `/etc/caddy/Caddyfile.bak-20261111-193438`. |

## 4. Naming conventions
| Thing | Convention |
|---|---|
| Product name | H0rizon Panel (Calagopus app name is already "H0rizon") |
| Repo | `/home/ubuntu/h0rizon-panel` |
| Extension package | `com.ofekassiag.h0rizon` (Calagopus requires three dotted segments) |
| DB tables | `h0_*` (extension migrations only; core tables are never altered). Installed v0.3 includes v0.2, which adds `h0_selfserve_config`, `h0_quotas`; v0.3 (installed) adds `h0_player_samples`, `h0_settings`; v0.5 (installed 2026-11-13) adds the column `h0_settings.curseforge_api_key`; v1.0 (built 2026-11-17, not installed) adds the seven extras tables listed in §2 "Extension v1.0" |
| API routes | `/api/client/h0rizon/*`, `/api/client/servers/{server}/h0rizon/*`, `/api/admin/h0rizon/*` |
| Permissions | `h0rizon.<area>.<action>` (none registered yet; v0.1 uses core `control.read-console`) |
| Egg | "H0rizon Minecraft (multi-instance)", `deploy/eggs/h0rizon-minecraft/`; **no variables** (D-014): marker files `.h0/active`, `.h0/install`, `instances/<slug>/.h0/instance.json`; startup `sh .h0/boot.sh`. The planned `H0_*` variables are not used |
| Instance slug | `^[a-z0-9][a-z0-9-]{1,30}$` |
| Static build path | `/srv/h0rizon-panel/releases/<UTC timestamp>/`, `current` symlink (5 kept, no source maps) |
| Web app asset dir | `/_h0/` (avoids clashing with Calagopus `/assets`; v1 used it, the new app keeps it) |
| Design tokens | names exactly as in the design system artifact `project/tokens.json` (D-022) |

## 5. Glossary
- **Node**: a Wings host (here, one node on this machine).
- **Server**: a Calagopus server, meaning one container, one primary allocation, limits and backups. It is the unit of permissions.
- **Instance**: an H0rizon concept. A named game installation inside a server's volume (`instances/<slug>`).
  Only the **active** instance runs. Metadata lives in `instances/<slug>/.h0/instance.json` (D-014).
- **Egg / Nest**: the Calagopus install and startup recipe (Pterodactyl-compatible).
- **Setup gate**: the state in which a user or server has no successfully provisioned instance yet,
  so management features are locked (planned, not built).
- **Game root**: where the game's files live: `/` on normal servers, `/instances/<active>` on instance servers
  (`useGameRoot`, frontend `features/instances/gameRoot.tsx`).
- **Extension**: Rust code compiled into the Calagopus binary (`:heavy` image); ours is `com.ofekassiag.h0rizon`.


## Design token deviations
Applied in `packages/ds/scripts/sync-ds.mjs` (`DEVIATIONS`), re-measured 2026-11-15 with `tools/visual/ds.mjs`:
- Dark theme `--mute` is `#969da7`, not the artifact's `#868d97`: muted text on `w2` fills over `surf` (dialog key
  hints) fails 4.5:1 otherwise [Verified 2026-11-15: axe color-contrast in Chromium]. Propose it to the artifact.
- v1's light `--bad` `#b91c1c` deviation is **not** applied: the gallery passes in Light with the artifact's value.
  Re-check when red text appears on new surfaces.
