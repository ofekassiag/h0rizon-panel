# Desktop app (Tauri v2) and local nodes: readiness plan

This is the working plan for phase 2 (desktop app) and phase 3 (nodes, including a node on the user's own Windows
PC). It is meant to make sure that when those phases start, the web app needs **no rework**. The full option analysis,
milestones and risks stay in [REBUILD_PLAN.md §5](../REBUILD_PLAN.md#5-phase-2-desktop-app-tauri-v2) and
[§6](../REBUILD_PLAN.md#6-phase-3-nodes). This file says what was chosen, which rules phase 1 code has to follow now,
where the code stands today, and what has to be ready before each milestone. Written 2026-11-16. Tags as in CLAUDE.md.

## 0. Owner goals (2026-11-16, D-028)
- **A Discord-level desktop app.** It is a real app, not a wrapped web page: it opens instantly, lives in the tray,
  sends native notifications, updates itself quietly, and feels polished everywhere.
- **It starts offline.** The app opens with its own bundled UI and the last data it saw, even with no network, then
  goes live when the panel answers. This replaces "D1 first": the desktop app is built in **D2 bundled mode** from
  the start. The owner is in no rush.
- **A 14-year-old can set up a local node.** No terminal, no config files, no router settings by default: one
  "Host on this PC" button and plain-language steps.
- **The desktop app looks exactly like the panel.** It runs the same `web/` code with the same design system,
  screens, themes and motion, one-to-one with the website. Desktop-only parts are built from DS components with the
  same look:
  - the window frame (the DS title strip)
  - the tray menu
  - the "Restart to update" chip
  - the "Host on this PC" wizard (RichDialog stepper)

  Native OS surfaces (notifications, tray menu) use the DS's wording and icons as far as the OS allows. Any difference
  goes in `docs/DESIGN_GAPS.md`.
- **Approved (owner, 2026-11-16):**
  - D2 offline start
  - the WSL2 + Docker Engine local node behind "Host on this PC"
  - the desktop sign-in extension route and the Caddy header-auth rule
  - the WireGuard hub and the separate remote hostname for user nodes
  - code signing before other people install the app

  Each infrastructure or extension step is still announced and backed up when it is carried out (rules 2 and 10).
  **The relay is not decided yet; see §1c.**

## 1. Chosen direction (revised by §0; still [Proposed] where marked)
- ~~D1 first~~ (superseded by §0: D2 bundled from the start; details in §1a). Original note: **Desktop = UI-only client (model A), D1 remote-origin mode first.** The Tauri window loads the panel URL and signs
  in with the normal session cookie. Passkeys work, and no infrastructure changes are needed. A narrow Tauri
  capability exposes a short allowlist of native commands to that origin only. D2 (bundled UI with an API key from the
  keychain) comes later and only if the owner wants offline start.
- **Local node = WSL2 distro with Docker Engine and unmodified Wings 1.2.9 (option A)**, installed and managed by the
  desktop app. Connectivity is a WireGuard dial-out to a hub on the panel host. Browsers reach the node through the
  existing Wings proxy. Players reach it by port-forward or relay (owner decision).
- **User-owned nodes come from the extension** (`h0_user_nodes`, `/api/client/h0rizon/nodes`). The node gets a separate
  remote hostname that blocks `/api/remote/sftp/auth`, and SFTP is off on those nodes (REBUILD_PLAN §6.5 risk).
- **No change to Calagopus core or Wings source**, ever (rule 6). Infrastructure steps (WireGuard hub, Caddy block,
  DNS) each need the owner's approval at the time (rule 2).

## 1a. Discord-level desktop app [Proposed]
**Offline start (D2).**
- `web/` is built into the app, and the window loads it from the app's own origin.
- The last data seen is cached locally: server list, statuses, last console lines, player counts. Each item is
  stamped "as of …".
- The app shows **Offline** or **Reconnecting** until the panel answers, then refreshes everything.
- While offline, actions are greyed out with a reason. Nothing is queued silently.
- Cache: TanStack Query persisted to IndexedDB, keyed per account. Sign out clears it. Secrets are never cached.

**Sign-in without cookies across origins.**
- The first sign-in uses the system browser. It opens `panel.…/desktop/link?challenge=…`. You sign in there as usual
  (password, two-step, passkey).
- The page creates a **scoped account API key**. The extension holds it under the challenge [Proposed ext route].
- The app redeems the key with its verifier (PKCE-style), so the key never travels in a URL. The `h0rizon://` deep
  link brings the app back to the front.
- The key lives in the OS keychain. "Sign out" revokes it on the panel.
- Needs:
  - Caddy's CSRF guard to accept `Authorization` header requests from the app origin. A header request is not a
    cookie request, so this is safe. It still needs Caddy approval.
  - Wings WebSocket origin checks to work with the app origin, through the Wings proxy [Unverified, check in D-M1].

**What makes it feel like Discord.** Each item is a D-M milestone check.
- **Fast start:** the window shows in under 1 s, with a splash that matches the theme. There's no white flash: the
  background comes from the DS token before the webview paints.
- **Own title bar:** frameless window with the DS title strip (back/forward, Ctrl K) and native min/max/close
  (Windows snap layouts kept). It remembers size and position.
- **Tray:**
  - Closing hides to the tray (a setting).
  - The tray menu lists your servers with a status dot, plus Start/Stop and Open.
  - The tray icon shows a dot when something needs you.
- **Native notifications:** server crashed, stopped, started, backup done, player joined (opt-in per server). Clicking
  one opens that page. Do-not-disturb is respected.
- **Badge:** the taskbar overlay shows the count of attention items.
- **Auto-start** with the system, minimized (a setting).
- **Quiet auto-update:**
  - It downloads in the background. A small "Restart to update" chip appears, as in Discord.
  - The signed manifest has one `stable` channel for now.
  - It rolls back if the new version fails to start.
- **Deep links:** `h0rizon://server/<id>` and `h0rizon://server/<id>/console` (from emails, Discord messages, the
  website's "Open in app").
- **Shortcuts:**
  - Ctrl K palette.
  - Ctrl 1…9 for servers.
  - An optional global push-to-command hotkey (off by default).
- **Pop-out windows:** console, files and logs as native windows (from the `/popout/*` routes).
- **Multiple accounts** (Discord-style switcher), stored per account in the keychain.
- **Crash-safe:** a renderer crash reloads the window and keeps the tray alive. Logs go to the app folder with an
  "Export logs for support" button.

**Platforms:** Windows first (per-user NSIS install, no admin), then macOS and Linux. Code signing comes before
anyone but the owner installs it. Otherwise SmartScreen scares users, which matters for the 14-year-old goal.

## 1b. "Host on this PC": a local node a 14-year-old can set up [Proposed]
**One button.** Desktop app → **Host on this PC** → a wizard in plain words, with one progress bar and no terminal.

1. **Check this PC.** Windows 10 2004+ or 11, virtualization on, free disk and RAM. If virtualization is off, the
   app shows a short guide with pictures for the user's PC maker (it reads the BIOS vendor) and a "Check again"
   button. This is the only step that may need help.
2. **Get ready.** The app enables WSL if needed. Windows shows **one** "Allow changes?" prompt, which the app
   explains first. A restart may be needed: the app says so, reopens itself after the restart and carries on.
3. **Install the H0rizon engine.**
   - The app imports its own small Linux image (Docker Engine plus Wings 1.2.9), downloaded and checksum-verified.
   - The user never sees the words WSL, Docker or Wings. It is "the H0rizon engine".
4. **Connect to your account.**
   - The app calls the extension's user-nodes route, gets an enrollment code and configures Wings and the WireGuard
     tunnel itself.
   - The user only sees "Connected to panel.ofekassiag.com ✓".
   - No tokens or keys are ever shown.
5. **Choose how friends join.**
   - **Default: Easy (relay)**. Friends join at an address the app shows, with a Copy button. No router changes.
   - **Advanced: open a port**. The app tries UPnP first, then shows a router guide.
   - The relay bandwidth cost and limits are the owner's decision.
6. **Make your first server.** The same New server dialog as the website, with this PC already picked as the
   location.

**After setup:**
- The engine starts with the PC (a setting), and a **Pause hosting** button frees RAM.
- RAM and disk limits are set with friendly sliders ("Use up to 4 GB for servers"), which write `.wslconfig` and the
  node limits.
- Updates to the engine come with app updates, applied when no server is running or after asking.
- **Fix it** button: re-checks every step and repairs what broke, such as a missing image, the tunnel down or the
  engine stopped. It says what it did.
- **Remove hosting:** stops servers, offers to back up worlds to a folder, removes the image, resets the node token,
  and deletes the user node (servers first, rule 1 spirit: never silently).

**Safety:**
- The node is user-owned and enrolls on the separate remote hostname that blocks `/api/remote/sftp/auth`. SFTP is off.
- Game code runs in containers inside the Linux image, never as the user on Windows.

**Success measure:** in the N-M2 PoC and N-M4 tests, a first-time user goes from installed app to a joinable server
in **≤ 15 minutes with zero typed commands**, on three real PCs, one with virtualization off at the start.

## 1c. How friends join a server on a home PC (decided 2026-11-16: automatic hybrid, D-030)
**The problem.**
- Friends have to reach the game port on the kid's PC.
- Home routers block incoming connections. Some ISPs (mobile hotspots, some fibre and cable plans) use **CGNAT**:
  the home has no public IP of its own, so opening a port is impossible however good the router guide is.
- The console and files are not affected. They already go out from the PC through the WireGuard tunnel.

**The four ways.**
| | A. Relay through the panel host | B. Direct: open a port (UPnP, else a guide) | C. Third-party tunnel (e.g. playit.gg) | D. Same network only |
|---|---|---|---|---|
| How | the friend connects to `panel-host-IP:port`. The panel host forwards TCP/UDP over the existing WireGuard tunnel to the PC | the app asks the router to open the port (UPnP). The friend connects to the home's public IP | the app runs a third-party agent that gives a public address | friends on the same Wi-Fi join `192.168.x.x` |
| Works for a 14-year-old | always, zero steps | only if UPnP is on and there's no CGNAT. Otherwise router menus | yes, but it needs an account with another company | yes, at home only |
| Works behind CGNAT | yes | **no** | yes | n/a |
| Cost to you | panel host bandwidth (below) | none | none, or their paid plan | none |
| Lag | + the round trip to the panel host's region (fine if it is near the players, worse if far) | lowest | depends on their nearest relay | lowest |
| Hides the kid's home IP | **yes** | no: friends see the home IP | yes | n/a |
| Attacks (DDoS) land on | **your panel host**, which can take the panel down for everyone | the kid's home connection | the third party | n/a |
| Infra work | Docker/firewall forwarding on the panel host, a port pool (approved hub; the forwarding rules are part of it) | none | none on our side; a new outside dependency | none |
| Bedrock / UDP | yes (UDP forwarded too) | yes | on some plans [Unverified] | yes |

**Bandwidth, roughly [Unverified, measured in the N-M2 PoC].**
- One Java player uses about 0.1–0.5 Mbit/s while playing and a few Mbit/s while loading new chunks. That is roughly
  **50–250 MB per player-hour**.
- Through the relay, the panel host carries that traffic in and out.
- Example: a busy kid server with 5 players, 3 h a day, 30 days ≈ 450 player-hours ≈ **20–110 GB a month**.
- Ten such users ≈ 0.2–1.1 TB a month.
- Oracle Cloud's free tier includes 10 TB of outbound data a month [Unverified for this tenancy: check the billing
  page]. So the cost is likely zero at small scale. The bigger risk is attacks and load, not money.

**Recommendation: automatic hybrid, with limits.**
1. After setup, the app tries **B** (UPnP). The panel host then checks from outside whether the port answers.
2. If the port answers, the server goes **Direct**. The app shows the home IP and a note: "friends will see your
   home's address".
3. If it doesn't answer (CGNAT, UPnP off), the server falls back to **A** (Relay) automatically. The kid sees one
   address with a Copy button either way.
4. A **"Hide my home address"** switch forces Relay even when Direct works. It defaults **on** for accounts marked
   under 16 (the panel has no age field, so this is a per-user admin setting) [Proposed].
5. Relay limits, admin-set per user (defaults to confirm):
   - 1 relayed server online at a time
   - 10 player slots
   - 100 GB a month, with a warning at 80 % and "relay paused, Direct still works" at 100 %
   - ports from a dedicated pool (e.g. 40000–40999)
   - rate-limited new connections per IP
6. Abuse handling:
   - The admin page shows relay traffic per user, with a kill switch.
   - Relayed ports are separate from your own servers' ports, so pausing the relay never touches Halevi.

**Decision (owner, 2026-11-16): the automatic hybrid.**
- The limits in step 5 are only the starting defaults. **Admins change them in the admin area**, under Settings → Home
  hosting → Relay:
  - Global defaults: relayed servers online, player slots, monthly GB, warning %, port pool range, new-connection rate.
  - Relay on/off for the whole panel.
  - **Per-user overrides** on the user's admin page (same fields plus the "Hide my home address" default and a kill
    switch).
- Changes apply live: a lowered cap pauses the relay at the next check, never mid-session without a warning to the
  server console.
- Backend [Proposed]:
  - Extension tables `h0_relay_settings` (global) and `h0_relay_user_limits` (overrides), plus traffic counters per
    user and month.
  - Admin routes under `/api/admin/h0rizon/relay*`, needing a new admin permission `h0rizon.relay`.
  - The hub enforces the limits from these tables.
- UI: built in M6 (admin) from DS components (Settings sections, SwitchRow, Field, Table for per-user traffic). The
  hosting side ships with N-M3/N-M4.

## 2. Rules for phase 1 code, starting now
These keep the web app desktop-ready at no extra cost. Code review checks them from M3 on.

1. **Native-ish calls go through one platform adapter.** Phase 1 code never calls these directly:
   - downloads and saving (`URL.createObjectURL` plus `<a download>`)
   - opening windows or external links (`window.open`)
   - the clipboard
   - notifications
   - auto-start, tray and updates

   It calls `packages/core/src/platform` instead (shape below). On the web it uses browser APIs; in Tauri it uses
   plugins. [Proposed]
2. **One API base.** Every Calagopus or extension request is built by `packages/core/src/api/client.ts` from
   `platform.apiBase()`. On the web that is `location.origin`. No other file builds absolute panel URLs.
3. **No hard-coded hostnames** for the panel, old. or node. in app code. Hostnames come from config or the
   `/api` responses. Hand-off links are built by `app/handoff.ts` only.
4. **Browser storage goes through one helper** that uses `h0:` keys and survives a throwing `localStorage`. Under D1
   the Tauri webview keeps the origin's storage, so nothing else changes.
5. **Pop-out windows are routes** (`/popout/:id`, more later), never `document.write` windows. Tauri can then open the
   same route as a native window.
6. **No feature may depend on a browser-only capability without a fallback**, for example `showSaveFilePicker` or a
   File System Access handle. Uploads use plain `File` objects and are resumable (M3), so a Tauri file dialog can feed
   the same code.
7. **Node UI is node-agnostic.** Server pages never assume a node is public or has SFTP. They read the node's
   `public_url`/proxy and an `sftp` capability, and hide SFTP details when it is off. Allocation addresses come from
   the API, never from the panel's hostname.
8. **CSP stays strict.** The bundled app has its own CSP in `tauri.conf.json`, and the panel CSP is unchanged.
9. **Every read can render from cache.** Queries carry their `dataUpdatedAt`, and screens can show "as of …" and an
   offline state. Actions are disabled with a reason while offline. This is needed for the offline start.
10. **Auth is pluggable.** `api/client.ts` takes credentials from `platform` (a cookie on the web, a Bearer key on
   desktop). No code reads `document.cookie` or assumes a cookie session.

### Platform adapter shape [Proposed]
```ts
// packages/core/src/platform/index.ts
export interface Platform {
  kind: 'web' | 'desktop'
  apiBase(): string                                  // web: location.origin; desktop: the saved panel URL
  auth(): { header?: string }                        // web: {} (cookie); desktop: Bearer key from the keychain
  saveFile(name: string, data: Blob): Promise<void>  // web: <a download>; desktop: dialog.save + fs write
  openWindow(path: string, name: string, features?: string): void // web: window.open; desktop: new WebviewWindow
  openExternal(url: string): void                    // web: window.open(noopener); desktop: shell.open (allowlisted)
  copy(text: string): Promise<void>                  // web: navigator.clipboard; desktop: clipboard plugin
  notify?(title: string, body: string): void         // desktop only at first (D-M2)
  tray?: { setStatus(s: string): void }              // desktop only (D-M2)
}
export function platform(): Platform                 // picks desktop when window.__TAURI_INTERNALS__ exists
```

## 3. Where the code stands today (audit 2026-11-16)
| Rule | Today | Fix in |
|---|---|---|
| 1 adapter | **done 2026-11-16**: `packages/core/src/platform.ts` (web half; `kind` detects Tauri). Console save/share, pop-out, and every copy button use it | desktop half in D-M1 |
| 2 API base | `api/client.ts` uses `location.origin` (good). `vscode.ts` and `auth/next.ts` also read it: `next.ts` is a same-origin check (fine); `vscode.ts` now takes `apiBase()` (**done 2026-11-16**) | keep |
| 3 hostnames | hand-off goes through `app/handoff.ts` | keep |
| 4 storage | **done 2026-11-16**: `packages/core/src/storage.ts`; remember.ts, Console.tsx, i18n, playerHistory.ts, redact.ts use it. ds `theme.ts` and the before-paint `theme.js` keep their own guarded calls (ds does not depend on core) | keep |
| 5 pop-outs | `/popout/:id` is a route | keep |
| 6 uploads | **done 2026-11-16**: `@h0/core/upload` takes plain `File`/`Blob` and a transport, so a Tauri file dialog can feed it | keep |
| 7 node-agnostic | overview reads allocations from the API | M5/M6 checks |
| 8 CSP | strict, unchanged | keep |
| 9 cache | TanStack Query in memory only; no offline state | M3: persisted-cache hook and an offline banner, behind a flag |
| 10 auth | `client.ts` adds `platform().auth()` headers (**done 2026-11-16**; web sends none). Only `remember.ts` touches `document.cookie`, for its own `h0_live` marker, never the session [Verified: grep 2026-11-16] | keep |

## 4. Readiness by milestone
| When | What becomes ready for desktop and nodes |
|---|---|
| **M3 Files** | platform adapter, storage helper, saveFile for downloads, resumable uploads from `File` objects |
| **M5 Settings** | SFTP section driven by a node capability (hidden when off); network page shows allocation aliases from the API |
| **M6 Admin** | Home hosting → Relay settings and per-user limits (§1c); remote nodes UI and onboarding (N-M1, REBUILD_PLAN §6.2): add-node wizard, verify-connection step, node health. This is the same UI a user-owned node reuses later |
| **after phase 1** | D-M1 Tauri shell (D2 bundled, offline start, desktop sign-in, Windows), D-M2 adapters (tray, notifications, save dialog, auto-start, updater), D-M3 macOS/Linux |
| **phase 3** | N-M2 PoC on a spare Windows 11 PC (REBUILD_PLAN §6.6), N-M3 extension user-owned nodes plus the separate remote hostname, N-M4 desktop node manager (WSL distro install, Wings start/stop/logs/update), N-M5 relay or port-forward guide |

## 5. Repository layout when it starts [Proposed]
```
desktop/            Tauri v2 project (src-tauri/: Rust, capabilities/, tauri.conf.json)
  src-tauri/capabilities/panel.json   allowlist for the remote origin only
  node/             WSL distro build (rootfs recipe, Docker Engine, Wings 1.2.9 pin), scripts the app runs
packages/core/src/platform/  web and desktop implementations
```
Desktop builds never ship credentials. The updater signing key and any code-signing certificate stay off the repo.

## 6. Owner decisions still open (also in REBUILD_PLAN §9)
- ~~D1 first, D2 later~~: decided 2026-11-16, D2 with offline start (D-028).
- Approved 2026-11-16: WSL2 + Docker Engine node, desktop sign-in route and Caddy rule, WireGuard hub and separate
  remote hostname, code signing (§0). Each step is still announced and backed up when it is carried out.
- Decided 2026-11-16: how friends join = automatic hybrid, limits editable by admins (§1c, D-030). Nothing open in this file.
