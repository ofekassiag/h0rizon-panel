# Runbook: install extension v0.4 (setup gate: setup screen and retry of a failed first install)

**Status:** built and tested, **not installed** (2026-11-12). Installing needs the owner's go-ahead in the
conversation (CLAUDE.md rule 2): the panel API restarts once (about as long as the v0.3 install; game servers keep
running). Decision: [ADR 0006](../decisions/0006-setup-gate.md). v0.4 includes everything in v0.3 (player history)
and v0.2 (self-serve). **No migration, no new tables.** The SPA part ships separately with
`deploy/deploy-frontend.sh` and works with or without v0.4.

## What v0.4 adds
| Piece | What |
|---|---|
| `GET /api/client/h0rizon/servers/{server}/setup` | `{ "self_serve": bool, "phase": "installing"\|"install_failed"\|"ready"\|"busy", "can_retry": bool }`. Only for a server the caller owns (else 404). `self_serve` = `external_id` starts with `h0rizon:<caller uuid>:`. |
| `POST /api/client/h0rizon/servers/{server}/setup/retry` | 202. Self-serve server, caller is the owner, status `install_failed`; otherwise 403 (not self-serve), 404, 409 (not failed), 429 (3 per 10 min), 502 (node refused; the lock is restored). Runs the egg installer again with `truncate_directory: false`. Activity log `h0rizon:server.retry-install`. |

What it does **not** do: it does not suspend anything and does not change any existing server. Core's own install lock
(409 on every client route while a server is `installing` or `install_failed`) is the gate.

## Checked before packaging (2026-11-12)
- `cargo check --tests`: 0 warnings; `cargo test`: 15 passed (new: `setup_state_rules`, covering a server that is
  self-serve and mine, someone else's marker, an admin-made id, no id, every status value).
- The ownership query ran on a throwaway Postgres 18 with a stub `servers` table and the real `server_status` enum:
  my server, a server with no `external_id`, and someone else's server (0 rows).
- Frontend: 551 tests, typecheck and biome clean. New tests cover installing, failed + Try again, a refused retry,
  automatic hop to Instances after success, a non-self-serve server and the Instances page.
- [Unverified until installed] the full compile in the heavy image; the retry against a real failed install on the
  node; whether Wings accepts a reinstall right after a failed install (the route restores the lock if it doesn't).
  Rustfmt/clippy are not installed on this host.

## Steps (owner approval first)
1. **Backup**: `sudo /usr/local/sbin/h0-backup.sh`
2. **Install**:
   ```bash
   sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon-v0.4.c7s.zip \
           /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
   cd /opt/calagopus-panel && sudo docker compose restart web
   ```
   Expect `com.ofekassiag.h0rizon initialized` and no migrations to apply.
3. **Verify**: `curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/client/h0rizon/servers/00000000-0000-0000-0000-000000000000/setup`
   gives 401 (route exists, no session). With self-serve on, create a test server from the dashboard: it opens on
   the setup screen, shows progress, then lands on Instances. To see the failure path, an admin can start the install
   with a wrong egg script in the classic admin on a throwaway server (not required).
4. **Deploy the SPA** (any time, safe before or after): `deploy/deploy-frontend.sh`.

## Rollback
Copy `dist/com_ofekassiag_h0rizon-v0.3.c7s.zip` over the installed zip and `docker compose restart web`. The setup
screen then disappears (setup route 404) and the lock banner returns. Nothing in the database changes.
