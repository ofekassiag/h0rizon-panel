# H0rizon panel image: Calagopus 1.2.9 backend (upstream/) + the H0rizon extension compiled in
# + the H0rizon app (web/) embedded in place of the stock UI. Wings is not part of this image.
#
# Build from the repo root (deploy/image/build.sh does this):
#   docker buildx build -f deploy/image/Dockerfile -t h0rizon/panel:<sha> --load .
# What is changed in upstream/ and why: docs/FORK_PATCHES.md.

# --- 1. The H0rizon app ------------------------------------------------------------------------------
FROM node:24-bookworm-slim AS web
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/ds/package.json packages/ds/
COPY web/package.json web/
RUN npm ci --no-audit --no-fund
COPY tsconfig*.json biome.json* ./
COPY packages packages
COPY web web
# the /design site (web/ds-site/build.mjs, D-047) copies the design system into dist
COPY design-system design-system
RUN npm run build

# --- 2. The panel binary ------------------------------------------------------------------------------
FROM rust:1.99-slim-bookworm AS panel
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential git perl pkg-config ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY upstream/ ./
# The app replaces the stock frontend build. The stock translations are kept because the backend
# builds its language list from dist/translations/*.json (shared/src/lib.rs FRONTEND_LANGUAGES).
# No source maps in production.
COPY --from=web /repo/web/dist ./frontend/dist
RUN mkdir -p frontend/dist/translations \
 && cp frontend/public/translations/*.json frontend/dist/translations/ \
 && find frontend/dist -name '*.map' -delete \
 && test -f frontend/dist/index.html
# Extension migrations are embedded from database/extension-migrations/<id> (embedded-assets/src/lib.rs).
RUN rm -rf database/extension-migrations/com_ofekassiag_h0rizon \
 && cp -r backend-extensions/com_ofekassiag_h0rizon/migrations database/extension-migrations/com_ofekassiag_h0rizon
ENV SQLX_OFFLINE=true CARGO_TERM_COLOR=never
ARG CARGO_BUILD_JOBS=2
# heavy-release is the profile the live heavy image builds with today ("balanced").
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target \
    cargo build --locked --profile heavy-release -p panel-rs --jobs ${CARGO_BUILD_JOBS} \
 && cp target/heavy-release/panel-rs /panel-rs

# --- 3. Runtime ---------------------------------------------------------------------------------------
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tzdata \
 && rm -rf /var/lib/apt/lists/*
COPY --from=panel /panel-rs /usr/bin/panel-rs
RUN ln -s /usr/bin/panel-rs /usr/local/bin/calagopus-panel
ENV OCI_CONTAINER=official
LABEL org.opencontainers.image.title="H0rizon panel" \
      org.opencontainers.image.description="Calagopus panel 1.2.9 fork with the H0rizon app and extension" \
      org.opencontainers.image.licenses="MIT"
ENTRYPOINT ["/usr/bin/panel-rs"]
