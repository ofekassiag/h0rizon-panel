#!/usr/bin/env bash
# Deploy the new H0rizon web app (web/) to /srv/h0rizon-panel (CLAUDE.md rule 10). Steps: typecheck, lint, all tests,
# build, secret scan, size budget, copy to releases/<UTC time>/, keep 2 days of old hashed assets for open tabs,
# atomic swap of `current`, smoke test through Caddy, auto-rollback on failure. No restart, no downtime.
#
# Since v1 was retired (2026-11-15, D-024) Caddy redirects panel. to old. instead of serving files. Until the owner
# approves putting the static-site block back (REBUILD_PLAN M1, deploy/caddy/README.md), this script stops before the
# swap, so nothing changes on the live site.
set -euo pipefail
ROOT=/srv/h0rizon-panel
REPO=$(cd "$(dirname "$0")/.." && pwd)
ID=$(date -u +%Y%m%d-%H%M%S)
SITE=https://panel.ofekassiag.com
BUDGET_KB=150   # entry script, gzip (REBUILD_PLAN §10)

cd "$REPO"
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

ENTRY=$(grep -o '/_h0/index-[^"]*\.js' "$DIST/index.html" | head -1)
[ -n "$ENTRY" ] || { echo "no entry script in index.html" >&2; exit 1; }
SIZE=$(gzip -9 -c "$DIST$ENTRY" | wc -c)
if [ "$SIZE" -gt $((BUDGET_KB * 1024)) ]; then
  echo "size budget FAILED: entry script is $((SIZE / 1024)) KB gzip (budget ${BUDGET_KB} KB)" >&2
  exit 1
fi
echo "entry script $((SIZE / 1024)) KB gzip (budget ${BUDGET_KB} KB)"

# Is Caddy serving the static site? In redirect mode (v1 retired) the root answers 302 to old.
CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$SITE/" || true)
REDIRECT=0
if [ "$CODE" = "302" ] || [ "$CODE" = "301" ]; then
  if [ "${GO_LIVE:-0}" != "1" ]; then
    echo "panel. is in redirect mode (v1 retired). Build and tests passed; nothing deployed." >&2
    echo "Going live needs the owner-approved Caddy static-site block (REBUILD_PLAN M1, deploy/caddy/README.md)." >&2
    echo "For that one-time switch: GO_LIVE=1 $0, then change Caddy, then smoke-test." >&2
    exit 2
  fi
  REDIRECT=1   # GO_LIVE: stage the release now (nobody is served from it yet), Caddy is switched afterwards
fi

mkdir -p "$ROOT/releases/$ID"
cp -a "$DIST/." "$ROOT/releases/$ID/"
find "$ROOT/releases/$ID" -name '*.map' -delete          # no source maps in production
PREV=$(readlink "$ROOT/current" || true)
if [ -d "$ROOT/current/_h0" ]; then
  (cd "$ROOT/current/_h0" && find . -type f -mtime -2 ! -name '*.map' -print0 |
    xargs -0 -r cp -an --parents -t "$ROOT/releases/$ID/_h0/") 2>/dev/null || true
fi
chmod -R a+rX "$ROOT/releases/$ID"

ln -sfn "releases/$ID" "$ROOT/.current.tmp" && mv -Tf "$ROOT/.current.tmp" "$ROOT/current"

smoke() {
  local html js
  html=$(curl -fsS --max-time 10 "$SITE/") || return 1
  js=$(printf '%s' "$html" | grep -o '/_h0/[^"]*\.js' | head -1)
  [ -n "$js" ] || return 1
  curl -fsS --max-time 10 -o /dev/null "$SITE$js" || return 1
}
if [ "$REDIRECT" = "1" ]; then
  [ -f "$ROOT/current/index.html" ] && grep -q '/_h0/index-' "$ROOT/current/index.html" || { echo "staged release looks broken" >&2; exit 1; }
  echo "staged $ID (panel. still redirects; switch Caddy next, then: curl -sI $SITE/)"
  exit 0
fi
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

# Keep 5 releases. Pruning never fails a deploy that already passed its smoke test (some old v1 releases have
# root-owned folders this user can't delete).
ls -1dt "$ROOT"/releases/*/ | tail -n +6 | xargs -r rm -rf 2>/dev/null ||
  echo "note: some old releases could not be pruned (permissions); the deploy itself succeeded"
