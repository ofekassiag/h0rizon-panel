# Classic admin parity

What the classic admin (old.ofekassiag.com/admin, Calagopus 1.2.9) can do that the new admin (`/manage`) can't yet.
Built from a diff of every `/api/admin/*` route in the live `openapi.json` against the routes our code calls
(2026-11-17), checked by hand against the classic frontend (`frontend/src/pages/admin/*`). When a row is done, move
it to "Done" with the release. Since A10 (2026-11-21) the app has no links to the classic admin, and since the fork cutover (2026-11-21, plan C3)
old.ofekassiag.com only redirects to panel., so the classic admin is gone.

## Classic admin areas (all built)

| # | Area | What's missing | Routes [Verified: openapi 1.2.9] |
|---|------|----------------|------|
| ~~8~~ done | Database hosts | Databases on a host (sizes, delete); server version; host counts; locations' and nodes' hosts | `database-hosts/{h}/{databases*,version}`, `locations/{l}/database-hosts*` |
| ~~9~~ done | Locations | Nodes in a location; database hosts and agents per location; duplicate | `locations/{l}/{nodes,database-hosts*,database-agent-hosts*}` |
| ~~10~~ done | Extensions | Built (`6ca8f4d`, `db045bc`). **Fork caveat:** add, remove, build and restart (`extensions/manage/*`) answer 501 outside the official heavy image [Verified: upstream/shared/src/lib.rs:187-203]; our image is `official` with the extension compiled in, so the page shows the list and says changes go through a deploy (2026-11-21) | `extensions/manage/*`, `extensions/{e}` |
| ~~11~~ done | System | Built (`db045bc`): health, node clocks, updates, history, debug, telemetry | `system/{health/*,debug,telemetry,updates/*}` |
| ~~12~~ done | Database agents | Built (`e116b51`, `8449b73`) | `database-agent-hosts*`, `database-agent-templates*` |
| ~~13~~ done | System backup policies | Built (`e116b51`, `8449b73`) | `system-backup-policies*` |

Not planned: `user.route_order` (the classic panel's own sidebar order; H0rizon has its own navigation) and
`oobe_step` (the classic first-run wizard).

## User side (client routes), checked 2026-11-18

Same diff for `/api/client/*` and `/api/auth/*`. Built on 2026-11-18 (branch `audit/bugs-gaps`): reset password,
verify email, OAuth sign-in buttons and checkpoint, `password-login`, command snippets (account + egg), server groups,
schedule `status`/`abort`/`export`/`import`, file `revisions`, `copy-remote-many`, `pull/query`. Step reordering
already worked (each step's `order` is PATCHed; `steps/order` isn't needed).

| Area | Status | Why |
|------|--------|-----|
| `files/create-symlink`, `files/largest-directories`, `files/fingerprint`, `files/lines` | later / not needed | Niche; Storage already shows folder sizes. |
| `files/sqlite-query` (SQLite viewer) and file diff | built (2026-11-21, A9) | Files › a `.db`/`.sqlite` file › Browse tables opens the read-only table viewer and SQL tab; Advanced › History › Changes since diffs a version against the editor. Editing rows is left out, as for databases. |
| Keyboard shortcuts page (A8) | not planned (2026-11-21) | The owner doesn't need it. |
| Classic hand-offs (links, sign-in box, route fallback) | removed (2026-11-21, A10) | Unknown addresses show the 404 page; classic URLs with an H0rizon page redirect to it (database agents and backup policies included). |
| `mounts` POST/DELETE, `devices` GET/POST/DELETE | built (2026-11-19, A1) | Settings › Mounts and Devices: attach or detach user-attachable ones. |
| Captcha providers besides Turnstile (`captcha_provider`: recaptcha, hcaptcha, friendly_captcha, cap) | built (2026-11-20, A3) | Admin Settings › Captcha edits all of them; sign-in, sign-up, Forgot password and server invites render them (`captcha` in the body). |
| Schedule conditions besides "server is running" (`ScheduleCondition`: and, or, not, uptime, resource_usage, file_exists, variable_*) | built (2026-11-20, A4) | Schedule editor › Only if › More checks builds and edits all of them, nested three deep, in Wings units. |
| Nested sign-in role-mapping rules (`OAuthProviderMappingMatcher`: none, never, and, or, not, scopes, field_*) | built (2026-11-20, A5) | Provider › Role mappings › When builds and edits every rule, nested three deep (backend `MAX_NESTING_DEPTH`); rules built in the classic admin open in the builder. |
| Unlimited swap (`limits.swap` = -1) | built (2026-11-20, A6) | Admin server › Build & limits and Create server › Limits: Swap Off (0) / Up to (MiB) / Unlimited (-1). |
| Assets past the first 100 (`GET /api/admin/assets` `page`) | built (2026-11-20, A7) | Admin › Assets pages through every folder, 100 per page. |
| `settings/install/unlock` | not planned | Clears a failed install even when the admin turned off "allow acknowledging installation failure"; the classic UI doesn't offer it either. We use `install/cancel`, which honours the setting. |
| `account/settings` | not planned | A free-form store for the classic UI's own preferences; H0rizon keeps its own. |

## Done

| Release | Area |
|---------|------|
| next (brief H) | Backup folders (`backups/groups*`); database servers (`databases/instances*`) and Browse tables (`…/explorer/schema|rows|query`, read only) for classic and instance databases; server Private link (`tunnel*`). Database servers and Private link show "Not available" until the host sets up a database agent / node tunnel |
| 20261117-075527 | Wings config.yml (node Configuration tab), node token reset, server Preset tab |
| next | Nodes: Backups tab (download, restore without wiping by default, unpack into a server, detach/attach, delete, failed backups), Logs tab (Wings log files), Databases tab (hosts per node), private network peer metrics and certificate rotation, bandwidth status, capacity given to servers, Wings settings on several nodes at once, pairing-code check, edit address and alias of allocations. Database-backup reassign comes with database agents (item 12) |
| next | Duplicate for mounts, devices (new source and target), locations, nodes, egg configurations and announcements; announcements: who sees it (locations, nodes, backup targets, eggs), translations per language, dismissible until |
| next | Nests & eggs: New nest, Edit and Delete nest, update a nest's eggs from their repositories; New egg; per egg Duplicate, Move, Export, Update from a link or its repository, Delete; bulk Move and Delete; Import from links and YAML; egg Settings gained stop method (command, signal, Docker), startup-done text, colour stripping, hidden files, features and config files; variables Move up/down and Duplicate |
| next | Sign-in providers: New (with OpenID discovery), a page per provider (every setting, secret write-only, redirect addresses), Duplicate, Delete; role mappings (any Calagopus rule, nested All / Any / Not groups three deep, from user info or extra info addresses → a role or server access with permissions and hidden files; nested rules since A5); linked people with search |
| next | Backup targets: New / Edit (S3, Restic with prune jobs, Proxmox Backup Server, Kopia; secrets write-only), Test from a node, Duplicate, Delete; target page with its backups (delete failed, retry deletions) and Used by (nodes, locations, servers) |
| next | Server page: Clear state, Cancel transfer, delete failed backups and retry deletions; server and user lists search external ids; users: Sign-in links tab (list, link, remove) and Delete user (typed confirm, only without servers) |
| next | Every Calagopus setting (branding, link previews, addresses, two-step methods, caps, trash, prelude, activity counts and IP hiding, all rate limits, exempt lists, release tokens) and email templates (template HTML, subject, on/off, per-template and shared variables, preview) |
