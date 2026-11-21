#!/usr/bin/env bash
# Check a built H0rizon panel image WITHOUT touching anything live: it starts the image with its own
# throwaway Postgres and Valkey on a private Docker network (nothing published except the panel on a
# loopback port), runs the checks, then removes all three containers and the network.
#   deploy/image/check.sh h0rizon/panel:<tag>
# Compares the image's /openapi.json paths with the live panel's (read-only GET), so a missing route
# (core or extension) fails the check.
set -euo pipefail
image="${1:?usage: check.sh <image>}"
port="${CHECK_PORT:-18000}"
name="h0check-$$"
net="${name}-net"
fail=0

cleanup() {
  docker rm -f "${name}-panel" "${name}-db" "${name}-cache" >/dev/null 2>&1 || true
  docker network rm "${net}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

ok()  { echo "  ok   $*"; }
bad() { echo "  FAIL $*"; fail=1; }

docker network create "${net}" >/dev/null
docker run -d --name "${name}-db" --network "${net}" --network-alias db \
  -e POSTGRES_USER=panel -e POSTGRES_PASSWORD=panel -e POSTGRES_DB=panel \
  calagopus/pgautoupgrade:18-alpine >/dev/null
docker run -d --name "${name}-cache" --network "${net}" --network-alias cache \
  calagopus/valkey:latest --protected-mode no >/dev/null

for _ in $(seq 1 60); do
  docker exec "${name}-db" pg_isready -U panel >/dev/null 2>&1 && break
  sleep 1
done

# A throwaway key for the throwaway database; never printed, gone with the container.
key=$(head -c 32 /dev/urandom | base64 | tr -d '\n=+/')
docker run -d --name "${name}-panel" --network "${net}" -p "127.0.0.1:${port}:8000" \
  -e REDIS_URL=redis://cache -e DATABASE_URL=postgresql://panel:panel@db/panel \
  -e DATABASE_MIGRATE=true -e PORT=8000 -e APP_PRIMARY=true -e APP_DEBUG=false \
  -e APP_ENCRYPTION_KEY="${key}" "${image}" >/dev/null
unset key

base="http://127.0.0.1:${port}"
for _ in $(seq 1 120); do
  curl -fsS -o /dev/null "${base}/api/settings" 2>/dev/null && break
  sleep 1
done

echo "checking ${image} on ${base}"
tmp=$(mktemp -d)

code=$(curl -s -o "${tmp}/index.html" -D "${tmp}/index.h" -w '%{http_code}' "${base}/" || true)
[ "${code}" = 200 ] && ok "/ answers 200" || bad "/ answered ${code}"
grep -q '/_h0/' "${tmp}/index.html" && ok "/ is the H0rizon app (references /_h0/)" || bad "/ is not the H0rizon app"
grep -qi '^content-security-policy:.*default-src' "${tmp}/index.h" && ok "/ carries the backend CSP" || bad "/ has no CSP header"

js=$(grep -o '/_h0/[^"]*\.js' "${tmp}/index.html" | head -1 || true)
if [ -n "${js}" ]; then
  code=$(curl -s -o /dev/null -w '%{http_code}' "${base}${js}" || true)
  [ "${code}" = 200 ] && ok "${js} served" || bad "${js} answered ${code}"
  mapstart=$(curl -s --max-time 10 -r 0-19 "${base}${js}.map" || true)
  if printf '%s' "${mapstart}" | grep -q '"version"'; then bad "${js}.map is served (source maps should be stripped)"; else ok "no source map served"; fi
else
  bad "no /_h0/*.js in index.html"
fi

for p in /auth/verify-email?token=x /auth/reset-password?token=x /server/abcd1234 /manage/settings; do
  if curl -s "${base}${p}" | grep -q '/_h0/'; then ok "${p} gets the app"; else bad "${p} does not get the app"; fi
done

code=$(curl -s -o "${tmp}/settings.json" -w '%{http_code}' "${base}/api/settings" || true)
[ "${code}" = 200 ] && ok "/api/settings answers 200" || bad "/api/settings answered ${code}"

code=$(curl -s -o "${tmp}/languages.json" -w '%{http_code}' "${base}/api/languages" || true)
if [ "${code}" = 200 ] && grep -q '"en"' "${tmp}/languages.json"; then ok "/api/languages lists en"; else bad "/api/languages (${code}) has no en"; fi

curl -s "${base}/openapi.json" -o "${tmp}/new.json" || true
curl -s http://127.0.0.1:8000/openapi.json -o "${tmp}/live.json" || true
python3 -I - "${tmp}/new.json" "${tmp}/live.json" <<'EOF' || fail=1
import json, sys
new = set(json.load(open(sys.argv[1]))['paths'])
try:
    live = set(json.load(open(sys.argv[2]))['paths'])
except Exception:
    print('  skip live panel not reachable, openapi compare skipped'); sys.exit(0)
h0 = sorted(p for p in new if '/h0rizon' in p)
print(f'  info image has {len(new)} paths ({len(h0)} /h0rizon), live has {len(live)}')
missing = sorted(live - new)
extra = sorted(new - live)
for p in missing: print(f'  FAIL missing vs live: {p}')
for p in extra: print(f'  note extra vs live: {p}')
if not h0: print('  FAIL no /h0rizon routes: the extension is not compiled in'); sys.exit(1)
sys.exit(1 if missing else 0)
EOF

code=$(curl -s -o /dev/null -w '%{http_code}' "${base}/api/client/h0rizon/market/categories" || true)
case "${code}" in 401|403) ok "extension route answers ${code} without a session (route exists)";; *) bad "extension route answered ${code}";; esac

if docker logs "${name}-panel" 2>&1 | grep -qi 'com_ofekassiag_h0rizon\|h0_'; then ok "extension migrations ran (log)"; else echo "  note no extension mention in the panel log"; fi
n=$(docker exec "${name}-db" psql -U panel -d panel -tAc "select count(*) from information_schema.tables where table_name like 'h0\_%'" || echo 0)
[ "${n:-0}" -gt 0 ] && ok "${n} h0_* tables created by the extension migrations" || bad "no h0_* tables"

rm -rf "${tmp}"
[ "${fail}" = 0 ] && echo "PASS" || { echo "FAILED"; docker logs --tail 40 "${name}-panel" 2>&1 | grep -vi 'key\|password\|secret' || true; exit 1; }
