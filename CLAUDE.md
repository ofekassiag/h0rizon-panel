# H0rizon Panel: start here (AI agents and humans)

Entry point for any AI session in this repository. `AGENTS.md` is a symlink to this file.
Keep this file short and general: details belong in `docs/`, linked below. Read what you need, not everything.

## What this is
**H0rizon Panel is a fork of Calagopus panel 1.2.9** (Rust panel; the Wings daemon stays stock) with its own
React/TypeScript app, for **https://panel.ofekassiag.com**. The fork's Calagopus backend (`upstream/`, the 1.2.9 tag)
stays the source of truth for users, servers, permissions and server state. Our app (`web/`) is built into it in place
of the stock UI, and our backend code is the extension `com.ofekassiag.h0rizon`, compiled in (D-035,
[docs/FORK_PATCHES.md](docs/FORK_PATCHES.md)). Principle: **change upstream as little as possible**: no duplicated
business logic, no second backend, and every upstream change listed in FORK_PATCHES. **Live since the cutover
(2026-11-21, plan Phase C3):** the panel runs our image `h0rizon/panel:<commit>` and Caddy sends every panel. path to
it; **https://old.ofekassiag.com** only redirects to panel. (Wings reports to panel. since 2026-11-21).

**Status:** the first app ("v1") is retired; its code is in `/home/ubuntu/h0rizon-v1/` (read-only, see "Retired v1"
below). The new app, built from zero following [REBUILD_PLAN.md](REBUILD_PLAN.md), is live on panel.ofekassiag.com;
nothing hands off to old.ofekassiag.com any more (D-034). Current milestone and progress: [docs/STATUS.md](docs/STATUS.md).

## Hard rules (never break)
1. Never reset, truncate or hand-edit the Calagopus database. Never delete existing servers, users or volumes.
   The server **"Halevi"** (`a4ed0a21…`) is the owner's real server: if any work touches it, back it up first and
   keep it out of the way of tests.
2. Never change Calagopus, Wings, Caddy, Docker, firewall or DNS configuration, or deploy a new panel image or
   extension (it restarts the panel), without explicit owner approval in the current conversation. Back up an
   infrastructure file with a timestamped copy before editing it.
3. Never print, commit or send secrets (`APP_ENCRYPTION_KEY`, `DATABASE_URL`, Wings `token`, API keys, cookies).
   `/opt/calagopus-panel/compose.yml` and `/etc/calagopus-wings/config.yml` hold secrets: read them redacted only.
4. No privileged credentials in the browser bundle. Privileged work is authorized server-side (core or extension).
5. Never invent Calagopus endpoints, traits or fields. Verify against the sources below and tag doc claims
   **[Verified: <source>]**, **[Proposed]** or **[Unverified]**.
6. Reuse Calagopus APIs first; add extension code only when core can't do it. Change Calagopus files in `upstream/`
   only when there is no other way, and list every such change in [docs/FORK_PATCHES.md](docs/FORK_PATCHES.md).
7. Reinstalls of multi-instance servers must use `truncate_directory: false` (`true` wipes every instance).
8. `old.ofekassiag.com` only redirects to panel. since the fork cutover (2026-11-21); Wings' `remote` is panel.
   since 2026-11-21, so nothing is proxied there.
9. **Git:** the repo is private on GitHub (`ofekassiag/h0rizon-panel`, branch `main`). Commit and push when a task
   is complete (one focused commit, message ends with the Co-Authored-By line from the session). Check the diff
   for secrets first. History is the changelog's backup, not a replacement for it.
10. Live-site changes go through the deploy scripts only (typecheck, tests, build, checks, smoke test,
    auto-rollback): `deploy/deploy-panel.sh` builds and deploys the fork image, app and backend together (revert:
    `deploy/rollback-panel.sh`). Never hand-edit `/srv/h0rizon-panel/` (the pre-cutover app files, kept for rollback)
    or `/opt/calagopus-panel/compose.yml`.
11. When a fact or decision changes, update [docs/SOURCE_OF_TRUTH.md](docs/SOURCE_OF_TRUTH.md) in the same change;
    when behaviour changes, update [docs/FEATURES.md](docs/FEATURES.md), [docs/CHANGELOG.md](docs/CHANGELOG.md)
    and [docs/STATUS.md](docs/STATUS.md) too.

