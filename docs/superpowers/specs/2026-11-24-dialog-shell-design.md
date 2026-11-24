# Dialog shell redesign (owner, 2026-11-24)

**Status:** approved by the owner 2026-11-24 ("Approve"), with the proposed answers: dialog text stays Open Sans;
red error text in dialogs turns amber too; the picture is the server icon. **Prototype:** [tools/prototypes/dialogs.html](../../../tools/prototypes/dialogs.html)
(opens on the chosen look). **Decision:** D-040 (to add), an exception to "the design system wins" (D-022, D-026)
for dialogs only, like D-039 for All servers.

## Why
The owner finds the design system's dialogs generic ("AI slop"): the blue-tinted "midnight" surfaces and the bits of
red (red icon tiles, red-bordered alerts, dim red Delete buttons). They picked a new look in the prototype and want it
everywhere in the panel.

## Goals
- Every dialog in the panel gets the chosen look: **A · Plain** layout, **Neutral** grays, **Mono** accent (white
  primary), **Fraunces** titles, **Glow** surface (flat cool charcoal `#1a1c1e` with a faint blue-slate lift at the
  bottom edge, toned down).
- No red anywhere in a dialog. Destructive actions stay safe through wording, focus on Cancel, and typed confirmation.
- No change to what any dialog does or says: same props, same flows, same tests.

## Non-goals
- Pages, menus, popovers, selects, toasts, the Focus drawer: unchanged.
- The content inside dialogs (fields, lists, switches, tabs): keeps its current components; only its red tones change.
- No change to `design-system/` (never edited) or to the app-wide body font.

## Anti-goals (failure even if it "works")
- A dialog loses a function, a keyboard path (Esc, Enter, focus trap) or its phone bottom sheet.
- Delete becomes easier to hit by mistake than today.
- The look drifts between dialogs (some old, some new).

## Approaches considered
1. **New shell inside the two shared components (picked by the owner).** `RichDialog` and `ConfirmDialog`
   (`packages/ds/src/components/overlays.tsx`) render every dialog: 67 files use RichDialog, 48 use ConfirmDialog.
   Rewrite their outer markup and give it its own stylesheet; props stay the same, so no call site changes. One place,
   every dialog, easy to revert.
2. CSS reskin only: paint over the design system's `.rdlg` classes. Smallest diff, but it keeps the icon-tile
   structure A · Plain doesn't have and fights the DS's own rules. Rejected.
3. Rebuild each of ~115 dialogs on shadcn: cleanest, slowest, riskiest. Rejected.

## The design
**Shell (both components):**
- Frame: radius 12, padding 20, 1px border white at 6 % (black at 7 % in light), shadow as in the prototype.
- Surface "Glow": dark and charcoal themes `#1a1c1e` + bottom lift `linear-gradient(0deg, rgb(48 52 66 / .28) 0,
  rgb(40 44 58 / .1) 16px, transparent 56px)`; light theme `#f9f9fa` + `rgb(199 204 222 / .25)` lift. Lines, raised
  fills and muted text from the prototype's Glow values.
- Header: title in Fraunces (17px, weight 500, opsz 40, tracking −0.015em), description muted under it, the `meta`
  row under that, the close × on the right. **No icon tile, no icon disc** (`icon`, `iconTone`, `tile` are accepted
  but not drawn; see "Owner calls").
- `context` strip: a plain breadcrumb line under the description, no filled box.
- `tabs`, body: unchanged in place; the body still scrolls between a fixed header and footer.
- Footer: no divider band; `footerStart` (key hints, step count) on the left, Cancel (outline) and one primary on the
  right. Primary = Mono (white on dark, near-black on light).
- `locked` chip still replaces the ×; `modal={false}` behaviour unchanged.
- Scrim: today's plain dim (owner 2026-11-17: no blur) stays.
- Motion: enter scale .96→1 + fade (~250 ms, strong ease-out), exit faster; phones slide up as a bottom sheet;
  `prefers-reduced-motion` drops the movement.

**Destructive confirms (`ConfirmDialog` tone `bad` / `warn`, and `variant="danger"` buttons inside dialogs):**
the primary is the normal Mono primary; focus still starts on Cancel; `typeToConfirm` still locks it until the name
matches. The verb stays in the label ("Delete server").

**Red inside dialog bodies:** inside the dialog shell the danger token maps to the prototype's amber
(`#d97706`, icons only; text stays the normal colours), so "This can't be undone" notes become amber-icon notes.

**Fonts:** Fraunces is self-hosted (CSP `font-src 'self'`), via `@fontsource-variable/fraunces`, latin subset only,
loaded for dialog titles.

**The two shadcn dialogs** (`admin/create/CreateWizard.tsx`, `admin/servers/ViewsDialog.tsx`) get the same surface,
title font and footer by hand.

## Owner calls (please confirm)
1. **Body text in dialogs:** keep **Open Sans** like the rest of the panel (proposed), or Inter as in the prototype.
2. **Red error text** (a failed save, "name taken") inside dialogs: turn amber too (proposed: yes, all red goes),
   or keep red for errors only.
3. ~~Server tile~~ **Decided (owner, 2026-11-24): "I want it to be the server icon."** See "The server icon" below.

## The server icon
- A dialog that acts on **one server** shows that server's own icon (the Minecraft `server-icon.png` the game
  reports in its ping) as a small rounded square (36px) left of the title. No icon known yet → the server's coloured
  initials square, as in Admin › All servers (`ServerLogo`, `admin/servers/parts.tsx:32`).
- Every other dialog shows **no picture** (A · Plain): plain icons (trash, pencil, help) are never drawn.
  *Builder's call, owner may correct:* dialogs that act on a server but are about something else (installing a plugin,
  a schedule) also show the server icon, since the plugin's or schedule's name is in the title.
- `ConfirmDialog` gains the `tile` slot `RichDialog` already has, and every call site about one server passes the
  icon (Kill, Stop, Restart, Delete, Reinstall, Suspend, …; the plan lists them by grep).
- **Backend (extension change, needs the owner's deploy OK):** today the icon is served only to admins
  (`GET /api/admin/h0rizon/servers/{server}/icon`, `extension/…/routes/admin.rs:277`) and cached only when Admin ›
  All servers pings the fleet (`fleet.rs:153`, 24 h). A client route
  (`/api/client/servers/{server}/h0rizon/icon`, any user with access to the server) returns the cached icon and, when
  none is cached and the server is running, pings it once to fill the cache. [Proposed] — the plan checks the existing
  per-server status route first and reuses its ping if it can.

## Records to update in the same change
SOURCE_OF_TRUTH (D-040 row), DESIGN_GAPS (dialogs no longer match their previews, with the reason),
DESIGN_SYSTEM_CATALOG (Dialog / RichDialog / ConfirmDialog note), FEATURES, CHANGELOG, STATUS.

## Left to the builder (the plan settles these)
- Which old class names the new markup keeps for body selectors that depend on them (`.rdlg-body …`), found by grep.
- Exact light-theme and charcoal-theme values beyond the ones above.
- The visual check: screenshots of a sample of dialogs in each theme and on a phone, plus axe, via `tools/visual`.
- Deploy only with a fresh owner OK.
