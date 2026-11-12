# Runbook: install extension v0.3 (player history, includes v0.2 self-serve)

**Status:** built and tested, **not installed** (2026-11-12). Installing needs the owner's go-ahead in the
conversation (CLAUDE.md rule 2): it restarts the panel API (about the same as the 2026-11-11 install) and adds four
database tables (two from v0.2, two from v0.3). Game servers keep running. Decision and reasoning:
[ADR 0008](../decisions/0008-server-side-player-history.md). The H0rizon console chart falls back to the browser
recording until v0.3 is installed.

## What v0.3 adds (on top of v0.2)
| Piece | What |
|---|---|
| Background task `h0_player_history` | once a minute pings every running server (not suspended, installing or moving; has a primary allocation) through the Wings tunnel: 8 at a time, 3 s timeout. Stores the peak player count per 5-minute bucket. A stopped server records nothing (a gap). Deletes rows older than 30 days once an hour. Also refreshes the console status cache. |
| `GET /api/client/servers/{server}/h0rizon/minecraft/players/history?start&end&points` | `control.read-console`. `start`/`end` RFC 3339, at most 7 days apart (else 400); `points` 1-200 (default 200, larger lowered). Returns `{"points":[{"start":"<RFC3339 UTC>","players":int,"max_players":int}]}`, ascending, only buckets with data. |
| `GET`/`PUT /api/admin/h0rizon/player-history` | admins (`servers.read` / `servers.update`); body and reply `{"enabled": bool}`. Default **on**. Off = the task stops pinging, stored data stays. |

Tables (migration `20261113000000_h0_playerhistory`, additive): `h0_player_samples` (server_uuid, bucket, players,
max_players; counts only, no names; rows go with their server) and `h0_settings` (one row). Cost: one tunnel ping per
running server per minute.

## Checked before packaging (2026-11-12)
- `cargo check --tests`: 0 errors, 0 warnings; `cargo test`: 14 passed (new: bucketing, stopped server records
  nothing, 30-day retention, point width, peak-keeping downsampling).
- Migration and every query run on a throwaway Postgres 18 with stub core tables: the target query (skips
  INSTALLING servers, uses `ip_alias` else the IP), upsert keeps the higher peak, range query, retention delete,
  setting default on and update, `down.sql` drops both tables.
- The task has no `unwrap`/`expect`/indexing; failures are logged and the loop runs again.
- [Unverified until installed] the full compile in the heavy image (same crate, same pinned source), the task
  actually running (check the log line below), `rustfmt`/`clippy` (components not installed on this host).

## Steps (owner approval first)
1. **Backup**:
   ```bash
   sudo /usr/local/sbin/h0-backup.sh
   ```
2. **Install**:
   ```bash
   sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon-v0.3.c7s.zip \
           /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
   cd /opt/calagopus-panel && sudo docker compose restart web
   ```
   Expect `applying extension migration` for both `h0_selfserve` and `h0_playerhistory`, then
   `com.ofekassiag.h0rizon initialized`.
3. **Verify** (after 6+ minutes with a running server):
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/admin/h0rizon/player-history   # 401 (exists)
   sudo docker compose -f /opt/calagopus-panel/compose.yml exec postgres psql -U postgres -c \
     "select server_uuid, bucket, players, max_players from h0_player_samples order by bucket desc limit 5"
   ```
   (adjust the service/user names to compose.yml; read it redacted). In the panel the console chart's players line
   should lose "(seen by this browser)".

## Rollback
- **Stop recording only**: `PUT /api/admin/h0rizon/player-history` with `{"enabled": false}` (data stays).
- **Back to v0.2**: copy `dist/com_ofekassiag_h0rizon-v0.2.c7s.zip` over the installed zip, `docker compose restart web`
  (the new tables stay, unused). Back to v0.1: `dist/com_ofekassiag_h0rizon-v0.1-installed.c7s.zip`.
- **Remove the tables too**: classic admin → Extensions → H0rizon → remove with "remove migrations" (`down.sql`),
  then reinstall an older zip. Or restore the step-1 dump.

## Notes
- If the task ever panics, Calagopus ends it until the next panel restart; the code avoids panics, and a gap in the
  chart plus a "background task panicked" log line is how it would show.
- The task runs only on the primary panel instance (`APP_PRIMARY`), as does everything here today.
- With hundreds of servers raise the interval or concurrency (constants at the top of `src/playerhistory.rs`).
