#!/usr/bin/env bash
# H0rizon nightly backup: Calagopus Postgres dump + panel/wings config (contains APP_ENCRYPTION_KEY).
# Installed to /usr/local/sbin/h0-backup.sh, run by h0-backup.timer. Output is root-only (0700/0600).
set -euo pipefail
umask 077
DEST=/srv/backups/calagopus
KEEP_DAYS=${KEEP_DAYS:-14}
TS=$(date +%Y%m%d-%H%M%S)
mkdir -p "$DEST/db" "$DEST/config"
chmod 700 /srv/backups "$DEST"

# 1. Database (custom format, restorable with pg_restore)
docker exec calagopus-panel-db-1 pg_dump -U panel -d panel -Fc > "$DEST/db/panel-$TS.dump.tmp"
mv "$DEST/db/panel-$TS.dump.tmp" "$DEST/db/panel-$TS.dump"

# 2. Config + encryption key (keep separate from DB dumps when copying off-host)
#    compose.override.yml (the panel image, written by deploy-panel.sh) only exists once the fork is deployed.
files=(/opt/calagopus-panel/compose.yml /etc/calagopus-wings/config.yml /etc/caddy/Caddyfile)
[ -f /opt/calagopus-panel/compose.override.yml ] && files+=(/opt/calagopus-panel/compose.override.yml)
tar -czf "$DEST/config/config-$TS.tar.gz" "${files[@]}" 2>/dev/null

# 3. Retention
find "$DEST/db" "$DEST/config" -type f -mtime +"$KEEP_DAYS" -delete
echo "h0-backup ok $TS db=$(du -h "$DEST/db/panel-$TS.dump" | cut -f1)"
