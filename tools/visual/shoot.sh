#!/usr/bin/env bash
# Screenshots of the LIVE panel with every /api call answered by fixtures (nothing reaches Calagopus).
set -euo pipefail
cd "$(dirname "$0")"
out="${1:?outdir}"; mkdir -p "$out"
LD_LIBRARY_PATH="$PWD/.cache/debs/root/usr/lib/aarch64-linux-gnu" node shoot.mjs "$out" "${2:-}"
