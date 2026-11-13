# Runbook: install extension v0.9 (server presets + community)

**Status:** built and unit-tested 2026-11-13, **not installed**. Installing needs the owner's go-ahead in the
conversation (CLAUDE.md rule 2): it restarts the panel API (game servers keep running) and adds nine new tables of
the extension's own. v0.9 includes v0.8 (presets) and everything before it (v0.7 engine, v0.6 catalog, v0.5 … v0.2).
Contract: [docs/marketplace-api-presets-community.md](../marketplace-api-presets-community.md). Plan:
[MARKETPLACE_PLAN.md §4, §8, §13, Phases 5–7](../../MARKETPLACE_PLAN.md).

Zips:
- `extension/dist/com_ofekassiag_h0rizon-v0.9.c7s.zip` (presets + community, both migrations)
- `extension/dist/com_ofekassiag_h0rizon-v0.8.c7s.zip` (presets only, migration `20261117000000` only). Use it if you
  want to stage presets first; its SQL does not reference the community tables.

Every v0.7 route and response shape is unchanged, with two differences:
- `GET market/categories` now reports `install: supported` for `preset` too.
- `POST S/jobs` runs preset plans as well: kinds `preset_create` and `preset_apply`. A preset plan that is
  destructive needs `confirm.typed` = the target name, in addition to `accept_destructive`.

The SPA feature-detects with `GET C/presets` and `GET C/collections` (404 means an older extension).

Prefixes: `C` = `/api/client/h0rizon/market`, `S` = `/api/client/servers/{server}/h0rizon/market`,
`A` = `/api/admin/h0rizon/market`. Errors are `{"errors":[…]}`.

## What v0.8 adds (presets)

### Routes
| Method | Path | Body / query | Answer | Gate |
|---|---|---|---|---|
| GET | `C/presets` | `q, tag, kind, software, version, sort=popular\|new\|updated\|rating, offset, limit≤50` | `{presets: PresetCard[], total}` | signed in; public + published, publisher not suspended |
| GET | `C/presets/mine` | | `{presets: PresetCard & {status, visibility}}` | signed in |
| GET | `C/presets/config-suggestions` | `path` | `{suggestions}` | signed in |
| GET | `C/presets/{slug\|id}` | | `{preset: PresetDetail}` | public; unlisted by link; private: owner or moderator |
| GET | `C/presets/{slug}/versions/{version}` | | `{version: {id, version, changelog, created_at, status, manifest, verified_build}}` | same |
| POST | `C/presets` | `Idempotency-Key`; `{name, summary, body, tags, kind, visibility, version, changelog, manifest, cover_url?, gallery?}` | `{preset}` 201 | any signed-in user (D-M3), ≤10 presets each, 30 writes/min |
| PUT | `C/presets/{slug}` | partial `{name, summary, body, tags, visibility, cover_url, gallery}` | `{preset}` | owner |
| DELETE | `C/presets/{slug}` | | `{}` (soft delete) | owner or moderator |
| POST | `C/presets/{slug}/versions` | `Idempotency-Key`; `{version, changelog, manifest}` | `{preset}` 201 | owner |
| POST | `C/presets/{slug}/submit` | | `{preset}` (draft → pending) | owner, 1/min, ≤5 pending |
| POST | `C/presets/{slug}/remix` | `Idempotency-Key` | `{preset}` 201 (private draft, `based_on` set) | anyone who can view it |
| POST | `S/presets/capture` | `{target?, name, include_files≤20, include_properties}` | `{manifest, secrets, unmatched, skipped}` | files.read + files.read-content |
| GET | `S/presets/applied` | `target?` | `{applied: {preset, version, applied_at, files:[{path, state}], components} \| null}` | files.read-content |
| POST | `S/presets/plan` | `{preset, version?, mode:create\|replace\|update, target?, new_instance?:{name, slug, version?}, optional[], replace_world, test_boot}` | `{plan: Plan, diff: PresetDiff}` | files.read + files.read-content |
| GET | `A/queue` | | `{presets:[{preset, version, version_id, changelog, manifest, submitted_at}], reports:[…]}` | settings.read |
| POST | `A/presets/{id}/{approve\|reject\|remove\|verify-build}` | `{reason?}` (reject/remove need one) | `{}` | settings.update |

