#!/bin/ash
# H0rizon multi-instance egg: installation script (runs in ghcr.io/ptero-eggs/installers:alpine, server files at
# /mnt/server). Embedded into egg-h0rizon-minecraft.json by build.py; edit this file, then rebuild.
#
# Contract with the panel (frontend/src/features/instances):
#   instances/<slug>/.h0/instance.json   {"name", "software", "version", ...}  written by the panel first
#   .h0/install                          the slug to install now (one line); removed when done
#   .h0/active                           the slug that runs on start (read by .h0/boot.sh)
# The installer only writes inside instances/<slug>/ and .h0/. With no queued slug it changes nothing else, so a
# plain "Reinstall" (without truncate) is harmless. Never reinstall with "delete all files" (truncate): that wipes
# every instance.
set -eu
cd /mnt/server
mkdir -p .h0 instances

say() { echo "[H0rizon] $*"; }
fail() { say "ERROR: $*"; exit 1; }

# The launcher is rewritten on every install so fixes reach existing servers.
cat > .h0/boot.sh <<'BOOT'
#!/bin/sh
# H0rizon multi-instance launcher, written by the egg installer (do not edit; reinstall to update).
A=""
[ -f .h0/active ] && A=$(tr -d ' \r\n' < .h0/active)
if ! printf '%s' "$A" | grep -Eq '^[a-z0-9][a-z0-9-]{1,30}$'; then
  echo "[H0rizon] No active instance. Create or activate one under Instances in the panel."
  exit 1
fi
if [ ! -f "instances/$A/.h0/start.sh" ]; then
  echo "[H0rizon] Instance '$A' is not installed yet (instances/$A/.h0/start.sh is missing)."
  exit 1
fi
# relative link inside the server root, swapped atomically; the panel's file manager can open /active
ln -sfn "instances/$A" .active.tmp && mv -Tf .active.tmp active
cd "instances/$A" && exec sh ./.h0/start.sh
BOOT

SLUG=""
[ -f .h0/install ] && SLUG=$(tr -d ' \r\n' < .h0/install)
if [ -z "$SLUG" ]; then
  say "No instance is queued, so nothing was installed. Create instances under Instances in the panel."
  exit 0
fi
printf '%s' "$SLUG" | grep -Eq '^[a-z0-9][a-z0-9-]{1,30}$' || fail "invalid instance name in .h0/install"
DIR="instances/$SLUG"
META="$DIR/.h0/instance.json"
[ -f "$META" ] || fail "$META is missing"
SOFTWARE=$(jq -r '.software // empty' "$META")
VERSION=$(jq -r '.version // empty' "$META")
printf '%s' "$VERSION" | grep -Eq '^[0-9][0-9A-Za-z.+_-]{0,31}$' || fail "invalid version '$VERSION'"
say "Installing $SOFTWARE $VERSION into $DIR"

get() { curl -fsSL --retry 3 --connect-timeout 15 "$@"; }

# Java version from Mojang's metadata for this game version (the same for every server software).
MANIFEST=$(get https://piston-meta.mojang.com/mc/game/version_manifest_v2.json) || fail "can't reach Mojang"
VURL=$(printf '%s' "$MANIFEST" | jq -r --arg v "$VERSION" '.versions[] | select(.id == $v) | .url' | head -n1)
[ -n "$VURL" ] || fail "Minecraft $VERSION doesn't exist"
VMETA=$(get "$VURL") || fail "can't read Mojang metadata for $VERSION"
JAVA=$(printf '%s' "$VMETA" | jq -r '.javaVersion.majorVersion // 8')
case "$JAVA" in 16) JAVA=17 ;; esac # no java_16 image; 17 runs 1.17

TMP="$DIR/.h0/server.jar.part"
rm -f "$TMP"
check() { # algo expected
  SUM=$("$1sum" "$TMP" | cut -d' ' -f1)
  [ "$SUM" = "$2" ] || { rm -f "$TMP"; fail "checksum mismatch ($1)"; }
}
case "$SOFTWARE" in
  paper)
    B=$(get "https://fill.papermc.io/v3/projects/paper/versions/$VERSION/builds/latest") || fail "Paper has no build for $VERSION"
    URL=$(printf '%s' "$B" | jq -r '.downloads["server:default"].url // empty')
    SHA=$(printf '%s' "$B" | jq -r '.downloads["server:default"].checksums.sha256 // empty')
    BUILD=$(printf '%s' "$B" | jq -r '.id')
    [ -n "$URL" ] && [ -n "$SHA" ] || fail "Paper build for $VERSION has no server download"
    get -o "$TMP" "$URL" && check sha256 "$SHA"
    ;;
  purpur)
    B=$(get "https://api.purpurmc.org/v2/purpur/$VERSION/latest") || fail "Purpur has no build for $VERSION"
    MD5=$(printf '%s' "$B" | jq -r '.md5 // empty')
    BUILD=$(printf '%s' "$B" | jq -r '.build')
    get -o "$TMP" "https://api.purpurmc.org/v2/purpur/$VERSION/$BUILD/download" && check md5 "$MD5"
    ;;
  vanilla)
    URL=$(printf '%s' "$VMETA" | jq -r '.downloads.server.url // empty')
    SHA1=$(printf '%s' "$VMETA" | jq -r '.downloads.server.sha1 // empty')
    [ -n "$URL" ] || fail "Minecraft $VERSION has no server download"
    BUILD=release
    get -o "$TMP" "$URL" && check sha1 "$SHA1"
    ;;
  fabric)
    LOADER=$(get "https://meta.fabricmc.net/v2/versions/loader/$VERSION" | jq -r '[.[] | select(.loader.stable)][0].loader.version // empty')
    INST=$(get https://meta.fabricmc.net/v2/versions/installer | jq -r '[.[] | select(.stable)][0].version // empty')
    [ -n "$LOADER" ] && [ -n "$INST" ] || fail "Fabric has no loader for $VERSION"
    BUILD="loader $LOADER"
    get -o "$TMP" "https://meta.fabricmc.net/v2/versions/loader/$VERSION/$LOADER/$INST/server/jar"
    [ -s "$TMP" ] || fail "empty Fabric download"
    ;;
  *) fail "unsupported software '$SOFTWARE' (paper, purpur, vanilla, fabric)" ;;
esac
mv -f "$TMP" "$DIR/server.jar"

cat > "$DIR/.h0/start.sh" <<START
#!/bin/sh
# Written by the H0rizon installer for $SOFTWARE $VERSION; needs Java $JAVA.
HAVE=\$(java -version 2>&1 | sed -n 's/.*version "\\([0-9]*\\)\\.\\{0,1\\}\\([0-9]*\\).*/\\1 \\2/p' | head -n1)
MAJOR=\${HAVE%% *}
[ "\$MAJOR" = 1 ] && MAJOR=\${HAVE##* }
if [ -n "\$MAJOR" ] && [ "\$MAJOR" -lt $JAVA ]; then
  echo "[H0rizon] This instance needs Java $JAVA but the server image has Java \$MAJOR. Activate it again under Instances (it picks the right image), then start."
  exit 1
fi
exec java -Xms128M -XX:MaxRAMPercentage=95.0 -Dterminal.jline=false -Dterminal.ansi=true -jar server.jar nogui
START

NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
jq --arg b "$BUILD" --argjson j "$JAVA" --arg t "$NOW" '. + {build: $b, java: $j, installed: $t}' "$META" > "$META.tmp"
mv -f "$META.tmp" "$META"
rm -f .h0/install
say "Done: $SOFTWARE $VERSION ($BUILD), Java $JAVA."
