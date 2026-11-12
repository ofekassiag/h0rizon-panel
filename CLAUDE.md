# H0rizon Panel: start here (AI agents and humans)

This file is the entry point for any AI session working in this repository.
Read it first, then follow the **Where to find information** map below.
`AGENTS.md` is a symlink to this file, so non-Claude agents read the same rules.

## Mission
Build **H0rizon Panel**, a custom React/TypeScript game-server panel served at
**https://panel.ofekassiag.com**. It is built **on top of Calagopus**: Calagopus stays the
backend and source of truth for users, servers, permissions, allocations and server state.
The stock Calagopus UI moves to **https://old.ofekassiag.com** and keeps working.

Core principle: **build on Calagopus, not alongside it.** We don't fork it, we don't
duplicate its business logic, and we don't run a second backend.

## Current phase
Phases 2, 3, 4, 7 and 10 are done and live (Phase 3: extension v0.1 installed on `:heavy` 2026-11-11). **Phase 9 (hardening) is ongoing.** Phase 8 is partly live: the Add-ons page (Modrinth search, enabled 2026-11-11) and `/market` (the same browser with a server picker, 2026-11-12); the extension-backed marketplace isn't built. **Phase 5 (instances) is live in the frontend (2026-11-12)** on core APIs and marker files, no extension change ([ADR 0007](docs/decisions/0007-instances-on-core-files.md)); it only shows on servers using the egg in `deploy/eggs/h0rizon-minecraft/`, which the owner hasn't imported yet. **Self-serve creation is built as extension v0.2 (2026-11-12) but not installed**: it waits for the owner's go-ahead ([runbook](docs/runbooks/extension-v0.2-selfserve.md)); the installed extension is still v0.1. **The setup gate (Phase 6) is not built.** Extension work needs routes and tables, and every extension rebuild restarts the panel: run those rebuilds past the owner like any infra change (rule 2). Open owner items are in the SOURCE_OF_TRUTH owner action table and [docs/STATUS.md](docs/STATUS.md). `plan.md` was approved on 2026-11-09.
- **What's built, by area** (console, files, properties, players, backups, startup, settings, network, users, schedules, databases, instances, activity, account, dashboard, add-ons, shell): see **[docs/FEATURES.md](docs/FEATURES.md)**. Read the relevant section before changing a feature, and update it in the same change.
- **`panel.ofekassiag.com` serves the H0rizon SPA** (cut over 2026-11-09 at the owner's request). Sections not built yet show a placeholder linking to old.ofekassiag.com. Deploy with `deploy/deploy-frontend.sh`; roll back with `deploy/rollback-frontend.sh` (see `deploy/caddy/README.md`).
- Phase 3 extension: v0.1 in `extension/com_ofekassiag_h0rizon/` is **compiled and installed 2026-11-11 20:15 UTC on `calagopus/panel:1.2.9-heavy`** (owner approval 2026-11-11). Rebuild after source changes: `cargo check`/`cargo test` in `/home/ubuntu/h0rizon-dev/calagopus-panel` (SQLX_OFFLINE=true), `python3 extension/package.py`, copy the `.c7s.zip` to `/opt/calagopus-panel/build/extensions/`, `docker compose restart web` (the heavy supervisor keeps serving the old binary while it builds). Infra changes still need the owner's approval in the conversation.
- Real-browser checks: `tools/visual/` (screenshots with a mocked API, interactions, axe with colour contrast). See its README.

Phase status is tracked in [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md#phase-status); a human-readable summary of what changed is in [docs/CHANGELOG.md](docs/CHANGELOG.md) (keep it updated).

## Hard rules (never break)
1. Never reset, truncate or hand-edit the Calagopus database. Never delete existing servers, users or volumes.
2. Never change Calagopus, Wings, Caddy, Docker, firewall or DNS configuration without explicit
   owner approval in the current conversation. Before you edit an infrastructure file, back it up with a timestamped copy.
3. Never print, commit or send secrets. This covers `APP_ENCRYPTION_KEY`, `DATABASE_URL`, Wings `token`,
   API keys and session cookies. `/opt/calagopus-panel/compose.yml` and
   `/etc/calagopus-wings/config.yml` contain secrets: read them only with redaction.
4. Never put privileged credentials (admin API keys, Wings tokens) in the browser bundle.
   All privileged operations are authorized server-side (Calagopus core or our extension).
5. Never invent Calagopus endpoints, traits or fields. Verify against the sources below and
   tag every claim in docs: **[Verified: <source>]**, **[Proposed]** or **[Unverified]**.
6. Reuse Calagopus APIs first. Add code to our Rust extension only when core can't do it.
   Never modify Calagopus core source.
7. Reinstalls of multi-instance servers must use `truncate_directory: false`. A `true` wipes every instance.
8. Keep `old.ofekassiag.com` (the stock UI) working at all times. It is the rollback path.
9. **Never run `git commit` or `git push`, and never offer to.** The owner forbids commits; the repo is a working tree only.
10. Changes to the live site go through `deploy/deploy-frontend.sh`. Never edit files under `/srv/h0rizon-panel/` by hand. The script typechecks, tests and builds, carries over the last 2 days of hashed assets for open tabs, swaps the `current` symlink, then smoke-tests through Caddy (index plus entry script). On failure it rolls back to the previous release automatically.
11. When a fact or decision changes, update [docs/SOURCE_OF_TRUTH.md](docs/SOURCE_OF_TRUTH.md) in the same change.

## Where to find information (priority order)
When sources disagree, the higher one wins. Record the conflict in `docs/SOURCE_OF_TRUTH.md`.

| # | Source | Use it for |
|---|--------|------------|
| 1 | **Live instance**: `curl -s http://127.0.0.1:8000/openapi.json` (read-only), running config (redacted) | Which endpoints exist and their request/response schemas on *our* version |
| 2 | **Calagopus source** @ panel `release-1.2.9` (`550027d1613d0f2d7c8abc48dd7f768bfed05c71`), wings `release-1.2.9` (`e01f67145a46cc41d95004b7d9fd1ad9f6a590f6`), https://github.com/calagopus | Behaviour, auth, extension traits, Wings internals |
| 3 | **Calagopus docs**: docs MCP server (`query_pages` / `get_pages`) or https://calagopus.com/docs | Intended usage, configuration, extension concepts |
| 3a | **[docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md)** | How the whole system fits together: Caddy routing, Calagopus/Wings, the SPA, sign-in, **the extension** (routes, limits, build, rollback), instances, deploys, backups, testing, where to change what. Read it first in a new session. |
| 3b | **[docs/STATUS.md](docs/STATUS.md)** | One-page owner summary: what's live, what's waiting on the owner (with runbooks), what's untested. Keep it current. |
| 3c | **[docs/FEATURES.md](docs/FEATURES.md)** | What each H0rizon page does, which Calagopus routes and permissions it uses, and its edge cases |
| 4 | **[docs/SOURCE_OF_TRUTH.md](docs/SOURCE_OF_TRUTH.md)** | Environment facts, locked decisions, naming conventions |
| 5 | **[plan.md](plan.md)** | Architecture, per-feature specs, roadmap, acceptance criteria |
| 6 | **[docs/decisions/](docs/decisions/)** | Why each locked decision was made (ADRs) |
| 7 | **[design/](design/)**: `Panel_Design_System.html` (tokens/components, wins over the prototype), `Minecraft_server_panel.html` (screens/interactions, simulated data), `for_the_plan.md` (the original brief) | All UI work |
| 8 | **[research/](research/)** | Notes from discovery: infra inventory, API inventory, extension system, design tokens, security findings |
| 9 | General knowledge of Pterodactyl, Pelican and others | Never enough on its own. Calagopus is not Pterodactyl. |

## Repository layout
```
CLAUDE.md / AGENTS.md     ← you are here
plan.md                   ← the technical blueprint (42 sections)
docs/HOW_IT_WORKS.md      ← how everything fits together (incl. the extension)
docs/SOURCE_OF_TRUTH.md   ← facts register and decisions
docs/FEATURES.md          ← feature inventory by area (read before changing a feature)
docs/PROJECT_OVERVIEW.md  ← vision, feature map, glossary, phase status
docs/decisions/           ← ADRs
design/                   ← owner-supplied design references (do not edit; copy into code)
research/                 ← discovery notes, live route list
frontend/                 ← React + Vite SPA (see frontend/README.md)
tools/visual/             ← real-browser screenshots / axe with a mocked API (not a project dependency)
extension/                ← Rust Calagopus extension com.ofekassiag.h0rizon (v0.1 installed)
deploy/                   ← Caddy config copy, backup timer/scripts, eggs/ (H0rizon multi-instance egg)
```

## Known pitfalls (learned the hard way)
- **Query keys encode the value type.** File text lives under `rawContentKey(id, path)`; anything parsed goes under `derivedKey(id, kind, path)` (`features/files/api.ts`). Mixing them crashed the editor.
- Tests that type into inputs on pages with extra background queries can flake (React 19 + user-event: a re-render mid-`clear()` keeps the old value). Let those queries settle before typing (see `settled()` in `PropertiesPage.test.tsx`).
- **Never return `NaN` as query data.** `NaN !== NaN`, so React Query treats it as new on every render and loops ("Maximum update depth"). Map it to `null`.
- **Never pass a freshly built object/array as an effect dependency** (e.g. a CodeMirror `Extension`). Memoise it, or the effect re-runs on every render (this froze the editor page). `FileEditor.test.tsx` guards this.
- Worlds: the card uses the **saved** `level-name` (an unsaved "Use" must not unlock deleting the loaded world). No world can be deleted while the server runs.
- MOTD is edited as escaped text (`motdToInput`/`motdFromInput`): a real newline shows as `\n`, and typed `\n`/`\u00A7` become real characters before serializing. The preview takes the real value.
- Online players: `parseListOutput` is anchored after the log prefix (chat can't spoof it) and only accepted right after we sent `list`.
- History: "now" advances on live refetch; `range` is checked with `Object.hasOwn`; `back` is capped. Lazy routes don't reload on chunk errors while offline.
- Properties: unsaved edits survive a refetch with new file text (edited keys are kept, the rest updated, with a notice).
- URLs built from file paths encode each segment (`urlPath` in `lib/paths.ts`). Player commands that can't be built (invalid names) show a message instead of failing silently.
- **`files/write` needs `files.create`**, not `files.update` (write.rs). The editor, Properties, Players JSON edits and the EULA prompt check `files.create`.
- **`can()` and `["*"]`**: Calagopus sends `permissions: ["*"]` whenever there is no subuser row. For a non-owner, non-admin that means role-only access, so `can()` then uses only the role's `server_permissions`.
- Console socket (`ServerSocket.ts`): each `open()` is a generation, and stale token or socket results are dropped (no leaked sockets on double Retry or stop-mid-fetch). Token refresh has an in-flight guard; after repeated failures it falls back to a normal reconnect instead of "denied". The provider waits on `server.data`, not `isSuccess`.
- Startup rules accept the `int`/`num` aliases. PHP-only regex features (`x`, `\A`, atomic, possessive) are skipped client-side. Errors show for all editable variables, because Calagopus validates every variable on save.
- Account: "Sign out other sessions" uses the bulk `DELETE account/sessions` (keeps the current one). SSH key names are ≤31 characters; the 2FA-disable code must be 6 or 10 characters. Trash settings follow `allow_changing_trash_settings` with no admin bypass (trash.rs has none). The Java prompt honours `allow_overwriting_custom_docker_image`.
- Subuser `ignored_files` must **end with the editor's own** `server.ignored_files` (Calagopus returns 400 "less restrictive than self"). The form strips that tail for editing and appends it on save (`features/users/inherit.ts`, as stock does).
- Database-instance backups don't offer Restore here: they need a target instance, and this panel has none.
- Schedule blocks: deleting an If deletes the whole block; an End If can't be deleted alone; branch markers can't be duplicated; "Add else" is disabled once there is one; `blockLayout` flags branches after Else. The run preview lists every matching second, and says when the timezone is assumed.
- Firewall: rule edits are position-based, so reorder/remove/import/deny-all are disabled while the editor is open. Leading-zero IPv4 octets are rejected and ports de-duplicated (max 1024 per rule), as the backend does. TCP+UDP with no limits counts as catch-all for shadow warnings. Cron accepts croner (Rust crate 4.x) extras: day `L`, `L-3`, `15W`, `LW`, and weekday `5L`, `FRI#2`. Those have no next-run preview (`cronHasExtras`).
- **Permission groups are plural**: `files.*`, `backups.*`, `allocations.*`, `subusers.*`, `schedules.*`, `databases.*` (plus `control.*`, `startup.*`, `settings.*`, `activity.*`). The singular names we used before hid pages from subusers. `lib/permissionNames.test.ts` fails on any unknown group.
- Run `npm run typecheck` (which includes test files) before deploying; `deploy-frontend.sh` fails on test type errors too.
- The 1.2.9 spec omits path params for `PUT schedules/{schedule}/steps/order`; `features/schedules/api.ts` passes them with a cast.
- Caddy redirects `/auth/*`, `/account*`, `/admin*`, `/server/*` and `/oobe*` on panel. to old.ofekassiag.com. Never put SPA routes there (`app/routes.test.ts` checks against `deploy/caddy/Caddyfile.current`).
- The server lock banner (`LockBanner` in `features/servers/socket.tsx`) shows live progress from WS `install progress` (`total` 100 = percent, optional label), `transfer progress` (archive bytes and files) and `backup restore progress` (`lockProgress`).
- After a **failed restore**, the lock banner offers **Acknowledge and unlock** (`POST backups/unlock`, `backups.restore`; stock ServerStateGuard). A failed install uses `settings/install/cancel` instead (see Settings).
- The Calagopus **409 gate** blocks almost every server route while the server is installing, transferring, restoring, or after a failed install or restore (`lockReason()` in `components/ui/Status.tsx` mirrors it). `ServerLayout` shows one banner for it; don't add per-page error handling for those states.
- **Post-login `next`** goes through `safeNext` (LoginPage.tsx): parsed with `URL`, same origin only; backslashes and control characters are rejected (`/\evil.com` resolves to another origin).
- `ErrorState` only shows messages for `ApiError`; for local errors (bad gzip, image too large) render the message yourself.
- Image preview refuses images over 50 MP from the header (`imageDims`: PNG/GIF/BMP/WebP/JPEG) before decoding. Viewer queries use `gcTime: 0` and the viewers are keyed by path.
- File-operation progress for an operation that already finished on this connection is ignored (`finishedOps`, as stock).
- **Every page needs a route in `app/router.tsx`.** History and Trash were built, tested and linked but never routed (404 in the real app, unnoticed because unit tests render pages directly). `app/routes.test.ts` now checks that `/servers/${id}/<section>` links have routes.
- The `.det` grid colours `span:nth-child(odd/even)`: wrap rows in `Fragment`, not a `display: contents` span (that made the shortcut list alternate colours).
- **No `blob:` images**: the CSP allows `img-src 'self' data: https:`. The server icon preview uses a data: URL (FileReader). Blob URLs for downloads (`a.download`) are fine.
- **Never let Vite inline assets** (`assetsInlineLimit: 0` in `vite.config.ts`): the panel CSP has `font-src 'self'`, so inlined `data:` fonts (small Open Sans subsets) were blocked in real browsers. Found with the first real-browser check.
- **Real-browser screenshots**: `tools/visual/` (`./setup.sh` once, then `./shoot.sh <outdir> [filter]`). Chromium via Playwright with its shared libraries unpacked from `apt-get download` into `tools/visual/.cache` (no sudo, nothing system-wide). Signed-in pages are rendered against the live build with every `/api` call mocked from the a11y fixtures; signed-out pages can also be shot for real. Never use the owner's credentials. `node contrast.mjs` there runs axe with real colour contrast on 24 pages in both themes (0 violations, last run 2026-11-12); rerun it after visual changes.
- **Focus rings**: an input inside a styled wrapper (`.spill`, `.cmd`) sets `outline: none`, which beats the global `input:focus-visible` ring (same specificity, later). Give the wrapper the ring with `:has(input:focus-visible)`. `tools/visual/focus.mjs` Tabs through pages and flags stops with no visible focus.
- **Windows high contrast** drops backgrounds and box-shadows. Controls whose edge or selected state is drawn that way need an entry in the `@media (forced-colors: active)` block at the end of `panel.css` (outline for edges, `Highlight`/`HighlightText` for selected). Check with `FORCED=1 ./shoot.sh` in `tools/visual`.
- **Panel CSP third parties** (Caddy, `deploy/caddy/Caddyfile.current`): `connect-src https://api.modrinth.com` (Add-ons) and `script-src`/`frame-src https://challenges.cloudflare.com` (Turnstile). A new third-party script, frame or API needs a Caddy change, so ask the owner first. Turnstile is the only captcha rendered natively (`features/auth/Turnstile.tsx`); other providers, or a Turnstile script that can't load, hand sign-in off to old.
- **Account gates** (`features/auth/AccountGates.tsx`): Calagopus 403s nearly every client route while an account must verify its email or set up required 2FA (`IGNORED_REMEDIABLE_PATHS`), so `useAuthGate` shows a dedicated screen instead. Email verification applies to admins too.
- **Rate limits (429)**: `toApiError` rewrites Calagopus's "you are ratelimited, retry in Ns" into plain text and sets `retryAfter`; queries wait that long before retrying and don't retry at all past 30 s (`app/providers.tsx`).
- **Instances** (`features/instances/`): the egg's installer and launcher read marker files (`.h0/install`, `.h0/active`, `instances/<slug>/.h0/instance.json`), never egg variables: startup changes reach Wings in a 5 s batch and a power **start** doesn't re-sync (only a reinstall does), so a variable-driven switch could boot the previous instance. Stop gracefully first (Wings's reinstall kills after 30 s), write the files, then reinstall with `truncate_directory: false`. After `PUT startup/docker-image`, wait ~7 s before starting. Edit `deploy/eggs/h0rizon-minecraft/install.sh` and rerun `build.py`; never hand-edit the JSON. **Game files** (server.properties, worlds, player lists, eula.txt, plugins/mods) must go through `useGameRoot` + `at(root, …)` (`features/instances/gameRoot.tsx`), never a hard-coded `/…` path, or they miss the active instance. **Never truncate a restore or reinstall on an instance server**: BackupsPage hides "clean restore" (an instance backup lacks the other instances) and SettingsPage's Reinstall goes through `installInstance` for the active instance.
- Route crashes show `app/RouteError.tsx`. Server pages have their own boundary, so the shell stays usable.

## Working conventions
- Stack: React 19, TypeScript, Vite, Tailwind 4 (tokens from the design system), Zustand, TanStack Query,
  react-router, Biome, Vitest and React Testing Library. Backend: Rust, as a Calagopus extension (same versions as core).
- API types are generated from the live `/openapi.json`. Don't hand-write types for core endpoints.
- Naming: extension id `com.ofekassiag.h0rizon`, DB tables `h0_*`, API route prefix `/h0rizon`,
  permissions `h0rizon.*`, instance marker files under `.h0/` (the H0rizon egg has no variables, D-014), CSS tokens as defined in the design system (`--bg`, `--card`, …).
- No commits, ever (rule 9).
