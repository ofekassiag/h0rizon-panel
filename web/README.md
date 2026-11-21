# web: the new H0rizon app

Vite + React 19 + TypeScript, TanStack Router (code-based, `src/app/router.tsx`), TanStack Query
(`src/app/queryClient.ts`), Zustand, the design system from `@h0/ds`, shared logic from `@h0/core`, strings via
`useT()` (`src/i18n`). Plan: [REBUILD_PLAN.md](../REBUILD_PLAN.md). What exists: [docs/FEATURES.md](../docs/FEATURES.md).

- `npm run dev -w web` serves on :5173 and proxies `/api` to Calagopus on 127.0.0.1:8000.
- Every page is a route in `src/app/router.tsx`; `routes.test.ts` keeps routes off paths Caddy sends elsewhere.
- Nothing hands off to the classic panel; an address without a page shows the 404 page (`src/pages/system.tsx`).
- Tests use MSW (`src/test/msw.ts`); unhandled requests fail the test.
