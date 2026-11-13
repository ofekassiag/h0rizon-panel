# Runbook: install extension v0.7 (marketplace install engine)

**Status:** built and unit-tested 2026-11-13, **not installed**. Installing needs the owner's go-ahead in the
conversation (CLAUDE.md rule 2): it restarts the panel API (game servers keep running) and adds three new tables of
the extension's own (`h0_market_jobs`, `h0_market_installs`, `h0_market_events`). v0.7 includes everything in v0.6
(catalog), v0.5, v0.4, v0.3 and v0.2. Plan: [MARKETPLACE_PLAN.md §4, §5, §7, §8.4, §9, §13 #2 #7 #8 #17](../../MARKETPLACE_PLAN.md).
Zip: `extension/dist/com_ofekassiag_h0rizon-v0.7.c7s.zip`.

Every v0.5/v0.6 route and response field is unchanged, except `GET market/categories`: `install` is now
`supported` for every category but `preset`. The SPA feature-detects the engine with `…/h0rizon/market/targets`
(404 = older extension, it keeps the v0.5 browser installer).

## What v0.7 adds

### Server routes: `/api/client/servers/{server}/h0rizon/market/…`
Session + server access and the core 409 (installing, transferring, restoring, suspended) come from the parent
router; each route also refuses an unavailable server itself (409, even for admins on a suspended server). Errors
are `{"errors":[…]}`. Routes that reach providers share the v0.5/v0.6 limit (60 requests/min per user).

| Method | Path | Body / query | Answer | Core permissions |
|---|---|---|---|---|
| GET | `targets` | | `{"targets":[{instance,name,root,software,version,active}]}` | files.read-content |
| POST | `plan` | `{target, items:[{category,provider,project_id,version_id?}], options:{include_optional, replace_world, world_name}}` | `{"plan":Plan}` | files.read + files.read-content |
| POST | `plan/remove` | `{target, paths:[…]}` | `{"plan":Plan}` | same |
| POST | `plan/update` | `{target, items:[{path}]}` (empty = all with updates) | `{"plan":Plan}` | same |
| POST | `jobs` | header `Idempotency-Key`; `{plan_sha256, confirm:{typed?, accept_destructive}, on_restart?}` | `{"job":Job}` 201 (200 for a repeated key) | every permission the plan's ops need |
| GET | `jobs?limit=20` | | `{"jobs":[Job]}` | files.read |
| GET | `jobs/{id}` | | `{"job":Job}` | files.read |
| POST | `jobs/{id}/cancel` | | `{"job":Job}` | the job's op permissions |
| POST | `jobs/{id}/rollback` | | `{"job":Job}` (a new `kind:"rollback"` job, 201) | the job's op permissions |
| GET | `installed?target=` | | `{channel, items:[…], unknown:[{path,size}], modpack}` | files.read + files.read-content |
| POST | `installed/reconcile?target=` | | same as `installed` | files.read-content (+ files.create to rewrite the manifest) |
| POST | `updates/check?target=` | | `{"updates":[{path,project_id,from,to_version_id,to_version_number}]}` | files.read + files.read-content |
| PUT | `settings?target=` | `{channel?:"release"\|"beta", pins?:{path:bool}}` | `{}` | files.read-content + files.create |
| GET | `diagnose?target=` | | `{findings:[{kind,text,path,project_id}], rollback_job}` | files.read-content |

`Plan` = `{sha256, kind, server, user, created_at, target{instance,root,name,profile{game,software,version,java,
level_name}}, summary{download_bytes,adds,replaces,removes,needs_restart}, restore_point{kind:"snapshot"|"backup"|
"both"|"none", paths, reason}, ops:[{op,…}], items:[{category,provider,project_id,version_id,version_number,title,
required_by}], warnings:[{code,text}], conflicts:[{text,items}], blocked:null|{reason}, optional:[{project_id,
required_by}], incompatible:[{project_id,reasons,fixes}]}`. Plans are cached 10 minutes server-side by sha (`POST jobs`
answers **410** for an unknown, expired or changed plan, **409** for a blocked plan, a destructive plan without
`accept_destructive`, a world replace without `typed` = the target name, a destructive plan while the server runs
without `on_restart`, or another active job on the target).

`Job` = `{id, kind, state, step, total, progress{bytes_done,current}, items, error{message,…}|null,
restore_point{backup_uuid,snapshot_dir}, instance, on_restart, rollback_of, created_at, updated_at, can_cancel,
can_rollback}`; states `queued | waiting_restart | running | cancelling | rolling_back | succeeded | failed |
rolled_back | cancelled`.

### Client routes: `/api/client/h0rizon/market/…`
| Method | Path | Answer |
|---|---|---|
| GET | `library?category&server&has_update` | `{"items":[{…installed item, server, server_name, instance}]}` (only servers the user can still access, core `Server::by_user_uuids`) |
| GET | `library/history?before=<id>&limit=50` | `{"events":[{id, at, server_uuid, instance_slug, job_id, action, subject, outcome}]}` (same access filter) |

### Engine (`src/market/engine/`)
- Ops (whitelist): `backup`, `mkdir`, `pull`, `snapshot`, `remove`, `stash`, `properties_set`, `extract`,
  `move_many`, `record`, `cleanup`. No exec op.
- Strategies: plugin/mod `jar_into_dir`, datapack into `<level-name>/datapacks/`, resource pack = `server.properties`
  `resource-pack` + `resource-pack-sha1`, world = pull to `.h0/staging/<job>/`, inspect, unpack, move the folder
  holding `level.dat` to a new folder (replace `world/` only with `replace_world` + typed name + a core backup),
  Modrinth `.mrpack` modpacks (Fabric/Quilt, same Minecraft version), remove, update.
- Restore points: snapshot copies into `<root>/.h0/restore/<job>/` (kept 14 days, then deleted by the task); a core
  backup (instance-only on multi-instance servers) for world replaces and snapshots over 2 GiB; refused when the
  server has no backup slot or configuration.
- Background task `h0_market_engine` (every 2 s, primary instance): claims queued jobs (`FOR UPDATE SKIP LOCKED`),
  ≤ 4 at once, one per target; resumes jobs whose heartbeat is older than 90 s (panel restart); releases
  `waiting_restart` jobs when Wings reports the server offline (checked ≤ every 30 s; it never stops a server);
  hourly cleanup (restore folders > 14 days, events > 365 days, rows of deleted servers).
- Every job state change, rollback, settings change and reconcile is a `h0_market_events` row; job state changes,
  creation, cancel, rollback and settings also go to the core server activity log (`h0rizon:market.*`).

### Migration `20261116000000_h0_market_engine`
Tables as in the plan §4 plus documented extra columns: jobs `progress, on_restart, cancel_requested, rollback_of,
scope, ip, heartbeat, last_state_check, restore_cleaned`; installs `pinned, title, icon_url, latest_version_number`.
State `waiting_restart` is in the one-job-per-target index. No core table touched, no foreign keys.

## Facts used
[Verified: calagopus-panel + wings release-1.2.9 source]
- Wings `files/pull` with `foreground: true` waits for the download; it creates the target folder.
- `files/decompress {root, file, foreground}` extracts `root/file` into `root`; Wings refuses `..`/absolute entries.
- `files/rename` skips existing targets silently (renamed count) and creates parents with `create_directories`;
  `files/copy-many {root, files:[{from,to}], overwrite, foreground}`; `files/stat {root, files}` returns entries named
  by the requested path; `files/fingerprints` keys are the requested paths; `files/trash` only when
  `server.effective_trash(settings).retention` is set (as the core delete route).
- Backups: `ServerBackup::create` (CreatableModel) inserts and starts the Wings backup (`create_raw` only inserts,
  so it is not used); the backup limit check + `evict_for_create(…, EvictionMode::Expendable)` and the
  `servers::{uuid}::backups` cache lock are copied from the client backups POST route; completion = `completed`
  set, `successful`.
- Permissions are re-derived per op: `User::by_uuid_optional_cached` (refused when suspended) →
  `PermissionManager::new(user, scope)` (API-key scope stored with the job) → `Server::by_user_identifier` →
  `for_server` → `has_server_permission`.
- Core permissions per op mirror the core file routes: pull/mkdir/copy/write `files.create`, rename
  `files.update` (+`files.create`), delete/trash `files.delete`, decompress `files.archive`, fingerprint/contents
  `files.read-content`, backups `backups.create`.

[Verified live 2026-11-13, generic User-Agent]
- Modrinth `POST /v2/version_files {hashes, algorithm}` and `POST /v2/version_files/update {hashes, algorithm,
  loaders, game_versions, version_types}` → map hash → full version (with `project_id`); `version_types` is honored.
- `GET /v2/projects?ids=[…]` gives titles + icons.
- mrpack format and the download hosts Modrinth accepts (`cdn.modrinth.com`, `github.com`,
  `raw.githubusercontent.com`, `gitlab.com`): support.modrinth.com "Modrinth Modpack format (.mrpack)" + a real pack.
- Modrinth CDN answers explicit `Range` requests (206) but not suffix ranges (501); the engine downloads archives
  whole into a temp file (≤ 1 GiB, size + hash checked while streaming) instead.

[Unverified]
- CurseForge world/modpack files (no API key on this host); CurseForge modpacks are `.zip`, not mrpack, so the
  engine refuses them ("modrinth.index.json is missing").
- The migration on Postgres, the routes on the live panel, the compile in the heavy image, a real Wings run of
  every op (only the in-memory fake is tested), rustfmt/clippy.
- Classic (non-instance) servers: software is guessed from the egg name, the Minecraft version is unknown.

## Checked before packaging (2026-11-13)
- `SQLX_OFFLINE=true cargo check -j 2 -p com_ofekassiag_h0rizon`: 0 warnings.
- `cargo test`: 75 passed, 1 ignored (37 from v0.5/v0.6 + 38 new: path guard, archive inspector (slip, symlink,
  bomb, entry count, duplicates), mrpack index/env/hosts/overrides, compat matrix, resolver (chain, optional,
  installed, conflict, cycle, depth/nodes/deadline bounds), plan per strategy, malicious/vulnerable flags, sha
  stability + change detection, runner against an in-memory fake (happy path + "never writes outside the target
  root", failure at every op restores the exact prior state, hash mismatch deletes, resume after restart, partial
  pull redone / foreign file never overwritten, cancel, permission loss, running server, changed plan, remove
  without restore point refused, rollback of a finished job), manifest, updates (pins, modpack files), crash
  detective, target detection).
- No new crates: `zip =9.2.2` (features as `shared`) and `sha1 =0.11.0` are pinned to the versions already in the
  1.2.9 `Cargo.lock`; `sha2`, `hex`, `tempfile`, `futures-util` are workspace dependencies.

## Steps (owner approval first)
1. **Backup**: `sudo /usr/local/sbin/h0-backup.sh`
2. **Install**:
   ```bash
   sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon-v0.7.c7s.zip \
           /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
   cd /opt/calagopus-panel && sudo docker compose restart web
   ```
   Expect `applying extension migration name=20261116000000_h0_market_engine` (and v0.6's if v0.6 wasn't installed),
   then `com.ofekassiag.h0rizon initialized`, and no `h0_market_engine` errors in the log.
3. **Verify signed out** (every route must answer 401 = it exists and needs a session):
   ```bash
   B=http://127.0.0.1:8000/api; S=00000000-0000-0000-0000-000000000000
   for p in client/servers/$S/h0rizon/market/targets client/servers/$S/h0rizon/market/jobs \
            client/servers/$S/h0rizon/market/installed client/servers/$S/h0rizon/market/diagnose \
            client/h0rizon/market/library client/h0rizon/market/library/history; do
     echo "$(curl -s -o /dev/null -w '%{http_code}' $B/$p) $p"; done                                   # all 401
   for p in plan plan/remove plan/update jobs installed/reconcile updates/check; do
     echo "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' \
       $B/client/servers/$S/h0rizon/market/$p) $p"; done                                               # all 401
   ```
4. **Real install + rollback on a throwaway instance** (signed in, browser devtools or the SPA):
   1. Create an instance `engine-test` (Paper, current version) on a test server and leave it stopped.
   2. `GET …/market/targets` lists it. `POST …/market/plan` with
      `{"target":"engine-test","items":[{"category":"plugin","provider":"modrinth","project_id":"Vebnzrzj"}]}`
      (LuckPerms): `summary.adds = 1`, `restore_point.kind = "none"`, `blocked = null`.
   3. `POST …/market/jobs` with `Idempotency-Key: test-0001` and `{"plan_sha256":"<sha>","confirm":
      {"accept_destructive":false}}` → 201; poll `GET …/market/jobs/{id}` until `succeeded`.
   4. Files: `instances/engine-test/plugins/LuckPerms-Bukkit-*.jar` and `instances/engine-test/.h0/content.json`
      exist; `GET …/market/installed?target=engine-test` lists it; the core activity log shows
      `h0rizon:market.job`.
   5. `POST …/market/jobs/{id}/rollback` → a rollback job; when it `succeeded` the jar is gone, the manifest is back
      to its previous content (or gone), and the first job shows `rolled_back`.
   6. `POST …/market/plan/remove` on another installed jar → `restore_point.kind = "snapshot"`; run it with
      `accept_destructive: true` and check the copy in `instances/engine-test/.h0/restore/<job>/`.
   7. Delete the test instance afterwards.

## Rollback
Copy `dist/com_ofekassiag_h0rizon-v0.6.c7s.zip` over the installed zip and `docker compose restart web`. The v0.7
routes answer 404 and the SPA falls back to the v0.5/v0.6 views; files the engine installed stay on disk (they are
normal plugins/mods), and `.h0/content.json` / `.h0/restore/` stay too (harmless; delete by hand if wanted). The three
new tables stay, unused; to drop them, remove the extension's migrations in the classic admin (`down.sql` drops all
three) or restore the step-1 dump. Jobs that were running at the downgrade simply never finish; their journal and
restore folder name stay in `h0_market_jobs` for manual recovery.
