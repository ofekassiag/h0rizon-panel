#!/usr/bin/env bash
# Point /srv/h0rizon-panel/current at a previous release (default: the one before current).
set -euo pipefail
ROOT=/srv/h0rizon-panel
CUR=$(basename "$(readlink -f "$ROOT/current")")
TARGET=${1:-$(ls -1t "$ROOT/releases" | grep -vx "$CUR" | head -1)}
[ -d "$ROOT/releases/$TARGET" ] || { echo "no release $TARGET"; ls -1t "$ROOT/releases"; exit 1; }
ln -sfn "releases/$TARGET" "$ROOT/.current.tmp" && mv -Tf "$ROOT/.current.tmp" "$ROOT/current"
echo "current: $CUR -> $TARGET"
