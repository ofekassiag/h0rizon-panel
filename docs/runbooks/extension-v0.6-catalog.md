# Runbook: install extension v0.6 (marketplace catalog)

**Status:** built and tested 2026-11-13, **not installed**. Installing needs the owner's go-ahead in the conversation
(CLAUDE.md rule 2): it restarts the panel API (game servers keep running) and adds two new tables of the extension's
own (`h0_market_featured`, `h0_market_flags`). v0.6 includes everything in v0.5 (marketplace search), v0.4, v0.3 and
v0.2. Plan: [MARKETPLACE_PLAN.md §3-§5, §13 #17](../../MARKETPLACE_PLAN.md).

Every v0.5 route and response field is unchanged (fields were only added), so the live SPA keeps working. The SPA's
catalog pages feature-detect `market/categories` (404 = v0.5, they fall back to the v0.5 Add-ons view).

## What v0.6 adds
All client routes: any signed-in user, under `/api/client/h0rizon/market/`, the same 60 requests/min per user as
v0.5, provider calls cached 5 minutes per URL and capped panel-wide per provider. Errors are `{"errors":[…]}`.

| Piece | What |
|---|---|
| `GET categories` | `{"categories":[{id,label,description,providers:[…],install:"supported"\|"planned"}]}`. Registry in code (`src/market/categories.rs`): `plugin` (modrinth, hangar, curseforge; supported), `mod` (modrinth, curseforge; supported), `datapack` (modrinth; planned), `resourcepack` (modrinth, curseforge; planned), `world` (curseforge; planned), `modpack` (modrinth, curseforge; planned), `preset` (`local`; planned, no route until v0.8). `providers` lists only usable providers: `curseforge` only when an API key is stored |
| `GET {provider}/search` (extended) | adds `category` (wins over `kind`; one of the two is required), `sort` = `relevance\|downloads\|follows\|newest\|updated`, `server_side=true\|false` (Modrinth facet; default true for `mod`/`modpack`). Each hit gains `provider, category, follows, date_modified, date_created, server_side, gallery_thumb, license` |
| `GET {provider}/projects/{project}?category` (new) | `ListingDetail`: `{provider, project_id, slug, title, description, body, body_format:"markdown"\|"html"\|"text", body_truncated, icon_url, gallery:[{url,title,description,featured}], authors:[{id,name,url,avatar_url,role}], license:{id,name,url}\|null, links:{page,source,issues,wiki,discord}, categories, game_versions, loaders, downloads, followers, client_side, server_side, published, updated, category}`. Body raw (≤200 KB; the SPA sanitizes, D-M4); gallery ≤30; every image/link URL https-only or dropped |
| `GET {provider}/projects/{project}/versions` (extended) | accepts `category` like search; each version gains `changelog` (≤20 KB; Modrinth, Hangar; null for CurseForge) and `downloads`. For data packs, resource packs and worlds only `.zip` files are offered, for Modrinth modpacks only `.mrpack` (CurseForge modpacks `.zip`); plugins/mods keep the v0.5 rules |
| `GET {provider}/authors/{author}` (new) | `{"author":{id,name,avatar_url,bio,url,joined},"projects":[Hit]}` (Modrinth ≤50, Hangar ≤25). CurseForge → 404 |
| `GET home?category` (new) | `{"sections":[{id,title,items:[Hit]}]}`: `featured` (admin rows, only when there are any), then `trending` (follows), `popular` (downloads), `new` (newest), `updated`; 8 items each, from Modrinth (worlds: CurseForge when a key is set, else empty rows). Cached 10 minutes; dropped when featured rows change |
| `POST flags/check` (new) | body `{"items":[{provider,project_id,version_id}]}` (≤200) → `{"flags":[{provider,project_id,version_id,level,note}]}`; a whole-project flag (`version_id` null) matches every version |
| `GET`/`PUT /api/admin/h0rizon/market/featured` | admin `settings.read` / `settings.update`. GET `{"items":[{id,section,provider,project_id,position,note}]}`; PUT `{"items":[{section,provider,project_id,position,note}]}` replaces all (≤100; `section` = `featured` for every home page or a category id for that category's home) |
| `GET`/`PUT /api/admin/h0rizon/market/flags` | same permissions. GET `{"items":[{id,provider,project_id,version_id,level,note}]}`; PUT `{"items":[{provider,project_id,version_id,level,note}]}` replaces all (≤500; `level` malicious \| vulnerable \| deprecated; note required, ≤500 chars) |
| Migration `20261115000000_h0_market_featured` | `h0_market_featured` (unique section+provider+project), `h0_market_flags` (level check, unique index on provider+project+coalesce(version,'')). No core table touched, no foreign keys |

Provider facts used [Verified 2026-11-13 against the live public APIs, generic User-Agent]:
- Modrinth: `/v2/search` `index=relevance|downloads|follows|newest|updated`, facets `project_type:datapack|resourcepack|modpack`
  and `server_side:required|optional`; hits carry `follows, date_created, date_modified, license, server_side,
  featured_gallery, gallery`. Data-pack hits often say `project_type: "mod"` (so the requested category is reported).
  `/v2/project/{id}` (body, gallery, license, links, followers), `/v2/project/{id}/members`, `/v2/user/{id}`,
  `/v2/user/{id}/projects` (full project objects); versions carry `changelog` and `downloads`; data-pack versions use
  loader `datapack`, resource packs `minecraft`, modpack files are `.mrpack`.
- Hangar: `sort=-downloads|-stars|-newest|-updated` (unknown values answer 400), `/api/v1/projects/{slug}`
  (`mainPageContent` is empty), `/api/v1/pages/main/{slug}` (`text/plain`; JSON Accept answers 406),
  `/api/v1/projects/{slug}/members`, `/api/v1/users/{name}`, `/api/v1/projects?owner={name}`; versions carry
  `description` and `stats.totalDownloads`. No gallery.
- [Unverified: needs an API key] CurseForge `/v1/mods/{id}`, `/v1/mods/{id}/description`, class ids 12 (resource
  packs), 17 (worlds), 4471 (modpacks), 6945 (data packs, so not listed in the registry), `sortField` 2/3/6/11,
  file `downloadCount`. CurseForge has no follower count or license field (both null).

## Checked before packaging (2026-11-13)
- `cargo check` 0 warnings; `cargo test` 37 passed (22 from v0.5 unchanged + 15 new: category registry and sorts,
  file-type rules, search fields and URL builders, versions changelog/downloads, Modrinth/Hangar/CurseForge detail,
  authors, body cap, https URL filter, featured and flag validation, home row selection, category choice). Fixtures
  are trimmed live replies, except CurseForge (docs shape).
- `H0_MARKET_FIXTURES=<dir> cargo test -- --ignored live_fixtures` passes on fresh full live replies, including the
  new detail/members/user parsers.
- [Unverified] the migration on Postgres (no throwaway Postgres on this host this time; plain DDL, PG 13+ for
  `gen_random_uuid()`), the routes on the live panel, the compile in the heavy image, rustfmt/clippy (not installed).

## Steps (owner approval first)
1. **Backup**: `sudo /usr/local/sbin/h0-backup.sh`
2. **Install**:
   ```bash
   sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon-v0.6.c7s.zip \
           /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
   cd /opt/calagopus-panel && sudo docker compose restart web
   ```
   Expect `applying extension migration name=20261115000000_h0_market_featured`, then
   `com.ofekassiag.h0rizon initialized`.
3. **Verify** (signed out, so every route must answer 401 = it exists and needs a session):
   ```bash
   B=http://127.0.0.1:8000/api
   for p in client/h0rizon/market/categories client/h0rizon/market/home \
            client/h0rizon/market/modrinth/projects/luckperms client/h0rizon/market/modrinth/authors/lucko \
            client/h0rizon/market/providers admin/h0rizon/market/featured admin/h0rizon/market/flags; do
     echo "$(curl -s -o /dev/null -w '%{http_code}' $B/$p) $p"; done                                   # all 401
   curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'content-type: application/json' \
        -d '{"items":[]}' $B/client/h0rizon/market/flags/check                                          # 401
   ```
   Signed in (browser devtools or the SPA): `market/categories` lists 7 categories; `market/home?category=plugin`
   has 4 rows of 8; `market/modrinth/projects/luckperms` has a body and an author; the v0.5 Add-ons page still
   searches and installs as before.
4. **Featured / flags (optional)**: PUT a row as an admin, e.g.
   `{"items":[{"section":"featured","provider":"modrinth","project_id":"Vebnzrzj","position":0,"note":null}]}`, and
   reload the home: a `featured` section appears first.

## Rollback
Copy `dist/com_ofekassiag_h0rizon-v0.5.c7s.zip` over the installed zip and `docker compose restart web`. The v0.6
routes answer 404 and the SPA falls back to the v0.5 views. The two new tables stay, unused; to drop them, remove the
extension's migrations in the classic admin (`down.sql` drops both) or restore the step-1 dump.
