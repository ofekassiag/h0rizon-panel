# Known pitfalls (learned the hard way)

> **Read this with care (2026-11-15).** These lessons come from the retired v1 app. The **Calagopus, Wings, browser,
> CSP and Radix facts still apply** to the new app. File and component names (`features/…`, `lib/…`, `.spill`,
> `.det`, `tools/visual/*.mjs`) refer to `/home/ubuntu/h0rizon-v1/frontend/` and `/home/ubuntu/h0rizon-v1/tools/`,
> not to this repo. When a lesson is ported into the new app, update its entry to the new file names.

## New app (2026-11-15 onward)
- **Never let Biome (or any formatter) touch `design-system/`.** It is the owner's design system, byte-exact; `sync-ds.mjs`
  checks the sha256 in `design-system/VERSION.json` and refuses to run otherwise. `biome.json` excludes it; restore it
  from git if it trips.
- **Build screens from the preview markup, not from memory of the classes.** M1 used the right stylesheet but left out
  parts of the previews (brand-panel cards, Home side column, OTP boxes), and the result read as "the wrong design
  system". Render the preview with `tools/visual/ref.mjs` and compare screenshots before calling a screen done.
- **Mark workspace packages side-effect free** (`"sideEffects"` in their package.json). Without it the `@h0/ds` barrel
  pulled the whole gallery into the entry chunk (151 KB → 119 KB gzip).
- **The host has no system fonts** (removed in the 2026-11-14 cleanup): headless Chromium crashes ("Page crashed").
  `tools/visual/setup.sh` unpacks DejaVu and fontconfig into `.cache` and `run.sh` sets `FONTCONFIG_FILE`.
- **Sign-in redirects must never wrap `/login`.** While `<Navigate to="/login?next=…">` is in flight the guard can
  render again with the location already at `/login`; nesting it grew `next` until the test ran out of memory.
  `RequireAccount` returns nothing on `/login` and builds `next` from pathname + search only.
- **`["*"]` for a non-owner is role-only access** (v1 lesson, still true): test fixtures need `is_owner: true` for
  "can do everything".
- **Menus are non-modal** (`DropdownMenu modal={false}`): modal menus aria-hide the page while it stays focusable.
- **Keep pages lazy** (`lazyRouteComponent`): the entry budget is 150 KB gzip; with pages eager it was 158 KB.
- **Live CSP blocks axe injection** (correctly). `tools/visual/live.mjs` checks errors under the real policy, then runs
  axe in a second `bypassCSP` context. Turnstile's frame logs its own CSP and `%c` lines: not app errors.
- axe in jsdom can't check colour contrast; only `tools/visual` (real Chromium) can. Run it after visual changes.

## MessagePack cache: no `skip_serializing_if` on cached types (2026-11-26)
- `state.cache.cached` stores values with `rmp_serde::to_vec` (`upstream/shared/src/cache.rs:709`), which writes a
  struct as an array by position. A field skipped when empty shortens or shifts that array and every read fails, for
  example "invalid length 2, expected struct Hashes with 3 elements" (Modrinth sends sha1 + sha512, no sha256). It
  broke every Modrinth version list, so picking a modpack said "Modrinth could not be reached". Keep every field on a
  cached type, and bump the cache key's `vN` when its shape changes. Test: `market::tests::hashes_survive_the_cache`.

## The H0rizon egg can be renamed (2026-11-25)
- The owner imported the H0rizon egg and renamed it "Minecraft". Matching `/h0rizon/i` on the egg name hid the Create
  wizard's software step (it showed "installs its own game files"). Recognise the egg by its launcher: a start command
  running `.h0/boot.sh` (`isH0Egg` in `@h0/core/minecraft/gameRoot`; servers: `isMultiInstance` / `onH0`). The egg
  list (`GET /api/admin/nests/{nest}/eggs`) carries `startup_commands` [Verified: live /openapi.json AdminNestEgg].

## From v1

