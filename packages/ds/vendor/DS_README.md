The Minecraft Panel is a game-server hosting panel: true-black OLED surfaces, hairline rings instead of shadows, glass only for things that float, and color only where it carries meaning. It is plain HTML and CSS (`components/bundle.css`, class names match the Panel app) and maps one-to-one onto shadcn/ui.

## Principles

1. **Tokens only.** Never hard-code a color, radius, shadow or size that has a token. If one is missing, propose a token. Components never branch on the theme, so the same markup works in `dark`, `light` and `charcoal`.
2. **OLED first, gentle light.** In dark, `bg`, `chrome` and `rail` are pure black and layers separate with `w1` hairline rings. In light, the shell's `dock` (NavBar + rail) is a soft blue-gray on a white `bg`. Ship all three themes.
3. **Color means state.** `ok`, `warn` and `bad` appear only for status. `accent` is for focus, progress, active steps and direct actions. Everything else is neutral. Charts use their own five series colours (`chart-1`–`chart-5`), never the status colours.
4. **One white primary per view** (`.pbtn.wh`). Accent (`.pbtn.pri`) for Start, Install, Send. Outline for secondary. Destructive is red text and always goes through a confirm Dialog with a `.dfill` button.
5. **Menus are glass, dialogs are solid.** Menus, toasts, tooltips and floating bars use `pop` + `blur-menu`. Dialogs, wizards and the palette use opaque `surf` at `radius-dialog`.
6. **One shape per kind.** Every card, dialog, menu, empty state and table is built from the same parts (see Consistency rules). A new screen is assembled from existing components before anything new is drawn.
7. **Pick-and-do is a dialog.** Choosing, naming, confirming and publishing happen in a RichDialog; browsing happens on pages. Page tabs swap only the content under them.
8. **Every direction, every width.** Layouts use logical properties and flex/grid order, so Hebrew mirrors without extra rules, and every screen has a phone layout below 860px. Code, numbers and charts stay left-to-right.

## Content fundamentals

- **Sentence case everywhere.** "Create server", not "Create Server".
- **Verb-first buttons** that name the result: "Create server", "Update to 2.4.1", "Install modpack", "Delete server". In a confirm the button repeats the verb of the title.
- **Real ellipsis** for work in progress: "Installing…", "Preparing…", "Type a command…".
- **Address the user as you**, sparingly; the panel never says "I". The dashboard greets by name: "Good evening, Steve".
- **Minecraft vocabulary as players use it.** Server names are lowercase slugs (`survival-smp`, `creative-plots`). Software is "Paper 1.21.4", "Fabric 0.16.9". Players are "12 / 40 players". Performance is "20.0 TPS". Addresses are `play.example.com:25565`.
- **Destructive copy names the thing and the loss:** "Delete “forge-test”?" / "Files, worlds and backups are removed for good."
- **Empty states have three parts:** a title that says what is missing ("No backups yet"), one line on why it matters or what fills it, and at most one primary action. Filtered-empty says what was searched ("No files match “level”") and offers Clear filter. Errors say what failed and offer Retry. No-access says who can grant it.
- **Errors say how to fix it:** "Use 2–31 letters, numbers, - or _." Field errors sit under the field, never in a toast.
- **Shortcuts are shown, not described.** Menus, footers and tooltips show the real keys (`Ctrl` `K`, `Esc`, `↵`) as Kbd; copy never says "press Control and K".
- **Numbers carry units and a time span:** "12.4 GB of 20 GB", "Last 24 hours", "3 failed in 7 days".
- **Hebrew copy** is written, not machine-mirrored: Hebrew sentence order, Latin product and software names kept as they are ("Paper 1.21.4"), units after the number as in English, shortcuts in Latin.
- **Bot checks are quiet.** The Turnstile slot has no copy of its own when it passes; on failure one line under it: "Verification failed. Try again."
- No emoji, no exclamation marks outside console output.

## Visual foundations

