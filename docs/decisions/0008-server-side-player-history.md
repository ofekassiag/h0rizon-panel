# ADR 0008: Record player counts on the server (extension v0.3)
Status: **Accepted, extension built (v0.3), not installed** · Date: 2026-11-12 · Owner approved building it with the suggested defaults on 2026-11-12; installing still needs their go-ahead. Runbook: [extension-v0.3-player-history.md](../runbooks/extension-v0.3-player-history.md).
Supersedes, once installed, the browser-only recording in D-019.

## Context
- The console chart shows players over time (owner request 2026-11-12). Today the browser records them
  (`frontend/src/lib/minecraft/playerHistory.ts`, localStorage): the line has gaps whenever no panel tab was open,
  and every browser sees different data.
- Calagopus `resources/history` has CPU, memory, disk and network, but no player counts. [Verified: live openapi.json]
- The extension already pings a server's own primary allocation through the Wings tunnel for
  `GET …/h0rizon/minecraft/status` (`routes/server.rs`, Server List Ping, cached 10 s).
- Extensions can run periodic jobs: `Extension::initialize_background_tasks` → `BackgroundTaskBuilder::add_task(name,
  loop_fn)`. The loop function is called again after each return (it must sleep itself), runs **only on the primary
  panel instance**, an `Err` is logged and the loop continues, a **panic ends the task for good**.
  [Verified: calagopus-panel `release-1.2.9`, `shared/src/extensions/background_tasks.rs`, `mod.rs:329`]
- Extension v0.2 (self-serve) is built but not installed. Anything new ships as v0.3, which includes v0.2.

## Decision

Built as written below, with these specifics: the history route returns `{"points":[{"start","players","max_players"}]}` (only buckets with data); the admin switch is `GET|PUT /api/admin/h0rizon/player-history` (`{"enabled":bool}`); the shared status cache entry is refreshed by the task but keeps its 10 s TTL, so the console's own request still pings when the entry is older than 10 s.
1. **Table** (new migration, additive, core tables untouched):
   ```sql
   CREATE TABLE h0_player_samples (
       server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
       bucket timestamp NOT NULL,          -- start of a 5-minute bucket (UTC)
       players integer NOT NULL CHECK (players >= 0),   -- peak seen in the bucket
       max_players integer NOT NULL CHECK (max_players >= 0),
       PRIMARY KEY (server_uuid, bucket)
   );
   ```
   Counts only, no player names (nothing personal is stored). About 8,600 rows per server per month.
2. **Background task `h0_player_history`**, once a minute:
   - List servers that aren't suspended, installing or transferring and have a primary allocation [Proposed:
     the exact core query/model call is to be checked against 1.2.9 before writing it].
   - Ping each through the same tunnel code as the status route, at most 8 at a time, 3 s timeout each. A stopped
     server fails fast and records nothing (a gap means offline or unknown).
   - Upsert into the 5-minute bucket keeping the higher count:
     `ON CONFLICT (server_uuid, bucket) DO UPDATE SET players = GREATEST(h0_player_samples.players, EXCLUDED.players)`.
   - Store the result in the status cache too, so the console's status route reuses it instead of pinging again.
   - Once an hour, delete rows older than the retention (30 days).
   - No `unwrap`/`expect` in the loop (a panic would stop recording until the next panel restart); every error
     becomes `Err` and the loop sleeps and retries.
   - The ping code moves from `routes/server.rs` into a shared function used by the route and the task.
3. **Route** `GET /api/client/servers/{server}/h0rizon/minecraft/players/history?start&end&points`
   (permission `control.read-console`, same as the status route): peak players and slots per bucket, at most
   7 days and 200 points, same shape as core's history so the chart can line them up.
4. **Setting**: `h0_settings.player_history_enabled` (default **on**) with a switch on the admin self-serve page,
   so an admin can stop the pings.
5. **Frontend**: the chart asks the new route first. On 404 (extension older than v0.3) it falls back to the browser
   recording. The legend drops "(seen by this browser)" when the data comes from the server. The browser recorder
   stays as the fallback and is removed later.

## Consequences
- The line becomes complete and the same for everyone, from the moment v0.3 is installed (there is no older data).
- Cost: one tunnel and status ping per running server per minute. Fine for this node, which has a handful of
  servers. With hundreds of servers the interval or concurrency would need to grow.
- The panel restarts once during install, about as long as the 2026-11-11 install (game servers keep running),
  and v0.2's self-serve tables come with it (self-serve stays **off** until an admin enables it).

## Work and checks (before asking to install)
1. Extension: migration, shared ping function, task, route, setting; `cargo check --tests`, unit tests for
   bucketing, retention and the "fails fast when stopped" path; migration and queries against a throwaway Postgres
   with stub core tables (as done for v0.2).
2. Frontend: route client and fallback, tests for both paths, real-browser check with the route mocked.
3. Package v0.3 with `extension/package.py`; write the runbook `docs/runbooks/extension-v0.3-player-history.md`
   (backup, install, verify, rollback).

## Rollback
- Switch the setting off (pings stop, data stays), or reinstall v0.2/v0.1 from `extension/dist/` (the task and
  route disappear; the chart falls back to the browser). `down.sql` drops `h0_player_samples` and `h0_settings`.

## Questions for the owner
- Keep data for **30 days**? (Longer is cheap; the chart shows up to 7 days today.)
- Sample **every minute** into 5-minute buckets, or less often?
- Also record **who** was online (names from the ping sample)? That would allow "who played when", but it stores
  personal data and servers often hide or fake the sample. The plan says no.
- OK that installing v0.3 also installs v0.2 (self-serve, off by default)?
