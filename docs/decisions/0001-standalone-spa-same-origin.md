# ADR 0001: Standalone SPA served same-origin with the Calagopus API
Status: Accepted · Date: 2026-11-09 · **Superseded in part by [ADR 0009](0009-fork.md) (2026-11-21): H0rizon is now a fork of the Calagopus panel, with the app built in.**

## Context
- Calagopus' own frontend is React 19 + Mantine and is embedded in the panel binary.
- Its frontend extension system can override whole files (`defineOverride`). Replacing `App.tsx` or `RouterRoutes.tsx` that way would amount to maintaining a fork. [Verified: docs /docs/panel/extensions/concepts/file-overrides]
- The panel API sends **no CORS headers**, and the session cookie `calagopus_session` is host-only with `SameSite=Lax`. [Verified: backend/src/lib.rs, shared/src/models/user_session.rs]

## Decision
- Build an independent Vite SPA.
- Caddy serves it at `panel.ofekassiag.com`, with `/api/*`, `/openapi.json`, `/avatars/*`, `/assets/*` and `/wings-proxy/*` reverse-proxied on the same host to `127.0.0.1:8000`.
- The SPA's own assets live under `/_h0/`.

## Consequences
- **Gains:** cookie auth works unchanged with no CORS, the SPA can be deployed and rolled back on its own, and no core files are overridden.
- **Costs:** we re-implement UI that the stock frontend already has, using the same APIs.
- `APP_DISABLE_FRONTEND` is not used, because it is instance-wide and old.ofekassiag.com needs the stock UI.

## Rollback
Restore the previous `panel.` Caddy block, which proxies everything to :8000, then run `caddy reload`.
