# H0rizon admin area: layout spec (for design)

> **Note (2026-11-15).** The screens in this spec are now drawn in the design system artifact (AdminSidebar,
> AdminOverview, AdminServerList, AdminServerDetail, AdminSettings and others). Where they differ, the artifact wins
> (D-022). Building the admin area is milestone M6 of [REBUILD_PLAN.md](REBUILD_PLAN.md). Core has no impersonate
> route, so "Impersonate" below is not buildable as written.

Status: **Draft 2026-11-13.** This document lays out **what the admin area contains and how it's arranged**, so a
design system and screens can be drawn from it. It deliberately says nothing about colours, type, spacing or
component styling (that is the owner's design system), and nothing about implementation.

What it is: a new admin area inside the H0rizon panel (`panel.ofekassiag.com/manage`) that replaces the classic
Calagopus admin for daily work and adds the admin side of H0rizon-only features. The classic admin at
`old.ofekassiag.com/admin` is **kept** as a fallback; every new page links to it.

Legend for every screen: **Classic** = exists in the classic admin today · **H0** = only H0rizon has it ·
**New** = exists in neither, new idea for this admin.

---

## Contents
1. Design principles (layout-level)
2. The admin shell
3. Page templates
4. Dialog templates
5. Shared states
6. Screen inventory, section by section
7. Component inventory (what needs designing)
8. Value vocabularies (statuses, badges, enums)
9. Phone and narrow screens
10. Notes for whoever builds it later

---

## 1. Design principles (layout-level)

1. **One shell, swap the content.** Like the marketplace: header, nav and search stay mounted; only the content area
   changes when moving between pages or tabs.
2. **Browse = page, pick-and-do = dialog.** Lists and detail views are pages. Creating, assigning, confirming,
   importing, entering a secret, choosing from a list: dialogs (owner rule). Dialog anatomy: left-aligned title with a
   close X, muted description, optional segmented tab bar, labelled fields with helper text, footer under a divider
   with Cancel + one primary action.
3. **Old and new together.** A server page shows the Calagopus side (limits, node, egg) **and** the H0rizon side
   (instances, preset, installed content, player history) as tabs on the same page, not in a separate area.
4. **Danger is visibly different.** Destructive actions live in a separate "Danger zone" block at the bottom of a
   page or tab and always go through a typed confirmation dialog.
5. **Every screen has an escape hatch** to the same place in the classic admin ("Open in classic admin").
6. **Status first.** Lists lead with a status indicator; detail pages lead with a status header.
7. **Secrets are write-only.** Any secret field shows "Set" / "Not set" with Replace and Remove, never the value.

## 2. The admin shell

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [≡]  Admin  ›  Servers  ›  Lobby-1        [ ⌘K Search everything ]  [🔔3] [↗ Classic admin] [Back to panel] │  ← top bar
├───────────────┬──────────────────────────────────────────────────────────────┤
│ Overview      │                                                              │
│ ───────────── │                                                              │
│ Servers       │                                                              │
│ Users         │                        CONTENT AREA                          │
│ Roles         │               (page template from §3 goes here)              │
│ ───────────── │                                                              │
│ Nodes         │                                                              │
│ Locations     │                                                              │
│ Databases     │                                                              │
│ Mounts        │                                                              │
│ Devices       │                                                              │
│ ───────────── │                                                              │
│ Eggs          │                                                              │
│ Egg repos     │                                                              │
│ ───────────── │                                                              │
│ Backups       │                                                              │
│ ───────────── │                                                              │
│ Marketplace   │                                                              │
│ Self-serve    │                                                              │
│ ───────────── │                                                              │
│ Settings      │                                                              │
│ System        │                                                              │
│ Activity      │                                                              │
└───────────────┴──────────────────────────────────────────────────────────────┘
```

**Entry point:** the existing Account menu → "Admin area" (opens `/manage`). Keep a second menu item
"Classic admin" (opens old.).

**Top bar regions**
| Region | Content |
|---|---|
| Menu toggle | Collapses the side nav (and opens it as a drawer on phones) |
| Breadcrumb | `Admin › Section › Item › Tab`. Each crumb is a link |
| Global search | Opens the command palette (§6.1) |
| Alerts | Bell with a count; opens an alerts popover (§6.1) |
| Classic admin | Opens the same page on old. in a new tab |
| Back to panel | Returns to the normal user panel (dashboard) |

**Side nav groups** (labels are suggestions)
| Group | Items | Source |
|---|---|---|
| — | Overview | Classic + New |
| Customers | Servers, Users, Roles | Classic + H0 |
| Infrastructure | Nodes, Locations, Databases (hosts + agents), Mounts, Devices | Classic |
| Software | Eggs (by nest), Egg repositories | Classic + H0 |
| Data | Backups (configurations + system policies) | Classic |
| H0rizon | Marketplace, Self-serve | H0 |
| Platform | Settings, System, Activity | Classic |

Nav items carry an optional **count badge** (e.g. Marketplace: items waiting for moderation) or **warning dot**
(e.g. Nodes: a node is unreachable). Items the signed-in person has no permission for are **hidden**, not disabled.

## 3. Page templates

Five templates cover every screen. Design these once.

### T1. List page
```
┌ Page header ─────────────────────────────────────────────────────────────┐
│ Title  (count)                                   [Secondary] [+ Primary] │
│ One-line description                                                     │
├ Toolbar ─────────────────────────────────────────────────────────────────┤
│ [Search…]  [Filter chip ▾] [Filter chip ▾] [+ Filter]      [View ▾] [⋯] │
├ Bulk bar (only when rows are selected) ──────────────────────────────────┤
│ 3 selected   [Action] [Action] [Danger action]                 [Clear]   │
├ Table ───────────────────────────────────────────────────────────────────┤
│ ☐ │ Status │ Name / subtitle │ col │ col │ col │ updated │ ⋯ row menu   │
│ ☐ │   ●    │ Lobby-1 / a1b2c3│ …   │ …   │ …   │ 2h ago  │ ⋯            │
├ Footer ──────────────────────────────────────────────────────────────────┤
│ Showing 1–25 of 140                         [‹ Prev] page 1 of 6 [Next ›]│
└──────────────────────────────────────────────────────────────────────────┘
```
- Row click opens the detail page; the row menu (⋯) holds quick actions.
- Filters show as removable chips; active filter count visible.
- Optional **card grid view** for Nodes and Eggs (toggle in "View").

### T2. Detail page with tabs
```
┌ Status header ───────────────────────────────────────────────────────────┐
│ [icon/avatar]  Name                [status badge] [flag badges…]        │
│ subtitle · id · owner · node                  [Quick action] [⋯ more]   │
│ key stats strip: CPU · Memory · Disk · Players · Uptime                 │
├ Tabs ────────────────────────────────────────────────────────────────────┤
│ Overview | Tab | Tab | Tab | … (overflow ▾)                              │
├ Tab content (T3 sections, tables, or forms) ─────────────────────────────┤
│                                                                          │
│                              ┌ Side panel (optional, wide screens) ─┐   │
│                              │ Facts: created, ids, links           │   │
│                              └──────────────────────────────────────┘   │
├ Danger zone (on the tab that owns the dangerous actions) ────────────────┤
└──────────────────────────────────────────────────────────────────────────┘
```
- Unsaved changes in a tab show a sticky **save bar** at the bottom: "Unsaved changes · [Discard] [Save]".
- Switching tab with unsaved changes asks first.

### T3. Settings / form page
```
┌ Page header: Title, description ─────────────────────────────────────────┐
├ Section nav (left, sticky) │ Section card                                │
│  General                   │  Section title + description                │
│  Security                  │  Field row: label · helper · control        │
│  Email                     │  Field row …                                │
│  …                         ├─────────────────────────────────────────────┤
│                            │  Next section card …                        │
├ Sticky save bar ───────────┴─────────────────────────────────────────────┤
```
- Field row variants: text, number with unit, toggle, select, multi-select, secret (write-only), cron, duration,
  key-value list, translations, code.

### T4. Dashboard
Grid of cards: KPI tiles in the first row, then wide cards (lists, charts), then a checklist. See §6.1.

### T5. Empty-section page
For a section with nothing configured yet (no database hosts, no backup configurations): illustration slot, one
sentence on what this is for, one primary action, a link to docs.

## 4. Dialog templates

| ID | Template | Used for | Layout |
|---|---|---|---|
| D1 | **Form dialog** | Create/edit small things (location, mount, role name, quota) | Title, description, fields, footer |
| D2 | **Stepper dialog** | Create server, add node, create backup policy, node maintenance | Step indicator at top, one step per screen, Back / Next / Create in footer, summary as last step |
| D3 | **Picker dialog** | Choose a user, node, egg, mount, device, preset | Search field, list with radio/checkbox rows (avatar or icon, name, subtitle, meta), selection count, footer |
| D4 | **Confirm dialog** | Non-destructive but notable actions (restart, suspend, send test email) | Title, what will happen, footer |
| D5 | **Typed confirm** | Delete, wipe, force-delete, remove 2FA, bulk danger | Red-accented title, consequences list, "Type `name` to confirm" field, primary disabled until it matches |
| D6 | **Secret dialog** | SMTP password, OAuth client secret, CurseForge key, node token reveal-once | Masked input, "This is stored and never shown again" note; for reveal-once: value + copy button + "I've saved it" |
| D7 | **Import dialog** | Egg JSON, bulk allocations, users CSV (future) | Drop zone / paste area → preview table of what will be created → conflicts → footer |
| D8 | **Progress dialog / tray** | Bulk actions, mass transfer, egg sync | Overall bar, per-item rows with status, can be minimised to a tray in the corner |
| D9 | **Media dialog** | Marketplace moderation item, preset review | Preview left, details and actions right (owner reference) |

## 5. Shared states

Every list, card and tab needs these designed:

| State | Where | Content |
|---|---|---|
| Loading | everywhere | Skeleton matching the final layout (table rows, cards, header) |
| Empty | lists | "No X yet" + primary action; for filtered lists "No results for these filters" + Clear filters |
| Error | everywhere | What failed, Retry, "Open in classic admin" |
| No permission | page or action | Page: lock message naming the needed permission. Action: hidden |
| Not installed | H0 pages | "This needs H0rizon extension vX" (self-serve, marketplace, player history) |
| Applying | after save/action | Inline pending state on the button/row until the server confirms; no optimistic jump |
| Offline node | servers/nodes | Node unreachable banner; live stats greyed with "last seen" |
| Read-only | locked resources | Banner "Locked: managed by …" with who/why, controls disabled |
| Long job | transfers, installs, backups | Progress row with percent / step, cancel where possible |
| Stale data | live widgets | "Updated 30 s ago" + refresh |

## 6. Screen inventory, section by section

Format for each screen: **purpose · template · regions · actions · dialogs**.

### 6.1 Overview (Classic + New)
**Dashboard (T4)**
| Card | Content | Source |
|---|---|---|
| KPI tiles | Users, servers, nodes, locations, eggs, roles, DB hosts, backup configs (count + link) | Classic |
| Servers by state | Running / offline / installing / install failed / suspended / transferring, each clickable to a filtered list | New |
| Node health | One row per node: status, CPU, memory, disk used vs allocated, servers count | Classic + New |
| Panel host | Version, container type, CPU, memory, DB size, cache hit rate | Classic |
| Updates | Panel, nodes, DB agents: current vs latest, "Recheck" | Classic |
| Backups | Last run per system backup policy: success / failed counts | Classic |
| Recent admin activity | Last 10 admin events: who, what, when | Classic |
| Needs attention | Failed installs, failed backups, unreachable nodes, moderation queue size | New |
| **Setup checklist** | Live checks with a "Fix" button each: email/SMTP configured · email verification on · captcha on · database host added · backup configuration attached to a node · H0rizon egg imported · self-serve configured · CurseForge key (optional). Done items collapse | New |

**Command palette (overlay, ⌘K)** (New)
Search field; grouped results: Servers (name, short id, IP:port), Users (name, email), Nodes, Eggs, Pages
("Settings › Email"). Each result row: icon, title, subtitle, type tag. Keyboard hints in the footer.

**Alerts popover** (New)
List of open alerts with severity, text, time, link: node unreachable, install failed, backup run failed, update
available, moderation queue waiting. "Mark all read".

### 6.2 Servers (Classic + H0)
**Server list (T1)**
- Columns: status · name + short id · owner (avatar + username) · node · egg · primary address (IP:port) · memory /
  disk limits · H0 tags (Instances, Preset, Self-serve) · created.
- Filters: status, node, location, egg/nest, owner, suspended, transferring, has instances, created via self-serve.
- Header actions: **+ Create server** (D2), Import (later).
- Row menu: Open, Open as owner in panel, Power ▸ (start/stop/restart/kill), Suspend/Unsuspend, Transfer…, Delete….
- Bulk: power, suspend/unsuspend, transfer to node (mass transfer), delete (D5).

**Server detail (T2)**: status header shows state + power state, flags (Suspended, Transferring, Installing,
Locked), owner, node, address; stats strip CPU / memory / disk / players; quick actions: power buttons, "Open in
panel", "Open console".

| Tab | Content | Source |
|---|---|---|
| Overview | Facts (uuid, short id, external id, created, labels), owner card, node card, egg card, recent activity, H0 summary (active instance, applied preset) | Classic + H0 |
| Build & limits | CPU %, pinned CPUs, memory, memory overhead, swap, disk, IO weight, bandwidth; feature limits (databases, backups, allocations, schedules…); hugepages/KVM toggles | Classic |
| Startup | Startup command, Docker image (select from egg images or custom), variables table (name, env var, value, user viewable/editable, secret, rules), auto-start behaviour, auto-kill, timezone | Classic |
| Egg | Current nest/egg, "Change egg" (D3 + D4 with warning) | Classic |
| Network | Allocations table (IP, alias, port, primary), add / remove / make primary | Classic |
| Mounts & devices | Attached mounts and devices, attach (D3) / detach | Classic |
| Databases | Classic databases and DB-agent instances: type, host, name, user, locked, update available | Classic |
| Backups | Backups table: name, kind, size, files, status, retention state, locked, created; retry failed deletions | Classic |
| Instances | Instance list: name, software, version, active marker, size; this is the H0 multi-instance view (read + switch) | H0 |
| Content | Installed plugins/mods from the marketplace: name, version, source, update available, pinned | H0 |
| Preset | Applied preset, version, drift summary, update available | H0 |
| Players | Player history chart and known players | H0 |
| Logs | Server log viewer and install log viewer (tabs inside) | Classic |
| Activity | Server activity table | Classic |
| Settings | Name, description, owner (change via D3), backup configuration, trash policy; **Danger zone**: Reinstall (on instance servers only "keep files" exists), Clear state, Transfer…, Suspend, Delete / Force delete | Classic |

**Create server (D2, stepper)**
1. Start from: Blank · H0rizon multi-instance egg (suggested) · Preset (D3 of presets) (H0)
2. Owner (user picker) and name/description
3. Placement: location → node (each node row shows free memory/disk bars and maintenance state) → primary allocation
   (+ extra allocations)
4. Software: nest → egg → Docker image → variables
5. Limits: memory, disk, CPU, swap, IO, feature limits (prefilled from egg or self-serve plan)
6. Summary with everything editable by step, "Create"; then progress (install started → done / failed)

**Transfer server (D2)**: target node (with capacity), allocation mode, archive format, confirm; then progress row.

### 6.3 Users (Classic + H0)
**User list (T1)**
- Columns: avatar + username · name · email (+ verified tick) · role · flags (Admin, Suspended, Frozen, 2FA,
  No password, Self-serve quota) · servers count · created.
- Filters: role, admin, suspended, frozen, 2FA on/off, email verified, has quota.
- Header: **+ Create user** (D1). Row menu: Open, Impersonate, Suspend, Reset password email, Delete.

**User detail (T2)**: header with avatar, username, email, role, flags; quick actions: Impersonate (open panel as
user), Send password reset, Suspend.
| Tab | Content | Source |
|---|---|---|
| Overview | Profile fields (username, first/last name, email, language), role select, admin toggle, external id | Classic |
| Security | 2FA methods (TOTP, security key, email) with last used, require 2FA, email verified + "Mark verified" / "Send verification", password login disabled, remove 2FA (D5) | Classic |
| Servers | Servers this user owns (mini T1) | Classic |
| Sign-in links | OAuth links: provider, identifier, last used; add / remove | Classic |
| Self-serve | Quota card: servers allowed, used, remaining; edit (D1); remove | H0 |
| Marketplace | Publisher status, presets published, reports against them, ban/unban as publisher | H0 |
| Activity | Account activity table | Classic |
| Danger zone | Freeze, suspend, delete (D5) | Classic |

### 6.4 Roles (Classic)
**Role list (T1)**: name, description, members count, require 2FA, admin permission count, server permission count.
**Role detail (T2)**: Overview (name, description, require 2FA), **Admin permissions** and **Server permissions**
(the permission matrix component, §7), Members (mini list, add via D3), Danger zone (delete, duplicate in header).

### 6.5 Nodes (Classic + New)
**Node list (T1 or card grid)**: status (reachable, maintenance, deployment off), name, location, URL, memory used /
total, disk used / total, servers count, Wings version + update badge.
Header: **+ Add node** (D2: name & location → URL & SFTP → memory/disk → backup configuration → summary → shows the
config snippet / token once (D6)).

**Node detail (T2)**
| Tab | Content |
|---|---|
| Overview | Live stats (CPU, memory, disk, network), system info, Wings version and update, uptime |
| Configuration | Name, description, location, public URL, URL, SFTP host/port, memory, disk, deployment enabled, maintenance enabled, backup configuration; "Show configuration" (D6) |
| Allocations | Table: IP, alias, port, assigned server; **bulk add** (IP + port range in D1), bulk delete (D5) |
| Servers | Servers on this node (mini T1) with **Transfer all…** |
| Mounts & devices | Attached mounts/devices |
| Databases | Database hosts and agent hosts attached to this node |
| Tunnels / private network | Tunnel entries (host, port, cert) |
| Logs | Wings log viewer |
| Danger zone | Delete node |

**Node maintenance workflow (D2, New)**: 1 choose node → 2 pick target node(s) with capacity bars → 3 allocation mode
→ 4 review list of servers to move → 5 run (D8 progress, per-server status) → 6 "Re-enable node" when done.

### 6.6 Locations (Classic)
List (name, flag, description, nodes count, backup configuration). Create/edit as D1. Detail shows nodes and
database hosts attached.

### 6.7 Databases (Classic)
Two tabs on one page: **Database hosts** and **Database agents**.
- Hosts list: name, type (MySQL/Postgres/MongoDB), public host:port, deployment, maintenance, databases count. Detail:
  connection (credentials as secret), locations/nodes attached, databases on it.
- Agent hosts list: name, URL, memory, disk, types, deployment, maintenance, update. Detail: templates, instances,
  update.
- Agent templates list: name, type, version, image, resources. Edit as T3 (env vars as key-value, volumes list).
- Empty state (T5) matters here: nothing exists today.

### 6.8 Mounts and Devices (Classic)
Each a T1 list + D1 form: name, description, source path, target path, read-only / permissions, user-mountable /
user-attachable. Detail shows which nodes, eggs and servers use it (attach via D3).

### 6.9 Eggs (Classic + H0)
**Egg browser (T1 grouped by nest, or card grid)**: nest headers with egg rows: name, author, images count, servers
using it, repository link + update badge. Header: **+ Nest** (D1), **Import egg** (D7), **Import H0rizon egg**
(one-click card when it isn't imported yet, H0).

**Egg detail (T2)**
| Tab | Content |
|---|---|
| Overview | Name, description, author, features, separate port, force outgoing IP, docker images list (label → image) |
| Startup & stop | Startup commands, stop command/signal, startup-done detection |
| Variables | Ordered list (drag to reorder): name, env var, default, user viewable/editable, secret, rules; edit in D1 with translations |
| Config files | List of file → parser (file, yaml, properties, ini, json, xml, toml) → replacements (code editor) |
| Install script | Container image, entrypoint, script (code editor) |
| Mounts & devices | Attached |
| Servers | Servers using this egg |
| Export / Danger | Export JSON, delete |

**Egg repositories (T1 + detail)**: name, git URL, default nest, auto-sync, last synced; detail lists eggs in the repo
with installed / update available / install button.
**Egg configurations (T1 + T3)**: name, order, matcher, allocation/startup/route/feature config.

### 6.10 Backups (Classic)
Page with two tabs.
- **Configurations**: list (name, storage type: Local / S3 / DdupBak / Btrfs / ZFS / Restic / Proxmox / Kopia,
  shared, maintenance, attached to). Create as D2 (type → type-specific fields → **Test** → attach to nodes/
  locations). Detail: settings (T3) + where it's used.
- **System policies**: list (name, enabled, schedule (cron, shown in words), retention, targets count, last run
  result). Detail tabs: Settings (cron input, retention rules: count/days/daily/weekly/monthly/yearly, parallelism),
  Targets (nodes, locations, servers, DB agent hosts), Runs (table: started, manual/scheduled, targets
  ok/failed/skipped, duration; run detail with per-target rows and reasons), actions: Trigger now, Retry failed
  deletions.

### 6.11 Marketplace (H0)
Tabs on one shell: **Queue** · **Featured** · **Flags** · **Sources**.
- Queue: items waiting (presets, reports, reviews, publishers), each row opens D9 (preview left, details and
  Approve / Reject / Hide / Ban right, reason field).
- Featured: ordered list of featured items, drag to reorder, add via D3.
- Flags: per-item security flags (malicious, warning) with note.
- Sources: Modrinth (always on), Hangar (always on), CurseForge key (D6).

### 6.12 Self-serve (H0)
T3 page: **Switch** (on/off) · **Plan** (node picker, egg picker, memory/disk/CPU/ports/backups/schedules with
allowed ranges) · **Quotas** (table: user, allowed, used, remaining; add user via D3, edit via D1).

### 6.13 Settings (Classic + H0)
T3 with section nav:
| Section | Fields | Source |
|---|---|---|
| General | App name, URL, language, branding assets (logo, favicon), metadata/social card | Classic |
| Accounts & sign-up | Registration, require email verification, 2FA requirement (admins / all users / none), captcha provider + keys (secret) | Classic |
| Passkeys | Relying party ID and name | Classic |
| Servers | Defaults and limits (max subusers, allow overwriting custom image, allow acknowledging install failure, allow changing trash) | Classic |
| Email | Mode, SMTP host/port/TLS (none / STARTTLS / implicit), user, password (secret), from; **Send test** (D4); templates list → template editor (subject, body, variables, translations) | Classic |
| Sign-in providers | OAuth providers list → editor (T3): name, icon, client id, secret, URLs, scopes, field paths, behaviour toggles (login visible, login only, bypass 2FA, linkable, PKCE…) | Classic |
| Announcements | List (type: info/success/warning/error, title, enabled window, dismissible, scope) → editor with Markdown content, translations, scope pickers (locations, nodes, eggs) and a **live preview** of the banner | Classic |
| Activity & privacy | IP hiding (admins / all users / none), retention | Classic |
| Rate limits | Per-area limits table | Classic |
| Storage | Storage driver and settings | Classic |
| Player history | On/off, sample interval, retention | H0 |

### 6.14 System (Classic)
Tabs: **Health** (panel and node checks with pass/fail rows) · **Updates** (panel, nodes, DB agents, history,
Recheck) · **Extensions** (list: id, name, version, status; logs viewer; rebuild/restart shown as "Do this in the
classic admin" link) · **Telemetry** (what is sent, toggle) · **Debug** (generate debug report).

### 6.15 Activity (Classic)
T1 with a timeline option: who (avatar, or "API key", "impersonated by …"), event, target, IP, when; expandable row
with the event data. Filters: person, event type, date range, API vs UI. Export CSV.

## 7. Component inventory (what needs designing)

Shell & navigation: top bar, breadcrumb, side nav (groups, item, count badge, warning dot, collapsed state), command
palette, alerts popover, page header, tab bar (with overflow), section nav, sticky save bar, toast.

Data display: table (sortable header, selectable rows, row menu, sticky header, density), card grid item, KPI tile,
stat strip, key-value facts list, status badge, flag badge, tag chip, avatar + name chip, resource meter (used /
allocated / total), sparkline, time series chart, timeline/activity row, log viewer, code viewer/editor, diff view
(preset drift), empty-state block, skeletons, progress bar, per-item progress row, pagination.

Inputs: search field, filter chip + filter builder (field · operator · value), text/number with unit, toggle, select,
searchable multi-select, user/node/egg picker rows, secret field (set / not set / replace), cron input with plain-
language preview, duration input, port-range input, IP input, key-value list editor, reorderable list (drag handle),
translations editor (language tabs per field), Markdown editor with preview, file drop zone, permission matrix
(groups → permissions with group select-all and search), docker image list editor (label → image).

Dialogs: D1–D9 from §4, plus typed-confirm field and the minimisable job tray.

## 8. Value vocabularies

Design a badge/indicator for each value. Values come from Calagopus 1.2.9.

| Thing | Values |
|---|---|
| Server power | offline · starting · running · stopping |
| Server condition (overrides power) | installing · install failed · suspended · transferring · restoring backup · backup restore failed |
| Server H0 tags | Instances · Preset applied · Preset drift · Self-serve · Locked |
| User flags | Admin · Staff role · Suspended · Frozen · 2FA (TOTP / security key / email) · Email unverified · No password · Has quota |
| Node | Online · Unreachable · Maintenance · Deployment off · Update available |
| Database host / agent | Deployment on/off · Maintenance · Update available; types MySQL · Postgres · MongoDB (hosts), Postgres · MariaDB · MongoDB · Redis (agents) |
| Backup status | starting · finished · failed; retention: retained · locked · indefinite · expired · failed; deletion: deleting · failed |
| Backup storage | Local (Wings) · S3 · DdupBak · Btrfs · ZFS · Restic · Proxmox Backup Server · Kopia |
| Backup run target | pending · running · successful · failed · skipped · cancelled |
| Announcement type | info · success · warning · error |
| Power actions | start · stop · restart · kill |
| Auto-start | always · unless stopped · never |
| 2FA requirement / IP hiding | admins · all users · none |
| Email TLS | none · STARTTLS · implicit TLS |
| Alert severity (New) | info · warning · critical |
| Moderation (H0) | pending · approved · rejected · hidden; flags: warning · malicious |

## 9. Phone and narrow screens

- Side nav becomes a drawer from the menu toggle; top bar keeps breadcrumb (last crumb only), search icon, alerts.
- Tables become stacked cards: status + name on the first line, two key columns below, row menu on the right; bulk
  select via long-press.
- Detail tabs scroll horizontally; side panel moves under the content.
- Stepper dialogs become full-screen sheets with the footer pinned to the bottom.
- Section nav on settings pages becomes a select at the top.

## 10. Notes for whoever builds it later

Kept short on purpose; this is not the implementation plan.
- Lives at `/manage/*` in the SPA (Caddy sends `panel./admin` to old.). Every screen above maps to the core
  `/api/admin/*` API or the extension's `/api/admin/h0rizon/*` routes; only global search, the dashboard roll-ups
  and locks would need new extension code.
- Access: show the area to `admin` users and to anyone whose role has admin permissions; hide items per permission.
- The research doc `RESEARCH-horizon-admin-bridge.md` (separate Horizon backend with a signed Bridge) was reviewed:
  its separate backend, database and staff accounts don't fit this project ("no second backend"; Calagopus roles
  already provide staff permissions). Its useful ideas are in this spec: dashboard, global search, bulk actions,
  node maintenance workflow, alerts, locks, the classic admin as break-glass.
