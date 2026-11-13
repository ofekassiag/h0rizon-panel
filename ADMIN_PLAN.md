# Admin plan: the H0rizon admin area

Status: **Proposed 2026-11-13, waiting on owner approval** (decisions in §9).
Tags: **[V: source]** verified in Calagopus `release-1.2.9` source or the live `/openapi.json` on 2026-11-13 ·
**[P]** proposed · **[U]** unverified, to check in the phase that needs it.

Tracker (kept current as work lands):

| Phase | What | Ships as | State |
|---|---|---|---|
| 0 | Admin shell, permission gating, overview dashboard, setup checklist | SPA | planned |
| 1 | Users, roles, servers (incl. create), nodes, locations, allocations | SPA | planned |
| 2 | Eggs/nests (incl. one-click H0rizon egg), mounts, DB hosts/agents, backups, devices | SPA | planned |
| 3 | Settings, email, OAuth, captcha, announcements, activity, system/updates/extensions | SPA | planned |
| 4 | H0rizon-only: global search, bulk actions, node maintenance, alerts, locks | SPA + ext v0.10 | planned |

---

## 1. Goal

- A new admin area **inside the H0rizon SPA** (`panel.ofekassiag.com/manage/*`) that replaces the classic
  Calagopus admin for day-to-day work.
- It combines **both** sets of needs: everything the classic admin does (servers, nodes, eggs, users, settings…)
  **and** everything only H0rizon has (self-serve quotas, marketplace moderation, presets, instances, player
  history, CurseForge key), in one place, in the H0rizon design system.
- **The classic admin is not deleted.** `old.ofekassiag.com/admin` stays exactly as it is (hard rule 8): it is the
  fallback for anything not yet ported and the break-glass path if the SPA is broken. Every new admin page links to
  its classic counterpart.

## 2. How the research doc (`RESEARCH-horizon-admin-bridge.md`) fits

The research describes a **separate Horizon system** (own backend, own DB, own staff accounts) talking to Calagopus
only through a signed "Bridge" extension. That conflicts with this repo's founding rule, *"build on Calagopus, not
alongside it: no second backend"* (CLAUDE.md, ADR 0001), and most of its machinery solves problems we don't have:
the SPA already runs **same-origin** with the Calagopus API, so an admin session can call all 266 admin endpoints
directly [V: live openapi]. Verdict per idea:

| Research idea | Verdict | Why |
|---|---|---|
| Separate Horizon backend + DB, projections, workers | **Drop** | Second backend + data drift. Calagopus stays the source of truth; TanStack Query is our "projection". |
| Bridge with HMAC/mTLS service keys, nonces, outbox, webhooks, cursor pull | **Drop** | Only needed between two systems. Browser → same-origin `/api/admin/*` with the session cookie, behind the existing Origin check in Caddy. |
| Separate staff accounts + own RBAC | **Drop, use core** | Calagopus roles already carry granular `admin_permissions`; a user with any of them passes the admin gate [V: `backend/src/routes/api/admin/mod.rs`], and `GET /api/client/permissions` returns the catalog [V: openapi]. |
| "Bridge" extension | **Adapt** | It's our existing `com.ofekassiag.h0rizon`. It gets new code only where core can't do something (§6). |
| Enforcement hooks (locks, plan limits, maintenance freeze) | **Keep, phase 4** | Model create/update handlers run in the transaction with a `ListenerPriority` and can return an error [V: `shared/src/models/mod.rs`]. |
| Long-running ops with progress | **Keep** | Same pattern as marketplace jobs; core transfers/installs already report state. |
| Idempotency keys on mutations | **Keep** where we add extension routes (self-serve already does this). |
| Actor in audit log | **Free** | Admins are real Calagopus users, so core's `AdminActivityLogger` already records who did it (and the impersonator) [V: admin `mod.rs`]. |
| Break-glass admin | **Free** | It is `old.ofekassiag.com/admin`. |
| Retire stock admin UI with route interceptors | **Drop** | The owner wants the classic admin kept. |
| Dashboard, global search, bulk ops, node maintenance, capacity, alerts | **Keep** | This is where the new admin is better than the old one (§5). |
| Multi-instance (several panels), billing/tickets | **Out of scope** | One Calagopus install today. Revisit with the companion commercial doc. |

## 3. Architecture

