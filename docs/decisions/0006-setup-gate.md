# ADR 0006: First-run setup gate (core's install lock + a setup screen and a retry route)
Status: **Accepted, built, not installed** (2026-11-12; extension v0.4 candidate + frontend, not yet deployed or installed) · Date: 2026-11-09, revised 2026-11-12
The original 2026-11-09 proposal (suspend new servers and unsuspend them from an `InstallCompleted` listener) is
**replaced**: reading the 1.2.9 source showed core already does the locking, and suspension would get in the way.

## Context
- Before initial setup completes, the user must not reach power, console, files or management functions, enforced on
  the backend, and a failed setup needs a way forward.
- **Core already enforces it.** `Server::create` with `skip_installer: false` (what self-serve uses) stores
  `status = installing`. The client-server middleware refuses every route with **409** while `status` is `installing`
  or `install_failed` (and while suspended, transferring or restoring), except `GET /api/client/servers/{server}`, the
  websocket and `settings/install/cancel`. `POST /api/remote/servers/{server}/install` (Wings, on completion) sets the
  status to `null` or `install_failed` and emits `ServerEvent::InstallCompleted{server, successful}`; a failed install
  stays locked. [Verified: calagopus-panel `release-1.2.9`, `backend/src/routes/api/client/servers/_server_/mod.rs:62-77`,
  `shared/src/models/server/mod.rs` (`unavailable_reason`, create sets `Installing`),
  `backend/src/routes/api/remote/servers/_server_/install.rs`]
- The old UI and the API respect that lock too, so the original goal ("also respected by the old UI and the API") holds
  without us adding anything.
- **The dead end:** after a failed install the only core ways out are `settings/install/cancel` (needs the
  `allow_acknowledging_installation_failure` setting or an admin; it asks Wings to abort and, when Wings answers 409,
  clears the status) and `settings/install/unlock`. `unlock` is **not** in the middleware's ignore list, so with
  `install_failed` set it is refused with 409 itself. [Verified: source above; the live behaviour is Unverified]
  `install_with_options` (reinstall) only starts from `status = null`. For a self-serve user that means a failed
  first install ends in "An administrator has to reset it".

## Decision
1. **No suspension.** Suspension adds nothing the install lock doesn't already do, shows the server as "Suspended"
   in the old UI and emails, would need an unsuspend step that can fail (leaving a server locked forever), and blocks
   non-admin owners from every route except the same few. The `InstallCompleted` listener is not needed either:
   core clears the lock itself on success. (The risk in the 2026-11-09 text, "depends on install events firing
   reliably", is gone because nothing depends on an event.)
2. **Extension v0.4 adds two client routes** (outside the server middleware, so they are reachable while the server is
   locked; each checks ownership itself):
   - `GET /api/client/h0rizon/servers/{server}/setup` → `{ self_serve, phase, can_retry }`. `self_serve` is true only
     when `external_id` starts with `h0rizon:<caller's uuid>:` (the marker the v0.2 create route writes); `phase` is
     `installing`, `install_failed`, `ready` or `busy`. 404 when the server isn't the caller's (ids of other people's
     servers are never confirmed).
   - `POST …/setup/retry` → 202. Only for the caller's own self-serve server whose status is `install_failed`
     (otherwise 403/404/409). It flips `install_failed → null` atomically (`try_set_status`), then calls core's
     `Server::install_with_options` with `truncate_directory: false` (CLAUDE.md rule 7); if the node refuses, the
     `install_failed` lock is put back and the route answers 502. Limited to 3 per 10 minutes per user. Logged to the
     user's activity as `h0rizon:server.retry-install`.
   - No migration, no new tables.
3. **Frontend** (`features/servers/SetupGate.tsx`, wired in `ServerLayout`): when core says `installing` or
   `install_failed` the SPA asks the setup route; if the server is self-serve it shows a **setup screen instead of the
   page**: steps, install progress bar, the last installer lines, and for a failed install the reason to look at and a
   **Try again** button. When the install succeeds the owner is sent to Instances to add Minecraft. The Instances and
   Settings pages keep their own lock handling (a later instance reinstall also sets `installing`), and a server that
   isn't self-serve, or a panel on an older extension (setup route 404), keeps today's lock banner.
4. **Existing servers are never touched.** The routes only act on servers whose `external_id` is the self-serve marker
   for the calling owner; servers made in the classic admin or before v0.2 don't match, and nothing is created,
   suspended or changed by installing v0.4 itself.

## Consequences
- The backend gate is core's own, so it can't be bypassed through the old UI or the API, and nothing of ours can leave
  a server stuck "suspended".
- A self-serve user whose first install fails can try again without an administrator. A retry reruns the egg's
  installer; for a failed first install there is nothing to lose.
- The "wizard" is the setup screen plus the existing New server dialog and Instances page, not a separate multi-step
  flow. Software choice happens on Instances (ADR 0007). A true one-flow wizard (pick software at creation) would need
  the create route to accept instance options; not built, not needed now.
- Limit: the setup screen tells "first setup" from "later reinstall" only by page (Instances and Settings are excluded),
  not by history, because core doesn't record that.

## Rollback
Reinstall `dist/com_ofekassiag_h0rizon-v0.3.c7s.zip` (the two routes disappear; the SPA treats the 404 as "no setup
screen" and falls back to the lock banner). Nothing to undo in the database.
