# Design tokens and UI structure

> **Superseded (2026-11-15).** Extracted from the older `design/` files. The current tokens (Dark, Light, Charcoal)
> are in the design system artifact `project/tokens.json` (D-022). Kept for history; don't copy values from here.
Extracted from `design/Panel_Design_System.html` (DS, **authoritative**) and `design/Minecraft_server_panel.html` (prototype). Both are vanilla JS and CSS with no CDN scripts; Open Sans is loaded from Google Fonts.

## Color tokens
| Token | Dark | Light | Role |
|---|---|---|---|
| --bg | #000 | #fff | canvas |
| --chrome / --rail | #000 | #edf1f9 | window chrome and server rail |
| --side | #07080a | #f8f9fc | sidebar base (gradient `--t1`/`--t2`) |
| --card | #0b0d10 | #f6f8fb | cards, lists, console |
| --input | #14161a | #edf0f6 | fields, composer |
| --surf | #101318 | #fbfbfd | dialogs, wizard (opaque) |
| --text | #f2f3f5 | #1b1f27 | primary text, white button |
| --mute | #868d97 | #5b6472 | secondary text |
| --line | #23262c | #e1e5ed | menu and dialog borders |
| --w1 / --w2 / --w3 | rgba(255,255,255,.06/.1/.12) | rgba(20,30,60,.045/.07/.1) | hover / selected / strong ring |
| --accent | #2563eb | #2563eb | focus, progress, active step |
| --ok / --warn / --bad | #22c55e / #f5b942 / #f87171 | #15803d / #a16207 / #dc2626 | status |
| --t1 / --t2 | rgba(52,110,200,.18) / rgba(110,80,200,.15) | rgba(80,140,230,.1) / rgba(150,110,230,.08) | sidebar tint |
| --hero-a / --hero-b | #1d3a8a / #5b3fd0 | #7fb0ff / #c9b8ff | wizard hero, 135deg |
| --pop | rgba(14,16,20,.72) | rgba(255,255,255,.94) | glass menus and toasts |
| --shadow | 0 14px 36px rgba(0,0,0,.5) | 0 12px 32px rgba(20,30,60,.14) | floating only |
| --syn-key/str/num/bool/cm | #7cc4ff/#7fd3b8/#f0b35f/#c4a1ff/#7a818c | #1d4ed8/#0f766e/#b45309/#7c3aed/#5b6472 | editor |

Hue tiles: `h = Σ charCode*7 mod 360`, rendered as `hsl(h 50% 50% / .22)`.

## Scales
- **Spacing** `--space-1..10`: 2, 4, 6, 8, 10, 12, 14, 16, 20, 24 px.
- **Radius:** sm 8, md 10, lg 14, xl 22, full 9999.

  | Radius | Components |
  |---|---|
  | 8 | buttons |
  | 10 | rows, tabs |
  | 12 | inputs |
  | 14 | cards, menus |
  | 16 | lists |
  | 22 | composer |
  | 28 | dialogs, wizard |

- **Type:** Open Sans 400/600. Body is 14/23.

  | Text | Size / line-height |
  |---|---|
  | h2 page title | 20/28 |
  | Sidebar title | 19/28 |
  | Dialog title | 16/24 |
  | Small | 13/18 |
  | Caption | 12.5/18 |
  | Mono (ui-monospace) | 12.5/20 |

  Tokens: `--text-xs..2xl` = 12.5, 13, 14, 15, 16, 19, 20.
- **Motion:** `--dur-fast` 150 ms, `--dur-base` 200 ms, `--dur-slow` 600 ms. Skeleton shimmer runs at 1.3 s. All of it is disabled under `prefers-reduced-motion`.
- **Layout:**

  | Element | Size |
  |---|---|
  | Menubar | 38 px |
  | Topbar | 46 px (50 px mobile) |
  | Rail | 52 px |
  | Sidebar | 282 px |
  | Content max width | 980 px |
  | Dialog | 420–560 px |
  | Row height | 31 px |

  Single breakpoint at **860 px**.
- **z-index:**

  | Layer | z-index |
  |---|---|
  | Skeleton | 6 |
  | Mobile sidebar | 20 |
  | Pop | 30 |
  | Menubar | 35 |
  | Palette / dialog scrim | 50 |
  | Toast | 60 |
  | Dynamic pop | 70 |
  | Login | 100 |

## Components (DS class → React component)
- **Buttons:**
  - `.pbtn` → `Button`, with variants default / `wh` (the single white primary per view) / `pri` (accent for direct actions) / `ol` / `dng`.
  - `.ib` → `IconButton`.
  - `.pill` → `PillButton`.