The plan is run with the v0.7 `POST S/jobs {plan_sha256, confirm, on_restart?}`, so it gets the same journal,
rollback, cancel, restore points, idempotency and per-op permission re-check. There is no separate runner.

### Modes
- **create** builds a new instance. The ops are:
  - write `instances/<slug>/.h0/instance.json`
  - write the core install queue marker `/.h0/install`
  - call core `Server::install_with_options` with `truncate_directory: false` and `start_on_completion: false`
  - wait for the install, then pull content and write files, all under `instances/<slug>/`
  - write `.h0/preset.json`

  Other instances are never touched; the queue marker is the only write outside the new instance. It needs
  files.create and settings.install.
- **replace** swaps the plugins/mods and listed files on an existing instance of the same software and version.
  - Unlisted files and the world are kept, unless `replace_world` is set and the name is typed.
  - It always takes a restore point and needs the typed target name.
  - A different software or version is refused with fix `new-instance`.
- **update** moves to a newer preset version with a 3-way merge against `.h0/preset.json`.
  - Files you edited are kept; send `optional: ["file:<path>"]` to take the preset's version instead.
  - Components you removed stay removed.

### Engine changes (all inside the v0.7 runner)
- New ops: `instance_create`, `write_text` (`expect` sha, `fresh`), `preset_record`.
- `.h0/preset.json` is added to the path guard.
- Rollback of a create drops the new instance folder.
- `write_text` keeps a restore copy.
- A daily update check runs over indexed targets: first run about 1 h after start, then every 24 h, at most 500
  targets, with a 3 s pause between them.
- Hourly cleanup also prunes old preset application rows.
- `diagnose` records `preset_crash` events, which feed the health score.

### Migration `20261117000000_h0_market_presets`
Adds `h0_market_presets`, `h0_market_preset_versions` and `h0_market_preset_applications`. No core table is touched
and there are no foreign keys to core.

## What v0.9 adds (community)

### Routes
| Method | Path | Body / query | Answer | Gate / limit |
|---|---|---|---|---|
| GET | `C/{provider}/projects/{project}/reviews` | `offset` (20 per page); provider `local` = preset slug | `{summary:{avg, count, dist:[n1..n5]}, reviews:[{id, user_name, rating, body, verified_install, created_at, mine}]}` | signed in; a `local` preset must be viewable |
| PUT | `C/{provider}/projects/{project}/reviews/mine` | `{rating 1–5, body ≤2000}` | `{review}` | not your own preset; 10/hour |
| DELETE | `C/{provider}/projects/{project}/reviews/mine` | | `{}` | 10/hour (same bucket) |
| POST | `C/reports` | `{target_kind: listing\|review\|preset\|publisher, target_ref ≤200, reason: malware\|broken\|spam\|inappropriate\|copyright\|other, body ≤2000}` | `{}` | 1/min |
| GET | `C/publishers/{uuid}` | | `{publisher:{uuid, name, bio, verified, joined}, presets: PresetCard[]}` | 404 when suspended (except for moderators and yourself) |
| PUT | `C/publishers/me` | `{display_name 2–40, bio ≤1000}` | `{publisher}` | 10/hour |
| GET | `C/collections` | `mine=true` (default) or `public=true` | `{collections:[{id, name, description, public, items_count, followers, owner_name, mine, following}]}` | signed in |
| POST | `C/collections` | `Idempotency-Key`; `{name ≤64, description ≤500, public, items ≤100:[{provider, project_id, category, note?, title?, icon_url?}]}` | `{collection}` 201 | ≤50 per user; 30 writes/min |
| GET | `C/collections/{id}` | | `{collection:{…, items:[{provider, project_id, category, title, icon_url, note}]}}` | public, owner or moderator |
| PUT | `C/collections/{id}` | same body as POST | `{collection}` | owner |
| DELETE | `C/collections/{id}` | | `{}` | owner |
| POST / DELETE | `C/collections/{id}/follow` | | `{}` | visible collection |
| POST | `A/reviews/{id}/hide` | `{reason}` | `{}` | settings.update |
| POST | `A/publishers/{uuid}/{verify\|unverify\|suspend\|unsuspend}` | `{reason?}` (suspend needs one) | `{}` | settings.update; you can't suspend yourself |
| POST | `A/reports/{id}/resolve` | `{resolution 1–500}` | `{}` | settings.update |

