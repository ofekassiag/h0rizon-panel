# Dialog Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every dialog in the panel gets the owner's chosen look (A · Plain, Neutral, Mono, Fraunces titles, Glow
surface, no red), and dialogs about one server show that server's own icon.

**Architecture:** `RichDialog` and `ConfirmDialog` (`packages/ds/src/components/overlays.tsx`) draw every dialog
(67 + 48 files); their header and footer markup is rewritten and styled by a new `packages/ds/src/styles/dialog.css`,
with props unchanged except a new `tile` on `ConfirmDialog`. A `DialogTile` React context lets a page say "dialogs
opened here are about this server": the server pages provide it once, so ~80 server dialogs show the server's icon
without touching each call site. A new web component `ServerIcon` shows the Minecraft icon from a new extension
client route. Extension 1.5 caches the icon whenever a server's status is pinged.

**Tech Stack:** React 19, TypeScript, Radix Dialog, plain CSS (DS tokens), `@fontsource-variable/fraunces`
5.3.0, Vitest + Testing Library + MSW, Playwright (`tools/visual`), Rust extension `com_ofekassiag_h0rizon`.

**Spec:** [docs/superpowers/specs/2026-11-24-dialog-shell-design.md](../specs/2026-11-24-dialog-shell-design.md)
(approved 2026-11-24). Prototype: [tools/prototypes/dialogs.html](../../../tools/prototypes/dialogs.html) — the
values in its `[data-dir="a"]`, `[data-color="glow"]` and `[data-tfont="fraunces"]` rules are the reference.

## Global Constraints
- Never edit `design-system/` or `packages/ds/src/generated/*` (synced, sha256-checked). New CSS goes in
  `packages/ds/src/styles/dialog.css`.
- Props of `RichDialog` and `ConfirmDialog` stay source-compatible: no call site may need a change to compile.
- Fonts are self-hosted (CSP `font-src 'self'`): `@fontsource-variable/fraunces`, latin subset only. Body text
  stays Open Sans.
- No red in any dialog: inside the shell `--bad` maps to the amber `#d97706` (dark/charcoal) / `#b45309` (light),
  and `--on-bad` to the Mono primary's text. Danger buttons inside a dialog look like the Mono primary.
- Glow surface — dark and charcoal: background `#1a1c1e`, image
  `linear-gradient(0deg, rgb(48 52 66 / .28) 0, rgb(40 44 58 / .1) 16px, transparent 56px)`, border
  `rgb(255 255 255 / .06)`, lines `#2a2c30`, raised fill `#222427`, muted text `#a9abb0`, dim text `#7d8086`.
  Light: background `#f9f9fa`, image `linear-gradient(0deg, rgb(199 204 222 / .25) 0, rgb(214 218 232 / .08) 16px,
  transparent 56px)`, border `rgb(0 0 0 / .07)`.
- Title: Fraunces Variable, 17px, weight 500, `font-variation-settings: "opsz" 40`, letter-spacing −0.015em.
- Frame: radius 12px, padding 20px (header, body and footer share it), no icon tile/disc, no footer band.
- Server icon: 36px rounded square (radius 8px), `image-rendering: pixelated`; fallback = coloured initials.
- Motion: enter scale .96→1 + fade, 250ms `cubic-bezier(0.23, 1, 0.32, 1)`; phones keep the bottom sheet;
  `prefers-reduced-motion: reduce` removes the movement.
- Keyboard and focus behaviour unchanged: Esc closes (unless `locked`), destructive confirms focus Cancel,
  `typeToConfirm` keeps the primary disabled until it matches.
- Extension: no new permission keys; the icon route needs only the parent router's server access.
- Scrim unchanged: `.h0-scrim` in `packages/ds/src/styles/glue.css:10-16` (plain dim, no blur, owner 2026-11-17).
- No deploy without a fresh owner OK in the conversation (CLAUDE.md rule 2).

## Review Focus
1. A dialog body that relied on a `.dd-hd …` or `.rdlg-hd …` descendant selector (DS or `web/src/index.css`) loses
   its styling once the header markup changes — expect the body to look as before.
