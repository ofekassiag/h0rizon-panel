#!/usr/bin/env bash
# Real-browser screenshots without sudo or system changes (see README.md). Safe to re-run.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .cache/debs
[ -d node_modules/playwright ] || npm i --no-save --no-package-lock playwright@1.48.2 >/dev/null
npx playwright install chromium >/dev/null 2>&1 || true   # host-deps check fails; the binary is still downloaded
cd .cache/debs
apt-get download libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libxcomposite1 libxdamage1 libxfixes3 \
  libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2t64 libatspi2.0-0t64 libavahi-common3 libavahi-client3 \
  libxrender1 libthai0 libharfbuzz0b libxcb-render0 libxcb-shm0 libpixman-1-0 libxi6 libdatrie1 libgraphite2-3 \
  libpangocairo-1.0-0 libpangoft2-1.0-0 libfribidi0 libxkbcommon0 >/dev/null
for f in *.deb; do dpkg-deb -x "$f" root; done
cd ../..
# fixtures: the a11y suite's API fixture table, types stripped
python3 - <<'PY'
src = open('../../frontend/src/test/a11y.test.tsx').read()
a = src.index('const server = {')
i = src.index('[', src.index('const FIX') + len('const FIX: [RegExp, unknown][] ='))
d = 0
for j in range(i, len(src)):
    d += {'[': 1, ']': -1}.get(src[j], 0)
    if d == 0:
        break
open('.cache/fixtures.ts', 'w').write(src[a:j + 1] + ';\nexport { FIX, server, page };\n')
PY
node -e "
const ts = require('../../frontend/node_modules/typescript');
const fs = require('fs');
const out = ts.transpileModule(fs.readFileSync('.cache/fixtures.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
fs.writeFileSync('.cache/fixtures.mjs', out.outputText);
"
echo "ready: ./shoot.sh <outdir> [page-filter]"
