# Infrastructure inventory: 2026-11-09 (read-only discovery)
All values verified on the host. Secrets are redacted. Summary tables are in
[docs/SOURCE_OF_TRUTH.md §2](../docs/SOURCE_OF_TRUTH.md#2-environment-facts-verified-2026-11-09).

## Panel compose (`/opt/calagopus-panel/compose.yml`, root:600)
- **web**: `calagopus/panel:latest`, ports `127.0.0.1:8000:8000`.
  - Env: TZ, REDIS_URL, DATABASE_URL (secret), DATABASE_MIGRATE=true, PORT=8000, APP_DEBUG=false, APP_LOG_DIRECTORY, APP_PRIMARY=true, APP_ENABLE_WINGS_PROXY=true, APP_TRUSTED_PROXIES=172.18.0.1, APP_ENCRYPTION_KEY (secret), APP_USE_DECRYPTION_CACHE=true, APP_USE_INTERNAL_CACHE=true.
  - DNS: 1.1.1.1 / 8.8.8.8 / 9.9.9.9. `extra_hosts host.docker.internal:host-gateway`.
- **db**: `calagopus/pgautoupgrade:18-alpine`, POSTGRES_USER=panel, POSTGRES_DB=panel, PGDATA=/data, `./postgres:/data`.
- **cache**: `calagopus/valkey:latest`, `--protected-mode no --save 60 1`, `./cache:/data`.
- Bind mounts: `./data:/var/lib/calagopus` (empty), `./logs:/var/log/calagopus`.
- Networks: `calagopus-panel_default` (172.18.0.0/16, gateway = trusted proxy), `calagopus_nw` (Wings).
- Image created 2026-11-08T20:22:56Z. Entrypoint `/usr/bin/panel-rs`.

## Wings (`wings.service`, root)
- Drop-in `/etc/systemd/system/wings.service.d/proxy.conf` sets `CALAGOPUS_API_HOST=127.0.0.1` and `CALAGOPUS_API_TRUSTED_PROXIES=["127.0.0.1"]`.
- Config keys:
  - uuid `8b8036c3-97fc-491f-ac84-25e0ecf17f39`, token (secret), remote https://panel.ofekassiag.com
  - api 127.0.0.1:8080 with ssl off; sftp 0.0.0.0:2022 with password auth and shell enabled
  - system.user 994:984, root_directory /var/lib/calagopus-wings, backup mounting `.backups`, backup format tar_gz
  - docker network calagopus_nw (IPv4 + IPv6 fdba:17c8:6c95::/64), delete_container_on_stop true
- Logs: `/var/log/calagopus-wings/`, with logrotate `/etc/logrotate.d/wings`.

## Game container a4ed0a21-1109-40ff-bce3-88609a33ca0b
- Mounts:
  - `volumes/<uuid>` → `/home/container` (rw)
  - vmounts machine-id and product_uuid (ro)
  - tmpfs `/tmp` (100M) and `/home/container/.trash` (ro)
- User 994:984, WorkingDir `/home/container`, entrypoint `tini -g -- /entrypoint.sh`, memory limit 5.25 GiB.
- Env: SERVER_PORT, STARTUP, SERVER_IP, DL_PATH, BUILD_NUMBER, SERVER_JARFILE, MINECRAFT_VERSION, SERVER_MEMORY, JAVA_HOME… (Paper-egg variables).
- Files: Paper and Fabric files together (`server.jar`, `fabric-server1.jar`, `plugins/`, `mods/`, `world/`…), owner 994:984, no symlinks.

## Caddy (`/etc/caddy/Caddyfile`)
- `panel.ofekassiag.com` → `reverse_proxy 127.0.0.1:8000`.
  - Request body limit 128MiB, except `/api/remote/backups/*`.
  - Headers: Referrer-Policy same-origin, Permissions-Policy.
- `node.ofekassiag.com` → `reverse_proxy 127.0.0.1:8080`, with nosniff and same-origin headers.
- No site for `old.` or the apex.

## Ports and firewall
- **Listening ports:**

  | Port | Service | Bound to |
  |---|---|---|
  | 22 | ssh | all interfaces |
  | 80/443 (tcp+udp) | caddy | all interfaces |
  | 2019 | caddy admin | localhost |
  | 8000 | panel | localhost |
  | 8080 | wings | localhost |
  | 2022 | sftp | all interfaces |
  | 25565 | game (docker) | all interfaces |
  | 3306 | mariadb | all interfaces |
  | 111 | rpcbind | all interfaces |

- **ufw allow rules:** 22, 80, 443, 3306, 8080, 2022, 8443.

## Backups
- `/srv/backups`:
  - `minecraft-b788…-20261109.tar.gz` (3.2G)
  - `pelican-database-20261109.sqlite`
  - `minecraft-server-settings.json`
  - `calagopus-fresh-a4ed0a21-…/` (224M)
- No cron or timer backups.

## Leftovers
`~/pelican/compose.yml` (not running), `/root/panel.tar.gz`, php8.3-fpm, mariadb, certbot.

## Not inspected
Contents of `/opt/calagopus-panel/postgres` (permission denied as ubuntu; not retried).
