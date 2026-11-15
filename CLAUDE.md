# H0rizon Panel: start here (AI agents and humans)

Entry point for any AI session in this repository. `AGENTS.md` is a symlink to this file.
Keep this file short and general: details belong in `docs/`, linked below. Read what you need, not everything.

## What this is
**H0rizon Panel** is a custom React/TypeScript game-server panel at **https://panel.ofekassiag.com**, built
**on top of Calagopus** (Rust panel + Wings daemon). Calagopus stays the backend and source of truth for users,
servers, permissions and server state; the stock UI lives on **https://old.ofekassiag.com** as admin tool and
rollback path. Principle: **build on Calagopus, not alongside it**: no fork, no duplicated business logic,
no second backend. Our only backend code is a small Rust Calagopus extension (`com.ofekassiag.h0rizon`).

Current status (what's live, what waits on the owner, phase list): [docs/STATUS.md](docs/STATUS.md) and
[docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md#phase-status). Don't restate status here.

## Hard rules (never break)
1. Never reset, truncate or hand-edit the Calagopus database. Never delete existing servers, users or volumes.
2. Never change Calagopus, Wings, Caddy, Docker, firewall or DNS configuration, or rebuild/install the extension
   (it restarts the panel), without explicit owner approval in the current conversation. Back up an
   infrastructure file with a timestamped copy before editing it.
3. Never print, commit or send secrets (`APP_ENCRYPTION_KEY`, `DATABASE_URL`, Wings `token`, API keys, cookies).
   `/opt/calagopus-panel/compose.yml` and `/etc/calagopus-wings/config.yml` hold secrets: read them redacted only.
4. No privileged credentials in the browser bundle. Privileged work is authorized server-side (core or extension).
5. Never invent Calagopus endpoints, traits or fields. Verify against the sources below and tag doc claims
   **[Verified: <source>]**, **[Proposed]** or **[Unverified]**.
6. Reuse Calagopus APIs first; add extension code only when core can't do it. Never modify Calagopus core source.
7. Reinstalls of multi-instance servers must use `truncate_directory: false` (`true` wipes every instance).
8. Keep `old.ofekassiag.com` working at all times.
9. **Git:** the repo is private on GitHub (`ofekassiag/h0rizon-panel`, branch `main`). Commit and push when a task
   is complete (one focused commit, message ends with the Co-Authored-By line from the session). Check the diff
   for secrets first. History is the changelog's backup, not a replacement for it.
10. Live-site changes go through `deploy/deploy-frontend.sh` only (typecheck, tests, build, atomic swap, smoke
    test, auto-rollback; `deploy/rollback-frontend.sh` to revert). Never hand-edit `/srv/h0rizon-panel/`.
11. When a fact or decision changes, update [docs/SOURCE_OF_TRUTH.md](docs/SOURCE_OF_TRUTH.md) in the same change;
    when behaviour changes, update [docs/FEATURES.md](docs/FEATURES.md), [docs/CHANGELOG.md](docs/CHANGELOG.md)
    and [docs/STATUS.md](docs/STATUS.md) too.

## Where to find information
When sources disagree, the higher one wins; record the conflict in `docs/SOURCE_OF_TRUTH.md`.

| Need | Go to |
|------|-------|
| What endpoints exist on *our* version | live `curl -s http://127.0.0.1:8000/openapi.json` (read-only) |
| Calagopus behaviour, auth, extension traits | source, panel + wings `release-1.2.9`, https://github.com/calagopus (pins in SOURCE_OF_TRUTH) |
| Calagopus intended usage | docs MCP server (`query_pages`/`get_pages`) or https://calagopus.com/docs |
| **How the whole system fits together** (Caddy, Wings, SPA, sign-in, extension, instances, deploys, backups, tests, where to change what) | [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md): read first in a new session |
| What each page does, routes/permissions used, edge cases | [docs/FEATURES.md](docs/FEATURES.md) |
| Bugs we already hit (query keys, effects, CSP, permissions, instances…) | [docs/PITFALLS.md](docs/PITFALLS.md) |
| Environment facts, locked decisions, owner action table | [docs/SOURCE_OF_TRUTH.md](docs/SOURCE_OF_TRUTH.md) |
| Why a decision was made | [docs/decisions/](docs/decisions/) (ADRs) |
| Owner-only procedures (with backup + rollback) | [docs/runbooks/](docs/runbooks/) |
| What changed and when | [docs/CHANGELOG.md](docs/CHANGELOG.md) |
| **Rebuild: one new frontend replacing `frontend/` and the stock UI, then desktop (Tauri) and nodes** (draft, awaiting owner approval) | [REBUILD_PLAN.md](REBUILD_PLAN.md) |
| Marketplace v2 (catalog, install engine, presets, library, creators): plan, phases, decisions | [MARKETPLACE_PLAN.md](MARKETPLACE_PLAN.md) (backend still current; its §6 frontend structure is superseded by REBUILD_PLAN) |
| New admin area: screen inventory | [ADMIN_PLAN.md](ADMIN_PLAN.md) (inventory still useful; the look is now in the design system's Admin components) |
| Original architecture, specs, roadmap (historical; reality, ADRs and newer plans win) | [plan.md](plan.md) |
| **UI work (wins)** | design system artifact https://claude.ai/artifact/QnwzGpiLHG5VjC4oiofQQ4: read it with the Artifact tool's `read` action (start at `project/README.md`), never WebFetch. It lists every component and screen, tokens for Dark / Light / Charcoal, dialog, chart and phone rules |
| Older UI references (lose to the artifact) | [design/](design/) `Panel_Design_System.html`, `Minecraft_server_panel.html`; `research/design-tokens.md` |
| Finished or superseded documents | [docs/archive/](docs/archive/): don't work from them |
| Discovery notes (infra, API inventory, security) | [research/](research/) |
| Frontend / extension / browser checks | [frontend/README.md](frontend/README.md), [extension/README.md](extension/README.md), [tools/visual/README.md](tools/visual/README.md) |

## Repository layout
```
frontend/    React 19 + Vite SPA            extension/   Rust Calagopus extension (build via package.py)
deploy/      Caddy copy, deploy scripts,    tools/visual/ real-browser screenshots + axe (mocked API)
             backups, eggs/                 design/      older owner design references (don't edit)
docs/        everything linked above        research/    discovery notes
```
REBUILD_PLAN.md proposes `packages/core`, `packages/ds`, `web/` and `desktop/`; they don't exist until the owner
approves it.

## Working conventions
- The design system artifact wins over `design/` (owner, 2026-11-15, D-022). Pick-and-do flows are dialogs.
- Stack: React 19, TypeScript, Vite, Tailwind 4 (tokens from the design system), shadcn/ui on Radix (restyled to
  the design system, see frontend/README), Zustand, TanStack Query,
  react-router, Biome, Vitest + Testing Library. Backend: Rust, as a Calagopus extension (versions match core).
- API types are generated from the live `/openapi.json`; don't hand-write types for core endpoints.
- Naming: extension id `com.ofekassiag.h0rizon`, tables `h0_*`, routes `/h0rizon`, permissions `h0rizon.*`,
  instance marker files under `.h0/`, CSS tokens as in the design system.
- Run `npm run typecheck` and the tests in `frontend/` before deploying. The owner often runs long autonomous
  sessions: keep improving steadily, and leave owner-approval items (see STATUS) alone.
