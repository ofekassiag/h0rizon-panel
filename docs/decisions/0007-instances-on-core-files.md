# ADR 0007: Instances run on core APIs and marker files, not extension tables
Status: Accepted (agent, within the approved plan; no owner decision needed: no extension or infra change) · Date: 2026-11-12
Revises the *authority* and *install* parts of [ADR 0004](0004-multi-instance-symlink.md); the layout
(`instances/<slug>` + relative `active` symlink, one running at a time) is unchanged.

## Context
- ADR 0004 / plan.md made the egg variable `H0_ACTIVE` the source of truth and drove installs through
  `H0_INSTANCE`/`H0_SOFTWARE`/`H0_VERSION`, with metadata in an extension table `h0_instances`.
- Startup changes (variables, Docker image, command) are saved to the database at once, but **pushed to Wings in
  a batch every 5 s** (`Server::batch_sync`, shared/src/models/server/mod.rs + the 5 s interval in
  shared/src/database.rs, release-1.2.9).
- A **reinstall** makes Wings pull fresh configuration first (`sync_configuration(true)` in wings
  routes/api/servers/_server_/reinstall.rs, release-1.2.9), so an install would see new variables. A **power start
  does not** re-sync: it uses whatever Wings last received. So switching the active instance through an egg variable
  and then starting could boot the **previous** instance. (Corrected 2026-11-12: this ADR first said the race hit
  installs; reading the Wings source showed it hits starts.)
- A reinstall stops a running server itself but kills it after 30 s (`stop_with_kill_timeout(30s)`, same file).
- `files/write` is immediate and creates parent folders [Verified: wings
  application/src/routes/api/servers/_server_/files/write.rs, `async_create_dir_all`, release-1.2.9].
- Rule 6: reuse core first. Every extension rebuild restarts the panel and needs the owner.

## Decision
- **Marker files** in the server volume, written through the core files API:
  - `instances/<slug>/.h0/instance.json` — `{name, software, version, created}` from the panel; the installer adds
    `{build, java, installed}`.
  - `.h0/install` — the slug to install on the next reinstall; the installer deletes it when done.
  - `.h0/active` — the slug the launcher starts.
- **Egg** `H0rizon Minecraft (multi-instance)` (`deploy/eggs/h0rizon-minecraft/`): no variables. Startup is
  `sh .h0/boot.sh`; the installer (re)writes that launcher on every run. The launcher validates `.h0/active`,
  refuses a missing `start.sh`, swaps `active` atomically (`ln -sfn` + `mv -T`) and runs the instance's
  `.h0/start.sh`, which refuses a Java older than the instance needs.
- **Install** = stop the server gracefully if it runs (and wait for offline), write `instance.json`, write
  `.h0/install`, then `POST settings/install` with `truncate_directory: false, start_on_completion: false`. A
  reinstall with nothing queued changes nothing.
- **Switch** = stop and wait for offline, write `.h0/active`, `PUT startup/docker-image` to the instance's Java
  image when it differs, wait 7 s for the batch sync, start.
- **Delete** = move `instances/<slug>` to the trash; never the active one or one being installed. An install that
  never finished is dropped with it (`.h0/install` removed).
- Software: Paper (Fill v3, sha256), Purpur (v2, md5), Vanilla (Mojang piston-meta, sha1), Fabric (meta v2).
  Java comes from Mojang's per-version `javaVersion.majorVersion` (16 → 17).

## Consequences
- No extension routes, tables or panel restarts. Permissions are core ones: `files.read`/`files.read-content` to
  list, `files.create` + `settings.install` to install, `control.stop`/`control.start` (+ `startup.docker-image`
  when Java differs) to switch, `files.delete` to delete.
- Anyone with file access can edit the markers; the installer and launcher validate slugs and versions, and only
  write inside `instances/<slug>/` and `.h0/`.
- A Java image change is a 5 s batch away: if the start wins the race, the start script stops with a clear message
  and switching again fixes it.
- Truncating reinstalls (classic UI "delete all files") still wipe every instance; the egg description warns.
- Forge/NeoForge, proxies and per-instance resource limits are not covered.
- The setup wizard (Phase 6) and self-serve creation still need the extension (ADR 0005/0006).

## Rollback
Switch the server back to its previous egg (classic admin) and move `instances/<slug>/*` back to the root.
The H0rizon page then shows "This server doesn't use instances"; no data is touched.