Read the entries for the area you are about to change; each one cost real debugging time.
[CLAUDE.md](../CLAUDE.md) links here. Add a new pitfall in the same change that fixes it.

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
- Run `npm run typecheck` (which includes test files) before deploying; `deploy-panel.sh` fails on test type errors too.
- The 1.2.9 spec omits path params for `PUT schedules/{schedule}/steps/order`; `features/schedules/api.ts` passes them with a cast.
- The backend answers `/api*`, `/openapi.json`, `/wings-proxy*`, `/assets*`, `/avatars*` and `/publicdata*` itself (note: any path *starting* with `assets`, `avatars` or `publicdata`). Never put app routes there (`app/routes.test.ts` checks the list).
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
- **Software is not the egg name.** Use `useSoftware`/`detectSoftware` (`lib/minecraft/software.ts`): owners swap jars inside an egg (a Paper egg running Fabric). Forks before parents in its name table (Purpur prints Paper lines, NeoForge mentions Forge), and Minecraft versions must not match inside other numbers (`neoforge-21.1.77` is not 1.1.77).
- **Player heads** (`PlayerHead`): offline-mode servers report v3 UUIDs made from the name, which mc-heads.net shows as Steve; only v4 (Mojang) UUIDs are used, otherwise the name. `server-icon.png` is only shown after a PNG signature check.
- **mclo.gs** (`lib/mclogs.ts`): post form-encoded (`URLSearchParams`), never JSON: JSON triggers a CORS preflight that api.mclo.gs answers without `Access-Control-Allow-*`, so the browser would block it. The same is why logs can't be deleted from the panel. In `tools/visual`, always `page.route('https://api.mclo.gs/**')` so checks never upload anything.
- **Panel CSP** (since 2026-11-21 the backend's, `upstream/backend/src/lib.rs:1143-1170`): `connect-src *`, `img-src * blob: data:`, `frame-src *`, `script-src 'self' blob:` plus the captcha provider's script domain; Caddy no longer sets one. A third-party *script* still can't load. Before the cutover (Caddy, for the record): `connect-src https://api.mclo.gs` (console Share), `connect-src https://api.modrinth.com` (Add-ons) and `script-src`/`frame-src https://challenges.cloudflare.com` (Turnstile). A new third-party script, frame or API needs a Caddy change, so ask the owner first. Turnstile is the only captcha rendered natively (`features/auth/Turnstile.tsx`); other providers, or a Turnstile script that can't load, hand sign-in off to old.
- **Account gates** (`features/auth/AccountGates.tsx`): Calagopus 403s nearly every client route while an account must verify its email or set up required 2FA (`IGNORED_REMEDIABLE_PATHS`), so `useAuthGate` shows a dedicated screen instead. Email verification applies to admins too.
- **Rate limits (429)**: `toApiError` rewrites Calagopus's "you are ratelimited, retry in Ns" into plain text and sets `retryAfter`; queries wait that long before retrying and don't retry at all past 30 s (`app/providers.tsx`).
- **Instances** (`features/instances/`): the egg's installer and launcher read marker files (`.h0/install`, `.h0/active`, `instances/<slug>/.h0/instance.json`), never egg variables: startup changes reach Wings in a 5 s batch and a power **start** doesn't re-sync (only a reinstall does), so a variable-driven switch could boot the previous instance. Stop gracefully first (Wings's reinstall kills after 30 s), write the files, then reinstall with `truncate_directory: false`. After `PUT startup/docker-image`, wait ~7 s before starting. Edit `deploy/eggs/h0rizon-minecraft/install.sh` and rerun `build.py`; never hand-edit the JSON. **Game files** (server.properties, worlds, player lists, eula.txt, plugins/mods) must go through `useGameRoot` + `at(root, …)` (`features/instances/gameRoot.tsx`), never a hard-coded `/…` path, or they miss the active instance. **Never truncate a restore or reinstall on an instance server**: BackupsPage hides "clean restore" (an instance backup lacks the other instances) and SettingsPage's Reinstall goes through `installInstance` for the active instance.
- Route crashes show `app/RouteError.tsx`. Server pages have their own boundary, so the shell stays usable.
- **shadcn/ui (Radix) widgets** (`components/shadcn/`, D-016):
  - Radix Select forbids `""` as an item value. `components/ui/Select` maps `""` to a sentinel, so "Choose…"/"Custom" options still work; don't use the primitive directly with `""`.
  - Disabled menu items and options are divs with `aria-disabled="true"`, not `disabled` buttons: assert `toHaveAttribute('aria-disabled', 'true')`, not `toBeDisabled()`.
  - Tests pick options with `pickOption`/`optionLabels` (`src/test/select.ts`); `user.selectOptions` only works on native selects. `src/test/setup.ts` polyfills `ResizeObserver`, pointer capture and `scrollIntoView` for jsdom.
  - The dialog store is global: a dialog left open by one test aria-hides the next test's page. `setup.ts` calls `closeAllDialogs()` after each test.
  - Radix opens menus on **pointerdown**, so a menu that appears under the finger (the phone bottom sheet) selected the item there on pointerup. `Menu` opens on click for touch, pen and phones. A menu item's `onSelect` runs on the next tick, after the menu has returned focus to its trigger, so a dialog opened from it returns focus there.
  - Don't pass your own `id` to `DialogTitle`/`DialogDescription`: Radix wires `aria-labelledby`/`aria-describedby` to its own ids.
  - `npx shadcn add` set up a third-party npm package named `cn` for the class helper; it was removed. Check `package.json` after every `shadcn add`.
  - `kbd`, `alert`, `field` and `input-group` were written by hand to shadcn's API (the registry MCP returned no source); `InputGroup` shows the focus ring on the group, so its input drops its own outline.
- **Measure elements that mount late with a callback ref.** `AreaChart` measured its plot in a mount effect, but the plot box only appears after the loading skeleton, so the observer never attached: the SVG kept its 900 px default width, scaled up and grew too tall. A callback ref attaches whenever the box mounts.
- **The console page sizes the log in JS** (`useFitConsole`). CSS can't know what sits above it (announcements, boot card, EULA/Java alerts). If you change the console card or chart chrome, re-check `tools/visual/console.mjs` at 1920×1080.
- **Players over time are browser-only** (`lib/minecraft/playerHistory.ts`, localStorage). Don't present them as complete history.

## Design-system previews are drawn by script (2026-11-16)
`design-system/components/*/preview.html` fill empty `<div id=…>` and `data-head` placeholders from an inline script
using `components/bundle.js`. Rendered without JS they look complete but lack every chart, sparkline, head and block
icon, and a screen built from that render misses them (the owner caught this). Read each preview's `<script>` and
build those parts with `@h0/ds` charts (D-027).

## TanStack Router: a `/$` splat can match the empty rest (2026-11-16)
`/servers/$id/$` also matched `/servers/$id`, so the new overview never showed. Give catch-alls at least one
segment (`/servers/$id/$section/$`).

## Server pages (2026-11-16)
- `ServerLayout` renders no element: pages must stay direct children of `main.dk-c` (the design system's `.dk-c > .ov`).
- Console lines carry `kind` (`echo`, `marker`): anything that reads the log as server output (health, players,
  EULA/Java detection, boot facts) must skip lines with a `kind`.
- **No console history for an offline server (2026-11-28):** our Wings has `send_offline_server_logs: false`, so
  `send logs` returns nothing once the server stopped ([Verified: wings `message_handler.rs:93-96`, node config]).
  A prompt that reads the console only works if the page watched the crash live; a reload, another tab or a
  reconnect loses it. The EULA prompt also reads `eula.txt` in the game root when the server is offline.
- Charts stacked on one time axis share `hover`/`onHover`; strips use `compact` or their plot is ~20 px tall (the
  bottom margin is for axis labels). A vertical SVG line has no width, so Playwright's `:visible` never matches it.
- Smooth `scrollIntoView` moves the page after a click; measure positions only after it settles.

## File listing pages (2026-11-17)
- Modrinth's `/project/{id}/version` without a loader filter is several MB for big projects (Simple Voice Chat:
  4.8 MB), over the extension's 4 MB provider cap: the extension answers an error. Always pass `loaders`.
- Calagopus answers `per_page` above 100 on `GET /api/client/servers/{server}/files/list` with
  "per_page: greater than 100" (the Files page showed "Couldn't open this folder" and Advanced showed nothing). Use
  `listAll()` in `web/src/features/files/queries.ts`, which pages 100 at a time. The extension calls Wings directly
  and isn't limited.

## Files and CSS (2026-11-16)
- **App CSS beats the design system no matter the specificity.** `web/src/index.css` imports the DS stylesheet into
  `@layer components`; everything in `index.css` itself is unlayered and wins. `all: unset` on a helper class
  therefore undid the DS phone rule that hides table columns. Reset only the properties you mean (background,
  border, padding, font, color), never `all`.
- **A signed Wings URL works 5 times** (`api.max_jwt_uses`). Resumable uploads make one request per 8 MiB chunk,
  so `@h0/core/upload` fetches a fresh `files/upload` URL every 4 requests and on a 401/403. Downloads need one URL
  per click.
- **TanStack `<Link>` marks itself active by prefix.** `/servers/x` is "active" on `/servers/x/files` unless the link
  has `activeOptions={{ exact: true }}`; the NavBar uses exact matching.
- **Deleting files goes to Calagopus' trash** (`files/delete` with `permanent: false`) unless the panel or server
  turned the trash off; then the response's `entries` is empty and the files are gone. Say which in the toast.

## Admin settings (2026-11-16)
- **`GET /api/admin/settings` returns secrets in clear**: the SMTP password and the captcha `secret_key` [Verified:
  Calagopus 1.2.9 `backend/src/routes/api/admin/settings.rs`; only the PUT reply goes through `censored()`, whose
  placeholder is an empty string]. Never render, log or put these values in a query devtools dump; the Settings page
  shows "Set" / "Not set" and sends the fetched value back only when the admin did not replace or remove it.
- PUT merges: every top-level section and every field inside it is optional, so send only what changed. `mail_mode`
  and `captcha_provider` are tagged unions and are sent whole.
- **A layered `!important` beats an unlayered one.** The DS stylesheet is in `@layer components`, so an
  `!important` in `web/src/index.css` cannot override a DS `!important` (the cascade flips for important
  declarations). Put such overrides in `packages/ds/src/styles/glue.css`, inside the layer, with more specificity.
- `GET /api/admin/backup-configurations` includes each target's `backup_configs` (S3 keys and the like). Treat it
  like the settings secrets: never render or log it; the Backups page shows only `backup_disk`.
- `GET /api/admin/oauth-providers` includes each provider's `client_secret`; never render or log it.
