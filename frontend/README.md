# H0rizon Panel: frontend

A React 19 + TypeScript + Vite SPA that talks to Calagopus **same-origin** (`/api/*` is proxied).
For the architecture see [../plan.md §10](../plan.md#10-frontend-architecture). For the rules see [../CLAUDE.md](../CLAUDE.md).

```bash
npm install
npm run gen:api      # regenerate src/lib/api/schema.d.ts from the live /openapi.json (127.0.0.1:8000)
npm run dev          # http://127.0.0.1:5173, proxies /api to Calagopus
npm test             # vitest
npm run lint         # biome
npm run build        # → dist/ (assets under /_h0/)
```

Trying it from your own machine (the dev or preview server binds to localhost on the host):
```bash
ssh -L 4173:127.0.0.1:4173 ubuntu@panel.ofekassiag.com   # then open http://localhost:4173
```

## Layout
- `src/styles/tokens.css`: DS tokens, verbatim. `panel.css`: DS component classes. `index.css`: Tailwind `@theme` mapping.
- `src/components/ui`: Icon (DS set), Menu, Dialog (`confirmDialog`/`promptDialog`), Status (`describeStatus`, `lockReason`), Skeleton, States, Toaster.
- `src/components/shell`: AppShell (auth guard), Rail (account menu), Sidebar, nav config (`SERVER_SECTIONS`).
- `src/lib/api`: generated `schema.d.ts`, `client.ts` (openapi-fetch + ApiError), `queries.ts` (TanStack Query hooks), `h0rizon.ts` (feature-detected extension routes).
- `src/lib`: `permissions.ts` (`can()`: server perms + role + admin), `minecraft/` (properties, players), `schedules/model.ts`, `startup/rules.ts`, `activity.ts`, `ws/ServerSocket.ts`, `ansi.ts`, `paths.ts`.
- `src/features/*` (one folder per page): auth, dashboard, console (server home), files, properties, players, backups, startup, settings, network, users, schedules, databases, activity, account (`/me`), servers (socket + layout + lock banner), placeholder, and a dev-only `/__ds` gallery.
- `src/app/router.tsx`: login, dashboard and console ship in the main bundle; everything else is a lazy chunk with one auto-reload on a stale-chunk error.
- `src/test/a11y.test.tsx`: axe on the main pages, plus the no-raw-colour check.

## Rules
- No colour literals in components; use tokens. One `pbtn wh` primary per view.
- Never call `/api/admin/*` for normal users, and never embed API keys.
- Calagopus types come from `schema.d.ts`. Don't hand-write endpoint types (exception: `ServerStatus`, a dangling ref, documented in `types.ts`).
- Permission literals must exist in `research/server-permissions-1.2.9.txt` (test-enforced).
- SPA routes must not sit under Caddy's stock redirects (`/auth`, `/account`, `/admin`, `/server`, `/oobe`; test-enforced).
- `npm run typecheck` covers tests too, and `deploy/deploy-frontend.sh` runs typecheck + tests before publishing.
- In-app links to `/servers/<id>/<section>` must have a route (`app/routes.test.ts`; History and Trash were once unreachable).
- Never inline assets as `data:` (`assetsInlineLimit: 0`) and never show `blob:` images: the CSP blocks both.
- Real-browser checks against the deployed build (mocked API, no account): `../tools/visual/` — screenshots
  (`shoot.sh`), axe with colour contrast on pages (`contrast.mjs`) and in open menus/dialogs (`states.mjs`).
  Run them after visual changes; jsdom can't see layout, contrast or CSP problems.
