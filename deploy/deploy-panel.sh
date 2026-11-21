#!/usr/bin/env bash
# Deploy the H0rizon panel image (the Calagopus 1.2.9 fork, plan Phase C) to the live `web` service.
#
#   deploy/deploy-panel.sh            build (or reuse) h0rizon/panel:<HEAD sha>, check it, back up, switch, smoke test
#   DRY_RUN=1 deploy/deploy-panel.sh  everything up to the backup; prints what it would write; changes nothing live
#                                     (it may test uncommitted work; a real run needs the image inputs committed)
#
# Steps: clean tree, typecheck, lint, tests, build, secret scan, entry-script budget, image build, throwaway image
# check (deploy/image/check.sh), backup (h0-backup.sh: DB dump + compose, Wings config, Caddyfile), then the switch.
#
# The switch never edits /opt/calagopus-panel/compose.yml (it holds secrets). It writes only
# /opt/calagopus-panel/compose.override.yml, which Docker Compose merges automatically and which holds nothing but
# `services.web.image`. The previous override is kept as compose.override.yml.bak-<UTC>. Then `docker compose up -d
# web` recreates the panel container (game servers keep running: they belong to Wings). If the smoke test fails, the
# previous override is put back and `web` recreated again. deploy/rollback-panel.sh does the same by hand.
#
# The first real run is the fork cutover for :8000 (plan C3): from then on old.ofekassiag.com, which proxies straight
# to :8000, shows the H0rizon app instead of the stock UI. Only with the owner's OK (CLAUDE.md rules 2 and 8).
# Always run compose in /opt/calagopus-panel without `-f compose.yml`, or the override is ignored.
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
COMPOSE_DIR=/opt/calagopus-panel
OVERRIDE="$COMPOSE_DIR/compose.override.yml"
LOCAL=http://127.0.0.1:8000
SITE=https://panel.ofekassiag.com
BUDGET_KB=150   # entry script, gzip (REBUILD_PLAN §10)
TS=$(date -u +%Y%m%d-%H%M%S)
DRY_RUN=${DRY_RUN:-0}

cd "$REPO"
log() { echo "[deploy-panel] $*"; }

# 1. The image must come from committed code, so the tag names exactly what runs.
SHA=$(git rev-parse --short=12 HEAD)
if [ -n "$(git status --porcelain -- upstream web packages package.json package-lock.json tsconfig.base.json biome.json deploy/image)" ]; then
  if [ "$DRY_RUN" != "1" ]; then
    echo "uncommitted changes in the files the image is built from; commit first" >&2
    exit 1
  fi
  SHA="$SHA-dirty"   # a dry run may test uncommitted work; it never deploys it
fi
IMAGE="h0rizon/panel:$SHA"

# 2. The same checks as deploy-frontend.sh.
npm run -s typecheck
npm run -s lint
npm test --silent
npm run -s build
DIST="$REPO/web/dist"
if grep -rIlE 'c7sp_[A-Za-z0-9]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(ql)?://[^"'"'"' ]+:[^"'"'"' ]+@|(APP_ENCRYPTION_KEY|DATABASE_URL)["'"'"' ]*[:=]' \
  --exclude='*.map' "$DIST"; then
  echo "secret scan FAILED: the files above look like they contain a secret; not deploying" >&2
  exit 1
fi
ENTRY=$(grep -o '/_h0/index-[^"]*\.js' "$DIST/index.html" | head -1 || true)
[ -n "$ENTRY" ] || { echo "no entry script in index.html" >&2; exit 1; }
SIZE=$(gzip -9 -c "$DIST$ENTRY" | wc -c)
if [ "$SIZE" -gt $((BUDGET_KB * 1024)) ]; then
  echo "size budget FAILED: entry script is $((SIZE / 1024)) KB gzip (budget ${BUDGET_KB} KB)" >&2
  exit 1
fi
log "entry script $((SIZE / 1024)) KB gzip (budget ${BUDGET_KB} KB)"

# 3. Image: reuse it if this commit was built already, else build (long the first time).
if docker image inspect "$IMAGE" >/dev/null 2>&1; then
  log "image $IMAGE exists, reusing it"
else
  "$REPO/deploy/image/build.sh"
fi
docker image inspect "$IMAGE" >/dev/null

# 4. Throwaway check: own Postgres and Valkey, API paths compared with the live panel.
"$REPO/deploy/image/check.sh" "$IMAGE"

# What runs now, for the record and for the smoke test's path count.
CURRENT=$(docker inspect -f '{{.Config.Image}}' calagopus-panel-web-1 2>/dev/null || echo unknown)
LIVE_PATHS=$(curl -fsS --max-time 10 "$LOCAL/openapi.json" | python3 -I -c 'import json,sys; print(len(json.load(sys.stdin)["paths"]))')
log "live web runs $CURRENT ($LIVE_PATHS API paths)"

NEW_OVERRIDE="# Written by h0rizon-panel deploy/deploy-panel.sh at $TS (commit $SHA). Only the image; secrets stay in compose.yml.
services:
  web:
    image: $IMAGE