Open reports are listed in `A/queue` → `reports:[{id, target_kind, target_ref, reason, body, reporter_name,
created_at}]`.

Every moderation action writes an `h0_market_events` row and a core admin activity-log entry,
`h0rizon:market.moderate`.

Review and report writes also write an event row.

Text rules:
- All text is plain text, and the SPA renders it as text.
- Control characters are refused, except line breaks in bodies.
- `\r\n` is normalised to `\n`.

Review rules:
- `verified_install` means the reviewer has the listing installed in `h0_market_installs`, or applied the preset.
- A review a moderator hid stays hidden. Editing it is refused with 403.

Suspension rules:
- A suspended publisher's presets drop out of lists.
- Their presets 404 for other users.
- They can't submit presets for review. They can still keep private drafts, write reviews and make collections.

### Migration `20261118000000_h0_market_community`
Adds `h0_market_publishers`, `h0_market_reviews`, `h0_market_reports`, `h0_market_collections`,
`h0_market_collection_items` and `h0_market_collection_follows`. No core table is touched.

## Facts used
[Verified: calagopus-panel release-1.2.9 source]
- `Server::install_with_options(&state, ServerInstallOptions { truncate_directory, start_on_completion, .. })` and
  `ServerStatus::{Installing, InstallFailed}`. The engine polls the server row until the status clears.
- `shared::models::BY_UUID_CACHE_TTL` is 10 s. The per-op permission re-check reads the cached server, so the
  engine waits TTL + 1 s after an install before it continues.
- `ApiResponse::errors`, `PermissionManager::has_admin_permission`, `state.cache.ratelimit`, and
  `GetAdminActivityLogger::log`.
- The `users` table columns `username` and `created`.
- `serde-saphyr` with `shared::utils::yaml_deserialize_options()` refuses YAML aliases.
- `regex` and `serde-saphyr` are already in the 1.2.9 `Cargo.lock`. The only lock change is our own package entry.

[Unverified]
- Both migrations on the live Postgres.
- Every route on the live panel. A unit test does build the merged client and admin path tables in axum without a
  conflict.
- `install_with_options` called from the background task on the real panel.
- A real Wings run of the new ops. Only the in-memory fake is tested.
- Resolver behaviour when a manifest pins a version outside the fetched version list.
- CurseForge worlds.
- rustfmt and clippy.

## Checked before packaging (2026-11-13)
- `SQLX_OFFLINE=true nice -n 19 cargo check -j 2 -p com_ofekassiag_h0rizon` (in
  `/home/ubuntu/h0rizon-dev/calagopus-panel`): 0 warnings.
- `cargo test`, same flags: 97 passed, 1 ignored. That is 75 from v0.7 plus 22 new, covering:
  - manifest validation and secret redaction
  - diff and 3-way merge
  - capture
  - health score and estimate
  - permission gates and moderation transitions
  - preset plans (create never writes outside the new instance; replace keeps unlisted files and the world;
    replace needs confirmation and a restore point; stale-diff refusal; other software refused; update keeps edited
    files) and the runner on the fake with the new ops
  - review, report and collection validation
  - the route table

## Steps (owner approval first)
1. **Backup**: `sudo /usr/local/sbin/h0-backup.sh`
2. **Install**:
   ```bash
   sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon-v0.9.c7s.zip \
           /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
   cd /opt/calagopus-panel && sudo docker compose restart web
   ```
   In the log, expect these lines:
   - `applying extension migration name=20261117000000_h0_market_presets`
   - `applying extension migration name=20261118000000_h0_market_community`
   - the v0.6 and v0.7 migrations as well, if those versions were never installed
   - `com.ofekassiag.h0rizon initialized`

   There should be no `h0_market_engine` errors.
