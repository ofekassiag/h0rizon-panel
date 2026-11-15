# H0rizon Panel: feature inventory (new app)

What the **new app** does, page by page, with the routes and permissions it uses and its edge cases. Keep it updated
when behaviour changes (CLAUDE.md rule 11). Tags as in CLAUDE.md.

The full target list, mapped to the design system, is the parity inventory in
[REBUILD_PLAN.md §2](../REBUILD_PLAN.md#2-parity-inventory). The retired v1 had its own FEATURES file; it lives in
`/home/ubuntu/h0rizon-v1/docs/FEATURES.md` and is only a reference for behaviour to port.

## Built in the new app
Nothing yet. Milestone M0 (foundations) is in progress.

## Backend features already live (extension v0.9)
These work today and the new app will use them. Routes are in the live `/openapi.json` [Verified 2026-11-15].
- **Minecraft status** (`GET /api/client/servers/{server}/h0rizon/minecraft/status`): MOTD, version, players, ping
  through the Wings tunnel. Needs `control.read-console`.
- **Mojang profile lookup** (`GET /api/client/h0rizon/minecraft/profiles/{name}`): name → UUID, for whitelist/ops
  while a server is stopped. The probe `profiles/_` answers 400 when the extension is installed, 404 when not.
- **Self-serve servers** (`/api/client/h0rizon/servers*`, `/api/admin/h0rizon/selfserve`, quotas): off until an
  admin switches it on.
- **Setup gate** (setup state and retry for self-serve servers).
- **Player history** (`h0_player_samples`).
- **Marketplace**: providers (Modrinth, Hangar, CurseForge with a key), catalog, install engine (jobs, rollback,
  content index), presets and community (reviews, reports, publishers, moderation). API contract:
  [marketplace-api-presets-community.md](marketplace-api-presets-community.md) and `extension/README.md`.
