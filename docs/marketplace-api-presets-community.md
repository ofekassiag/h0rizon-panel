# Marketplace API: presets (v0.8) and community (v0.9)

Contract shared by the extension and the SPA (MARKETPLACE_PLAN.md §5, §8, §13, Phases 5–7). The SPA feature-detects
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
