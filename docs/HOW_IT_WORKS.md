# How H0rizon works

One document that explains the whole system end to end: what runs where, how a click in the browser turns into a
Minecraft server doing something, what the H0rizon extension adds, how instances work, and how things are deployed,
backed up and tested. Written 2026-11-12, updated 2026-11-16 (v1 retired; the new app is live since M1, M2 built, see REBUILD_PLAN.md).

It explains *how*. For *what is built, page by page* see [FEATURES.md](FEATURES.md); for *facts and decisions*
see [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md); for *what's waiting on the owner* see [STATUS.md](STATUS.md); for the
rules every change must follow see [CLAUDE.md](../CLAUDE.md).

Contents: [1 Big picture](#1-the-big-picture) · [2 Caddy](#2-caddy-the-front-door) ·
[3 Calagopus and Wings](#3-calagopus-and-wings-the-engine) · [4 The web app](#4-the-web-app) ·
[5 Signing in](#5-signing-in-and-account-gates) · [6 The extension](#6-the-h0rizon-extension) ·
[7 Instances](#7-instances) · [8 Add-ons](#8-add-ons-modrinth) · [9 Deploying](#9-deploying-and-rolling-back) ·
[10 Backups](#10-backups) · [11 Testing](#11-testing) · [12 Where to change what](#12-where-to-change-what)

---

## 1. The big picture

H0rizon is **a fork of the Calagopus panel** (1.2.9, in `upstream/`): our app in place of the stock UI, our
extension compiled in, plus an egg. Wings stays stock. Calagopus stays the only backend: it owns users, servers,
permissions, allocations and server state. H0rizon never keeps a second copy of any of that
([ADR 0009](decisions/0009-fork.md), [FORK_PATCHES](FORK_PATCHES.md)). **Until the cutover (plan Phase C3)** live
still runs as drawn below: the stock image, the app as static files from Caddy, and the stock UI on old.

```mermaid
flowchart LR
  B[Browser] -->|https| C[Caddy]
  C -->|panel. other paths| S[new H0rizon app<br/>static files]
  C -->|panel. /api/*| P[Calagopus panel :8000<br/>1.2.9-heavy + extension<br/>com.ofekassiag.h0rizon]
  C -->|old. *| P
  C -->|node. *| W[Wings :8080]
  P --> DB[(Postgres 18)]
  P --> V[(Valkey cache)]
  P <-->|node API + remote API| W
  W --> D[Docker: one container<br/>per game server]
  B -.->|console WebSocket,<br/>uploads/downloads| C
  P -.->|query tunnel<br/>status ping| W
  B -.->|Add-ons search| M[api.modrinth.com]
  B -.->|captcha| T[challenges.cloudflare.com]
```

| Piece | What it is | Where it lives |
|---|---|---|
| **Web app** | the new H0rizon app (live since M1, 2026-11-15; v1 retired) | source `web/` (from M0), built into the panel image since 2026-11-21 (`/srv/h0rizon-panel/current` kept for rollback only) |
| **Calagopus panel** | Rust backend + stock UI, version 1.2.9 | our fork in `upstream/`; Docker, `/opt/calagopus-panel/compose.yml` + `compose.override.yml`, image `h0rizon/panel:<commit>` since 2026-11-21 |
| **H0rizon extension** | Rust code compiled into the Calagopus binary | source `extension/com_ofekassiag_h0rizon/`, installed zip in `/opt/calagopus-panel/build/extensions/` |
| **Wings** | Calagopus's node daemon: runs game containers, files, console | systemd `wings.service`, config `/etc/calagopus-wings/config.yml` |
| **H0rizon egg** | install + start recipe for multi-instance Minecraft servers | `deploy/eggs/h0rizon-minecraft/` (not imported yet) |
| **Caddy** | HTTPS and routing for all three hostnames | `/etc/caddy/Caddyfile` (copy: `deploy/caddy/Caddyfile.current`) |
| **Nightly backup** | panel DB dump + config tarball | `h0-backup.timer`, source `deploy/backup/` |

Everything runs on one Oracle aarch64 host (4 vCPU, 23 GiB). Game servers are Docker containers started by Wings.

---

## 2. Caddy: the front door

Three hostnames point at this machine [Verified: `deploy/caddy/Caddyfile.current`, synced with the live file]:

- **panel.ofekassiag.com**: the H0rizon panel. Since the fork cutover (2026-11-21, ADR 0009) Caddy sends **every**
  path to 127.0.0.1:8000, where our image serves the API, Wings's API (`/api/remote`), `/openapi.json`, the storage
  folders, the wings proxy and the app (embedded; unknown paths get `index.html`, classic links included).
  - The backend sets the page's CSP itself, captcha-aware (`upstream/backend/src/lib.rs:1143-1170`). Caddy marks
    hashed `/_h0/*` files immutable for a year; the backend sends `no-cache` for the rest.
  - **CSRF guard**: a POST/PUT/PATCH/DELETE to `/api/*` whose `Origin` header is another site gets a 403 before it
    reaches the backend. Wings's callbacks send no Origin and pass.
  - HSTS, `nosniff`, `Referrer-Policy: same-origin`, COOP and a Permissions-Policy are set for the whole site.
- **old.ofekassiag.com**: retired. A 301 to the same path on panel. (old email links land on the app's classic-route
  pages). Nothing is proxied there: Wings' `remote` is panel. since 2026-11-21, and `app.url` is panel. The block
  goes once the old. DNS record is deleted.
- **node.ofekassiag.com**: Wings's API on 127.0.0.1:8080. Browsers talk to it directly for the console
  WebSocket and for file uploads/downloads (signed URLs).

**The CSP decides which outside services the browser may use.** It allows `api.modrinth.com` (Add-ons search),
`api.mclo.gs` (console log sharing, 2026-11-12) and `challenges.cloudflare.com` (Turnstile captcha), and connections to `wss://panel.`, `https://node.` and
`wss://node.`. Anything new (a script, a frame, an API) needs a Caddy change, which needs the owner's approval
(CLAUDE.md rule 2). Images are allowed as `data:` and `https:` but not `blob:` (player skin heads come from
mc-heads.net, D-018); fonts only from the panel itself.

---

## 3. Calagopus and Wings: the engine

**Calagopus panel** (Rust, axum) is the source of truth. It serves:
- the **client API** (`/api/client/*`) used by both UIs: servers, power, files, backups, schedules, users and so on.
  Every endpoint and schema is described live at `/openapi.json` (486 paths on 1.2.9); H0rizon's TypeScript types are
  generated from it.
- the **admin API** (`/api/admin/*`) used by the classic admin pages.
- the **remote API** (`/api/remote/*`) that Wings calls back into (install finished, backup done, SFTP auth).
- the stock web UI (served on old.).

It stores everything in **Postgres** and uses **Valkey** as a cache and rate-limit store.

**Permissions.** Calagopus checks every request. A server's effective permissions are the subuser permissions plus
the account role's `server_permissions`; `*` means all; owners and root admins can do everything. Permission groups
are plural (`files.*`, `backups.*`, `control.*`, `startup.*`, `settings.*`…). The web app mirrors these with a `can()` helper only to hide buttons; the real check is always server-side.

**The 409 gate.** While a server is installing, transferring, restoring a backup, suspended, or after a failed
install or restore, Calagopus answers **409** to almost every server route [Verified: backend client server
`mod.rs` @550027d]. The web app shows one lock banner for this, with live progress from
the WebSocket, instead of per-page errors.

**Wings** is the node daemon. For each game server it keeps a Docker container and a volume at
`/var/lib/calagopus-wings/volumes/<uuid>` (mounted as `/home/container`). It runs the egg's install script in a
separate installer container, starts and stops the game, streams the console and stats over a WebSocket, and does
all file operations. Its filesystem layer only allows paths and symlinks that stay inside the server's folder.

**Eggs** are install/start recipes (Pterodactyl-compatible format). A server is created from an egg; the egg gives
the Docker images to choose from, the startup command, and the install script.

**The `:heavy` image.** Calagopus extensions are Rust code compiled *into* the panel binary. The normal image ships
a ready-made binary; the `-heavy` image contains the Rust toolchain and the Calagopus source, and on start it
compiles the panel together with any extension zips found in `build/extensions/`. The result is cached in
`build/binaries/`, so a restart without changes is quick. While a new build compiles, the supervisor keeps serving
with the previous binary. Switched on 2026-11-11 with the owner's approval
([runbook](runbooks/heavy-image-and-extension.md)).

---

## 4. The web app

**v1 is retired (2026-11-15).** Its code is in `/home/ubuntu/h0rizon-v1/` for reference only. The new app is built
from zero following [REBUILD_PLAN.md](../REBUILD_PLAN.md) §3: TypeScript, React, Vite, Tailwind 4 with the design
system tokens, TanStack Query (server data), Zustand (UI state), TanStack Router, Biome, Vitest + MSW.

What stays true for any H0rizon web app [Verified: v1 ran this way 2026-11-09 → 2026-11-15]:
- **Same origin as `/api`**, so the Calagopus session cookie (`calagopus_session`, HttpOnly, SameSite=Lax) is sent
  automatically. No tokens in JavaScript, no privileged keys in the bundle (rule 4).
- **Typed client** generated from the live `/openapi.json` (openapi-typescript + openapi-fetch). The 1.2.9 spec has
  dangling `$ref`s that the generator replaces with `unknown` (D-009).
- **Live console and stats**: ask Calagopus for a WebSocket token (`GET …/websocket` → token + Wings URL), connect to
  Wings at `wss://node.ofekassiag.com`, refresh the token before it expires. Console lines, stats, power state,
  install/backup/file-operation progress and schedule events arrive there.
- **Files**: Calagopus file routes forward to Wings; uploads and downloads use short-lived signed Wings URLs (each
  usable 5 times), so big files go browser ↔ Wings directly. Large uploads are resumable.
- **Extension routes** aren't in the stock spec part the stock UI uses; the app feature-detects them (the Mojang probe
  for `_`: 400 = installed, 404 = not) and every extension feature has a fallback.

## 5. Signing in and account gates

- **Sign in** is Calagopus's own: password (+ TOTP or email code when 2FA is on), passkeys, or OAuth (OAuth links go
  to old.). Passkeys work on panel. only: the WebAuthn RP ID is `panel.ofekassiag.com` (owner decision 2026-11-11).
- **Captcha.** When Calagopus has a captcha configured, `GET /api/settings` reports the provider and public site
  key. Cloudflare **Turnstile** is on (since 2026-11-11). The web app loads Cloudflare's script,
  renders the widget on Sign in, Create an account and Reset password, and sends its token as `captcha` with the
  request. Calagopus checks the token with Cloudflare using the secret key stored in its settings. Other captcha
  providers, or a Turnstile script that fails to load, send the person to old. instead.
- **Account gates.** If an account must verify its email or must set up 2FA (role requirement), Calagopus answers
  403 to nearly every client route until that's done. The web app shows a dedicated screen instead
  (v1: `AccountGates`): "Verify your email" (resend link, "I've verified it") or "Set up two-factor".
  Email verification is not switched on yet: it needs outgoing mail (SMTP) first
  ([runbook](runbooks/signup-protection.md)).

---

## 6. The H0rizon extension

### What it is
`com.ofekassiag.h0rizon` is a **Calagopus backend extension**: a Rust crate that implements Calagopus's `Extension`
trait and is compiled into the panel binary. It runs inside the Calagopus process with full trust, uses Calagopus's
own database pool, cache, HTTP client and Wings client, and its routes go through Calagopus's normal login,
server-access and 409 checks. It does **not** change any Calagopus code or tables
([ADR 0003](decisions/0003-rust-extension-heavy-image.md)).

**Installed: v0.1, since 2026-11-11 20:15 UTC** on `calagopus/panel:1.2.9-heavy` with the owner's approval. The
installed zip is byte-identical to `extension/dist/` and was built from the current source [Verified 2026-11-12:
sha256 of both zips and a file-by-file compare of the zip's `.rs` files with `src/`]. It has no database tables, no
migrations and no UI of its own (the `frontend/` part exists only because Calagopus requires one).

> **Later versions:** **v0.9 is installed** (2026-11-13; it includes v0.2 self-serve, v0.3 player history, v0.4 setup
> gate, v0.5 marketplace providers, v0.6 catalog, v0.7 install engine and v0.8/v0.9 presets and community; its routes are
> in the live `/openapi.json` [Verified 2026-11-15]). v0.5 added server-side search for Modrinth, Hangar and CurseForge
> (`src/market.rs`); the web app still installs through core `files/pull` + `files/fingerprint`. See
> [extension/README.md](../extension/README.md) and [runbooks/extension-v0.5-marketplace.md](runbooks/extension-v0.5-marketplace.md).

### What v0.1 does (installed)
Two read-only routes, both for Minecraft. Core Calagopus can't do either.

| Route | What for | Who may call it |
|---|---|---|
| `GET /api/client/servers/{server}/h0rizon/minecraft/status` | Ask the running game for its status (MOTD, version, players online/max, a sample of player names, latency) | signed-in user with access to the server and `control.read-console` |
| `GET /api/client/h0rizon/minecraft/profiles/{name}` | Turn a Minecraft name into its account UUID | any signed-in user |
| `GET /api/client/servers/{server}/h0rizon/minecraft/icon` (v1.5, not deployed yet) | The server's cached Minecraft icon (PNG) for the dialog tile, or 404; never pings (the status route and the player-history task fill the cache) | signed-in user with access to the server |

**1. Minecraft status (Server List Ping).** This is what the Minecraft client does to show a server in its
multiplayer list.

```mermaid
sequenceDiagram
  participant B as Browser (console page)
  participant P as Calagopus + extension
  participant V as Valkey cache
  participant W as Wings
  participant G as Game container
  B->>P: GET …/h0rizon/minecraft/status (session cookie)
  P->>P: login, server access, 409 gate, control.read-console
  P->>V: cached result for this server (10 s)?
  alt not cached
    P->>W: open TCP tunnel to the server's own primary port
    W->>G: connect inside the node
    P->>G: handshake + status request (one frame)
    G-->>P: status JSON (MOTD, version, players)
    P->>V: store for 10 s
  end
  P-->>B: { reachable, motd, version, players_online, players_max, sample, latency_ms }
```

- The port is always the server's **own primary allocation**, taken from Calagopus, never from the request, so it
  can't be used to reach other machines (no SSRF).
- The connection goes through **Wings's query tunnel** (`open_tunnel_tcp`), so the panel never needs a network
  path to the game port itself.
- 4-second timeout; a stopped or starting server returns `reachable: false` instead of an error.
- The game server is controlled by its owner, so everything it says is treated as hostile: the reply is capped at
  256 KiB, the MOTD at 1024 characters, the version at 128, names at 32, at most 100 sample entries, and player ids
  are kept only if they are well-formed UUIDs (the panel may later write them into `whitelist.json`).
- MOTDs are flattened to plain text (`slp.rs`, including `translate`-style text components).
- Used by the console's **Runtime** card (players, version, MOTD, latency) and the **Players → Online** list.

**2. Mojang profile lookup.** Minecraft's `whitelist.json` and `ops.json` need each player's UUID. While the server
runs, the game looks it up itself (the web app just sends `whitelist add <name>`). While it's **stopped**, the web app asks
the extension, then writes the JSON file directly.

- Validates the name (3–16 letters, digits, underscore) before doing anything.
- Calls `https://api.mojang.com/users/profiles/minecraft/<name>` with a 5-second timeout; returns the dashed UUID.
- Cached for 1 hour; a "no such account" answer only for 5 minutes (so a just-created name isn't stuck).
- Limits: 30 lookups per minute per user, and at most 500 real Mojang calls per 10 minutes for the whole panel
  (Mojang allows about 600 per IP). Cache hits don't count.
- Used by **Players → Add to whitelist / Add operator** while the server is stopped. Without the extension, only
  players already in `usercache.json` (anyone who joined before) can be added while stopped.

### Source layout (`extension/com_ofekassiag_h0rizon/`)
| File | Purpose |
|---|---|
| `Metadata.toml` | package name, display name, `panel_version = ">=1.2.9"` |
| `Cargo.toml` | crate `com_ofekassiag_h0rizon`, uses Calagopus's workspace dependencies |
| `src/lib.rs` | the `Extension` impl: logs "initialized" and mounts the two routers under `/h0rizon` |
| `src/routes/server.rs` | the status route (permission check, allocation, tunnel, caps, cache) + UUID tests |
| `src/routes/client.rs` | the profile route (validation, rate limits, Mojang call, hit/miss caching) + tests |
| `src/slp.rs` | the Minecraft Server List Ping protocol (VarInts, handshake, status, text flattening) + tests with a fake server |
| `src/selfserve.rs` | v0.2: settings and quota storage, counting rules, key/name checks, the per-user lock + tests |
| `src/routes/servers.rs` | v0.2: `quota` and `create` client routes |
| `src/routes/admin.rs` | v0.2: settings and quota admin routes |
| `frontend/` | a no-op frontend part (required by Calagopus; adds nothing to the stock UI) |
| `migrations/` | v0.2: `20261112080000_h0_selfserve/{up,down}.sql` |

### How it gets built and loaded
1. Edit the source. Check it in the dev checkout `/home/ubuntu/h0rizon-dev/calagopus-panel` (Calagopus at
   `release-1.2.9`), with `SQLX_OFFLINE=true cargo check` and `cargo test` for the crate (see
   `extension/README.md`; the symlink there is for compiling only).
2. `python3 extension/package.py` zips the folder into `extension/dist/com_ofekassiag_h0rizon.c7s.zip` (no compile).
3. Copy that zip to `/opt/calagopus-panel/build/extensions/` and run `docker compose restart web`.
4. The heavy image compiles Calagopus with the extension (with `CARGO_BUILD_JOBS=2`, so the game server keeps CPU),
   caches the binary and starts it. The log line `com.ofekassiag.h0rizon initialized` and the routes appearing in
   `/openapi.json` (401 without a session) confirm it. Build logs: old. → Admin → Extensions.

Steps 3–4 restart the panel API, so **every rebuild needs the owner's approval** (CLAUDE.md rule 2). Game servers
keep running during it.

**Rollback:** delete the zip from `build/extensions/` and restart `web`. The web app notices (404 on the probe) and
falls back. No data is involved.

### v0.2: self-serve server creation (installed, part of v0.9)
Version 0.2 was installed on 2026-11-12 and is part of every later version. It stays **off** until an admin switches it on
([runbook](runbooks/extension-v0.2-selfserve.md), [ADR 0005](decisions/0005-self-serve-creation.md)). It adds:

- **Two tables** (migration `20261112080000_h0_selfserve`, applied automatically when the panel starts):
  `h0_selfserve_config` (one row: on/off, node, egg, memory, disk, CPU, port range, backups, schedules; **off** by
  default) and `h0_quotas` (per user; no row means 0 servers, D-007).
- **`POST /api/client/h0rizon/servers`** with an `Idempotency-Key` header. In order: validate the key and name →
  take a per-user lock → if this key already made a server, return it → rate limit (5 per 10 min) → settings on? →
  quota left? → egg's first startup command and image → a random free port in the range on the node → core
  `Server::create` (the same function as the admin "create server", which also tells Wings to create and install
  it) → user activity log `h0rizon:server.create`. The server's `external_id` is `h0rizon:<user>:<key>`: that's
  how retries find it and how the quota counts only self-serve servers. Core doesn't make `external_id` unique,
  hence the lock.
- **`GET /api/client/h0rizon/servers/quota`** for the dashboard button.
- **Admin routes** `GET|PUT /api/admin/h0rizon/selfserve` and `GET /api/admin/h0rizon/quotas`,
  `PUT /api/admin/h0rizon/quotas/{user}` (core admin permissions `servers.read`/`servers.create` and
  `users.read`/`users.update`; admin activity log).

The web app feature-detects it (v1 had a dashboard **New server** button and an admin page for it). Without v0.2 the button behaves as before
(admins: link to the classic admin; others: disabled with the reason).

### What it doesn't do (yet)
A cached software/version catalog. The first-run setup gate needed no suspension: core's install lock does the gating,
and v0.4 only adds the setup-state and retry routes ([ADR 0006](decisions/0006-setup-gate.md)). Instances, originally planned in the extension, ended up needing no
extension at all (next section).

---

## 7. Instances

An **instance** is one Minecraft installation inside a server's folder: `instances/<slug>/`. A server can hold
several (say, a Paper survival world and a Fabric test world); **one runs at a time**, sharing the server's memory,
disk and port. Design: [ADR 0004](decisions/0004-multi-instance-symlink.md) (layout) and
[ADR 0007](decisions/0007-instances-on-core-files.md) (how it's driven).

**It only applies to servers using the H0rizon egg** "H0rizon Minecraft (multi-instance)". The web app recognises them
by their startup command `sh .h0/boot.sh`. No server uses it yet: the owner imports the egg in the classic admin
([deploy/eggs/README.md](../deploy/eggs/README.md)).

**Every Minecraft server is meant to use it** (owner, 2026-11-18, D-033): new servers preselect it, and existing ones
move with Admin › Servers › **Move to H0rizon** (`web/src/features/admin/move.ts`, pure parts in
`packages/core/src/moveToH0rizon.ts`): stop → full backup, waited for → undo record `instances/main/.h0/moved.json`
(old egg, startup, image and every rename) → core `files/rename` of every root entry except `.h0/` into
`instances/main/` (the jar becomes `server.jar`; refused without a jar, with an existing `instances/`, or when two
jars clash) → `instance.json` (`origin: "moved"`), `.h0/start.sh`, `.h0/active` → admin PATCH `egg_uuid`, `startup`
and `image` together (PATCH changes only the fields sent) → one reinstall with `truncate_directory: false`, which
only writes `.h0/boot.sh` since nothing is queued. If a rename is skipped (Wings skips what fails and only counts),
nothing is switched. **Move back** sets the old egg, startup and image and reverses each recorded rename; `.h0/` and
any other instances stay. Halevi is never moved by the panel (`NEVER_MOVE`). [Unverified on Wings: plan 1.1.]

### The files
```
/home/container/
├─ .h0/
│  ├─ boot.sh          launcher (rewritten by every install)
│  ├─ active           slug of the instance to run         ← written by the panel
│  └─ install          slug to install on the next reinstall ← written by the panel, removed by the installer
├─ active -> instances/<slug>    convenience link, refreshed at each start
└─ instances/
   └─ <slug>/
      ├─ .h0/instance.json   {name, software, version, created, origin?} + {build, java, installed} from the installer
      │                      + activated (set by the panel on each switch)
      ├─ .h0/start.sh        written by the installer: checks Java, then runs the server jar
      ├─ server.jar, server.properties, world/, plugins/ or mods/, …
      └─ <world>/.h0/world.json  {source, imported}: written by Worlds › Upload world into each world it unpacked
```

Why files and not egg variables: Calagopus saves startup changes at once but pushes them to Wings in a batch every
5 seconds, and a power start doesn't fetch fresh settings (only a reinstall does). Switching the active instance
through a variable and then starting could therefore boot the previous one. Files written through the files API are
on disk immediately [Verified: panel shared/src/models/server/mod.rs `batch_sync`; wings reinstall.rs
`sync_configuration`, files/write.rs]. This also meant no extension work and no panel restart.

### The flows (all core Calagopus APIs; v1 code: `h0rizon-v1/frontend/src/features/instances/api.ts`)
- **Install software (since 2026-11-17, D-028)**: New instance, Settings › Software, Reinstall software and the
  admin Create server wizard all install from **MCJars**: the browser reads the build (`GET mcjars.app/api/v1/build/{id}`)
  and runs its steps in `instances/<slug>/` with core routes (`files/pull` in the foreground for downloads,
  `files/decompress` for archives such as Forge's prebuilt `server.jar.zip`, `files/delete` for removals), then
  writes `.h0/start.sh` (the same launcher the installer writes) and completes `instance.json` (`build`, `java`,
  `installed`). Any MCJars software works (Paper, Purpur, Folia, Spigot, Fabric, Forge, NeoForge, Quilt, Velocity…),
  not only the four the egg's installer knows. The server is stopped only when the installed instance is the one
  that runs (or worlds are being copied from it). A preset (marketplace) is applied afterwards as a normal engine
  job (`presets/plan` mode `replace` on the new target, then `jobs`).
- **Create (egg installer, before 2026-11-17; still how the first `.h0/boot.sh` is written)**: if the server runs, stop it gracefully and wait (Wings's reinstall would otherwise kill it after
  30 s, which can cut a world save short); write `instances/<slug>/.h0/instance.json`, write `.h0/install` (and `.h0/active` for the first
  instance), then **reinstall** with `truncate_directory: false`. Wings runs the egg's installer
  (`deploy/eggs/h0rizon-minecraft/install.sh`, Alpine): it reads the queued slug, looks up the Java version for that
  Minecraft version in Mojang's metadata, downloads Paper (sha256), Purpur (md5), Vanilla (sha1) or Fabric, writes
  `start.sh`, completes `instance.json` and removes `.h0/install`. Progress shows in the lock banner.
- **Switch**: stop the server and wait for "offline" → write `.h0/active` → if the instance needs another Java,
  change the server's Docker image to `ghcr.io/ptero-eggs/yolks:java_<n>` → wait 7 s (that 5-second batch) → start.
  The launcher validates the slug, refreshes the `active` link and runs the instance's `start.sh`, which refuses a
  too-old Java with a clear message.
- **Reinstall software**: the newest MCJars build of the same version, installed in place; worlds and configs stay.
- **Delete**: move `instances/<slug>` to the trash; never the active one or one being installed. An install that
  never finished is dropped too.

- **Duplicate**: core `files/copy` of `instances/<slug>` to a new folder (Wings copies whole directories, in the
  background; the web app waits for the socket's `operation completed`), then the copy's `instance.json` gets its new
  name. No reinstall: `start.sh` runs from whatever folder it's in. Not offered for the active instance while the
  server runs.
- **Back up one instance**: a normal core backup whose `ignored_files` lists the other `/instances/<slug>/`
  folders and the `.h0/active` / `.h0/install` markers (so a restore never changes which instance runs) (Wings treats `/instances/x/` as the whole folder [Verified: wings ignore_list.rs]). It counts against the
  server's backup limit and shows under Backups. Restoring it on an instance server never truncates: the Backups
  page hides "clean restore" there, since that would delete the instances the backup leaves out.

**Never reinstall a multi-instance server with "delete all files"** (truncate): that wipes every instance
(CLAUDE.md rule 7). H0rizon never does: Settings → Reinstall on an instance server reinstalls the active instance
(queue + no truncate), and Backups → Restore hides "clean restore" there. The classic UI could still do it.

### Game root
Pages that touch game files (Properties, server icon, Worlds, Players lists, the EULA prompt, Add-ons) must first
ask where the game lives (v1: `useGameRoot`): `/` on normal servers, or
`/instances/<active>` on instance servers (read from `.h0/active`, not the `active` link, which only updates at
start). Any new code that touches game files must resolve paths against the game root.

---

## 8. Marketplace installs

How a plugin or mod gets onto a server (v1 behaviour, to keep in the new app): the extension searches the providers
server-side (Modrinth, Hangar, CurseForge with a key); the browser checks the file's host, name and hash; **Wings
downloads it** (`files/pull`) into the game root's `plugins/` or `mods/`; the size and the strongest provider hash are
compared with Wings's `files/fingerprint`, and a mismatch is deleted. Existing files are never overwritten. With
extension v0.7 the install engine runs it as a durable job with rollback.

---

## 9. Deploying and rolling back

| What | How | Rollback |
|---|---|---|
| **Panel image: app, backend and extension together (since the cutover 2026-11-21)** | `deploy/deploy-panel.sh`: clean tree, the web checks above, image build (`deploy/image/build.sh`), throwaway check (`deploy/image/check.sh`: own Postgres and Valkey, API paths compared with live, no source maps), `h0-backup.sh`, then writes only `/opt/calagopus-panel/compose.override.yml` (`services.web.image`; compose.yml with its secrets is never edited), `docker compose up -d web`, smoke test (app, API path count, extension route, Caddy), auto-rollback. `DRY_RUN=1` stops before the backup. Owner approval. | `deploy/rollback-panel.sh` (previous image), `… stock` (stock heavy image), `… <image>` |
| **Extension** | compiled into the panel image (`upstream/backend-extensions/com_ofekassiag_h0rizon/`, copied from `extension/`); deploy a new image. Owner approval. | `deploy/rollback-panel.sh` |
| **Egg** | edit `install.sh`, run `build.py`, owner re-imports in the classic admin. A reinstall rewrites the launcher on existing servers. | import the previous JSON |
| **Caddy** | owner approval; timestamped backup of `/etc/caddy/Caddyfile`, `caddy validate`, reload, then sync `deploy/caddy/Caddyfile.current` | restore the backup, reload |
| **Calagopus / Wings / Docker** | owner approval and a backup first; runbooks in `docs/runbooks/` | per runbook |

Never edit `/srv/h0rizon-panel/` by hand (CLAUDE.md rule 10); commit and push when the task is done (rule 9).

---

## 10. Backups

- **Panel**: `h0-backup.timer` runs nightly at 04:30 UTC (±15 min): a `pg_dump` of the Calagopus database and a
  tarball of the compose, Wings and Caddy configs into `/srv/backups/calagopus/`, root-only, kept 14 days.
- **Game servers**: Calagopus backups (Backups page, schedules), stored by Wings on this disk. Off-site storage is
  the owner's choice, configured in the classic admin (Storage → Backup Configurations) and not set yet.
- Backups cover a whole server, so all its instances at once.
- Before any infrastructure change, the changed file gets a timestamped copy; the list is in SOURCE_OF_TRUTH §3a.

---

## 11. Testing

- **New app** (REBUILD_PLAN §4.7): Vitest + Testing Library + MSW unit tests that pin exact API calls; Playwright +
  axe in `tools/visual/` with a mocked API, in Dark, Light and Charcoal at desktop and phone width. Never with the
  owner's account.
- **Extension**: `cargo test` (protocol, name and UUID checks with a fake game server).
- **Egg**: installer and launcher run in throwaway Docker containers: Paper, Purpur, Vanilla and Fabric installs
  checked (2026-11-12), launcher refusals and Java guard checked. Not yet on Wings.

---

## 12. Where to change what

| I want to… | Look at |
|---|---|
| build or change a page | `web/` (from M0) and [FEATURES.md](FEATURES.md); the look comes from the design system artifact |
| call a new Calagopus endpoint | check it exists in `/openapi.json`, regenerate the types, use the typed client |
| touch game files | resolve against the game root (instances) |
| change the instance installer | `deploy/eggs/h0rizon-minecraft/install.sh` → `build.py` (the owner re-imports) |
| add server-side logic | first check core can't do it (rule 6); then `extension/com_ofekassiag_h0rizon/src/`, rebuild with approval |
| allow a new outside service | Caddy CSP (owner approval), then `deploy/caddy/Caddyfile.current` |
| change colours or components | the design system artifact first; then `packages/ds` (token sync) |
| find out what's waiting on the owner | [STATUS.md](STATUS.md) and the owner table in [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md) |
