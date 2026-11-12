# Runbook: switch Calagopus to `:heavy` and install `com.ofekassiag.h0rizon`

> **Status: done 2026-11-11** with the owner's approval, by an agent session: image switched to
> `calagopus/panel:1.2.9-heavy` (compose backup `compose.yml.bak-20261111-194539`) and the extension installed at
> 20:15 UTC [Verified 2026-11-12: `docker ps`, extension route answers 401, installed zip = `extension/dist/`].
> Keep this page for **rebuilding the extension** (step 4) and for rollback. Any rerun still needs the owner's
> approval (CLAUDE.md rule 2). Every step is reversible. How the extension works: [HOW_IT_WORKS.md §6](../HOW_IT_WORKS.md#6-the-h0rizon-extension). Sources: docs /docs/panel/extensions/switching-to-the-heavy-image and
> /docs/panel/extensions/installing-extensions [Verified 2026-11-09].

## What changes and what doesn't
- **Changes:** the `web` service image goes from `calagopus/panel:latest` (1.2.9, digest
  `sha256:62a2cec11718a686351397567aa483855748557dce1713a9182aa4454e775cd0`) to **`calagopus/panel:1.2.9-heavy`**.
  Pin the version tag; plain `:heavy` floats to the newest release. Four `./build/*` volumes are added.
- **Unchanged:** Postgres, Valkey, data volumes, `APP_ENCRYPTION_KEY` (must stay byte-identical), Wings and
  game servers (Wings runs natively under systemd). The SPA needs no redeploy because it feature-detects the extension.
- **Downtime:** the panel API (panel. and old.) is down while the container restarts and compiles. Game
  servers keep running. [U] How long a Wings→panel callback outage is tolerated (e.g. backup completion
  reports) is unverified, so pick a quiet time.
- **Host load:** extension builds compile Rust. Cargo picks min(RAM/2 GiB, CPUs) = 4 jobs on this 4-vCPU
  host, which competes with the Minecraft server. Set `CARGO_BUILD_JOBS=2` (honoured by the heavy image).

## 0. Preflight (read-only)
```bash
sudo docker image inspect calagopus/panel:latest --format '{{index .RepoDigests 0}}'   # record for rollback
curl -s http://127.0.0.1:8000/openapi.json | head -c 300                                # version 1.2.9
df -h /opt /var/lib/docker                                                               # heavy image is several GB
```
Optionally verify the extension compiles first (needs owner OK to run build scripts): see `extension/README.md`.

## 1. Backups
```bash
sudo /usr/local/sbin/h0-backup.sh                       # pg_dump + config tarball → /srv/backups/calagopus
sudo cp -a /opt/calagopus-panel/compose.yml /opt/calagopus-panel/compose.yml.bak-$(date -u +%Y%m%dT%H%M%SZ)
```

## 2. Edit `/opt/calagopus-panel/compose.yml` (`web` service only)
```diff
-    image: calagopus/panel:latest
+    image: calagopus/panel:1.2.9-heavy
     environment:
+      CARGO_BUILD_JOBS: "2"
     volumes:
       ...existing mounts unchanged...
+      - ./build/binaries:/app/binaries
+      - ./build/translations:/app/translations
+      - ./build/extensions:/app/extensions
+      - ./build/extension-migrations:/app/repo/database/extension-migrations
```
Never touch `APP_ENCRYPTION_KEY` or any other variable. (The compose uses inline env; edit with redaction-safe tools.)

## 3. Switch
```bash
cd /opt/calagopus-panel && sudo docker compose pull web && sudo docker compose up -d
sudo docker compose logs -f web            # wait for the webserver to listen
curl -s -o /dev/null -w '%{http_code}\n' https://panel.ofekassiag.com/api/settings   # 200
```
Check that panel. (SPA) and old. (stock UI) both work and that a server console connects.

## 4. Install the extension
```bash
python3 /home/ubuntu/h0rizon-panel/extension/package.py
sudo cp /home/ubuntu/h0rizon-panel/extension/dist/com_ofekassiag_h0rizon.c7s.zip \
        /opt/calagopus-panel/build/extensions/com_ofekassiag_h0rizon.c7s.zip
cd /opt/calagopus-panel && sudo docker compose restart web
```
Watch **old.ofekassiag.com → Admin → Extensions → View build logs**. Then verify:
```bash
# 401 = route exists (auth required); 404 = extension not loaded
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8000/api/client/h0rizon/minecraft/profiles/_
```
In the SPA: the console's Runtime card shows Players/Version/MOTD while the server runs, and Players →
Operators → "Add operator" works with the server stopped.

## Rollback
- **Extension only:** delete `build/extensions/com_ofekassiag_h0rizon.c7s.zip`, then `docker compose restart web`.
  If the frontend bundle broke: `docker compose down && sudo rm -r build/binaries && docker compose up -d --force-recreate`.
- **Image:** restore the compose backup (or set `image: calagopus/panel@sha256:62a2…`), then
  `docker compose down && docker compose up -d`. The stock image ignores `./build/*`.
- **Data:** the extension v0.1 has no migrations. If anything is wrong in the DB, restore the step-1 dump.