## How Claude works here
<!-- Enforced parts live in .claude/settings.json hooks; detail in docs/AGENT_WORKFLOW.md. Keep this section short. -->
- **Delegate to sub-agents** (`.claude/agents/`, model pinned in each file). File hunts → `scout` (haiku).
  Research (Calagopus, libraries, web) → `researcher` (sonnet) or `/research <question>`. A plan with 3+ steps or a
  change to 3+ files → `verifier` (sonnet) or `/verify` **before** saying done, committing or deploying. Extension,
  auth or deploy changes → also `reviewer` (opus). Launch independent agents in parallel.
- **Brief with facts, not opinions:** the question, paths and constraints. Never your guess at the answer.
  Start agents **fresh**, never as a fork of the conversation: the brief is all they get, so make it complete.
- **No guessing:** only state an endpoint, field, file, flag or command you read or ran in this session; cite
  `file:line` or the URL. Otherwise say "unverified" or "I don't know". Evidence is pasted output, never a summary
  like "tests pass". Re-read a file before editing it if it may have changed.
- **Keep context small:** open docs through the table below. Grep headings and read the section you need. Read
  only the top entry of `docs/CHANGELOG.md` and only the needed § of `REBUILD_PLAN.md`. Large output goes to a
  sub-agent, which returns a summary.
- Hooks: a Stop hook runs typecheck when TS changed and blocks finishing on errors. Edits to `design-system/` and
  `/srv/h0rizon-panel/` are blocked.

## Where to find information
This file is a router: find the topic below and open that doc for detail. When a topic grows its own doc, add a row here.
When sources disagree, the higher one wins; record the conflict in `docs/SOURCE_OF_TRUTH.md`.

