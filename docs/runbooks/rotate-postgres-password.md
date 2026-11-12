# Runbook: rotate the Calagopus Postgres password — owner action #7

**Status:** Applied 2026-11-11 by an agent session with the owner's approval (password never printed; backup `compose.yml.bak-20261111-193600`). Panel healthy afterwards [Verified]. Owner-only (CLAUDE.md rules 2 and 3): it changes
`/opt/calagopus-panel/compose.yml`, which holds secrets and isn't readable by the agent account.

## Why
The database password appeared once in an agent's tool output on 2026-11-09. Postgres is only reachable inside the
compose network (no published port), so the exposure is limited, but rotating it is cheap.

## Facts
- Containers: `calagopus-panel-web-1` (panel), `calagopus-panel-db-1` (Postgres 18, `pgautoupgrade`),
  `calagopus-panel-cache-1` (Valkey) [Verified: `docker ps`, 2026-11-10].
- Role and database are both `panel` [Verified: `deploy/backup/h0-backup.sh` runs `pg_dump -U panel -d panel`].
- The nightly backup runs `pg_dump` **inside** the db container over its local socket, so it doesn't use the
  password and keeps working after rotation.
- `POSTGRES_PASSWORD` in compose only matters when the data directory is first created. Changing it later does
  **not** change the existing role's password: that needs `ALTER ROLE` (step 3). The panel reads the password from
  `DATABASE_URL` [Unverified: exact variable layout in this compose file; check it while editing].

## Steps (about 1 minute of panel downtime)
1. Back up the compose file:
   ```bash
   sudo cp /opt/calagopus-panel/compose.yml /opt/calagopus-panel/compose.yml.bak-$(date +%Y%m%d-%H%M%S)
   ```
2. Make a new password without characters that need URL-escaping in `DATABASE_URL`:
   ```bash
   openssl rand -base64 36 | tr -d '/+=' | cut -c1-40
   ```
3. Set it on the role. `\password` prompts for it, so it never lands in shell history or `ps`:
   ```bash
   sudo docker exec -it calagopus-panel-db-1 psql -U panel -d panel
   ```
   then, at the `panel=#` prompt: `\password panel` (enter the new password twice), then `\q`.
4. Edit `/opt/calagopus-panel/compose.yml`: put the new password in `DATABASE_URL` (web service) and in
   `POSTGRES_PASSWORD` (db service), so both stay in sync.
5. Apply:
   ```bash
   cd /opt/calagopus-panel && sudo docker compose up -d
   ```
6. Check:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/settings   # 200
   sudo docker logs --since 2m calagopus-panel-web-1 | grep -i -E 'error|password' | head
   ```
   Then sign in on panel. and old. Run one backup by hand to be sure:
   `sudo systemctl start h0-backup.service && systemctl status h0-backup.service --no-pager` (the timer runs it
   daily at 04:30; the installed script is `/usr/local/sbin/h0-backup.sh`).

## Rollback
If the panel can't connect: put the old password back into step 3 (`\password panel`), restore the compose
backup (`sudo cp …compose.yml.bak-<ts> …compose.yml`) and `sudo docker compose up -d`.

## Don't
- Don't paste the password into chat, an AI session, an issue or a commit message.
- Don't `docker compose down -v`: `-v` deletes the database volume.
