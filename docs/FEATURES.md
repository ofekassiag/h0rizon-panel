# H0rizon Panel: feature inventory (new app)

What the **new app** does, page by page, with the routes and permissions it uses and its edge cases. Keep it updated
when behaviour changes (CLAUDE.md rule 11). Tags as in CLAUDE.md.

The full target list, mapped to the design system, is the parity inventory in
[REBUILD_PLAN.md §2](../REBUILD_PLAN.md#2-parity-inventory). The retired v1 had its own FEATURES file; it lives in
`/home/ubuntu/h0rizon-v1/docs/FEATURES.md` and is only a reference for behaviour to port.

## Built in the new app (not live: panel. still redirects to old. until M1)
- **Foundations (M0, 2026-11-15)**: npm workspaces `packages/core`, `packages/ds`, `web/`.
  - `packages/core`: v1's tested pure logic (Minecraft parsers, console, startup rules, schedules, firewall,
    permissions `can()`, WebSocket client, marketplace helpers, typed client from the live spec) plus `status.ts`
    (`describeStatus`, `lockReason`), `chunks.ts` and `api/retry.ts` (rate-limit-aware query retries). 160 tests.
  - `packages/ds`: tokens and the artifact's CSS generated from pinned copies (`npm run sync:ds`, sha256-checked),
    Open Sans self-hosted, and React components on the artifact's classes: Icon, Button, IconButton, Kbd, Spinner,
    Dot, Chip, Tile, Field, Input, Checkbox, CheckField, Switch, SwitchRow, Segmented, ToggleGroup, SearchPill, Alert,
    EmptyState, Skeleton, ProgressBar, Tooltip, Tabs, Toast/Toaster, RichDialog, ConfirmDialog (type-to-confirm),
    Menu, Select, ThemePicker (Dark, Light, Charcoal; stored as `h0:theme`, applied before paint by `theme.js`).
    Phone rules: dialogs become bottom sheets, 44px menu rows, 16px inputs.
  - `web/`: TanStack Router (code-based route tree), TanStack Query (retry rules from core), Zustand, a typed i18n
    layer (`useT`, English source, Hebrew catalog for M8, `h0:lang`, `dir="rtl"`), MSW for tests.
    Routes: `/` placeholder that links to the classic panel, `/ds` design-system gallery, not-found and route-error
    pages (one reload on stale chunks). Hand-off table to the classic panel (`app/handoff.ts`, stock
    `/server/<uuidShort>/…`). `routes.test.ts` reads the Caddy copy so no route collides with Calagopus or stock paths.
  - Checks: Biome clean; 173 unit tests; `tools/visual/ds.mjs` runs the gallery in 3 themes at 1440 and 390 px plus a
    dialog in a real browser: axe with colour contrast 0 serious/critical, no horizontal scroll [Verified 2026-11-15].
  - Entry script 119 KB gzip (budget 150 KB, enforced by the deploy script).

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
