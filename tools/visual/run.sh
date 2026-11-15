#!/usr/bin/env bash
# Run one check script with the unpacked Chromium libraries: ./run.sh ds.mjs out/
set -euo pipefail
cd "$(dirname "$0")"
FONTCONFIG_FILE="$PWD/.cache/fonts.conf" LD_LIBRARY_PATH="$PWD/.cache/debs/root/usr/lib/$(uname -m)-linux-gnu" node "$@"
