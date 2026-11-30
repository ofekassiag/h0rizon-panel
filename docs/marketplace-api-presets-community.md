# Marketplace API: presets (v0.8) and community (v0.9)

Contract shared by the extension (installed v0.9) and the web app. The design rationale is in the retired
`/home/ubuntu/h0rizon-v1/MARKETPLACE_PLAN.md` §5, §8, §13 (reference only). The web app feature-detects
every route (404 → "needs the marketplace update"). All JSON. Errors use core's shape, `{"errors":[…]}`. Writes take an
`Idempotency-Key` where they create something. Tags: **[P]** proposed until built.

Prefixes:
- `C` = `/api/client/h0rizon/market`
- `S` = `/api/client/servers/{server}/h0rizon/market`
- `A` = `/api/admin/h0rizon/market`

## Shared shapes

```ts
PresetCard {
  id, slug, name, summary, tags: string[], kind: 'preset'|'bundle',
  software: string, version: string,            // from the current version's manifest
  publisher: { uuid, name, verified: boolean },
  downloads: number,
  rating: { avg: number|null, count: number },
  health: { score: number, parts: { success_rate: number|null, crash_rate: number|null,
            days_since_update: number, rating: number|null } } | null,   // §13 #11, null until ≥3 installs
  verified_build: boolean,                      // §13 #3: a moderator test-booted the current version
  cover_url: string|null, updated_at: string
}

PresetDetail extends PresetCard {
  body: string,                                  // markdown, rendered by SafeMarkdown
  gallery: { url, title }[],
  current_version: string,
  versions: { id, version, changelog, created_at, status }[],
  manifest: Manifest,                            // h0preset/1, MARKETPLACE_PLAN.md §8.1
  based_on: { slug, name } | null,               // remix credit (§13 #9)
  estimate: { memory_mb_p50: number, players_peak_p90: number, samples: number } | null,  // §13 #14, ≥3 samples
  mine: boolean, status: 'draft'|'pending'|'published'|'rejected'|'removed',
  visibility: 'private'|'unlisted'|'public', reject_reason: string|null
}

Manifest = h0preset/1 as in MARKETPLACE_PLAN.md §8.1; each component also carries `id` (stable within the manifest),
`title` and `icon_url` for display.

PresetDiff {
  software: { from: string|null, to: string, compatible: boolean, reason?: string },
  components: { id, title, category, action: 'add'|'update'|'keep'|'conflict'|'remove', from?: string, to?: string,
                required: boolean, reason?: string }[],
  files: { path, action: 'add'|'replace'|'merge', user_edited: boolean }[],
  properties: { key, from: string|null, to: string }[],
  world: { action: 'keep'|'add'|'replace', name?: string },
  kept: string[]                                  // human lines: "world/, player data, 3 other plugins"
}
```

## Presets (v0.8)

| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `C/presets` | `q, tag, kind, software, version, sort=popular|new|updated|rating, offset, limit≤50` | `{presets: PresetCard[], total}` |
| GET | `C/presets/mine` | | `{presets: (PresetCard & {status, visibility})[]}` |
| GET | `C/presets/{slug}` | | `{preset: PresetDetail}` (private/unlisted: owner, admins, or by link for unlisted) |
| GET | `C/presets/{slug}/versions/{version}` | | `{version: {id, version, changelog, created_at, status, manifest}}` |
| POST | `C/presets` | `{name, summary, body, tags, kind, visibility, version, changelog, manifest, based_on?}` | `{preset: PresetDetail}` (draft; public visibility needs submit) |
| PUT | `C/presets/{id}` | `{name?, summary?, body?, tags?, visibility?, cover_url?}` | `{preset}` |
| POST | `C/presets/{id}/versions` | `{version, changelog, manifest}` | `{preset}`; published presets of verified publishers publish directly, others go `pending` |
| POST | `C/presets/{id}/submit` | | `{preset}` → `pending` (limits: 10 presets, 5 pending, 1/min) |
| DELETE | `C/presets/{id}` | | `{}` (owner; hides it, installs keep working) |
| POST | `C/presets/{slug}/remix` | | `{preset}` private draft with `based_on` |
| GET | `C/presets/config-suggestions` | `path` (relative, e.g. `plugins/Essentials/config.yml`) | `{suggestions: [{preset_slug, preset_name, snippet, uses}]}` (§13 #13) |
| POST | `S/presets/capture` | `{target, name, include_files: string[], include_properties: boolean}` | `{manifest, secrets: [{path, line, hint}], unmatched: [{path, size}]}` (save as preset) |
| GET | `S/presets/applied` | `target` | `{applied: null | {preset_slug, preset_name, version, latest_version, update: boolean, drift: [{path, state: 'unchanged'|'edited'|'missing'}]}}` (§13 #15) |
| POST | `S/presets/plan` | `{preset, version?, mode: 'create'|'replace'|'update', target?, new_instance?: {name, slug, version?}, optional: string[], replace_world?: boolean, test_boot?: boolean}` | `{plan: Plan, diff: PresetDiff}`; then `POST S/jobs` as for any plan |

- `mode:'create'` requires `new_instance`, and every op is under `instances/<new>/`. The job runs the existing
  instance install (marker files + a non-truncating reinstall), waits for `installed`, then applies the preset. It
  never activates the instance.
- `mode:'replace'` and `mode:'update'` always carry a restore point (§8.4).
- `test_boot` (§13 #1): the job copies the target to `instances/<slug>-trial`, applies the plan there, switches to
  it, watches the console for up to 3 min for `Done (` or a crash, switches back and deletes the trial. The result
  goes in `job.trial = {ok, log_excerpt}`, then the real apply waits for a second confirmation:
  `POST S/jobs/{id}/continue`.

## Community (v0.9)

| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `C/{provider}/projects/{id}/reviews` | `offset` (provider `local` = preset slug) | `{summary: {avg, count, dist: [n1..n5]}, reviews: [{id, user_name, rating, body, verified_install, created_at, mine}]}` |
| PUT | `C/{provider}/projects/{id}/reviews/mine` | `{rating 1–5, body ≤2000}` | `{review}` |
| DELETE | `C/{provider}/projects/{id}/reviews/mine` | | `{}` |
| POST | `C/reports` | `{target_kind: 'listing'|'review'|'preset'|'publisher', target_ref, reason: 'malware'|'broken'|'spam'|'inappropriate'|'copyright'|'other', body}` | `{}` (1/min) |
| GET | `C/publishers/{uuid}` | | `{publisher: {uuid, name, bio, verified, joined}, presets: PresetCard[]}` |
| PUT | `C/publishers/me` | `{display_name, bio}` | `{publisher}` |
| GET | `C/collections` | `mine=true` or `public=true` | `{collections: [{id, name, description, public, items_count, followers, owner_name, mine}]}` |
| GET | `C/collections/{id}` | | `{collection: {…, items: [{provider, project_id, category, title, icon_url, note}]}}` |
| POST/PUT/DELETE | `C/collections[/{id}]` | `{name, description, public, items: [{provider, project_id, category, note}]}` (≤100 items) | `{collection}` |
| POST/DELETE | `C/collections/{id}/follow` | | `{}` |
| GET | `A/queue` | | `{presets: [{preset: PresetCard, version, changelog, manifest, submitted_at}], reports: [{id, target_kind, target_ref, reason, body, reporter_name, created_at}]}` |
| POST | `A/presets/{id}/{approve|reject|remove|verify-build}` | `{reason?}` | `{}` |
| POST | `A/reviews/{id}/hide` | `{reason}` | `{}` |
| POST | `A/publishers/{uuid}/{verify|suspend|unsuspend}` | `{reason?}` | `{}` |
| POST | `A/reports/{id}/resolve` | `{resolution}` | `{}` |

Admin permission: `settings.update`, the same as v0.6's featured and flags routes. Every moderation action writes an
`h0_market_events` row and an activity-log entry.


## Moderation (phase 3, D-046, 2026-11-30, not deployed)
Routes and rules: [extension/README.md](../extension/README.md) "Marketplace phase 3" **[Verified: extension
src/routes/moderation.rs, src/market/moderation.rs]**. The app's page is Marketplace › Moderation
(`web/src/features/market/Moderation.tsx`); Admin › Marketplace › Queue keeps the full preset review.

## As built (extension v0.8/v0.9, 2026-11-13)
- **test_boot not built**: `POST S/presets/plan` with `test_boot:true` returns warning `test_boot_unavailable`; no
  `jobs/{id}/continue`, no `job.trial`. The SPA no longer offers the option.
- Create writes only under `instances/<new>/` plus the core install marker `/.h0/install`; install uses
  `install_with_options` with `truncate_directory:false`, `start_on_completion:false` [Verified: 1.2.9 source].
- Job kinds `preset_create`, `preset_apply` (update = `preset_apply`, `plan.preset.mode` tells them apart).
- Replace cannot change the game version (blocked, fix `new-instance`); JVM profile is not applied (warning);
  YAML merges drop comments.
- Additive: diff file `kept`/`reason`, `plan.preset`, capture `skipped`, applied `preset_id`/`applied_at`, version
  `verified_build`, `optional:"file:<path>"`, `gallery` on PUT/POST, collection `following`, queue `version_id`,
  publisher `suspended` (moderators), admin `unverify`. Collection DELETE returns `{}`.
- Limits: ≤10 presets/user, 30 writes/min, submit 1/min and ≤5 pending, reviews 10/hour, reports 1/min,
  ≤50 collections × 100 items. Moderation writes `h0_market_events` + admin activity `h0rizon:market.moderate`.
- Resource estimate uses the server's memory limit, not live usage; crash rate comes from `preset_crash` events
  written by `diagnose`. Unlisted presets are viewable by link without approval.

## Creator follows (v1.0, installed 2026-11-17)
[Verified: extension source `src/extras/follow.rs`, `src/routes/extras.rs`; not in the live openapi yet]
- `GET|PUT|DELETE /api/client/h0rizon/market/{provider}/authors/{author}/follow` → `{following, followers}`.
  `provider` ∈ `modrinth|hangar|curseforge|spigot|h0rizon`; `author` 1–64 of `[A-Za-z0-9_.-]` (a UUID for
  `h0rizon`). PUT/DELETE: 60 per hour per user, at most 500 follows; you can't follow yourself.
- `GET /api/client/h0rizon/market/follows` → `{follows: [{provider, author, created}]}`, newest first.
- Followers of an `h0rizon` publisher get a `follow` notification when one of their presets becomes published and
  public (the `h0_extras` task, `h0_notify_cursors` row `follow`). Table `h0_market_follows`.

## Social: votes, watches, installed together, collection items (Marketplace prototype, D-046, 2026-11-30, not deployed)
[Verified: upstream/backend-extensions/com_ofekassiag_h0rizon/src/routes/social.rs, src/market/social.rs,
migrations/20261202000000_h0_market_social] Client routes under `/api/client/h0rizon/market/`, any signed-in user; every
write touches only the caller's rows. An add-on is `{provider}` + `{project}`: `modrinth|hangar|curseforge|ftb|atlauncher`
(ids as for search), `spigot` (numeric SpigotMC resource id, read in the browser through Spiget) or `local` (preset slug),
the same keys reviews and collections use (presets are `local`, not `h0rizon`).
- `GET social?items=p:id,p:id` (≤100, duplicates dropped) → `{items: [Social]}` in the order asked;
  `GET {provider}/projects/{project}/social` → `{social}`.
  `Social = {provider, project_id, score, up, down, my_vote: 1|-1|null, watchers, watching}` (score = up − down).
- `PUT {provider}/projects/{project}/vote` `{value: 1|-1}` / `DELETE` (take it back) → `{social}`. 120 per hour per user.
- `PUT {provider}/projects/{project}/watch` `{category, title?, icon_url?}` / `DELETE` → `{social}`. 60 per hour per
  user, at most 500 watches (409; count and insert run under a per-user advisory lock). PUT checks the add-on exists:
  `local` = a preset the caller can see, providers = the engine's cached version lookup (404 when not found, 400 for
  CurseForge without a key, 502 when the provider can't be reached); a `spigot` id is taken as given.
  `GET watches` → `{watches: [{provider, project_id, category, title, icon_url, created, latest_version_id,
  latest_version_number, checked}]}`. Every 30 minutes the `h0_extras` task spawns one round (never two at once, off
  its own tick) that first deletes `h0_market_watch_latest` rows nobody watches, then checks up to 25 due provider
  projects (each every 6 hours; CurseForge only with a key). A provider whose panel-wide per-minute limit is half used
  is skipped for the round, and a limit error (panel limit or HTTP 429) stops that provider without touching the row;
  other failures keep `checked_at` and retry with a backoff (15 min doubling, at most 6 hours). The first check only
  records; a later different version sends every watcher a `watch` notification ("Sodium 0.6.0 is out", link
  `/market/{provider}/{project}`). `spigot` and `local` watches are listed but not checked.
- `GET {provider}/projects/{project}/together` → `{servers, min_servers, scope: "mine"|"panel", items: [{provider,
  project_id, category, title, icon_url, servers}]}`: from `h0_market_installs`, the add-ons most often installed in the
  same install targets (server + instance), files a modpack manages left out. Scope `mine` (everyone but full admins):
  only servers the caller owns or is a subuser of; `panel` (users.admin): the whole panel. Below `min_servers` (2)
  targets in scope the answer is `servers: 0` and no items; an add-on is listed only when it shares at least 2 servers;
  at most 12. Only counts: no server, user or instance is named.
- Collections one item at a time (owner only, same 30 per minute limit as other collection writes):
  `GET {provider}/projects/{project}/collections` → `{collections: [{id, name, public, items_count, contains}]}` (mine);
  `POST collections/{id}/items` with an item (`{provider, project_id, category, note?, title?, icon_url?}`) appends it
  (already there = no change; 409 at 100 items); `DELETE collections/{id}/items/{provider}/{project}`. Both →
  `{collection}` with `items`. Collection items may now be `spigot` (category `plugin`); reviews still may not.
- Tables: `h0_market_votes` (PK user, provider, project), `h0_market_watches` (PK user, provider, project),
  `h0_market_watch_latest` (PK provider, project; `checked_at`, `next_check_at`, `failures`). The migration also adds `watch` to the notification kinds.
- Core client: `packages/core/src/marketSocial.ts`.
