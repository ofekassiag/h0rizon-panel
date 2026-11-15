# @h0/core

Framework-free logic for the H0rizon app: the typed Calagopus client (`api/`), WebSocket client (`ws/`),
permissions, Minecraft parsers (`minecraft/`), console, startup rules, schedules, firewall, marketplace helpers.

Most of it was copied from the retired v1 (`/home/ubuntu/h0rizon-v1/frontend/src/lib/`) with its tests, because it
was proven against Calagopus 1.2.9 (see docs/PITFALLS.md). Import as `@h0/core/<file>`, for example
`import { can } from '@h0/core/permissions'`.

- `npm run gen:api` regenerates `src/api/schema.d.ts` from the live `/openapi.json` (D-009).
- Only `redact.ts` uses React/Zustand (a hook for privacy mode); everything else is plain TypeScript.