| Need | Go to |
|------|-------|
| What endpoints exist on *our* version | live `curl -s http://127.0.0.1:8000/openapi.json` (read-only) |
| Calagopus behaviour, auth, extension traits | source, panel + wings `release-1.2.9` in `/home/ubuntu/h0rizon-dev/` (read-only copies; pins in SOURCE_OF_TRUTH), https://github.com/calagopus |
| Calagopus intended usage | docs MCP server (`query_pages`/`get_pages`) or https://calagopus.com/docs |
| **What we are building and in what order** | [REBUILD_PLAN.md](REBUILD_PLAN.md) |
| **UI: every component, screen, token and rule** | the design system in [`design-system/`](design-system/) (the owner's zip, byte-exact: start at `design-system/README.md`, then `components/<Comp>/README.md` and `preview.html`; `tools/visual/ref.mjs` screenshots a preview). Build every screen to its preview's markup, including what its script draws (D-027). It wins over anything else about the UI (D-022, D-026). Never edit it by hand; the Marketplace and Admin components are regenerated from the app by `tools/ds-site/from-app.mjs` (D-047). Browsable at https://panel.ofekassiag.com/design (`web/ds-site/`). **Anything a screen leaves out goes in [docs/DESIGN_GAPS.md](docs/DESIGN_GAPS.md)** with the reason |
| **Which design-system components exist and where each is already used in our code** (check before building any UI) | [docs/DESIGN_SYSTEM_CATALOG.md](docs/DESIGN_SYSTEM_CATALOG.md) |
| How the whole system fits together (Caddy, Calagopus, Wings, extension, instances, backups) | [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md) |
| What the new app does, page by page | [docs/FEATURES.md](docs/FEATURES.md) |
| Admin customisation (branding, announcements, email templates, OAuth, limits; what the app must honour) | [docs/ADMIN_CUSTOMISATION.md](docs/ADMIN_CUSTOMISATION.md) |
| Instances (multi-instance servers, `.h0/active`, game root, rule 7) | [HOW_IT_WORKS.md §7](docs/HOW_IT_WORKS.md#7-instances) |
| Marketplace installs | [HOW_IT_WORKS.md §8](docs/HOW_IT_WORKS.md#8-marketplace-installs), [marketplace API](docs/marketplace-api-presets-community.md) |
| Backups | [HOW_IT_WORKS.md §10](docs/HOW_IT_WORKS.md#10-backups) |
| Desktop app (Tauri v2) and local/user-owned nodes: chosen direction, rules phase 1 code must follow now, readiness per milestone | [docs/DESKTOP_AND_NODES.md](docs/DESKTOP_AND_NODES.md) (options and risks: [REBUILD_PLAN.md §5–6](REBUILD_PLAN.md#5-phase-2-desktop-app-tauri-v2)) |
| Calagopus and browser behaviour we learned the hard way | [docs/PITFALLS.md](docs/PITFALLS.md) |
| Environment facts, locked decisions, owner action table | [docs/SOURCE_OF_TRUTH.md](docs/SOURCE_OF_TRUTH.md) |
| Why a decision was made | [docs/decisions/](docs/decisions/) (ADRs) |
| Owner-only procedures (with backup + rollback) | [docs/runbooks/](docs/runbooks/) |
| **Everything not done yet** (gaps incl. blocked, parity, milestones, owner items; software never depends on the egg) | [plan.md](plan.md) |
| What changed and when | [docs/CHANGELOG.md](docs/CHANGELOG.md) (older: [docs/archive/](docs/archive/)) |
| How Claude sessions work: sub-agents, models, verification, context rules | [docs/AGENT_WORKFLOW.md](docs/AGENT_WORKFLOW.md) |
| UI and extension rules (load automatically when you touch those folders) | [.claude/rules/](.claude/rules/) |
| Extension routes and how to build it | [extension/README.md](extension/README.md), [docs/marketplace-api-presets-community.md](docs/marketplace-api-presets-community.md) |
| 1.2.9 route list, exact server permission keys, security findings | [research/](research/) |

## Retired v1
`/home/ubuntu/h0rizon-v1/` holds the retired app, its old docs and plans (`plan.md`, `ADMIN_PLAN.md`,
`MARKETPLACE_PLAN.md`, the old `design/` files, old FEATURES and runbooks) with full git history. It is **not a
source of truth** and is never deployed. Only use it to copy proven logic and tests into the new app, as REBUILD_PLAN
§3.2 lists, and adapt them. If something there disagrees with this repo, this repo wins.

## Repository layout
```
design-system/   the UI source of truth (owner's zip)
upstream/        the fork: Calagopus panel 1.2.9 + extension v1.1 compiled in (docs/FORK_PATCHES.md)
web/             the new app (Vite, TanStack Router/Query)   extension/  extension working copy (v1.2, not compiled in)
packages/core/   pure logic + typed Calagopus client         deploy/     Caddy copy, deploy scripts, backup, eggs/
packages/ds/     design system as React components           docs/       everything linked above
tools/visual/    real-browser screenshots + axe (mocked API) research/   discovery notes
```
npm workspaces from the repo root: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run dev`,
`npm run gen:api` (types from `/openapi.json`), `npm run sync:ds` (CSS from `design-system/`, sha256-checked against
`design-system/VERSION.json`; never edit or reformat that folder). `desktop/` comes in phase 2.

## Working conventions
- The design system (`design-system/`) wins over every other UI source. Pick-and-do flows are dialogs; browsing is pages.
- Owner UI rules (one-to-one with previews, deliberate fixes, motion, public pages): [.claude/rules/ui.md](.claude/rules/ui.md).
- Stack: TypeScript, React 19, Vite, Tailwind 4 (DS tokens), shadcn/ui on Radix (restyled to the DS), Zustand
  (client state), TanStack Query (server state), TanStack Router, Biome, Vitest + Testing Library + MSW.
  Backend: Rust, as a Calagopus extension (versions match core).
- API types are generated from the live `/openapi.json`; don't hand-write types for core endpoints.
- Naming: extension id `com.ofekassiag.h0rizon`, tables `h0_*`, routes `/h0rizon`, permissions `h0rizon.*`,
  instance marker files under `.h0/`, CSS tokens as in the design system, browser storage keys `h0:` / `h0.`.
- Run typecheck, lint and tests before deploying. The owner often runs long autonomous sessions: keep improving
  steadily, and leave owner-approval items (see STATUS) alone.
