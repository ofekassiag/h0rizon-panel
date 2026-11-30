# Design system catalog

Every component in [`design-system/`](../design-system/) (the owner's zip, 89 components), what it is for, its key
classes, and where it already lives in our code. **Check this list before building or changing any UI**: if a
component exists, use it (or copy its preview markup) instead of inventing a new shape.

## How to use it
1. Find the component below. Read `design-system/components/<Name>/README.md`; screenshot the preview with
   `tools/visual/run.sh ref.mjs out/ref/ <Name>` and compare one-to-one.
2. **React component in `@h0/ds`** (column "Code" says `@h0/ds X`): import and use it. Don't hand-write its markup.
3. **CSS only** (column says "markup"): copy the preview's markup and classes; the CSS is already in
   `packages/ds/src/generated/ds.css` (synced from the zip, `npm run sync:ds`). Reuse the file named as an example.
4. Not built yet ("—"): build it from the preview's markup in the milestone that needs it. If a part of it is
   generic, add it to `packages/ds/src/components/` and to this table.
5. Anything a screen leaves out or changes goes in [DESIGN_GAPS.md](DESIGN_GAPS.md). Never edit `design-system/`.
   App-wide fixes live in `packages/ds/src/styles/glue.css` (DS-level) or `web/src/index.css` (app-level).

House rules that apply everywhere (README of the design system + owner rules): pick-and-do flows are dialogs
(RichDialog); menus are the Menu component (solid, see DESIGN_GAPS "Deliberate fixes"); status is a dot plus a
word, never colour alone; motion uses the sliding indicators in `packages/ds/src/motion.ts` and honours reduced
motion; pages stop at 1440px and centre on wide screens.

## Basics and actions
| Component | Use it for | Key classes | Code |
|---|---|---|---|
| Button | Every action: white primary (`wh`), accent (`pri`), secondary, outline (`ol`), ghost (`gh`), danger, link; 3 sizes | `.pbtn .wh .pri .ol .gh .dfill .lk .btn-sm` | `@h0/ds Button` (variants primary, accent, secondary, outline, ghost, danger-outline, danger, link); links styled as buttons use `className="pbtn ol"` |
| IconButton | Icon-only row actions, toolbars, dialog close | `.ib .ib.ol .ib.so .ib-sm` | `@h0/ds IconButton` (always give `label`) |
| Kbd | Keyboard keys in buttons, menus, hints | `kbd .kbdg .hintbar` | `@h0/ds Kbd` |
| Hebrew | RTL mirroring rules (icons that flip, numbers that don't) | `[dir=rtl]` rules | — (M8) |

## Forms
| Component | Use it for | Key classes | Code |
|---|---|---|---|
| Field | A labelled input with help / ok / error line | `.fl .hint .fok .ferr`, `.inp` | `@h0/ds Field` + `Input` |
| Checkbox | Single or mixed check; check cards | `.cb .on .mix .ckcard` | `@h0/ds Checkbox`, `CheckField` |
| Toggles | Switches (apply at once) and radios | `.sw .swr .rad .pick` | `@h0/ds Switch`, `SwitchRow`; radio cards as markup (`features/settings`, `schedules/Editor.tsx`) |
| Segmented | A short choice inside a form, all options visible | `.seg` | `@h0/ds Segmented` |
| DialogTabs | A dialog's mode switch under its header (AdminDialogs "Import egg") | `.rtabs` | `@h0/ds DialogTabs` (RichDialog `tabs`): `admin/NodeConnect.tsx`, `account/Keys.tsx` |
| ToggleGroup | View or range filters, single or multiple | `.tg .tg.ol .tg-sm` | `@h0/ds ToggleGroup` (`outline`, `small`) |
| Select | One value from a list (never a native select) | `.strig .pop .r` | `@h0/ds Select` |
| SearchPill | Search and filter field | `.spill` | `@h0/ds SearchPill`; inline `.spill` markup in toolbars (`activity/ActivityLog.tsx`) |
| RangeControl | Joined segmented control for chart ranges | `.rng` | markup (`server/ServerOverview.tsx`, `home/insights.tsx`) |
| Captcha | Turnstile slot on sign-up / sign-in / reset | `.cft .cft.inv` | `features/auth/Turnstile.tsx` |
| CommandInput | The console's command line (last row of the console card) | `.cmd .pr .send .sug` | `features/server/console/Console.tsx` |
| SoftwarePicker | Compact software + version chooser | `.pop.swp .swp-g` | `features/settings/SoftwarePicker.tsx` (Settings › Software, on the DS `Popover`); `features/instances/InstanceWizard.tsx` (software step); `features/admin/CreateServer.tsx` (Software step, `fresh`); data from MCJars (`features/instances/mcjarsQueries.ts`) |
| ThemePicker | Dark / Light / Charcoal cards | `.thp .ckcard .thm` | `@h0/ds ThemePicker` |

## Feedback and status
| Component | Use it for | Key classes | Code |
|---|---|---|---|
| Alert | Callout in a page or dialog (title, line, one action) | `.alert .info .ok .warn .err` | `@h0/ds Alert` (tone neutral, info, ok, warn, error) |
| EmptyState | Nothing to show (4 sizes) | `.t5 .t5.sm .erow .eline` | `@h0/ds EmptyState`; `.erow` markup inside tables |
| Skeleton | Loading: the real layout with content removed | `.skel` | `@h0/ds Skeleton`; `.r.skr` rows in tables |
| Spinner | Busy inside a button, row or field | `.spn .s12 .s16 .s24` | `@h0/ds Spinner`; `Button busy` |
| ProgressBar | Downloads, installs, backups, transfers | `.pgb .pgb.ind` | `@h0/ds ProgressBar` |
| Toast | Short confirmation after an action | `.toast` | `@h0/ds toast()` + `Toaster` |
| StatusChip | A state, version or count: dot + word | `.chip .dot .running .starting .error` | `@h0/ds Chip`, `Dot` |
| Marker | Inline notes in a feed (console, activity) | `.mkr .mkr.sep` | — |
| Tooltip | Label for icon-only controls | `.tw .tt` | `@h0/ds Tooltip` |

## Overlays
| Component | Use it for | Key classes | Code |
|---|---|---|---|
| RichDialog | Every pick-and-do flow (title, tabs, body, footer). **Wears the dialog shell (D-040), not the preview:** no icon tile, no footer band, Fraunces title, amber not red | `.pbox.rdlg.h0d .h0d-hd .rdlg-body .h0d-ft` (`packages/ds/src/styles/dialog.css`) | `@h0/ds RichDialog` (size sm/md/lg/xl, tile, meta, tabs, footerStart, bodyClass, className; `icon`/`iconTone` accepted, not drawn). On a server's pages `DialogTileProvider` puts the server's icon in the tile (`web/src/shell/ServerIcon.tsx`) |
| Dialog | Confirms and one-question prompts (typed confirm). **Dialog shell (D-040):** no icon tile; a danger confirm's button looks like the Mono primary, focus starts on Cancel | `.pbox.rdlg.h0d .cfm` | `@h0/ds ConfirmDialog` (`typeToConfirm` for deletes; `tile` like RichDialog) |
| DetailDialog | Detail of a modpack, preset, world or plugin | `.dd-hd .art .shots` | — (marketplace uses ItemPage) |
| Menu | Every menu: actions, context, account, menubar, Select lists | `.pop .r .k .ml .ck .cb .r.dgr .r.me` | `@h0/ds Menu` (entries: item with icon/shortcut/value/end, separator, label, check, radio, me) |
| Popover | Small floating panel with a few quick fields | `.popv .pd` | — (the `Popover` React wrapper in `packages/ds` anchors `.pop` panels such as SoftwarePicker; bottom sheet under 860px) |
| CommandPalette | Ctrl K Search all: scope tabs, servers, actions, players, files, marketplace, pages, quick look (`.cp2-p`), `>` `@` `/` | `.cp2` | `shell/CommandPalette.tsx` |
| NotificationCenter | The bell's panel | `.pop.ntf .ng .ni` | `shell/NotificationCenter.tsx` (title strip; items are `.ni.h0-nbtn` buttons with `.na` actions under them; the gear swaps in `.swr` switches; full-height sheet on phones) |
| HealthScoreDialog | Health score large + what to do (in the dialog shell, D-040) | `.rdlg-lg.hsd` | `features/server/HealthDialog.tsx` (`RichDialog className="hsd" bodyClass="hsd-g"`) |
| ServerDialogs | Reinstall, transfer, delete and other big server actions | Dialog parts | `features/settings/sectionsBehaviour.tsx` (Danger zone) |
| Wizard | Multi-step task with a step rail | `.rdlg-lg .wz` | — (InstanceWizard uses its own type filter) |

## Navigation
| Component | Use it for | Key classes | Code |
|---|---|---|---|
| Menubar | Title strip: logo, back/forward, menus, search, bell, help | `.dk-top .dk-mb .mt .dk-cc .dk-end` | `shell/AppShell.tsx` (TitleStrip) |
| NavBar | Rail (where) + bar (pages of that place), More menu | `.railv.dk-rail .tnav.dk-bar .more` | `shell/AppShell.tsx` (Rail, NavBar) |
| AccountMenu | The avatar menu (panel and admin) | `.pop .r.me` | `shell/accountMenu.ts` (items for `Menu`; Profile row opens CreatorProfile) |
| Tabs | Line tabs, pill tabs, vertical index | `.tline .tl .tvert .tv-lb` | `@h0/ds Tabs` + `TabPanel` (variant line, pill, vertical); vertical index markup in `settings/SettingsPage.tsx` |
| Pagination | Page navigation and the table footer | `.pgft .pag` | markup `.pgft` (`activity/ActivityLog.tsx`, `admin/ServerList.tsx`) |
| Steps | Wizard steps and progress dots | `.steps .stp .dots2 .wzst` | markup (`instances/InstanceWizard.tsx`) |
| FileTree | Collapsible file tree | `.tree .tn` | `features/files/Advanced.tsx` |

## Data
| Component | Use it for | Key classes | Code |
|---|---|---|---|
| Table | Data table: toolbar, facets, sortable header, rows, row menu, footer, bulk bar | `.dtx .dtx-tb .dtx-f .acard.atb .r.h .pgft .selpop` | markup; shared `features/activity/ActivityLog.tsx`; `content/ContentPage.tsx`; `home/ServersPage.tsx` (Home › Servers) |
| List | Grouped list with hairlines | `.lst .lr` | markup (`market/InstallDialog.tsx`, `server/ServerLayout.tsx`) |
| Item | The one row shape (media, title, line, end) | `.irow .irow-m .irow-c` | markup (`players`, `files`, `home`) |
| CodeBlock | Read-only code with header, line numbers, diff | `.cbk .cbk-h .nums` | markup (`.cbk-h` header in `server/console/Console.tsx`, `PopoutConsole.tsx`; editable with a textarea in `admin/NodeConfig.tsx`) |
| Console | Toolbar + log + command line in one card | `.con.cmdb .con-t .term` | `features/server/console/Console.tsx` |
| ServerCard | One server on a dashboard | `.card .sh2 .tile .chip` | `features/home/HomePage.tsx` |
| StatCard | Totals and quotas in the tile shape | `.tiles4 .st2.pad .trend` | `features/home/HomePage.tsx` |
| MarketCard | A marketplace item card | `.card.mk2` | `features/market/MarketPage.tsx` |

## Charts
| Component | Use it for | Key classes | Code |
|---|---|---|---|
| AreaChart, UsageChart, NetworkChart | Values over time (area, lines, dashed second measure, hatched offline) | `.ccard .chart .figs .lg .hatch` | `@h0/ds TimeSeries` (series kind area/line/dash, `gapLabel`) |
| StatTiles | CPU / memory sparkline, disk bar, uptime strip | `.tiles4 .st2 .bar .up.sm` | `@h0/ds Spark`, `UptimeStrip`; markup in `server/ServerOverview.tsx` |
| BarChart | Counts per period | `.bars .bc .bc.hi` | `@h0/ds Bars`; stacked `.bch` markup in `admin/Overview.tsx` |
| RadialChart | One share of a limit as a ring | `.ringrow` | `@h0/ds Ring` |
| ActivityHeatmap | Weekday × hour players | `.heat .hscale` | `@h0/ds Heat` |
| UptimeBar | Online history segments | `.up .ulg` | `@h0/ds UptimeStrip` |
| HealthScore | 0–100 gauge | `.hg .hs-card` | `@h0/ds HealthGauge`, `healthBand` |
| (player heads, blocks) | Minecraft avatars and block icons | — | `@h0/ds Head`, `Block` |

## Screens (whole pages)
| Component | Page | Code |
|---|---|---|
| AppShell | The frame: title strip, rail + bar, content | `shell/AppShell.tsx` |
| Mobile | Phone layout (< 860px): top bar, bottom nav, sheets | `shell/AppShell.tsx` (PhoneNav) + CSS |
| LoginPage | Sign in / create account | `features/auth/LoginPage.tsx` |
| TwoFactorStep | Second sign-in step (`.otp` boxes) | `features/auth/LoginPage.tsx`, `auth/Otp.tsx` |
| HomeOverview | Home | `features/home/HomePage.tsx` |
| ServerOverview | A server's overview | `features/server/ServerOverview.tsx` |
| FileManager | Files (Basic) | `features/files/FilesPage.tsx` |
| FileManagerAdvanced | Files (Advanced editor) | `features/files/Advanced.tsx` (Backups and Server side panels `AdvancedPanels.tsx`) |
| Backups | Files › Backups tab | `features/files/BackupsTab.tsx` (folders: `BackupGroups.tsx`) |
| Players | Players | `features/players/PlayersPage.tsx` |
| Worlds | Worlds | `features/worlds/WorldsPage.tsx` (terrain tiles `terrain.ts`, pre-generation `.wd-pg` `Pregen.tsx`, level.dat and import marker `levelDat.ts`) |
| Content | Content | `features/content/ContentPage.tsx` |
| Instances | Instances | `features/instances/InstancesPage.tsx` |
| Schedules | Schedules (+ templates and editor dialogs) | `features/schedules/SchedulesPage.tsx`, `Editor.tsx` |
| ServerSettings | Settings (vertical index showing one section at a time, "For experts" group, `.frow` rows, save bar) | `features/settings/SettingsPage.tsx`; the same layout for `/me` (`features/account/AccountPage.tsx`); Database servers and Browse tables `features/databases/`, Private link `features/tunnel/Tunnel.tsx` |
| MarketBrowse, MarketJarStack, MarketPresets, MarketCreator, MarketLibrary, MarketCollections, MarketWatching (D-047, captured from the app) | Marketplace pages | `features/market/{Browse,JarStack,MarketPage,PublishWizard,CreatorPage,Library,Collections,Watching}.tsx`; styles `components/market.css` |
| MarketplaceHome | Marketplace | `features/market/MarketPage.tsx` (presets shelf `.pset-row .pc`, Installed `.own`); SpigotMC item page `features/market/Spigot.tsx` on the MarketItemPage classes |
| MarketItemPage | A marketplace item | `features/market/ItemPage.tsx`; Reviews, Alternatives, Add to collection and Report in `features/market/Community.tsx` |
| CreatorProfile | An author's public page (`.cpf`) | `features/market/CreatorPage.tsx` (`/market/creators/<provider>/<id>`; Follow + Followers from extension v1.0) |
| Cover | The design system's cover card (not a screen) | — |

## Flows (dialogs with steps)
| Component | Use it for | Code |
|---|---|---|
| InstallDialog | Install one marketplace item | `features/market/InstallDialog.tsx` |
| InstanceWizard | New instance | `features/instances/InstanceWizard.tsx` |
| NewServerDialog | New server (same wizard, server words) | `features/home/NewServerDialog.tsx` (self-serve; software step from `instances/SoftwareStep.tsx`) |
| SetupProgress | Locked first-run / install progress | `features/server/ServerLayout.tsx` |
| PresetApplyDialog | Apply a preset (replace or new instance) | — |
| PresetPublishWizard | Publish a preset | — |
| Questionnaire | One question at a time | — (OOBE) |

## Admin
| Component | Use it for | Code |
|---|---|---|
| (D-047) AdminOverview, AdminSidebar, AdminSearch, AdminServerList, AdminServerDetail, AdminCreateServer, AdminSettings, AdminDialogs, PermissionMatrix, AdminUsers, AdminRoles, AdminNodes, AdminLocations, AdminResources, AdminEggs, AdminBackups, AdminAnnouncements, AdminSignInProviders, AdminSelfServe, AdminSystem | Captured from the live admin (Inset shell, D-041); the rows below describe the original templates | `web/src/features/admin/`; styles `design-system/components/admin.css` |
| AdminOverview | Admin shell + Overview dashboard | `features/admin/AdminShell.tsx`, `Overview.tsx` |
| AdminSidebar | Not used since 2026-11-27: the admin navigation is the owner's "Inset" sidebar outside the design system (D-041) | `features/admin/AdminSidebar.tsx` (own markup, `adminShell.css`) |
| AdminServerList | T1 list page (servers; also users, nodes, eggs…) | `features/admin/ServerList.tsx` (redesigned, D-037: health bar `.h0-sl-hb`, Needs you `.h0-sl-need`, group rows `.h0-sl-grp`; data in `serverFleet.tsx`), `Users.tsx`, `Nodes.tsx` (NodeList), `Mounts.tsx` (MountList, DatabaseHosts), `Devices.tsx`, `EggRepos.tsx`, `EggConfigs.tsx`, `Assets.tsx` |
| AdminServerDetail | T2 detail page (`.ahd .astrip .tline .danger .kvl`) | `features/admin/ServerDetail.tsx`, `Users.tsx` (UserDetail), `Nodes.tsx` (NodeDetail) |
| AdminSettings | T3 settings page (`.frow`, secrets, cron, save bar) | `features/admin/Settings.tsx` (sections, write-only `Secret`, save bar), `AdminAnnouncements.tsx` (editor + preview), `Roles.tsx` (fields); no cron field yet |
| AdminStates | Empty, filtered empty, error, no permission, stale, loading | `@h0/ds EmptyState`; `.stale` markup in `admin/Overview.tsx` |
| AdminStatusBadges | State chips and `.atag` tags (`.dot.prog .dot.susp`, `.atag.ol`) | `admin/Overview.tsx` (`adminState`) |
| AdminSearch | Admin Ctrl K groups and the alerts popover (`.pop.alr`) | `admin/palette.ts` + `shell/CommandPalette.tsx` (`extra` rows with `.tt2`), `admin/AlertsBell.tsx`; Alerts page `admin/Alerts.tsx` |
| AdminCreateServer | Create-server stepper (D2) | `features/admin/CreateServer.tsx` (`.wzst` steps, `.pick-r` rows with `.mtr` meters, Software = the shared `SoftwareStep` in `.iw.h0-iw-adm`, install progress) |
| AdminDialogs | Picker (D3), reveal-once secret (D6), import (D7), progress tray (D8) | Picker: `admin/Picker.tsx` (Change owner); tray: `admin/Tray.tsx` (`runInTray`, mounted in AdminShell); D6: `admin/NodeConnect.tsx` (enrollment command), `admin/NodeConfig.tsx` (node token); D7: `admin/EggImport.tsx` |
| AdminModeration | Marketplace moderation (D-047: preview captured from the app) | `features/admin/Moderation.tsx` (submissions, reports, blocked, audit log, review dialog) |
| AdminMarketCuration (D-047) | Flags, Sources, Badges, Official presets | `features/admin/` Marketplace pages under `/manage/market/*` |
| (no DS component; PresetPublishWizard for Copy a server) | Official presets (admin preset maker) | `features/admin/OfficialPresets.tsx` (`.h0-pm-pick` how-cards, `.h0-pm` builder with numbered `.h0-pm-sec` sections and a sticky `.pc` preview, `.atb` list with Official switches); manifest `@h0/core/presetMaker` |
| (no DS component) | Marketplace badges and home layout | `features/admin/MarketShowcase.tsx` (Badges workbench `.h0-bw` with `.h0-sw` swatches and `.h0-ig` icon grid; Home layout `.h0-hl` ghost shelves; `.h0-savebar`); tags `features/market/Badges.tsx` (`.h0-bdg`, an `.atag` in a colour) |
| PermissionMatrix | Groups of permissions with select-all and filter | `@h0/ds PermissionMatrix` (used in Settings › Users › Custom and admin Roles, `admin/Roles.tsx`) |

Keep this file current: when a component gets a React version or a first screen, update its row in the same change.

## Outside the design system: shared shadcn + ReUI parts (D-038, D-039)
`web/src/features/admin/ui-shad/` holds the shadcn/ReUI components (badge with success/warning/info variants,
button, checkbox, context-menu, dialog, drawer (shadcn.io, on Base UI; the All servers Focus sheet), dropdown-menu, hover-card, input, popover, select, sheet, slider, stepper,
switch, tabs, toggle, tooltip, avatar, command) and `shad.css` (tokens under `.h0-shad`). Used only by Admin ›
Create server (`create/`) and Admin › All servers (`ServerList.tsx`, `servers/`). Every other screen uses the
design system. The two shadcn dialogs (Create wizard, Saved views) wear the dialog shell (D-040) through
`.h0-shad.h0d-surface` in `shad.css`, where `--destructive` becomes the shell's amber.
