#!/usr/bin/env bash
# Real-browser checks without sudo or system changes: Playwright's Chromium plus its shared libraries unpacked
# from `apt-get download` into .cache (nothing installed system-wide). Safe to re-run.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .cache/debs
[ -d node_modules/playwright ] || npm i --no-save --no-package-lock playwright@1.48.2 >/dev/null
npx playwright install chromium >/dev/null 2>&1 || true   # host-deps check fails; the binary is still downloaded
cd .cache/debs
if [ ! -d root ]; then
  apt-get download libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libxcomposite1 libxdamage1 libxfixes3 \
    libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2t64 libatspi2.0-0t64 libavahi-common3 libavahi-client3 \
    libxrender1 libthai0 libharfbuzz0b libxcb-render0 libxcb-shm0 libpixman-1-0 libxi6 libdatrie1 libgraphite2-3 \
    libpangocairo-1.0-0 libpangoft2-1.0-0 libfribidi0 libxkbcommon0 libfontconfig1 libfreetype6 fontconfig-config fonts-dejavu-core >/dev/null
  for f in *.deb; do dpkg-deb -x "$f" root; done
fi
cd ../..
# The host has no fonts or fontconfig (removed in the 2026-11-14 cleanup): point fontconfig at the unpacked ones.
cat > .cache/fonts.conf <<CONF
<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig><dir>$PWD/.cache/debs/root/usr/share/fonts</dir><cachedir>$PWD/.cache/fc</cachedir></fontconfig>
CONF
echo "ready: ./run.sh ds.mjs <outdir>   (build first: npm run build)"
