# Calagopus API inventory (relevant subset)
- **Source of record:** live `/openapi.json` on 1.2.9. All 486 paths are in [openapi-routes-1.2.9.txt](openapi-routes-1.2.9.txt).
- **Every route below was verified present** in the live spec on 2026-11-09.
- **Security schemes:** `cookie` (`calagopus_session`) and `api_key` (`Authorization` header, `Bearer c7sp_…`).
- **Body formats:** JSON, MessagePack, XML or YAML for both requests and responses (`Accept` / `Content-Type`). Errors use `ApiError` (`{"errors":["…"]}`).

## Auth: `/api/auth`
| Method | Path | Notes |
|---|---|---|
| POST | /api/auth/login | `{user,password,captcha?}` → `{type:"completed",user}` or `{type:"two_factor_required",user,token,methods}` |
| POST | /api/auth/login/checkpoint | `{code,method?,confirmation_token}` |
| GET/POST | /api/auth/login/security-key(/discoverable) | WebAuthn |
| GET | /api/auth/oauth, /api/auth/oauth/redirect/{provider} | OAuth |
| POST | /api/auth/register, /password/forgot, /password/reset | |
| POST | /api/client/account/logout | |
| GET | /api/settings | public settings (app name, url, captcha, registration_enabled, oobe_step) |

## Client: servers
`{s}` stands for `/api/client/servers/{server}`.

| Method | Path | Permission (core) | Notes |
|---|---|---|---|
| GET | /api/client/servers | n/a | `page, per_page, search, other` |
| GET | {s} | any | `ApiServer`: uuid, name, status (`installing`/`install_failed`/`restoring_backup`/…/null), is_suspended, egg, allocation, limits, permissions, … |
| GET | {s}/resources | n/a | `ResourceUsage`: memory_bytes, memory_limit_bytes, disk_bytes, state, network{rx_bytes,tx_bytes}, cpu_absolute, uptime |
| POST | {s}/power | control.start/stop/restart | `{"action":"start\|stop\|kill\|restart"}` → `{}` |
| POST | {s}/command | control.console | `{"command":"…"}`, 1–1024 chars |
| GET | {s}/websocket | websocket | `{token,url}`; JWT valid 600 s |
| GET | {s}/files/list | file.read | `directory, sort, page, per_page` |
| GET | {s}/files/contents | file.read-content | `?file=` |
| POST | {s}/files/write | file.update | `?file=`, text/plain body |
| PUT | {s}/files/rename | file.update | `{root?,files:[{from,to}]}` |
| POST | {s}/files/copy, delete, compress, decompress, create-directory, create-symlink, pull | file.* | |
| PUT | {s}/files/chmod | file.update | |
| GET | {s}/files/upload, download | file.create / file.read | return a Wings URL carrying a JWT (900 s) |
| * | {s}/backups(/{backup}(/restore\|download)) | backup.* | |
| * | {s}/databases(/{database}) | database.* | |
| * | {s}/schedules(/{schedule}(/steps)) | schedule.* | Calagopus calls tasks **steps** |
| * | {s}/subusers(/{subuser}) | user.* | catalogue at `GET /api/client/permissions` |
| * | {s}/allocations(/{allocation}) | allocation.* | |
| GET/PUT | {s}/startup/variables | startup.* | `{variables:[{env_variable,value}]}` |
| PUT | {s}/startup/command, startup/docker-image | startup.* | |
| POST | {s}/settings/rename, settings/install | settings.* | install requires `truncate_directory`; `start_on_completion?` |
| GET | {s}/activity | activity.read | |

## Admin (used by the extension or the owner, never from the browser for normal users)
| Method | Path | Notes |
|---|---|---|
| GET/POST | /api/admin/servers | POST requires node_uuid, owner_uuid, egg_uuid, allocation_uuids, start_on_completion, skip_installer, name, limits, pinned_cpus, startup, image, hugepages_passthrough_enabled, kvm_passthrough_enabled, feature_limits, variables |
| PATCH | /api/admin/servers/{server} | includes `suspended`, `egg_uuid`, `startup`, `image`, `limits` |
| GET | /api/admin/servers/{server}/logs/install | install log |
| GET/POST | /api/admin/nests/{nest}/eggs (+ import) | egg management |
| GET/PATCH/… | /api/admin/nodes/{node}/allocations | allocations |
| GET/PUT | /api/admin/settings | includes app.additional_urls |
| * | /api/admin/extensions/manage/* | add, rebuild, status, logs (heavy image) |

## Console WebSocket (Wings)
1. Get `{token,url}` from `GET {s}/websocket`.
2. Open the WS to `url`.
3. Send `{"event":"auth","args":[token]}` and wait for `auth success`.
4. Optionally send `configure socket` (text/binary/msgpack).

Event names:
- **Client → Wings:** `set state`, `send command`, `send logs`, `send stats`, `send status`.
- **Wings → client:** `console output`, `stats`, `status`, `install started/progress/output/completed`, `token expiring/expired`, `jwt error`, `daemon message/error`, backup / schedule / operation / transfer progress events.

Behaviour:
- **Re-auth:** on `token expiring`, fetch a new token and send `auth` again.
- **Limits:** 1 MiB frames, 60 s auth deadline.

Sources: wings `application/src/server/websocket/{mod,message_handler}.rs`; panel `frontend/src/plugins/websocket/Websocket.ts`.

### Observed behaviour (live probe, 2026-11-09)
- `wss://node.ofekassiag.com/api/servers/<uuid>/ws` through Caddy opens fine with `Origin: https://panel.ofekassiag.com`.
- An **invalid JWT** gets an abnormal close (code **1006**), not a `jwt error` frame. Clients must treat 1006 as retryable and fetch a fresh token.
- Close codes 1008 and ≥4000 are deliberate (stock client `isDeliberateClose`): don't reconnect.
- In text mode, `stats` arrives as a JSON string with snake_case keys; `status`, `console output` and `install completed` arrive as plain strings (`"true"`/`"false"`).
- Stock client reference: panel `frontend/src/plugins/websocket/{Websocket,args,useWebsocketEvent}.ts`, `pages/server/WebsocketHandler.tsx`, `pages/server/console/terminal/Console.tsx` @ release-1.2.9.

### Files (verified from the spec + stock source, 2026-11-09)
- `files/list` requires `directory, page, per_page, sort`. `sort` ∈ name/size/physical_size/modified/created × `_asc|_desc` (a dangling ref in the spec; values from panel `lib/schemas/server/files.ts`).
- `files/download` query: `root`, `files` (repeated), `directory` (bool), `archive_format` (zip, tar_gz, …). Returns `{url}`, a signed Wings URL.
- `files/upload` returns `{url}` with the token. The stock UI appends `&directory=`. Wings accepts:
  - multipart **POST** (`directory`, `total_size`), where any field with a filename is a file
  - resumable HEAD/PATCH/DELETE with `&file=`, `Upload-Offset`, `Upload-Length` and `Upload-Complete: ?1`

  Source: wings `routes/upload/file.rs`.
- `compress` / `decompress` / `copy` return **202** when Wings runs them in the background. Completion arrives over the WS as `operation completed` / `operation error`.
- `files/delete {root, files[], permanent}` moves files to the server trash unless `permanent`.
