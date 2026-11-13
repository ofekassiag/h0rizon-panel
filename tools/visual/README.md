# Visual check (real browser, mocked API)

`./setup.sh` once, then `./shoot.sh /some/outdir [filter]` → `d-<page>.png` (1440×900, full page) and
`m-<page>.png` (390×844) for the main pages of **https://panel.ofekassiag.com** (the deployed build).

- Every `/api/**` request is answered by Playwright from fixtures (the a11y suite's `FIX` table plus extras in
  `shoot.mjs`). Unmocked routes get a 404. **No request reaches Calagopus, no account or credentials are used.**
- Console errors are printed per page, except network/WebSocket noise (the fixture socket URL is fake on purpose).
  CSP violations show up here: that is how the blocked fonts and blob: images were found.
- No sudo: Chromium's missing shared libraries are `apt-get download`ed and unpacked into `.cache/debs`
  (used via `LD_LIBRARY_PATH`). Nothing is installed system-wide. Playwright is not a project dependency.

## Other scripts (run with the same `LD_LIBRARY_PATH` as `shoot.sh`)
- `THEME=light ./shoot.sh <outdir> [filter]` → `light-*.png`. `FORCED=1` emulates Windows high contrast
  (`forcedColors: 'active'`) → `hc-*.png`.
- `node interact.mjs <outdir>` → quick actions (Ctrl+K), shortcut help, a file row menu, a dialog, the phone menu.
- `node contrast.mjs` → axe-core in the real browser on 24 pages × both themes (2026-11-11 added: global activity, marketplace, databases, a schedule's page, the file editor, the console pop-out), **including colour contrast**
  (jsdom can't compute it). 0 violations on 2026-11-10 after fixing light `--bad`, in-text link underlines,
  login `<main>`/`<h1>` and the top-bar `<h1>`.
- `node states.mjs` → axe in interactive states the page check never opens (quick actions, shortcut help, a row
  menu, a dialog, the account menu, console suggestions, the editor's search panel, a schedule step menu, database
  details with the table browser, the upload panel), both themes. 2026-11-11: only the moderate `region`
  note on menus rendered outside landmarks remains (accepted; the menu itself has its role and label).
  `MOBILE=1 node states.mjs` runs the same at 390 px (plus the phone menu): same result.
- `node focus.mjs` → Tabs through 13 pages in both themes and flags any stop with **no visible focus change** (the
  element's or its wrapper's outline, shadow, border or background). 2026-11-11: found the search/filter pills and the
  console command line (their inputs set `outline: none`); fixed, now 0. `PAGES=/a,/b` limits the pages.
- `node reflow.mjs` → WCAG 1.4.10 **reflow**: 24 pages at 320 px (= 400% zoom) must not scroll sideways or push content
  past the edge outside a scroll area (the page scroller is `main`, since `body` hides overflow). `SPACING=1` adds the
  1.4.12 text-spacing override; `WIDTH=` changes the width (at 240 px it does catch the bottom nav, so it works).
  2026-11-11: 0 pages at 320 px and 1280 px, with and without the spacing override.
- `node leaks.mjs` → scans 29 pages' text and `title`/`aria-label`/`placeholder`/`alt` for leaked `undefined`, `NaN`,
  `null`, `[object Object]`, `Invalid Date`, `Infinity`; runs with the full fixtures and again with the bare a11y
  fixtures (missing optional data). 2026-11-11: the only remaining hit is Settings → Node in the bare run, whose
  fixture lacks `node_name`/`node_uuid` (both required in the 1.2.9 schema).
- `node failures.mjs` → 29 pages with the API failing (account and server load; everything else answers 500, 403 or
  an unexpected JSON shape; `MODES=hang` never answers). Flags route-crash screens, blank main areas and uncaught
  errors. 2026-11-11: found Files crashing on an unexpected reply (fixed); now 0 of 84.
- `node console.mjs <outdir>` → the console overview at 2000, 1920×1080, 1440×900, 1100 and 390 px in both themes (seeded players history, the command bar while typing, the ⋯ menu), plus Dashboard, Files,
  Settings and Players at 2000 px (wide layout), the Errors filter, the Share
  dialog and its result. Uses `page.routeWebSocket` for a fake Wings socket (Paper boot log) and mocks api.mclo.gs, so
  nothing is uploaded.
- `node shadcn.mjs <outdir>` → the shadcn/ui widgets in both themes: a row menu as the phone bottom sheet, an open
  Select (desktop and phone), a Select inside a dialog, and the sign-in card. 2026-11-12: found the bottom sheet
  selecting the item under the finger (fixed: touch opens on release).
- `node captcha.mjs [outdir]` → Turnstile on the sign-in page with Cloudflare's always-pass **test** site key: with
  today's CSP the script is blocked and the page falls back to old.; with the CSP bypassed in that browser the real
  widget renders, its token reaches `POST /api/auth/login`, and a fresh widget replaces the spent one.
- `node live.mjs <png>` → the console with a **mocked Wings WebSocket** (`page.routeWebSocket` on a
  `wss://node.ofekassiag.com/…` URL so the CSP allows it): auth handshake, `status`, a stream of `stats`. Use it to
  check live-only UI (sparklines, power state, anything that needs a "live" socket).
- `node upload.mjs` → a 20 MiB **resumable upload** through the real panel code against a fake Wings upload endpoint
  (HEAD offset, PATCH chunks, 409 on a wrong offset, 5 uses per signed URL, one dropped chunk). Prints the request
  log and checks the received bytes match (SHA-256).
- `node world.mjs` → **Import world** end to end (fake API, node upload and live socket): prints every file request
  in order, from the free-name check to the final rename and staging cleanup.
- `node passkey.mjs` → **passkeys** with Chrome's virtual authenticator (CDP `WebAuthn`) against a fake API:
  registers in Account → Passkeys, then signs in without a username, and checks the credentials the panel sends.
- `node login.mjs` → sign-in flows against a fake API: the `next` redirect, password + authenticator code,
  recovery code, and sign-up; prints the request bodies and where each flow ends.
- `node selfserve.mjs [outdir]` → **self-serve servers** with the extension v0.2 routes mocked: dashboard New server
  dialog (plan text, POST with Idempotency-Key, opens Instances) and the admin page (switch, node/egg, save, quotas);
  axe on both.
- `node instances.mjs [outdir]` → **Instances** against a fake multi-instance server (in-memory volume, power): list,
  create (checks the marker files and a non-truncating reinstall), switch (stop, marker, Java image, start), delete to
  trash; axe on list and form. `MOBILE=1`, `THEME=light` work.
- `node dbexplorer.mjs [outdir]` → the **database table browser** (Databases → Details → Browse tables) against a fake
  API: table list, 230 rows over 3 pages, NULL/binary/truncated cells, an empty table, a rows error. Prints PASS/FAIL
  per check and the row requests (read-only: only `POST explorer/rows`). `THEME=light` and `MOBILE=1` work as elsewhere; it also runs axe on the rows and the error state and checks for horizontal page scroll. 2026-11-11: all 18 pass in dark, light and at 390 px.
- `node firstrun.mjs [outdir]` → the dashboard for a new non-admin account with no servers: Get started card with a quota (button enabled) and without self-serve (reason in words), axe. `THEME=light MOBILE=1` for the phone. 10 checks pass (2026-11-12).
- `node local.mjs <outdir>` → checks the **local build** (`frontend/dist`, build it first) served at the panel's origin, for features not deployed yet. Currently the Add-ons page with the extension v0.5 market routes mocked (Modrinth and Hangar sources) and the setup screen (self-serve server installing and failed), both themes, 1440 and 390 px, with axe (serious/critical) and console errors. 2026-11-13: all 16 shots clean (after fixing the setup screen layout it found).