### Color
- Canvas `bg` (also under the title strip); the NavBar and rail `dock`; the logo `brand` (nowhere else); `chrome` for the admin shell; `side` under the `t1` → `t2` tint for the admin nav; cards `card`; fields `input`; dialogs `surf`.
- Text in `text` on any surface; secondary text and icons in `mute`.
- Hover `w1`, selected `w2`, strong rings and switch-off `w3`. Menu and dialog borders `line`.
- `accent` is #2f6df0 in dark (4.6:1 on black, and 4.6:1 under a white label), #2563eb in light and #0a74da in Charcoal. Use it for fills, focus rings, progress bars and the accent button; labels on those fills use `on-accent`. Blue **text, links and small blue icons** use `accent-text` instead: #5a8ff5 in dark (6.2:1 on `card`), #4a9bf0 in Charcoal (5.7:1) and the same as `accent` in light (4.9:1), so they pass 4.5:1 on every surface.
- Status pairs a `.dot` (`ok` Running, `warn` Starting, `bad` Crashed, `mute` Offline) with its word. Never color alone.
- The confirm-delete fill is `bad` with an `on-bad` label (`.pbtn.dfill`): black on dark `bad` (7.6:1), white on light `bad` (4.8:1). The source Panel's white-on-`bad` in dark (2.8:1) is retired.
- Three themes, set with `data-theme` on `html`: `dark` (OLED, the default), `light`, and `charcoal` (Charcoal: soft neutral near-black `bg` #151515, a cool `dock` #1a1c1e for the rail and bar, `chrome`/`side` #161819, `card` #1e1f20, `surf` #2a2a2a, `text` #ececec (15.5:1), `mute` #afafaf (7.5:1 on cards), a clear blue `accent` #0a74da with a white `on-accent` label (4.6:1), teal-green `ok` #10a37f). Components never branch on the theme; they only read tokens. ThemePicker and the account menu offer all three.
- Charts use five series colours, `chart-1` to `chart-5` (blue, orange, aqua, violet, magenta), validated together for colour-blind separation on dark and light. Each measure keeps its colour everywhere: memory 1, CPU 2, players 3, network in 4, out 5. Fills are a gradient of the series colour that fades to transparent; `chart-grid` lines.

### Type
- Open Sans 400 and 600 (Google Fonts), Segoe UI fallback; `mono` only in the console and code editor.
- Use only the styles in Typography: `page-title` 20/28 (also item-page titles and stat figures), `dialog-heading` 18/26 (every dialog title), `dialog-title` 16/24 (card titles, headings inside dialogs), `topbar-title` 15/25, `body` 14/23, `section-label` 13.5/20 mute, `small` 13/18, `caption` 12.5/18 mute, `console` 12.5/20 mono, `micro` 11/14 600 (monogram avatars, count badges; nothing smaller). `wizard-title` 24/32 only for the sign-in title (wizards use `dialog-heading`); `stat-value` 24/32 only for KPI numbers.

### Spacing, size and radius
- Steps `space-1`…`space-10` (2–24px). Minimum gap between controls `space-4` (8px). Card padding 14 16. List and table rows 31px (padding 4 12 with 14/23 text); menu rows 32px; admin table rows 48px. Phone controls are at least 40px.
- Radius grows with the surface: `radius-sm` 8 buttons and icon buttons (10 at 36px), `radius-md` 10 rows/tiles/tabs, `radius-input` 12 inputs, `radius-lg` 14 cards/menus/content area, `radius-list` 16 lists, `radius-xl` 22 composer, `radius-dialog` 20 every dialog (Dialog, RichDialog, DetailDialog, wizards, palette), `radius-full` dots, chips and avatars. Buttons are never pills.
- Desktop shell: title strip 40 (28px controls), NavBar 52 tall (36px links), rail 64 wide (40px buttons), one 18px concave join and one 32px cap, content max 980 for reading pages (screens like ServerOverview use the full width), dialog 440, wizard 560. Buttons and icon buttons come in three heights: 28 (`.btn-sm`, `.ib-sm`; rows, cards, code-block headers), 32 (default; toolbars, page headers), 36 (`.btn-lg`, `.ib-lg`; dialog and wizard footers).

### Elevation and borders
- Cards and lists: `inset 0 0 0 1px var(--w1)`, never a drop shadow. Hover can raise the ring to `w3`.
- Menus and toasts: `pop` background, 1px `line` border, `blur-menu`, `shadow-float`.
- Dialogs: `surf`, 1px `line` border, `radius-dialog`, `shadow-float`. Never translucent.
- Hero gradient `linear-gradient(135deg, var(--hero-a), var(--hero-b))` appears only on art tiles (preset icons, the featured card's tile, DetailDialog art), besides the admin nav tint and chart fills. Wizards and banners no longer use it.
- Floating bars (the file selection bar) are menus: `pop` glass, `line` ring, `shadow-float`, 14px radius.

### Motion
- `dur-fast` (150ms) for switches, hovers and row highlights, `dur-base` (200ms) for slide-overs, 220ms for the NavBar highlight, `dur-slow` (600ms) for progress fills, 1.3s skeleton shimmer.
- **Menus, selects and popovers** open with `popin`: 160ms, from 97 % scale and 4px toward the trigger, origin at the trigger's corner (`data-side="top"` rises, `data-align="end"` grows from the right). They close with `popout` (110ms) before unmounting. Tooltips slide 4px in from the side.
- **Dialogs** rise 8px from 98 % over 200ms on a fading scrim; **toasts** rise 8px; tab panels and newly opened tree folders fade in over 150–180ms.
- Easing is `cubic-bezier(.2,.9,.3,1)` in and `ease-in` out. Nothing bounces or loops except spinners, the shimmer and the editor caret. Everything stops under `prefers-reduced-motion` (spinners slow down instead).

### States and focus
- Focus is a solid 2px `accent` outline with a 2px offset on every interactive element (3:1+ on every surface).
- Disabled is 40% opacity with `cursor: not-allowed` and no hover; disabled menu items stay in place so the menu does not reflow. Busy buttons disable, show a Spinner and change label ("Saving…").
- Invalid fields use `aria-invalid` (`bad` ring plus the fix in words under the field). Selected rows use `w2`; hover uses `w1`.
- Page loads show Skeleton blocks that mirror the final layout.

### Layout

- App shell (**AppShell**): a flat, full-width **title strip** on top (Horizon mark in `brand`, back/forward, the **Menubar** menus, the command search centered, bell and Help at the end); under it the **NavBar**: a `dock` pill bar across the width fused with the rail down the left side (one concave curve where they join, round caps at the bar's end and below Add server); the profile button separate at the bottom of the rail column; the page in the open space. No rings or shadows on the shell. There is **no contextual sidebar**; server details live in the page header.
- Container queries on the shell: under 1100px the NavBar keeps only the current page's label and the search keeps its icon and `Ctrl K`; under 760px the menus fold into the profile sheet. Split views behave the same.
- Grids use `repeat(auto-fill, minmax(min(Npx, 100%), 1fr))`, so a card grid never forces a horizontal scroll.
- **Below 860px (phone):** a top bar with the page title and one icon button, a 64px bottom nav (Home, Servers, Market, Files, More; the active item gets a `w2` pill) on `chrome`, the NavBar as a scrolling strip under the top bar, the rail as a slide-over from the menu button, menus and confirms as bottom sheets (`surf`, 24px top radius, a drag handle, full-width stacked buttons with the primary at the bottom), tables as stacked rows at least 48px tall (name and status on top, meta below, actions on the right), KPIs two per row, two-column layouts stacked, tabs scrolling sideways, 40px controls and 16px inputs (no iOS zoom). The floating selection bar sits above the bottom nav. Respect `env(safe-area-inset-*)`. See the **Mobile** component.
- These phone rules are scoped to the app shell (`.app`, `.shl`), so a narrow card or preview never switches to the phone layout by itself.
- **Right to left:** set `dir="rtl"` on `html`; never use `left`/`right` in new CSS, use `inline-start`/`inline-end`. See Languages and right-to-left.

## Menus

Every menu (menubar, dropdown, context, account, select, submenu) is the same `.pop`: `pop` glass, `line` ring, 14px radius, 4px padding, `shadow-float`. Rows (`.r`) are 32px with a 16px muted icon, the label, and on the right either a Kbd shortcut (`.k`), a check for the selected value, or a chevron for a submenu. Group with a `.sep` divider and an optional muted label. Destructive items are last, in `bad`, after a divider. The account menu opens with a header card (`.me`: avatar, name, email). Context menus may end with a `.ft2` hint row of keys. Submenus open beside their row with the same surface. On a phone a menu becomes a bottom sheet with the same rows, at least 44px tall.

## Sign-in and bot checks

LoginPage (Sign in and Create account) and the password-reset form reserve a slot for Cloudflare Turnstile (`.cft`) between the last field and the submit button: full field width, 65px tall (Turnstile's `size: "flexible"` height), so the layout does not jump when it loads. Map the theme (`dark` and `charcoal` → `theme: "dark"`, `light` → `"light"`) and pass `language: "he"` in Hebrew. Use `appearance: "interaction-only"` on sign in, so most people never see it; sign up always shows it. The submit button stays enabled; the server verifies the token with Siteverify and answers with a field-style error under the slot. See the **Captcha** component.

## Charts

Charts are drawn by `components/bundle.js` (`window.MinecraftPanel.charts`: `timeseries`, `spark`, `bars`, `ring`, `heat`, `uptime`) as plain SVG, colored only through bundle.css classes. In the React app the same specs map onto shadcn Chart (Recharts): `Area type="natural"`, `ChartTooltip` styled as the glass tooltip, a `ToggleGroup` for the range.

- **Colour follows the measure.** Pass `c` (1–5) per series, or a `c` option to `spark`, `bars`, `ring` and `heat`; `.c1`–`.c5` set `--cc` for strokes, gradients, legend keys and hover dots. Memory `chart-1`, CPU `chart-2`, players `chart-3`, network in `chart-4`, out `chart-5`; schedules pick a slot so their timeline lane and row match. Heatmaps are one hue light to strong. A dashed stroke still marks a series on its own scale, and every chart has a legend or a title naming the series, so colour is never the only cue. Only the UptimeBar uses status colours, because each segment is a status.
- **Every chart says its range and unit in words** in the subtitle ("Last 24 hours, as a share of this server’s limits"), and a figures row gives the headline numbers, so the picture is never the only way to read it.
- **Gaps are honest.** `null` breaks the line. Offline time is a hatched `w2` band labelled "Offline"; nothing is interpolated.
- **Admin dashboards** pair every count with a trend: the AdminOverview has a players area chart with a range toggle, backup runs as stacked bars (ok and failed, the only place `bad` fills a bar), and a 24-hour CPU sparkline in each node row. AdminServerDetail opens with a usage chart.
- **Right to left,** chart bodies and time axes stay left-to-right; titles, legends and figures mirror.
- **Hover** shows a crosshair, ringed dots and a glass tooltip (`pop` + `blur-menu`) listing every series or "No data". A Table button offers the same data as a table.
- **Legends are toggles** (`.lg button[aria-pressed]`), with the key drawn as the series looks: solid, soft or dashed.
- Which chart: UsageChart for resources over time, StatTiles for the live now, BarChart for counts per day, RadialChart for one share of a limit, ActivityHeatmap for "when do people play", UptimeBar for online history, NetworkChart for two measures in one unit.
- Player heads in previews are generated pixel stand-ins (`MinecraftPanel.head`); in the app they are real skins (mc-heads.net by UUID). `MinecraftPanel.block` is the fallback server icon. Their skin and grass colors are content, not tokens.

## Iconography

- One outline set on a 24px grid: 1.6px stroke, round caps and joins, `fill:none`, `stroke:currentColor`, at 14, 16, 18 or 20px. Use them inline as `<svg class="i">` so they take the text color. The 46 icons are in the **Icons** asset group (home, store, play, stop, refresh, folder, file, plug, box, shield, gear, search, trash and more).
- Icons are muted (`mute`) by default and take `text` when active or on hover.
- No emoji as icons. Server identity is a two-letter monogram tile on a hue at .22 alpha, never a picture.
- There is no logo in the sources. Set the product name in Open Sans 600.

## Dialogs vs pages

Anything that is really a menu (pick a server, name something, confirm, publish, choose blank vs preset) is a **RichDialog**, not a page: bold left-aligned title, X top-right, muted description, an optional `.rtabs` tab bar, labelled `.fl` fields with muted hints, and a footer under a divider with an outline Cancel or Back and one white primary on the right. Use `.rdlg-sm` (440) for a single question, the default (560) for most flows, and `.rdlg-xl` (920) for a preview + steps flow. Real browsing pages (home, marketplace, item page, preset page) stay pages. Every dialog is built from the same parts, including confirms (Dialog, `.rdlg-sm`), DetailDialog and the hero Wizard: left title in `dialog-heading`, muted line, ringed groups (`dl.sum`, `.lst`, Alert), divider footer with 36px buttons on the right and an optional hint on the left. The old centered `.pbox.dlg` and `.media3` are kept only so existing markup still renders.

## Screens and flows

| Where | Use | Built from |
| --- | --- | --- |
| Signed out | **LoginPage** (split page: brand panel with live preview cards, form with Sign in / Create account tabs, passkey first, **Captcha** slot), then **TwoFactorStep** (who is signing in, App / Passkey / Email / Recovery, wrong-code and email states) | Cloudflare Turnstile |
| Home | **HomeOverview** (in the AppShell): greeting + one white New server, one Alert, StatTiles, server cards with Players / CPU / Memory meters, UsageChart, Updates, picks from the marketplace; side column with Needs attention, UptimeBar, ActivityHeatmap, Coming up, Recent activity, Shared with me | ServerOverview |
| New server | **NewServerDialog**: the same three-step wizard as InstanceWizard (shared software step → name and place → review), then **SetupProgress** (locked until the first install finishes: overall ring, timed steps, live output, and a failed state with Try again) | Dialog `.rdlg-xl` + type rail |
| Server › Instances | **InstanceWizard**: the shared software step (type filter: Plugins, Modded, Vanilla, Proxy, or start from a preset or an import; software tiles; Releases / Snapshots on every software; build or loader), Proxy's **Connect servers** network that wires the servers up by itself → name, folder and Copy from → review | Dialog `.rdlg-xl` + type rail |
| Marketplace | **MarketplaceHome**: a storefront. Search, Install into and category pills stay mounted; below them a featured hero with a side list, shelves of cover-art cards, preset bundles, and a browse area with filters and result rows | shadcn cards, badges |
| Creator | **CreatorProfile**: an author's banner, avatar, Follow, stats, kind tabs, pinned project and project grid, with About, team and releases | shadcn tabs, card |
| Marketplace item | **MarketItemPage**: header, tabs, Install card with the compatibility verdict, details | shadcn tabs, card |
| Install | **InstallDialog**: target, verdict banner, dependencies | RichDialog |
| Presets | **PresetApplyDialog**: Replace this instance / New instance, with a diff (add, update, remove) and Back up first | RichDialog + tabs |
| Publish | **PresetPublishWizard**: live listing preview left; Details → Contents → Review → Submitted (pending review) | RichDialog `.rdlg-xl` |
| Anywhere | **CommandPalette** (Ctrl+K): scopes with counts, grouped results, a preview pane with quick actions, and console mode with `>` | shadcn Command |
| Every signed-in page | **AppShell**: title strip + **NavBar** (rail and bar fused) + content; bell opens **NotificationCenter**, search opens CommandPalette | replaces the separate Rail and Sidebar; logo + **Menubar** on top |
| Server › Overview | **ServerOverview**: header with power group, StatTiles, console, UsageChart; side column with Instance, Health, Players, Uptime, When players are online, Recent events | live H0rizon overview, reworked |
| Files › Basic | **FileManager** (in the AppShell): header with Basic / Advanced, New folder, New file, white Upload; path strip, filter, table with checkboxes, By column and hover actions, drop zone, floating selection bar; side column with Storage, Quick access, Recent changes, SFTP | ServerOverview, shadcn data table |
| Files › Advanced | **FileManagerAdvanced** (in the AppShell, same header as FileManager): activity bar, explorer FileTree, editor tabs with unsaved dots, breadcrumb, editor with find, minimap and status bar | VS Code layout, shadcn file tree + code block |
| First run, onboarding | **Questionnaire**: one question at a time with choice cards, shortcuts, Skip / Back / Next | shadcn Questionnaire |
| Quick edits | **Popover** (join info, quick settings) | shadcn Popover |
| Marketplace item, from a card | **DetailDialog**: art tile, meta line, line tabs, screenshots, settings list, Install preset | RichDialog + Tabs |
| Confirms and prompts | **Dialog**: what is affected as a list, an Alert, type-to-confirm for permanent deletes | RichDialog `.rdlg-sm` |
| Console, activity | **Marker** for restarts, backups and crashes between log lines; **ToggleGroup** for log-level filters | shadcn Marker, ToggleGroup |
| Settings › Appearance, account menu | **ThemePicker**: Dark (OLED), Light, Charcoal | RadioGroup cards |
| Any page, Hebrew | **Hebrew**: the server overview in the AppShell, fully mirrored; LTR code and charts, flipped direction icons | `dir="rtl"` |
| Admin (`/manage`) | **AdminSidebar**, **AccountMenu**, **AdminOverview**, **AdminServerList**, **AdminServerDetail**, **AdminSettings**, **AdminCreateServer**, **AdminDialogs**, **AdminModeration** (moderation queue page with signals, and the review dialog with automatic checks, the diff and decision cards), **PermissionMatrix**, **AdminStatusBadges**, **AdminStates**, **AdminSearch** | Admin spec T1–T5, D1–D9 |
| Phone (below 860px) | **Mobile**: home, console, files with the selection bar, bottom-sheet confirm, stacked admin rows, Hebrew sign-in | bottom nav, Sheet |
| Nothing to show, failed, no access | **EmptyState**: first use, filtered, error, no access, inline; same parts as AdminStates | shadcn Empty |
| Menus everywhere | **Menu**: console actions with shortcuts and a submenu, account menu, file context menu | shadcn DropdownMenu, ContextMenu |
| Any list (notifications, players, events, installed content) | **Item** rows in an `.igrp` card: media tile, title, one line, end content | shadcn Item |
| Loading | **Skeleton**: the real layout with `.skel` in place of values | shadcn Skeleton |
| Long tables (backups, activity) | **Pagination** footer with rows per page; **Checkbox** select-all | shadcn Pagination, Checkbox |
| Server › Players | **Players**: Tabs with counts (Online, Whitelist, Operators, Banned, Everyone), table with heads, ping bars and world, a selected-player card with quick actions | shadcn data table, card |
| Server › Schedules | **Schedules**: Next 24 hours timeline (a colour per schedule, quiet window, now line, Coming up), schedule rows with step chains and the last 5 runs, Best time to restart, Recent runs; **New schedule** template Dialog and the **editor** Dialog (When → Then, in order → Only if) | Dialog |
| Files › Backups | **Backups** (a tab of Files: Browse · Backups · Trash): slots, storage and next run tiles; table with locks, live progress and Restore; automatic backup settings | shadcn data table, progress |
| Server › Content | **Content**: Plugins / Datapacks / Resource pack / Updates tabs, table with enable switches, source, load status and updates; side column with restart Alert, Health, Dependencies, Recently changed | shadcn data table |
| Server › Instances | **Instances**: active instance card, other instances with Switch to, New instance card; side column with how switching works, storage, switch history | |
| Server › Settings | **ServerSettings**: sticky section index; General, Software (jar, version, builds), Startup (command and variables), Configuration (config editor), Java & memory, Network, Automation, Danger zone; save bar | AdminSettings |
| Server › Overview › Health | **HealthScore**: 0–100 gauge with bands and how it's scored; **HealthScoreDialog**: large gauge, trend, ranked fixes with points, what's doing well | |
| Settings › Software, wizards | **SoftwarePicker**: the compact form of the shared software step (type filter, software list, Releases / Snapshots, build or loader); **ServerDialogs**: Reinstall, Switch instance, Change software | |
| Server › More › Worlds | **Worlds**: the default world with dimension tabs and a top-down map (border, pre-generated area, spawn and player pins), facts and actions; pre-generation progress; Other worlds; Game rules | |
| Bell, anywhere | **NotificationCenter**: grouped notifications with inline actions, unread dots, empty state | shadcn Popover + Tabs |

### Flow rules
- Steps show in the footer start ("Step 2 of 3") and, for long flows, as Steps at the top of the body. Back is outline; Continue is white; the last step names the result ("Create instance", "Install preset", "Submit for review").
- Compatibility is always words plus an icon: ✓ "Works on Paper 1.21.4" (`ok`), ? "Needs Vault" (`warn`), ✕ "Fabric only" (`bad`). Each verdict comes with its fix.
- Diffs use `.df` chips (add `ok`, update `accent`, remove `bad`) with counts, and list removals by name.
- Long-running work shows stage rows (waiting ring → spinner → check, or failed with Retry), each with a status word.
- Secrets (ops, whitelist, bans, rcon password) never leave a server in a preset. The publish flow lists them as removed.

## Intentional additions

RichDialog and its parts (`.rtabs`, `.rdlg-ft`, `.split`) are copied from the live H0rizon panel's stylesheet. The screen and flow previews (`.auth`, `.otp`, `.kpi`, `.trend`, `.chp`, `.feat`, `.cmp`, `.df`, `.stg`, `.spin`, `.pick`, `.fl`, `.ig`) are built from existing tokens only. The source Panel has no chart, joined range control or two-pane detail dialog. These were added from the reference screenshots and built only from existing tokens: `chart-line`, `chart-fill`, `chart-grid` and `on-accent` (the source's literal `#fff` on accent, as a token), plus the AreaChart, RangeControl, DetailDialog and the progress variant of Dialog.

## Languages and right-to-left

Hebrew reads right to left, and in Hebrew the **whole panel mirrors**: `lang="he" dir="rtl"` on `html` puts the rail on the right and the NavBar's context on the right (More and search on the left), starts every row at the right edge, flips direction icons and opens menus toward the left. It works because **every spacing and position rule is logical** (`margin-inline-start`, `padding-inline-end`, `inset-inline-start`, `text-align: start`, `border-inline-end`); the generator converts any physical `left`/`right` in `bundle.css` and in preview styles, leaving only centered things (`left: 50%`) and charts physical. New CSS must use logical properties too.

- Code stays left-to-right: the console log and its command line, CodeBlock, the editor, `mono`, `code`, `kbd`. Keyboard combos (`.k`, `.kbdg`) read "Ctrl F".
- Numbers with units go in `.num` (an LTR isolate); write percentages without a space ("37.5%"). Stat figures, chips and `dd` values use `unicode-bidi: plaintext`.
- Direction icons (`i-chevr`, `i-back`, `i-arrr`, `i-arrl`, `i-out`) flip; every icon carries an `i-<name>` class. Switches start on the right; the NavBar highlight slides right to left; the phone rail slides in from the right; charts, heatmaps, uptime bars and schedule timelines keep time running left to right.
- Open Sans with the `hebrew` subset, set on the element that carries `lang="he"` (not `:lang(he)`, which would override `mono`).
- Put user text of unknown direction in `<bdi>` or `dir="auto"`. See the **Hebrew** component for a full mirrored panel.

## Admin area

`/manage` keeps the panel toolbar on top (logo, menus, search with Ctrl K for the admin palette, alerts bell) and uses **AdminSidebar** as its one navigation: a node-health header that scales to any number of nodes (one bar split by share plus counts), Overview, Alerts and Activity, then Manage, H0rizon and Platform with sections that fold open into sub-pages, and the account row that opens **AccountMenu**. There is no rail or NavBar in admin. On phones the sidebar becomes a section trigger that opens the same tree as a sheet. Five page templates: list (T1, **AdminServerList**), detail with tabs (T2, **AdminServerDetail**), settings form (T3, **AdminSettings**), dashboard (T4, **AdminOverview**), empty section (T5, **AdminStates**). Dialog templates D1–D9 are the Dialog, **AdminCreateServer** (stepper), **AdminDialogs** (picker, reveal-once secret, import, progress tray) and **AdminModeration** (media dialog). **AdminStatusBadges** draws every status value, **PermissionMatrix** the role editor, **AdminSearch** the admin palette and alerts. It reuses every panel rule: one white button per view, floating selection bar, save bar as glass, danger zone with typed confirms, secrets write-only, and "Open in classic admin" on every page.

## Consistency rules

These came out of an audit of all components; check new work against them.

- **One dialog shape.** 20px radius, `dialog-heading` title on the left, X on the right, divider footer, 36px footer buttons with a 10px radius. No centered titles, no pill buttons.
- **One card shape.** `card` fill, `w1` ring, 14px radius, 14 16 padding, a 36px tinted `.tile`, title + muted meta, chip on the right, actions bottom-right. ServerCard, MarketCard and KPI cards all follow it.
- **One button per state.** Install = accent, Update or the view's main action = white, Open/See all = outline, delete inside a confirm = `.pbtn.dfill`. Sizes 28 / 32 / 36 only (small, default, footer), for buttons and icon buttons alike; icon buttons are square with an 8px radius, never round.
- **Status colors the icon, not the words.** `.cmp`, Alert and Marker variants tint only the icon (warn and ok text miss 4.5:1 on light cards). The one exception is the `.err` Alert title.
- **Class names are global.** Before adding a short class (`.ft`, `.lg`, `.bad`, `.hl` all collided once), search `bundle.css`. Variants of new components use a prefix (`.tg-sm`, `.alert.err`, `.mkr.err`).
- **Type sizes come from the scale only.** No 17, 22, 26, 9, 10 or 11.5px.
- **Wizards are dialogs.** Wizard is the pattern: a Dialog with a step rail on the left (each done step shows what was chosen) and one question per step. NewServerDialog and InstanceWizard put the type filter in that column instead, with a Steps row on top.
- **Typed commands look like code.** CommandInput is a CodeBlock you type into (`card`, `w1` ring, 12px radius, `mono`, accent `›` prompt); search fields stay SearchPill.
- **Dialogs carry context.** Every dialog header has an icon or art tile, title, muted line and meta row (like DetailDialog); file and server dialogs add a `.rdlg-ctx` path strip (like the editor breadcrumb), and footers show the real keyboard keys.
- **The console is a CommandInput.** Log and command line share one `.cmdb` surface; there is no second card for the input, and CommandInput never appears outside a Console (whitelist and operator fields are normal Fields).
- **Selections float.** Bulk actions for a selection appear in a floating bar at the bottom center of the content (`.selpop`), not as a row inside the page.
- **Filters are ToggleGroups.** Range and view filters use `.tg` (chart ranges). The one exception is the marketplace's category pills (`.mk3-cats`), a store's top-level departments, where the current pill is filled with `text`.
- **Cover art** (`.cov`) is generated from a project's hue for marketplace cards, hero and result rows; it is the one place hue colors are computed, and text on it is white in every theme.
- **Filled buttons use `on-*` tokens** for their labels (`on-accent`, `on-bad`), never `#fff`.

## shadcn/ui counterparts

Every pattern here has a shadcn/ui counterpart, restyled with these tokens. RichDialog = `Dialog` (with `Tabs` as the tab bar). Choice tiles = `RadioGroup` items rendered as cards. `.fl` = `Field` with `FieldLabel` and `FieldDescription`. `.ig` = `InputGroup` with an addon. `.otp` = `InputOTP` with groups and a separator. `.spin` = `Spinner`. EmptyState = `Empty` (`EmptyMedia` icon tile, `EmptyTitle`, `EmptyDescription`, `EmptyContent` for the action). Menu = `DropdownMenu` / `ContextMenu` (`DropdownMenuShortcut` holds a `Kbd`, `DropdownMenuSub` for submenus). Captcha = no shadcn counterpart; render Turnstile inside a `Field` slot. Mobile sheets = `Sheet side="bottom"` or `Drawer`. CommandPalette = `Command` in a `Dialog`. Toast = `sonner`. Badges, `.trend` and `.chp` chips = `Badge` (outline, or secondary when on). KPI cards = dashboard-01 section cards. Home chart = the interactive area chart with a `ToggleGroup` range. Select = `Select` (`.strig` trigger, `.pop.slist` content with labels, separators, a right-side check and scroll buttons). Tabs = `Tabs` (`.tl` default, `.tline` line, `.tvert` vertical). Popover = `Popover` (`.popv`). Spinner = `Spinner` (`.spn`). Questionnaire = `Questionnaire` (`.qn`). FileTree = the Collapsible file-tree example (sidebar-11). NavBar = `NavigationMenu` with flat links (`navigationMenuTriggerStyle`, `data-active` → `w2`), More = `DropdownMenu`. NotificationCenter = `Popover` + `Tabs`. Item = `Item` (`ItemMedia`, `ItemContent`, `ItemTitle`, `ItemDescription`, `ItemActions`; variants `outline`, `muted`, size `sm`) in an `ItemGroup`. StatCard = the dashboard-01 section cards. CodeBlock = `CodeBlock` (`.cbk`, with header, line numbers, highlighted and diff lines, sm and destructive variants). Breadcrumb = `Breadcrumb`. Kbd = `Kbd` / `KbdGroup` (`kbd`, `.kbdg`). Tooltip = `Tooltip` (`.tw` + `.tt` with `data-side`, inverted, with an arrow). Alert = `Alert` (`.alert`, variants `.info` `.ok` `.warn` `.err`; `.ban` renders the same). Pagination = `Pagination` (`nav.pag`) plus the data-table footer `.pgft`. Marker = `Marker` (`.mkr`, `.border`, `.sep`, `.col`, `.shimmer`) for events inside the console and activity feeds. Checkbox = `Checkbox` (`button.cb[role=checkbox]`, `.on`, `.mix`, `aria-invalid`; `.ckf` field and `.ckcard` card). Button = `Button` (variants default→`.pbtn.wh`, secondary→`.pbtn`, outline→`.ol`, ghost→`.gh`, destructive→`.dfill`, link→`.lk`; sizes `.btn-sm` / default / `.btn-lg`; `ButtonGroup` = `.bgrp`). IconButton = `Button size="icon"` (`.ib`, same variants). ThemePicker = a `RadioGroup` of cards. ToggleGroup = `ToggleGroup` (`.tg`, `.tg.ol`, `.tg-sm`, `.tg-lg`; Segmented stays for form choices). The login pages follow login-03; the 2FA step follows otp-01.

## shadcn/ui mapping

Panel names collide with shadcn's (`--card`, `--accent`, `--input`), so map by value. `--background` = `bg`. `--primary` = `text` (the white button). `--ring` = `accent`. shadcn `--accent` = `w2`. `--popover` = `pop`. `--destructive` = `bad`. `--border` = `line`. `--radius` = 10px. `--sidebar` = `side`. Card: `shadow-none ring-1 ring-white/6 rounded-[14px]`. Menu content: `rounded-[14px] backdrop-blur-[6px] p-1`, items `h-8 rounded-lg`. Dialog: `rounded-[20px] bg-[var(--surface)]`, solid, footer buttons `h-9 rounded-[10px]`. Charts: shadcn Chart (Recharts) `Area` with `type="natural"`, stroke `chart-line`, a `chart-fill` → transparent gradient.