2. Phone width (< 860px): the bottom sheet, stacked full-width buttons and hidden `footerStart` must survive the new
   classes (`packages/ds/src/styles/glue.css:98-122`).
3. A server whose icon route answers 404, 409 (installing/suspended) or a non-PNG: the initials appear, no broken
   image, no console error loop. A dialog on a server page about several servers (copy to servers) opts out with
   `tile={false}`; any other such dialog the executor finds gets the same.
4. Light theme and charcoal theme: text and button contrast pass axe in a real browser (jsdom can't check it).
5. `modal={false}` dialogs (captcha) and `locked` dialogs (SetupProgress) still behave: no × on locked, outside
   clicks don't close.

---

### Task 1: Extension 1.5 — the server icon for every user

**Files:**
- Modify: `extension/com_ofekassiag_h0rizon/src/routes/server.rs:7-56` (status route), `:139-148` (router)
- Modify: `extension/com_ofekassiag_h0rizon/src/playerhistory.rs:215` (background ping)
- Modify: `extension/com_ofekassiag_h0rizon/src/mcstatus.rs` (helper), `Cargo.toml` version `1.4.0` → `1.5.0`
- Modify: `extension/README.md` (route list, version line)

**Interfaces:**
- Produces: `GET /api/client/servers/{server}/h0rizon/minecraft/icon` → `200 image/png` (header
  `Cache-Control: private, max-age=300`) or `404 {"errors":["no icon"]}`. Access = the parent router's server access
  (session + server), no extra permission.
- Rust: `pub async fn store_icon(state: &State, server: uuid::Uuid, icon: Option<Vec<u8>>)` in `mcstatus.rs`,
  writes `icon_key(server)` with `crate::fleet::ICON_TTL_SECS` when `Some`, logs at debug on error.

The icon route itself never pings. The per-server status route (asked by every server page) and the player-history
task (every minute, servers with history on) fill the cache; the spec's "ping once when none is cached" is covered
by those, so a server whose page was opened once has its icon. Ruling recorded here, not a spec change.

- [ ] **Step 1:** Switch the status route's `ping(...)` and `playerhistory.rs:215` to `ping_with_icon(...)`, keep
  the status value as before and call `store_icon` with the icon. The route's cached closure must still return only
  the `StatusResponse` (store the icon inside the closure).
- [ ] **Step 2:** Add `mod minecraft_icon` with the route (copy the response shape of `admin.rs:284-293`, reading
  `crate::fleet::icon`), nest it at `/minecraft/icon` in `router`.
- [ ] **Step 3:** Copy into upstream and test:
  `rsync -a --delete --exclude target extension/com_ofekassiag_h0rizon/ upstream/backend-extensions/com_ofekassiag_h0rizon/`
  then `cd upstream && SQLX_OFFLINE=true ~/.cargo/bin/cargo test --locked -j 2 -p com_ofekassiag_h0rizon`
  Expected: `test result: ok`, 0 warnings in `cargo check`.
- [ ] **Step 4:** Version bump + README lines; commit `Extension 1.5: server icon for every user`.

### Task 2: Dialog stylesheet and Fraunces

**Files:**
- Modify: `packages/ds/package.json` (dependency `"@fontsource-variable/fraunces": "^5.3.0"`), `package-lock.json`
- Create: `packages/ds/src/styles/dialog.css`
- Modify: `packages/ds/src/styles/index.css` (import the font's latin subset file and `dialog.css` after the DS css)

**Interfaces:**
- Produces CSS classes (Task 3 renders them; Task 6 reuses `h0d-surface` and `h0d-title`):
  `.h0d` (on the dialog box, alongside `pbox rdlg`), `.h0d-hd`, `.h0d-tile`, `.h0d-ti`, `.h0d-title`, `.h0d-desc`,
  `.h0d-meta`, `.h0d-x`, `.h0d-ctx`, `.h0d-ft`, `.h0d-surface`.
- Custom properties set on `.h0d` and `.h0d-surface` per `[data-theme]`: `--h0d-bg`, `--h0d-lift`, `--h0d-edge`,
  plus the remapped `--bad` / `--on-bad` and the line/raise/muted values from Global Constraints.

- [ ] **Step 1:** `npm install -w packages/ds @fontsource-variable/fraunces@5.3.0`; confirm it ships
  `latin-wght.css` (or the latin file name it actually ships — read its `package.json` `files`) and a `.woff2`.
- [ ] **Step 2:** Write `dialog.css` from Global Constraints and the prototype's A/Glow/Fraunces rules. Selectors are
  scoped under `.h0d` / `.h0d-surface` with enough specificity to win over `.pbox.rdlg` (`ds.css:202-219`) without
  `!important`, except where the DS uses it. Include: `.h0d .pbtn.dfill` looks like the Mono primary; the phone
  rules mirror `glue.css:98-122` for `.h0d-ft`; the reduced-motion block.
- [ ] **Step 3:** `npm run build -w web` → exit 0 and the Fraunces `.woff2` is in `web/dist/assets` (`ls`).
- [ ] **Step 4:** Commit with Task 3 (the CSS has no effect until the markup uses it).

### Task 3: The new shell in RichDialog and ConfirmDialog

**Files:**
- Modify: `packages/ds/src/components/overlays.tsx:15-236`
- Test: `packages/ds/src/components.test.tsx` (add a `describe('dialog shell')`)

**Interfaces:**
- Consumes: Task 2 classes.
- Produces: `ConfirmDialogProps.tile?: ReactNode | false` (passed through to `RichDialog.tile`);
  `RichDialogProps.tile` widens to `ReactNode | false`. New exports from `packages/ds/src/components/overlays.tsx`
  (re-exported from the package index): `export const DialogTile: React.Context<ReactNode>` (default `null`) and
  `export function DialogTileProvider(p: { tile: ReactNode; children: ReactNode }): JSX.Element`.
  The header tile = `p.tile === false ? nothing : p.tile ?? useContext(DialogTile)`.
- Markup: `D.Content` class `pbox rdlg h0d` (+ size classes, `className`); header
  `div.h0d-hd > [span.h0d-tile] + div.h0d-ti > h2.h0d-title + p.h0d-desc + div.h0d-meta` and `D.Close.h0d-x` (or the
  `locked` chip); `div.rdlg-ctx.h0d-ctx`; `{tabs}`; `div.rdlg-body`; `div.rdlg-ft.h0d-ft > span.rdlg-ft-start`.
  `icon` and `iconTone` are accepted and ignored; the description always sits in the header.

- [ ] **Step 1: Write the failing tests**

```tsx
it('draws no icon tile, only a tile that is passed', () => {
  render(<RichDialog open onOpenChange={() => {}} title="Rename file" icon="edit" iconTone="bad" />);
  const dlg = screen.getByRole('dialog');
  expect(dlg).toHaveClass('h0d');
  expect(dlg.querySelector('.dic, .rdlg-ic, .h0d-tile')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Rename file' })).toHaveClass('h0d-title');
});
it('shows a passed tile beside the title', () => {
  render(<RichDialog open onOpenChange={() => {}} title="Kill survival-smp?" tile={<img alt="survival-smp icon" />} />);
  expect(screen.getByRole('img', { name: 'survival-smp icon' }).closest('.h0d-tile')).not.toBeNull();
});
it('a destructive confirm uses the normal primary, focuses Cancel, and passes its tile', async () => {
  render(<ConfirmDialog open onOpenChange={() => {}} title="Delete forge-test?" tone="bad" confirmLabel="Delete server"
    typeToConfirm="forge-test" onConfirm={() => {}} tile={<span data-testid="t" />} />);
  const del = screen.getByRole('button', { name: 'Delete server' });
  expect(del).not.toHaveClass('dfill');
  expect(del).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  expect(screen.getByTestId('t').closest('.h0d-tile')).not.toBeNull();
});
it('takes the tile from the page context unless the dialog opts out', () => {
  render(
    <DialogTileProvider tile={<img alt="survival-smp icon" />}>
      <RichDialog open onOpenChange={() => {}} title="Restore backup?" />
      <RichDialog open onOpenChange={() => {}} title="Copy to servers" tile={false} />
    </DialogTileProvider>,
  );
  const [a, b] = screen.getAllByRole('dialog');
  expect(a.querySelector('.h0d-tile img')).not.toBeNull();
  expect(b.querySelector('.h0d-tile')).toBeNull();
});
it('a locked dialog has no close button', () => {
  render(<RichDialog open onOpenChange={() => {}} title="Setting up" locked="Locked" />);
  expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  expect(screen.getByText('Locked')).toBeInTheDocument();
});
```

- [ ] **Step 2:** `npx vitest run packages/ds/src/components.test.tsx` → the 5 new tests FAIL (no `h0d` class, no
  `DialogTileProvider` export).
- [ ] **Step 3:** Add the context and rewrite the two components to the markup above; `ConfirmDialog` primary uses
  `variant="primary"` for every tone (keep `autoFocus` on Cancel when tone is `bad`/`warn`).
- [ ] **Step 4:** Grep for descendant selectors on the removed header classes and port each one that still matters
  to the new classes: `grep -rn "dd-hd\|rdlg-hd\|rdlg-ti\|\.dic\b\|rdlg-ic\|rdlg-x" web/src packages/ds/src --include=*.css --include=*.tsx`
  (ignore `packages/ds/src/generated`). List what you ported in the commit message.
- [ ] **Step 5:** `npm run typecheck && npm test` → PASS (paste the Vitest summary lines; same file count as before
  plus the new tests).
- [ ] **Step 6:** Commit Tasks 2–3: `Dialogs: the new shell (A · Plain, Glow, Fraunces, no red)`.

### Task 4: ServerIcon

**Files:**
- Create: `web/src/shared/ServerIcon.tsx`, `web/src/shared/ServerIcon.test.tsx`
- Modify: `web/src/features/admin/servers/parts.tsx:32-54` (`ServerLogo` keeps its admin `hasIcon` path; its
  initials fallback moves to `ServerIcon`'s exported `Initials` so both draw the same square)

**Interfaces:**
- Consumes: Task 1 route.
- Produces: `export function ServerIcon(p: { id: string; name: string; size?: number }): JSX.Element` — `id` is
  whatever the client routes accept (`s.uuid_short` on server pages, `s.uuid` on admin pages); default size 36;
  `<img alt={`${name} icon`}>` from `/api/client/servers/${id}/h0rizon/minecraft/icon`, switching to
  `Initials` on `error`), and `export function Initials(p: { name: string; size: number }): JSX.Element`
  (`aria-hidden`, background `oklch(0.42 0.11 ${hue(name)})`, the same `hue`/initials helpers `parts.tsx` uses).

- [ ] **Step 1: Write the failing tests** — `shows the server's icon`: renders an `img` named "survival-smp icon"
  with that src; `falls back to initials when there is no icon`: fire `error` on the img → no img, text `SU`.
- [ ] **Step 2:** `npx vitest run web/src/shared/ServerIcon.test.tsx` → FAIL (module missing).
- [ ] **Step 3:** Implement; reset the error state when `id` changes.
- [ ] **Step 4:** Run → PASS; then `npm test -w web` → PASS.
- [ ] **Step 5:** Commit `ServerIcon: the server's own icon, initials when none`.

### Task 5: Server pages give their dialogs the server icon

**Files:**
- Modify: `web/src/features/server/ServerLayout.tsx:40-51` (`ServerScope`), `:372` (`tileFor`), `:448-454`
  (`SetupDialog` tile)
- Modify: `web/src/features/admin/ServerDetail.tsx:67` (the admin server page)
- Modify: `web/src/features/home/HomePage.tsx:144` (`PowerButton` stop confirm: one server, outside ServerLayout)
- Modify (remove a `tile` that drew something else): `web/src/features/schedules/Editor.tsx:424`,
  `web/src/features/market/InstallDialog.tsx:172`, `web/src/features/instances/InstancesPage.tsx:809`,
  `web/src/features/admin/Moderation.tsx:581`, `web/src/features/admin/Picker.tsx:67`
- Modify (opt out, they act on several servers): `web/src/features/files/Transfer.tsx:69` (`CopyToServersDialog`)
  → `tile={false}`
- Test: `web/src/features/server/ServerLayout.test.tsx` if it exists, else the nearest server-page test that opens a
  power confirm (`grep -rln "Kill\|PowerGroup" web/src --include=*.test.tsx`)

**Interfaces:**
- Consumes: `DialogTileProvider` (Task 3), `ServerIcon` (Task 4).

- [ ] **Step 1: Write the failing test** — in the server-page test, open the Kill (or Stop) confirm and assert
  `within(screen.getByRole('dialog')).getByRole('img', { name: `${server.name} icon` })` is inside `.h0d-tile`.
- [ ] **Step 2:** Run it → FAIL (no tile).
- [ ] **Step 3:** In `ServerScope`, wrap the existing children in
  `<DialogTileProvider tile={s ? <ServerIcon id={s.uuid_short} name={s.name} /> : null}>`. Do the same around the
  admin `ServerDetail` page body with `s.uuid`. In `PowerButton` pass `tile={<ServerIcon id={s.uuid_short} name={s.name} />}`.
  Delete `tileFor` and the `tile` props listed under Files (the context now supplies the server icon; Moderation and
  Picker get no picture). Keep `iconTone={failed ? 'bad' : …}` out: it no longer draws.
- [ ] **Step 4:** `npm run typecheck && npm run lint && npm test` → PASS (paste the summary lines).
- [ ] **Step 5:** Commit `Dialogs on a server's pages show its icon`.

### Task 6: The two shadcn dialogs

**Files:**
- Modify: `web/src/features/admin/create/CreateWizard.tsx` (its `DialogContent` / title),
  `web/src/features/admin/servers/ViewsDialog.tsx`

- [ ] **Step 1:** Add `h0d-surface` to each `DialogContent` className and `h0d-title` to each `DialogTitle`; remove
  any red (`text-destructive`, `bg-destructive`) inside them in favour of the amber the shell uses
  (`text-[var(--bad)]` inside `.h0d-surface` resolves to amber).
- [ ] **Step 2:** `npm test -w web` → the Create-wizard and ViewsDialog tests still PASS.
- [ ] **Step 3:** Commit `Create wizard and Saved views use the dialog shell`.

### Task 7: Visual check, records, verification

**Files:**
- Modify: `tools/visual/ds.mjs` (also open the gallery's RichDialog demo; screenshot both dialogs at phone width)
- Modify: `docs/SOURCE_OF_TRUTH.md` (new D-040 row: dialogs follow the 2026-11-24 spec, an exception to D-022/D-026),
  `docs/DESIGN_GAPS.md` (dialogs no longer match the Dialog/RichDialog/ConfirmDialog previews, with the reason),
  `docs/DESIGN_SYSTEM_CATALOG.md` (note on those three), `docs/FEATURES.md`, `docs/CHANGELOG.md` (top entry,
  "Not deployed yet"), `docs/STATUS.md`

- [ ] **Step 1:** `npm run build && (cd tools/visual && ./run.sh ds.mjs out/ds/ && ./run.sh servers.mjs out/servers/)`
  → exit 0, no serious/critical axe violations, no page errors. Look at the dialog shots in all three themes and on
  the phone; compare with the prototype at `?dir=a&pal=neutral&acc=mono&tfont=fraunces&color=glow`.
- [ ] **Step 2:** Update the records above.
- [ ] **Step 3:** Run the `verifier` agent (typecheck, lint, tests, build, cargo test, plan-vs-diff) and the
  `reviewer` agent (opus) on the extension route and `overlays.tsx`; fix and re-run until both pass.
- [ ] **Step 4:** Commit `Dialog shell: visual check and records`, push the branch, fast-forward `main`.

### Task 8: Deploy (only with a fresh owner OK)
- [ ] **Step 1:** Ask the owner. On a yes: `deploy/deploy-panel.sh` from `/home/ubuntu/h0rizon-panel` in the
  background; paste its final status line and image tag.
- [ ] **Step 2:** `curl -s -o /dev/null -w '%{http_code}' https://panel.ofekassiag.com/` → 200, and
  `GET /api/client/servers/<a server>/h0rizon/minecraft/icon` unauthenticated → 401 (not 404). `npm run gen:api`.
- [ ] **Step 3:** CHANGELOG "Not deployed yet" → the tag; SOURCE_OF_TRUTH §3a row; STATUS; commit, push, `main`.
