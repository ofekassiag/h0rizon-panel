# Runbook: install extension v0.2 (self-serve server creation)

**Status:** built and tested, **not installed** (2026-11-12). Installing needs the owner's go-ahead in the
conversation (CLAUDE.md rule 2): it restarts the panel API (about the same as the 2026-11-11 install) and adds two
database tables. Game servers keep running. The H0rizon side is already live and waits for it: until v0.2 is
installed, the dashboard's **New server** behaves as before and **Account menu → Self-serve servers** says the
extension is missing.

## What v0.2 adds
Everything from v0.1 (Minecraft status, Mojang lookup) plus:

| Route | Who | What |
|---|---|---|
| `GET /api/client/h0rizon/servers/quota` | any signed-in user | is self-serve on, the user's quota and usage, the plan |
| `POST /api/client/h0rizon/servers` (header `Idempotency-Key`) | users with a quota | creates a server on the configured node and egg, owned by the caller |
| `GET`/`PUT /api/admin/h0rizon/selfserve` | admins (`servers.read` / `servers.create`) | settings |
| `GET /api/admin/h0rizon/quotas`, `PUT /api/admin/h0rizon/quotas/{user}` | admins (`users.read` / `users.update`) | per-user quotas |

Tables (migration `20261112080000_h0_selfserve`, additive, core tables untouched): `h0_selfserve_config` (one row,
**off** by default) and `h0_quotas` (no row = 0 servers, D-007). Details: [HOW_IT_WORKS.md §6](../HOW_IT_WORKS.md#6-the-h0rizon-extension).

## Checked before packaging (2026-11-12)
- `cargo check --tests`: 0 errors, 0 warnings; `cargo test`: 8 passed (3 new: settings rules, key/name rules, the
  per-user lock).
- Migration and every query run against a throwaway Postgres 18 with stub core tables: defaults (off), quota upsert
  and removal, only `h0rizon:` servers counted, CHECK constraints reject bad values, rows go with deleted users,
  the node setting clears when its node is deleted, `down.sql` drops both tables.
- Frontend: unit tests (dashboard button, admin page) and a real browser with the routes mocked
  (`tools/visual/selfserve.mjs`, axe clean).
- [Unverified until installed] the full compile inside the heavy image and a real `Server::create` through it (it
  is the same function the admin "create server" route calls).

## Steps (owner approval first)
1. **Backup** (DB dump + configs):
   ```bash
   sudo /usr/local/sbin/h0-backup.sh
   ```
2. **Install** (the v0.1 zip stays in the repo as `dist/com_ofekassiag_h0rizon-v0.1-installed.c7s.zip` for rollback):
   ```bash
   sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon-v0.2.c7s.zip \
           /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
   cd /opt/calagopus-panel && sudo docker compose restart web
   ```
   Watch old.ofekassiag.com → Admin → Extensions → build logs, or `sudo docker compose logs -f web`. Expect
   `applying extension migration … h0_selfserve` and `com.ofekassiag.h0rizon initialized`.
3. **Verify**:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/client/h0rizon/servers/quota   # 401 (exists)
   curl -s http://127.0.0.1:8000/openapi.json | grep -c 'h0rizon'                                    # more than before
   ```
   On panel.: Account menu → **Self-serve servers** shows the settings (off) and an empty quota list.
4. **Turn it on when you want** (nothing changes for users until then):
   1. Import the H0rizon egg first ([deploy/eggs/README.md](../../deploy/eggs/README.md)).
   2. Self-serve servers → pick the node and the egg, set memory/disk/CPU, a port range with free allocations
      (the node needs allocations in that range: classic admin → Nodes → Allocations), switch on, Save.
   3. Give a quota to a test account (not your admin account), sign in as it, Dashboard → **New server**.
   4. The server is created, installs (the egg's installer writes the launcher), and opens on **Instances**.

## Rollback
- **Back to v0.1** (keeps the two tables, unused): copy `dist/com_ofekassiag_h0rizon-v0.1-installed.c7s.zip` to
  `/opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip`, `docker compose restart web`.
- **Remove the tables too**: classic admin → Extensions → H0rizon → remove with "remove migrations" (runs
  `down.sql`), then reinstall v0.1 as above. Servers already created stay; they're normal Calagopus servers.
- **Data**: restore the step-1 dump if anything is wrong in the database.

## Notes for later
- Self-serve servers aren't suspended while they install, and need not be: core locks every route of an installing
  server (409) itself ([ADR 0006](../decisions/0006-setup-gate.md)). v0.4 adds the setup screen and a retry route.
- Quota counts only servers this route created (`external_id` starting `h0rizon:`), including ones still installing;
  deleting a server frees its slot.
- If two new servers grab the same free port at the same moment, the second gets 409 "try again" (as core's admin
  create route does on that unique violation).
- Creation is serialised per user in the panel process (`APP_PRIMARY=true`, one process). With several panel
  processes the lock would need to move to Valkey.