- **Status:** `.chip` → `Chip`; `.dot` with `.running/.starting/.stopping/.error` → `StatusDot` (always paired with text).
- **Form controls:**
  - `.sw` → `Switch`, `.cb` → `Checkbox`, `.rad` → `Radio`, `.seg` → `Segmented`.
  - `.sel.dd` → `Select` (custom; never a native select).
  - `.f` → `Field`, `.spill` → `SearchPill`, `.cmd` → `Composer`.
- **Navigation:** `.tabs/.tab` → `Tabs`; `.steps/.stp` and `.dots2` → `Stepper` (pick one style: `.steps`).
- **App shell:** `.rail/.st` → `ServerRail`, `.side/.row/.sec` → `Sidebar`, `.top` → `TopBar`, `.mbar` → `MenuBar` (desktop), `.bnav` → `BottomNav` (mobile).
- **Data display:** `.card/.stat/.bar` → `Card`, `Stat`, `Meter`; `.lst/.lr` → `List`; `.tbl/.tr` → `DataTable`; `.term` → `Console`.
- **Overlays:**
  - `.pop` → `Menu` (glass, roles `menu`/`menuitem`*, keyboard nav).
  - `.pbox.dlg` → `Dialog`, `.pbox.wz` + `.hero2` → `Wizard`, `.pal` → `CommandPalette`.
- **Feedback:** `.toast` → `Toaster`; `.skel` → `Skeleton`; `.empty` → `EmptyState`; `.ck2` → `CheckRow`.
- **Code editor:** `.cedit` → `CodeEditor`. Use CodeMirror 6 styled with the `--syn-*` tokens rather than porting the textarea editor.
- **Icons:** the inline 24 px stroke set `IC` (stroke 1.6, round caps) → `Icon name=…`, at sizes 14/16/18/20.

  Names: home, layers, clock, at, dots, folder, shield, chev, chevr, bell, search, menu, proj, list, plus-sq, plus, bulb, up, spark, gauge, gear, help, out, globe, sun, play, refresh, stop, x, copy, store, plug, box, download, star, check, back, trash, lock, upload, fileplus, file, edit, arrl, arrr, panel, lib, folderplus.
- **Focus:** `outline: 2px solid var(--accent); outline-offset: 2px` on `:focus-visible`.

## Principles (DS)
- OLED first.
- Color means state, and state is never shown by color alone.
- One white primary per view.
- Glass menus, solid dialogs.
- One menu design everywhere.
- The sidebar follows the page.
- Dense but not cramped.
- 40 px touch targets on mobile, and 16 px input text on mobile.

## Prototype → DS inconsistencies to fix in the React port
1. The light theme is missing the `--ok/--warn/--bad` overrides. Use the DS values.
2. `chev` icon is missing from the prototype `IC`. Use the DS set plus `lib` and `folderplus`.
3. `--link` is undefined. Define it as `--accent` (or `#6ea0ff` in dark) after a contrast check.
4. Overuse of `pbtn pri`. Apply "one `wh` primary per view": New server, Upload and Create backup become `wh`.
5. Danger-zone buttons should be `pbtn ol` / `pbtn ol dng`.
6. `.pbtn` hover should be `--w3`.
7. The toast should use `--pop` with a 12 px blur, not `--pal`; the palette width should be 640 px (documented exception).
8. Duplicate `.card` and `.pbox` definitions; keep one.
9. Minor value drift (mock radius, login box sizes); use the DS values.
10. `.dot.error` is undefined in the prototype; `.dot.stopping` is missing from the DS. Define both.
11. Native `select` styles conflict with the DS rule; drop them.
12. The DS references `.sec2`, `.hdr`, `.prin` and `.swb` without defining them; define them in the component library.
13. There are two stepper styles; standardise on `.steps`.
14. Several prototype buttons have no handlers (Security, Admin, Outline, Account settings); map them to real routes or remove them.

## Prototype screen inventory (target routes)
- **Shell:** login → menubar + rail + contextual sidebar + topbar + content, plus a console dock on Console.
- **Global views:** Dashboard (`/`), Activity (`/activity`), Marketplace (`/market`).
- **Server views** (`/servers/:id/...`): console, instances, files (+ editor), players (online/whitelist/banned/ops), properties, databases, schedules, users, backups, network, startup, settings.
- **Wizards:**
  - Create-server: software, resources, preset, review.
  - Instance wizard: type, software, config, review, creating, success/error. It has a `startup` locked mode used for first-run.
  - Publish preset.
- **Other UI:** command palette (Ctrl+K), keyboard shortcuts, right-click context menus, toasts, skeletons.

Simulated data that must be replaced by real APIs: the `tick()` random stats and players, fake boot logs, fake install timers, the seeded servers, marketplace and filesystem, and the 850 ms creation stages.
