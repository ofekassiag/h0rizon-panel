#!/usr/bin/env bash
# Build the H0rizon panel image (Calagopus 1.2.9 fork) on this host. No live change: it only builds and tags.
#   deploy/image/build.sh            -> h0rizon/panel:<short sha>[-dirty]
# Two compile jobs by default (the same as the live heavy image) so the game servers on this host keep their CPU.
# The first build compiles the whole Rust workspace (long); later builds reuse BuildKit cache mounts.
set -euo pipefail
cd "$(dirname "$0")/../.."

sha=$(git rev-parse --short=12 HEAD)
if [ -n "$(git status --porcelain -- upstream web packages package.json package-lock.json tsconfig.base.json biome.json deploy/image)" ]; then
  sha="${sha}-dirty"
fi
tag="h0rizon/panel:${sha}"

echo "building ${tag}"
start=$(date +%s)
DOCKER_BUILDKIT=1 docker buildx build \
  -f deploy/image/Dockerfile \
  --build-arg CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}" \
  -t "${tag}" --load .
echo "built ${tag} in $(( $(date +%s) - start ))s"
