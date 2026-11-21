#!/usr/bin/env bash
# Put the live `web` service back on an earlier panel image (counterpart of deploy/deploy-panel.sh).
#
#   deploy/rollback-panel.sh                  the image before the last deploy (newest compose.override.yml.bak-*);
#                                             run it again to step back further
#   deploy/rollback-panel.sh stock            the stock calagopus/panel:1.2.9-heavy setup from compose.yml
#                                             (removes the override; the bind-mounted extension zip is used again)
#   deploy/rollback-panel.sh <image:tag>      a specific local image, e.g. h0rizon/panel:40a6013a1b2c
#
# Run compose in /opt/calagopus-panel without `-f compose.yml`, or the override is ignored.
# Only /opt/calagopus-panel/compose.override.yml changes (compose.yml, which holds secrets, is never touched). The
# override in use is kept as compose.override.yml.rolledback-<UTC> before anything changes.
set -euo pipefail
COMPOSE_DIR=/opt/calagopus-panel
OVERRIDE="$COMPOSE_DIR/compose.override.yml"
LOCAL=http://127.0.0.1:8000
TS=$(date -u +%Y%m%d-%H%M%S)
target="${1:-previous}"
log() { echo "[rollback-panel] $*"; }

CURRENT=$(docker inspect -f '{{.Config.Image}}' calagopus-panel-web-1 2>/dev/null || echo unknown)
case "$target" in previous|stock) ;; *)
  docker image inspect "$target" >/dev/null 2>&1 || { echo "no local image $target" >&2; exit 1; } ;;
esac
if sudo test -f "$OVERRIDE"; then sudo cp -a "$OVERRIDE" "$OVERRIDE.rolledback-$TS"; fi

case "$target" in
  previous)
    bak=$(sudo sh -c "ls -1 '$OVERRIDE'.bak-* 2>/dev/null | sort | tail -n 1" || true)   # newest by its UTC name
    if [ -n "$bak" ]; then
      sudo cp -a "$bak" "$OVERRIDE"
      sudo mv "$bak" "${bak/.bak-/.restored-}"   # so the next rollback steps further back
      log "restored $(basename "$bak")"
    else
      sudo rm -f "$OVERRIDE"
      log "no earlier override: back to the stock compose.yml image"
    fi
    ;;
  stock)
    sudo rm -f "$OVERRIDE"
    ;;
  *)
    printf '# Written by h0rizon-panel deploy/rollback-panel.sh at %s. Only the image; secrets stay in compose.yml.\nservices:\n  web:\n    image: %s\n' \
      "$TS" "$target" | sudo tee "$OVERRIDE.tmp" >/dev/null
    sudo chmod 600 "$OVERRIDE.tmp"
    sudo mv -f "$OVERRIDE.tmp" "$OVERRIDE"
    ;;
esac

WANT=$( (cd "$COMPOSE_DIR" && sudo docker compose config --format json) \
  | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["services"]["web"]["image"])' || echo "unknown (compose config failed)")
log "switching web: $CURRENT -> $WANT"
(cd "$COMPOSE_DIR" && sudo docker compose up -d --no-deps web)

# The stock heavy image may recompile the extension on start if its binary cache misses: wait up to 10 minutes.
for _ in $(seq 1 600); do curl -fsS -o /dev/null --max-time 5 "$LOCAL/api/settings" 2>/dev/null && break; sleep 1; done
if curl -fsS -o /dev/null --max-time 10 "$LOCAL/api/settings"; then
  log "web runs $(docker inspect -f '{{.Config.Image}}' calagopus-panel-web-1) and /api/settings answers"
else
  echo "web runs $(docker inspect -f '{{.Config.Image}}' calagopus-panel-web-1) but /api/settings is not answering yet; check: cd $COMPOSE_DIR && sudo docker compose logs --tail 50 web" >&2
  exit 1
fi
