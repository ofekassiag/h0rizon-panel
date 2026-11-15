# Project Overview: H0rizon Panel

## Vision
H0rizon Panel is a polished, OLED-dark game-server hosting panel (comparable in scope to the
panels of Shockbyte or BisectHosting), focused on Minecraft first. It is **one cohesive product**
built on the Calagopus API and an extension, not a second hosting system.

## Scope
**In scope:** dashboard, instance manager, multi-step instance creation, full-screen first-run wizard,
console, files and editor, players, server properties, backups, databases, schedules, users/subusers,
network allocations, startup, settings, activity, and (later) a marketplace.

**Out of scope (non-goals):** replacing Calagopus or Wings, a separate backend service,
a second user or permission system, billing, and changing core Calagopus tables.

## Feature map
**Global (rail and dashboard):** Dashboard · Activity · Marketplace (Modrinth, pick a server) · servers rail · Account menu. (Self-serve "New server": extension v0.2, installed, off until an admin switches it on.)

**Per server (sidebar):** Console (server home: overview + console merged) · Instances · Files · Players · Add-ons ·
Properties · Databases · Schedules · Users · Backups · Network · Startup · Settings · Activity (plus History and Trash
pages reached from Console and Files).

| Feature | Core Calagopus API | Extension needed |
|---|---|---|
| Login, 2FA, sessions | `/api/auth/*`, `/api/client/account/*` | no |
| Dashboard, server list, stats | `/api/client/servers`, `…/resources`, WS `stats` | no |
| Power, console | `…/power`, `…/command`, `…/websocket` | no |
| Files and editor | `…/files/*` | no |
| Backups, databases, schedules, subusers, allocations, startup, settings, activity | core client routes | no |
| Instances (multi-instance) | files, reinstall (`truncate_directory: false`), power, docker-image + the H0rizon egg | **no** (built on core, ADR 0007) |
| Self-serve server creation | admin `POST /api/admin/servers` (admin only) | **yes** (quota-checked create on behalf of user): extension v0.2, installed (part of v0.9) |
| First-run setup gate and wizard state | core install lock (`status`); retry route in the extension (v0.4) | **yes** (retry only) |
| Software and version catalog | none | no for now: the egg installer asks Mojang/PaperMC/Purpur/Fabric itself; a cached catalog in the extension is optional later |
| Online players, MOTD, version | none (console parsing only) | **yes, built** (v0.1: Server List Ping through the Wings tunnel) |
| Whitelist, ops, bans, properties | files and command | no (frontend parses JSON and properties); **yes, built** for adding players while stopped (v0.1: Mojang name → UUID) |
| Marketplace | none | Modrinth works without it (Add-ons page); Hangar/CurseForge would need it (later) |

## Architecture at a glance
```mermaid
flowchart LR
  B[Browser] -->|https| C[Caddy]
  C -->|panel.ofekassiag.com /| S[H0rizon SPA static files]
  C -->|panel.ofekassiag.com /api/*| P[Calagopus Panel :8000<br/>+ extension com.ofekassiag.h0rizon]
  C -->|old.ofekassiag.com *| P
  C -->|node.ofekassiag.com| W[Wings :8080]
  P --> DB[(Postgres)]
  P --> V[(Valkey)]
  P <--> W
  W --> D[Docker game containers]
  B -.->|console WS, uploads| W
```