"
if [ "$DRY_RUN" = "1" ]; then
  log "DRY_RUN: would run h0-backup.sh, keep $OVERRIDE as .bak-$TS (if present), write:"
  printf '%s' "$NEW_OVERRIDE" | sed 's/^/    /'
  log "DRY_RUN: then: docker compose up -d web; smoke test; nothing changed"
  exit 0
fi

# 5. Backup before the switch (DB dump + compose.yml, Wings config, Caddyfile; root-only under /srv/backups/calagopus).
#    The override itself is kept as .bak-<UTC> below (h0-backup.sh doesn't tar it yet).
sudo /usr/local/sbin/h0-backup.sh

# 6. Switch.
PREV_BAK=""
web_image() {   # services.web.image only (`config --images web` lists every service's image)
  (cd "$COMPOSE_DIR" && sudo docker compose config --format json) 2>/dev/null \
    | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["services"]["web"]["image"])' 2>/dev/null || true
}
restore() {   # put the previous override back, recreate web, wait for it (the stock heavy image may recompile)
  if [ -n "$PREV_BAK" ]; then
    sudo cp -a "$PREV_BAK" "$OVERRIDE"
    sudo mv "$PREV_BAK" "${PREV_BAK/.bak-/.restored-}"   # so a later rollback-panel.sh doesn't pick it again
  else
    sudo rm -f "$OVERRIDE"
  fi
  echo "restoring web to $(web_image)" >&2
  (cd "$COMPOSE_DIR" && sudo docker compose up -d --no-deps web) || { echo "RESTORE FAILED: docker compose up; see deploy/rollback-panel.sh" >&2; return 1; }
  local i
  for i in $(seq 1 600); do curl -fsS -o /dev/null --max-time 2 "$LOCAL/api/settings" 2>/dev/null && break; sleep 1; done
  if curl -fsS -o /dev/null --max-time 10 "$LOCAL/api/settings"; then echo "restored: web answers again" >&2
  else echo "RESTORE INCOMPLETE: web is not answering after 10 minutes" >&2; return 1; fi
}

if sudo test -f "$OVERRIDE"; then
  PREV_BAK="$OVERRIDE.bak-$TS"
  sudo cp -a "$OVERRIDE" "$PREV_BAK"
fi
printf '%s' "$NEW_OVERRIDE" | sudo tee "$OVERRIDE.tmp" >/dev/null
sudo chmod 600 "$OVERRIDE.tmp"
sudo mv -f "$OVERRIDE.tmp" "$OVERRIDE"
if [ "$(web_image)" != "$IMAGE" ]; then
  echo "compose does not pick up $IMAGE; putting the previous override back" >&2
  restore || true
  exit 1
fi

log "switching web: $CURRENT -> $IMAGE"
if ! (cd "$COMPOSE_DIR" && sudo docker compose up -d --no-deps web); then
  echo "docker compose up FAILED: putting back $CURRENT" >&2
  restore || true
  exit 1
fi

# 7. Smoke test straight on the panel port (Caddy still serves the app files until the C3 Caddy change) and through
#    Caddy for the API. Migrations run on start: wait up to about 9 minutes for /api/settings.
smoke() {
  local i html js paths code
  for i in $(seq 1 180); do curl -fsS -o /dev/null --max-time 2 "$LOCAL/api/settings" 2>/dev/null && break; sleep 1; done
  curl -fsS -o /dev/null --max-time 10 "$LOCAL/api/settings" || { echo "  /api/settings not answering" >&2; return 1; }
  [ "$(docker inspect -f '{{.Config.Image}}' calagopus-panel-web-1)" = "$IMAGE" ] || { echo "  web is not on $IMAGE" >&2; return 1; }
  html=$(curl -fsS --max-time 10 "$LOCAL/") || return 1
  js=$(printf '%s' "$html" | grep -o '/_h0/[^"]*\.js' | head -1 || true)
  [ -n "$js" ] || { echo "  / on :8000 is not the H0rizon app" >&2; return 1; }
  curl -fsS -o /dev/null --max-time 10 "$LOCAL$js" || { echo "  $js not served" >&2; return 1; }
  paths=$(curl -fsS --max-time 10 "$LOCAL/openapi.json" | python3 -I -c 'import json,sys; print(len(json.load(sys.stdin)["paths"]))')
  [ "$paths" -ge "$LIVE_PATHS" ] || { echo "  $paths API paths, was $LIVE_PATHS" >&2; return 1; }
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$LOCAL/api/client/h0rizon/market/categories" || true)
  case "$code" in 401|403) ;; *) echo "  extension route answered $code" >&2; return 1;; esac
  curl -fsS -o /dev/null --max-time 10 "$SITE/api/settings" || { echo "  $SITE/api/settings not answering" >&2; return 1; }
  curl -fsS -o /dev/null --max-time 10 "$SITE/" || { echo "  $SITE/ not answering" >&2; return 1; }
}
if ! smoke; then
  echo "smoke test FAILED: putting back $CURRENT" >&2
  restore || true
  exit 1
fi
log "deployed $IMAGE (was $CURRENT; previous override: ${PREV_BAK:-none, stock compose})"
log "roll back with: deploy/rollback-panel.sh"