```
Admin browser ── panel.ofekassiag.com/manage/* (H0rizon SPA)
                    │ same origin, session cookie, Caddy Origin check
                    ├── /api/admin/*            core admin API (266 paths)   ← most pages
                    ├── /api/admin/h0rizon/*    our extension (17 paths)    ← H0rizon features
                    └── /api/client/*           to open a server as its user
old.ofekassiag.com/admin ── classic admin, unchanged (fallback + break-glass)
```

- **Route prefix `/manage`, not `/admin`.** Caddy 302s `/admin*` on `panel.` to `old.` (cutover, SOURCE_OF_TRUTH), and
  changing that needs owner approval. `/manage/selfserve` and `/manage/market` already live here.
- **Types** generated from the live `/openapi.json` like the rest of the SPA; no hand-written core types.
- **Access:** show the admin area when `user.admin` **or** the role has any `admin_permissions`. Each nav item and
  action is gated by its permission (e.g. `servers.read`, `nodes.update`) [U: exact permission keys, read from
  `/api/client/permissions` in phase 0]. Today the SPA only checks `u.admin` (`lib/permissions.ts`), so staff roles
  are invisible: fixing that is phase 0.
- **No privileged secrets in the bundle** (rule 4). Write-only secrets (SMTP password, OAuth client secret, node
  token, CurseForge key) are sent once and never displayed, as the CurseForge card does now.
- **Look:** design-system tokens; list + detail pages for real browsing; every pick-and-do flow (create, assign,
  confirm, import) is a `RichDialog`, per the owner's dialog rule.

## 4. Information architecture (old + new merged)

Left nav inside `/manage`, grouped by what an admin is trying to do rather than by Calagopus table names.
"Core" = classic admin parity, "H0" = H0rizon-only.