## Repository layout
See [CLAUDE.md](../CLAUDE.md#repository-layout).

## Phase status
| Phase | Name | Status |
|---|---|---|
| 0 | Repository and infrastructure discovery | ✅ done (2026-11-09) |
| 1 | Technical specification (`plan.md`) | ✅ approved by the owner ("let's continue", 2026-11-09) |
| 2 | Frontend foundation | ✅ done: tooling, tokens, UI kit, shell, login + TOTP, dashboard (groups, bulk power), account (`/me`: profile, 2FA, SSH keys, API keys, snippets, sessions); **live on panel.ofekassiag.com** |
| 3 | Calagopus integration (extension skeleton, `:heavy`, old. domain) | ✅ old. domain live with Additional URL and Wings origin; `calagopus/panel:1.2.9-heavy` running; extension v0.1 compiled (0 warnings, 5 tests) and installed 2026-11-11; owner checked status and Players with a real sign-in |
| 4 | Core management (dashboard, console, power, stats) | ✅ live 2026-11-09 (the owner uses it; console status checked 2026-11-11) |
| 5 | Instance manager and provisioning | 🟡 Instances page live 2026-11-12 (create, switch with Java image, reinstall, delete; core files API + egg `deploy/eggs/h0rizon-minecraft`, ADR 0007). Properties, Players, Worlds, EULA and Add-ons follow the active instance (game root). Waits on the owner importing the egg |
| 6 | First-time setup wizard | 🟡 self-serve creation built (extension v0.2), plus the setup gate (2026-11-12, ADR 0006 revised): core's install lock is the backend gate; the SPA setup screen with progress and **Try again** is built and tested, and extension v0.4 (setup state + retry routes) is **installed and the SPA deployed (2026-11-12)**. Waiting on the owner: switch self-serve on (admin page) and try it with a real new server |
| 7 | Management modules | ✅ complete: Files, Properties, Players, Backups, Startup, Settings, Network, Users, Schedules, Databases, Activity live (2026-11-09); 2026-11-10 parity pass: disk usage + space breakdown, copy/compress formats/symlink/copy-to-server, SQLite browser, large-file line viewer, mass rename, drag-to-move, resumable uploads, edit-conflict check, backup browse/export/system backups, pop-out console, console filter + save log, state timeline, email codes + email-code login, avatar, privacy mode, keyboard shortcuts |
| 8 | Marketplace | 🟡 Add-ons page (Modrinth search, server-side download with checksum) live since the CSP change of 2026-11-11, and the global `/market` page with a server picker (2026-11-12); the extension-backed marketplace (Modrinth/Hangar/CurseForge provider layer, extension v0.5, plus Source switch in the SPA) is **live since 2026-11-13** (v0.5 installed, SPA deployed; CurseForge waits for an API key); install records (`h0_market_installs`) and modpacks are left for later |
| 9 | Testing and hardening | 🟡 543 tests: axe a11y suite (whole body, so portalled dialogs count; 0 serious/critical), design-token lint, permission names, route-vs-Caddy guard, stale-chunk reload. Three independent code reviews on 2026-11-10, all findings fixed (see [CHANGELOG.md](CHANGELOG.md)). Real-browser screenshots (Chromium, mocked API: `tools/visual/`) since 2026-11-10; they found missing History/Trash routes and CSP-blocked fonts and icons, all fixed. Deploys refuse secret-shaped strings in the bundle and the SPA rollback was tested live (2026-11-13). Not yet clicked through with a real account; resumable uploads, world import and passkeys not yet exercised live |
| 10 | Production cutover of panel.ofekassiag.com | ✅ early cutover 2026-11-09 (owner request); hardening continues in Phase 9 |
| 11 | Player history in the extension (v0.3) | ✅ built and installed 2026-11-12 (v0.3, now part of v0.9): [ADR 0008](decisions/0008-server-side-player-history.md), plan.md §39. Until then the chart records players in the browser (D-019) |

## Key documents
- [REBUILD_PLAN.md](../REBUILD_PLAN.md): the proposed new frontend, desktop app and nodes (draft, awaiting approval)
- [HOW_IT_WORKS.md](HOW_IT_WORKS.md): how the whole system works, including the extension and instances
- [STATUS.md](STATUS.md): one-page status for the owner
- [FEATURES.md](FEATURES.md): what each page does
- [PITFALLS.md](PITFALLS.md): bugs we already hit, by area
- [CHANGELOG.md](CHANGELOG.md): what changed, by date
- [runbooks/](runbooks/): step-by-step owner procedures
- [plan.md](../plan.md): full blueprint (the original plan; where reality differs, the ADRs and HOW_IT_WORKS win)
- [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md): facts and decisions
- [decisions/](decisions/): ADRs
- [design/](../design/): UI references
- [research/](../research/): discovery notes

## Glossary
See [SOURCE_OF_TRUTH.md §5](SOURCE_OF_TRUTH.md#5-glossary).
