# Desktop app (Tauri v2) and local nodes: readiness plan

This is the working plan for phase 2 (desktop app) and phase 3 (nodes, including a node on the user's own Windows
PC). It is meant to make sure that when those phases start, the web app needs **no rework**. The full option analysis,
milestones and risks stay in [REBUILD_PLAN.md §5](../REBUILD_PLAN.md#5-phase-2-desktop-app-tauri-v2) and
[§6](../REBUILD_PLAN.md#6-phase-3-nodes). This file says what was chosen, which rules phase 1 code has to follow now,
where the code stands today, and what has to be ready before each milestone. Written 2026-11-16. Tags as in CLAUDE.md.

## 1. Chosen direction (all [Proposed] until the owner signs off; REBUILD_PLAN §9)
- **Desktop = UI-only client (model A), D1 remote-origin mode first.** The Tauri window loads the panel URL and signs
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
8. **CSP stays strict.** D1 needs no CSP change. Tauri injects its IPC into its own webview. If an IPC origin ever
   has to be allowed, that is a Caddy change and needs owner approval.

### Platform adapter shape [Proposed]
```ts
// packages/core/src/platform/index.ts
export interface Platform {
  kind: 'web' | 'desktop'
  apiBase(): string                                  // web: location.origin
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
| 1 adapter | none yet. `window.open` in Console.tsx and popout.ts; clipboard in HomePage, ServerOverview, Console; `createObjectURL` in Console (Save log) | M3: add `platform/` and move these call sites (M3 adds downloads, so it is the natural point) |
| 2 API base | `api/client.ts` uses `location.origin` (good). `vscode.ts` and `auth/next.ts` also read it: `next.ts` is a same-origin check (fine); `vscode.ts` should take `apiBase()` | M3 |
| 3 hostnames | hand-off goes through `app/handoff.ts` | keep |
| 4 storage | direct `localStorage` in remember.ts, Console.tsx, i18n, playerHistory.ts, redact.ts, ds theme.ts | M3: one `storage` helper; theme.js before paint stays as it is |
| 5 pop-outs | `/popout/:id` is a route | keep |
| 6 uploads | not built | M3, by design |
| 7 node-agnostic | overview reads allocations from the API | M5/M6 checks |
| 8 CSP | strict, unchanged | keep |

## 4. Readiness by milestone
| When | What becomes ready for desktop and nodes |
|---|---|
| **M3 Files** | platform adapter, storage helper, saveFile for downloads, resumable uploads from `File` objects |
| **M5 Settings** | SFTP section driven by a node capability (hidden when off); network page shows allocation aliases from the API |
| **M6 Admin** | remote nodes UI and onboarding (N-M1, REBUILD_PLAN §6.2): add-node wizard, verify-connection step, node health. This is the same UI a user-owned node reuses later |
| **after phase 1** | D-M1 Tauri shell (D1, Windows), D-M2 adapters (tray, notifications, save dialog, auto-start, updater), D-M3 macOS/Linux |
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
- D1 first, D2 later: agree?
- Local node via WSL2 + Docker Engine: agree? Needs Windows 10 2004+ or 11 with virtualization on.
- Players on a home PC: port-forward guide, or a relay through the panel host (bandwidth cost)?
- WireGuard hub on the panel host, and the separate remote hostname for user nodes: approve when phase 3 starts
  (Caddy, DNS, host routing).
- Code signing for other users: later, cost decision.