| Section | Pages | Source | Core / H0 |
|---|---|---|---|
| **Overview** | Dashboard: servers by state, failed installs, node health and capacity, update status, recent admin activity, backup run status. **Setup checklist**: the STATUS "Waiting on you" items shown live (no DB host, SMTP off, email verification off, H0rizon egg not imported, no backup configuration, self-serve off) with a button to the page that fixes each | `stats/general`, `system/overview`, `system/health/*`, `system/updates`, `activity`, `system-backup-policies/latest-runs` | Core + H0 |
| **Servers** | All servers (search, filters by node/owner/egg/state); detail tabs: overview, build & limits, startup & variables, egg & image, allocations, mounts, databases, backups, devices, logs + install log, transfer, suspend, clear state, delete. **H0 tabs:** instances, applied preset & drift, installed content, player history; **Open as owner** (impersonation, if core exposes it to the API [U]) and **Open in panel** | `admin/servers/*` (31), `h0rizon/*` | Core + H0 |
| | Create server dialog: owner, node (with free capacity shown), egg (H0rizon multi-instance egg suggested), limits, allocations; or **from a preset** | `POST admin/servers`, marketplace presets | Core + H0 |
| **People** | Users (search, create, edit, suspend, reset password, verify email, remove 2FA, OAuth links, their servers, their activity) with a **Self-serve quota** card on the user page; Roles (admin + server permissions from the catalog, require 2FA, duplicate, members) | `admin/users/*`, `admin/roles/*`, `h0rizon/quotas` | Core + H0 |
| **Infrastructure** | Nodes (config, allocations bulk add/remove, stats, servers, maintenance flag), Locations, Database hosts, DB agents & templates, Mounts, Devices | `nodes` (68), `locations`, `database-*`, `mounts`, `devices` | Core |
| **Software** | Nests & eggs (import/export, variables, **one-click import of `deploy/eggs/h0rizon-minecraft`**), egg repositories, egg configurations | `nests` (36), `egg-*` | Core + H0 |
| **Backups** | Backup configurations (with Test), system backup policies (scopes, runs, retry, trigger) | `backup-configurations`, `system-backup-policies` | Core |
| **Marketplace** | Moderation queue (presets, reports, reviews, publishers), featured, flags, sources (CurseForge key) | `h0rizon/market/*` (today's `/manage/market`) | H0 |
| **Self-serve** | Switch, plan (node, egg, limits), quotas overview (today's `/manage/selfserve`) | `h0rizon/selfserve`, `h0rizon/quotas` | H0 |
| **Settings** | General, security & sign-up (captcha, email verification), email (SMTP, templates, variables, test send), OAuth providers, announcements, assets, player history | `settings`, `system/email/*`, `oauth-providers`, `announcements`, `assets`, `h0rizon/player-history` | Core + H0 |
| **System** | Health, updates (panel, nodes, agents) and history, extensions (list, status, logs), telemetry, debug, admin activity log (filters, CSV export like the server activity page) | `system/*`, `extensions/*`, `activity` | Core |

Extension **rebuild / restart / add / remove** buttons restart the panel. They are shown read-only (status + logs)
with a "do this in the classic admin" link unless the owner decides otherwise (§9 Q4). Agents never press them
(rule 2).

## 5. Beyond parity (what makes it better than the classic admin)

1. **Setup checklist** on the dashboard (above): turns the STATUS owner table into live, clickable checks.
2. **Global search** (⌘K): servers, users, nodes, eggs by name, UUID, short ID, IP:port, email.
3. **Bulk actions** on lists: suspend/unsuspend, power, move to node (transfer queue), change egg image, set quota.
   Each runs as a client-side queue with per-row result and a typed confirmation for anything destructive.
4. **Node maintenance workflow**: mark node in maintenance → pick target node(s) with capacity → transfer servers
   one by one with progress → re-enable. Uses core `servers/{s}/transfer` and node maintenance [U: field name].
5. **Capacity view**: memory/disk/CPU allocated vs node limits, so create-server and self-serve pick sensibly.
6. **In-panel alerts**: node unreachable, failed installs, backup run failures, outdated nodes/extension, from the
   health/updates endpoints on a poll while an admin is signed in (no new backend).
7. **H0rizon context everywhere**: server pages show instances, presets and content; user pages show quotas and
   marketplace publisher status; things the classic admin can't see.
8. **Locks (phase 4, extension v0.10)**: `h0_locks` on servers/users (`managed`, `maintenance`) enforced by core
   update/delete handlers, so a locked server can't be changed from the classic admin or the API either.

## 6. Extension work (only where core can't)

Phases 0–3 need **no extension change**: they're UI over core plus the 17 existing `/api/admin/h0rizon/*` routes.
Candidates for phase 4, each behind one owner-approved install:

| Need | Why core can't | Shape [P] |
|---|---|---|
| Locks + enforcement | No lock concept in core | `h0_locks` table; update/delete handlers at `ListenerPriority::High` reject unless the lock is cleared first |
| Aggregated dashboard numbers (servers per state per node, failed installs) | Would take N list calls | `GET /api/admin/h0rizon/overview` (read-only SQL over core tables) |
| Global search across resources | No cross-resource search | `GET /api/admin/h0rizon/search?q=` |

## 7. Safety rules for the admin UI

- Destructive actions (delete server/user/node/egg, force delete, wipe reinstall, remove 2FA) need a typed
  confirmation naming the object; bulk versions show the full list first.
- **Reinstall on instance servers always sends `truncate_directory: false`** (rule 7); the admin reinstall reuses
  `installInstance`.
- Secrets are write-only; no secret in logs, toasts, query cache keys or CSV exports (reuse `lib/redact.ts`).
- Admin area requires 2FA on the account [P: banner + block until enabled; core role `require_two_factor` for staff roles].
- Every page has **Open in classic admin** as an escape hatch; it never replaces a fallback.
- No new CSP origins, no Caddy change for phases 0–3.

## 8. Testing and rollout

- Vitest + Testing Library per page (lists, dialogs, permission gating, destructive confirmations); `tools/visual/`
  screenshots + axe for each section, both themes, desktop and phone.
- Ships through `deploy/deploy-frontend.sh` per phase; nothing touches `old.`. Rollback = `rollback-frontend.sh`.
- The Rail's **Admin area** item opens `/manage`; a second item **Classic admin** keeps the old link.
- Docs per phase: FEATURES, CHANGELOG, STATUS, SOURCE_OF_TRUTH (new decision D-0xx "admin area in the SPA").

## 9. Decisions for the owner

| # | Question | Recommendation |
|---|---|---|
| Q1 | Approve the approach: admin in the SPA over the core API, **not** the separate Horizon system from the research doc? | Yes (§2) |
| Q2 | Route: keep `/manage/*`, or change Caddy so `panel./admin` stops redirecting to `old.`? | Keep `/manage` (no infra change) |
| Q3 | Order: start with phase 0 + 1 (dashboard, servers, users, nodes)? | Yes, it covers most daily work |
| Q4 | Extension rebuild/restart from the new admin: allow (with typed confirm) or keep classic-only? | Classic-only for now |
| Q5 | Do other people get staff roles (e.g. support with `servers.read` only)? | Build the gating either way; decide per person |
| Q6 | Phase 4 locks need extension v0.10 (panel restart). Want them? | Yes, after phases 0–3 |
