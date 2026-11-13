# Runbook: install extension v0.5 (marketplace: Modrinth, Hangar, CurseForge)

**Status:** built and tested 2026-11-13, **not installed**. Installing needs the owner's go-ahead in the conversation
(CLAUDE.md rule 2): it restarts the panel API (as for v0.3/v0.4; game servers keep running) and adds one nullable
column to the extension's own `h0_settings` table. v0.5 includes everything in v0.4 (setup gate), v0.3 (player history)
and v0.2 (self-serve). Plan: [plan.md §29](../../plan.md#29-marketplace-architecture-p-phase-8).

The SPA part can be deployed before or after: without v0.5 the providers route answers 404 and the Add-ons page keeps
calling Modrinth straight from the browser, exactly as today.

## What v0.5 adds
| Piece | What |
|---|---|
| `GET /api/client/h0rizon/market/providers` | any signed-in user. `{"providers":[{"id":"modrinth","name":"Modrinth","enabled":true,"kinds":["plugin","mod"]},{"id":"hangar",…,"kinds":["plugin"]},{"id":"curseforge",…,"enabled":<key stored>}]}` |
| `GET /api/client/h0rizon/market/{provider}/search?q&kind&loaders&game_version&offset` | `kind` plugin/mod, `loaders` comma list from an allowlist, `q` ≤100 chars, `offset` ≤9000. Returns `{"hits":[{project_id,slug,title,description,author,downloads,icon_url,categories,versions,page_url}],"total_hits","offset"}` (20 per page) |
| `GET /api/client/h0rizon/market/{provider}/projects/{project}/versions?kind&loaders&game_version` | up to 50 versions `{"versions":[{id,name,version_number,version_type,game_versions,loaders,date_published,files:[{url,filename,size,primary,hashes:{sha512?,sha256?,sha1?}}],dependencies:[{project_id,version_id,dependency_type,name}],unavailable}]}`. `files` holds only installable files (see below); otherwise `unavailable` says why |
| `GET`/`PUT /api/admin/h0rizon/market/curseforge` | admin `settings.read` / `settings.update`. GET `{"configured":bool}`; PUT `{"api_key":"…"}` or `{"api_key":null}`. The key is stored encrypted with the panel key and never returned or logged |

Safety rules in the extension (`src/market.rs`):
- Only fixed provider API hosts are fetched (URLs are built server-side, never taken from the client); 8 s timeout,
  4 MiB response cap, our own User-Agent.
- A file is offered only if its URL is https on that provider's CDN (Modrinth `cdn.modrinth.com`, Hangar
  `hangarcdn.papermc.io`, CurseForge `edge.forgecdn.net`/`mediafilez.forgecdn.net`), with no port or user info, a safe
  single-segment file name, a size from 1 byte to 512 MiB, and a sha512, sha256 or sha1. Hangar versions hosted
  elsewhere (`externalUrl`) and CurseForge files without `downloadUrl` (author forbids outside downloads) are refused;
  CurseForge projects with `allowModDistribution: false` are left out of search.
- Rate limits: 60 market requests per user per minute; panel-wide on cache misses: Modrinth 250/min, Hangar and
  CurseForge 100/min. Results are cached 5 minutes.

Installing is unchanged and still runs in the browser with the user's own permissions: core `files/pull` (Wings
downloads), wait for the size, then core `files/fingerprint` with the strongest hash given (sha512 → sha256 → sha1)
and delete on mismatch.

## Checked before packaging (2026-11-13)
- `cargo check --tests` 0 warnings; `cargo test` 22 passed (7 new: input validation, download allowlist, URL
  builders, Modrinth/Hangar/CurseForge parsing, file vetting).
- Parsers run on **real** Modrinth and Hangar responses (search, top projects, versions) saved on this host:
  `H0_MARKET_FIXTURES=<dir> cargo test -- --ignored live_fixtures`. Hangar's `platform`/`platformVersion` filters and
  sha256 + `downloadUrl` fields [Verified 2026-11-13, live API].
- Migration on a throwaway Postgres 18 after the v0.3 migration: column added, set/clear, `down.sql` removes it,
  re-apply works.
- [Unverified] CurseForge end to end (needs an API key; built from the documented v1 API: `/v1/mods/search`,
  `/v1/mods/{id}/files`, `x-api-key`, class ids 5/6, `modLoaderType` 1/4/5/6); the compile in the heavy image; the
  routes on the live panel; rustfmt/clippy (not installed here).

## Steps (owner approval first)
1. **Backup**: `sudo /usr/local/sbin/h0-backup.sh`
2. **Install**:
   ```bash
   sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon-v0.5.c7s.zip \
           /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
   cd /opt/calagopus-panel && sudo docker compose restart web
   ```
   Expect `applying extension migration name=20261114000000_h0_market`, then `com.ofekassiag.h0rizon initialized`.
3. **Verify**:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/client/h0rizon/market/providers   # 401 (exists)
   ```
   Then deploy the SPA (`deploy/deploy-frontend.sh`) and open a server's **Add-ons**: a **Source** switch shows
   Modrinth and Hangar; Hangar search with platform Paper lists plugins; installing one checks SHA-256.
4. **CurseForge (optional)**: Account menu → Self-serve servers → **Marketplace: CurseForge** → Add key (from
   console.curseforge.com). CurseForge then appears as a source.

## Rollback
Copy `dist/com_ofekassiag_h0rizon-v0.4.c7s.zip` over the installed zip and `docker compose restart web`. The Add-ons
page falls back to browser Modrinth (providers route 404). The extra column stays, unused; to drop it, remove the
extension's migrations in the classic admin (`down.sql`) or restore the step-1 dump.
