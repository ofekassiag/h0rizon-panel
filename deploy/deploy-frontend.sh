#!/usr/bin/env bash
# Build the SPA and publish it atomically to /srv/h0rizon-panel/current (served by Caddy on panel.ofekassiag.com).
# Rollback: deploy/rollback-frontend.sh [release-id]
set -euo pipefail
ROOT=/srv/h0rizon-panel
REPO=$(cd "$(dirname "$0")/.." && pwd)
ID=$(date -u +%Y%m%d-%H%M%S)

cd "$REPO/frontend"
npm run -s typecheck
npm test --silent
npm run -s build

# Refuse to publish a bundle that contains anything secret-shaped (plan.md §40 #10): Calagopus API keys,
# private keys, connection strings, or the panel's env variable names followed by a value.
if grep -rIlE 'c7sp_[A-Za-z0-9]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(ql)?://[^"'"'"' ]+:[^"'"'"' ]+@|(APP_ENCRYPTION_KEY|DATABASE_URL)["'"'"' ]*[:=]' \
  --exclude='*.map' dist/; then
  echo "secret scan FAILED: the files above look like they contain a secret; not deploying" >&2
  exit 1
fi

mkdir -p "$ROOT/releases/$ID"
cp -a dist/. "$ROOT/releases/$ID/"
find "$ROOT/releases/$ID" -name '*.map' -delete          # no source maps in production
# Carry over the previous release's hashed assets (never overwrite) so tabs still running the old
# index.html can lazy-load their chunks after the swap. Names are content-hashed, so no conflicts.
# Only assets from the last 2 days are carried (older tabs reload on a chunk error anyway), so the
# folder doesn't grow forever.
PREV=$(readlink "$ROOT/current" || true)
if [ -d "$ROOT/current/_h0" ]; then
  (cd "$ROOT/current/_h0" && find . -type f -mtime -2 ! -name '*.map' -print0 |
    xargs -0 -r cp -an --parents -t "$ROOT/releases/$ID/_h0/") 2>/dev/null || true
fi
chmod -R a+rX "$ROOT/releases/$ID"

ln -sfn "releases/$ID" "$ROOT/.current.tmp" && mv -Tf "$ROOT/.current.tmp" "$ROOT/current"

# Smoke test through Caddy: index.html is served and its entry script loads; otherwise roll back.
smoke() {
  local html js
  html=$(curl -fsS --max-time 10 https://panel.ofekassiag.com/) || return 1
  js=$(printf '%s' "$html" | grep -o '/_h0/[^"]*\.js' | head -1)
  [ -n "$js" ] || return 1
  curl -fsS --max-time 10 -o /dev/null "https://panel.ofekassiag.com$js" || return 1
}
if ! smoke; then
  if [ -n "$PREV" ]; then
    ln -sfn "$PREV" "$ROOT/.current.tmp" && mv -Tf "$ROOT/.current.tmp" "$ROOT/current"
    echo "smoke test FAILED: rolled back to $PREV" >&2
  else
    echo "smoke test FAILED (no previous release to roll back to)" >&2
  fi
  exit 1
fi
echo "deployed $ID"

# keep the 5 newest releases
ls -1dt "$ROOT"/releases/*/ | tail -n +6 | xargs -r rm -rf