3. **Verify signed out.** Every route must answer 401, which means it exists and needs a session:
   ```bash
   B=http://127.0.0.1:8000/api; S=00000000-0000-0000-0000-000000000000; U=$S
   for p in client/h0rizon/market/presets client/h0rizon/market/presets/mine client/h0rizon/market/collections \
            client/h0rizon/market/publishers/$U client/h0rizon/market/modrinth/projects/AANobbMI/reviews \
            client/servers/$S/h0rizon/market/presets/applied admin/h0rizon/market/queue; do
     echo "$(curl -s -o /dev/null -w '%{http_code}' $B/$p) $p"; done                                   # all 401
   for p in client/h0rizon/market/presets client/h0rizon/market/reports client/h0rizon/market/collections \
            client/servers/$S/h0rizon/market/presets/plan client/servers/$S/h0rizon/market/presets/capture \
            admin/h0rizon/market/reports/$U/resolve; do
     echo "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' $B/$p) $p"; done
   echo "$(curl -s -o /dev/null -w '%{http_code}' -X PUT -H 'content-type: application/json' -d '{}' \
     $B/client/h0rizon/market/publishers/me) publishers/me"                                            # 401
   ```
4. **Real preset test on a test server.** Sign in and use browser devtools or the SPA. Leave the server stopped.
   1. Make a source instance `preset-src` (Paper, current version). Install LuckPerms on it with the v0.7 engine.
   2. `POST S/presets/capture {"target":"preset-src","name":"Test preset","include_files":["plugins/LuckPerms/config.yml"]}`.
      The answer is a manifest with one component and one file. Check that `secrets` lists any redacted keys and
      that no secret value appears in the file content.
   3. `POST C/presets` with that manifest, `Idempotency-Key: preset-0001`, `visibility:"private"` and
      `version:"1.0.0"`. It answers 201.
   4. **Create**: `POST S/presets/plan {"preset":"test-preset","mode":"create","new_instance":{"name":"Preset test","slug":"preset-test"}}`.
      Check these points:
      - The plan ops start with `instance_create`.
      - The diff lists the plugin and the file.
      - Every path is under `instances/preset-test/`, except `/.h0/install`.

      Then run it with `POST S/jobs` and poll until `succeeded`.
   5. Check the result:
      - The other instances' folders are unchanged.
      - `instances/preset-test/` holds `server.jar`, the plugin, the config and `.h0/preset.json`.
      - `GET S/presets/applied?target=preset-test` shows every file as `clean`.
   6. **Replace**: edit `plugins/LuckPerms/config.yml` on `preset-test`. Then run
      `POST S/presets/plan {"preset":"test-preset","mode":"replace","target":"preset-test"}`. Check these points:
      - `restore_point.kind` is not `none`.
      - The diff `kept` line names the world.

      Run it with `confirm:{"typed":"preset-test","accept_destructive":true}`. A run without `typed` must be
      refused with 409.
   7. **Rollback**: `POST S/jobs/{id}/rollback` on the replace job. The edited config comes back. Then roll back the
      create job: the `preset-test` folder is gone, and the other instances are still unchanged.
   8. **Community**: on a public listing, check that `PUT …/reviews/mine` answers `{review}`. A second report within
      a minute must answer 429. As an admin, `A/queue` lists the report and `A/reports/{id}/resolve` clears it.
   9. Delete the test instances and the test preset afterwards.

## Rollback to v0.7
```bash
sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon-v0.7.c7s.zip \
        /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
cd /opt/calagopus-panel && sudo docker compose restart web
```
After the downgrade:
- The v0.8 and v0.9 routes answer 404, and the SPA hides presets and community.
- Instances created from presets are normal instances and keep working. Their `.h0/preset.json` stays (harmless).
- The nine new tables stay, unused. To drop them, remove the two migrations in the classic admin (the `down.sql`
  files drop every table they added) or restore the step-1 dump.
- A preset job running at the downgrade never finishes. Its journal stays in `h0_market_jobs`.
- If a create job was mid-install, the instance install finishes in core anyway. Delete the half-built instance by
  hand if you don't want it.

To go back to v0.8 only, copy the v0.8 zip instead. The community tables then stay unused.
