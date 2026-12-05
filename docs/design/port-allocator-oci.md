# Automatic port allocation + OCI firewall: investigation and design

**Status: built and deployed 2026-11-28 (extension 1.7 + app, `h0rizon/panel:d7c5e3f552f0`); firewall off, never run against real OCI.** See §6 for what
changed from this design while building it. Owner steps: [runbooks/oci-networking.md](../runbooks/oci-networking.md).
Source brief: the owner's ChatGPT prompt ("Implement OCI Automatic Port Management").
Sources: panel 1.2.9 source (P = `/home/ubuntu/h0rizon-dev/calagopus-panel`), Wings 1.2.9 (W = `.../calagopus-wings`),
this repo, read-only host checks on 2026-11-28, Oracle docs (URLs inline).

## 1. Stage 1: what already exists

### 1.1 The brief assumes things this fork doesn't have
| Brief says | Reality |
|---|---|
| TypeScript backend, OCI TypeScript SDK, NestJS-like `networking/` module | Backend is **Rust**: Calagopus core plus our compiled-in extension `com.ofekassiag.h0rizon` (CLAUDE.md, D-035). OCI code belongs in the extension, in Rust. |
| New `allocations` table with `protocol` | Core already has `node_allocations` (uuid, node_uuid, ip, ip_alias, port) and `server_allocations` (server, allocation, notes). It is unique on `(node_uuid, host(ip), port)` and on `server_allocations(allocation_uuid)`. The primary allocation is `servers.allocation_uuid`. [Verified: P/database/migrations/20250816094330_thick_whistler/migration.sql:103-110,147-153,212,382; 20250927205606_spooky_black_bolt/migration.sql:1-4] |
| TCP 20000 and UDP 20000 are separate allocations | **No protocol exists on an allocation.** Wings publishes every allocated port as both `/tcp` and `/udp` in Docker. [Verified: W/application/src/server/executor/docker/mod.rs:414-433, 517-523] Per-protocol allocation would mean patching Wings, which we keep stock. |
| Write an allocation picker | Core has `NodeAllocation::get_random`, which picks free rows at random and skips ports Wings reports as in use (P/shared/src/models/node_allocation.rs:309-357). It also has `/api/admin/servers/deploy` with egg-configured ranges (P/backend/src/routes/api/admin/servers/deploy.rs:221-283) and client self-assign within `start_port..end_port` up to `allocation_limit` (P/backend/src/routes/api/client/servers/_server_/allocations/mod.rs:121-148). |
| Need concurrency protection | Core relies on the unique index plus "unique violation → 409" (`ServerAllocation::create_random` is a single INSERT…SELECT; P/shared/src/models/server_allocation.rs:169-203). It takes no row locks. Our self-serve already maps the violation to 409 (upstream/backend-extensions/com_ofekassiag_h0rizon/src/routes/servers.rs:220-224). A double booking is therefore impossible. A rare race costs one retry. |
| Docker / host firewall must be configured | ufw allows only 22, 80, 443 and 2022, with INPUT policy DROP [Verified 2026-11-28: `ufw status numbered`, `iptables -S INPUT`]. Docker-published ports are DNATed through FORWARD and never reach ufw's INPUT checks; SOURCE_OF_TRUTH notes 25565 already works that way. **The host firewall needs no change for published game ports.** The OCI NSG or Security List is the only gate. |

### 1.2 How a server gets its port today
- **Admin › Create server** (`web/src/features/admin/create/CreateWizard.tsx:378-390,537-554`) lists `GET /api/admin/nodes/{node}/allocations/available`, preselects the first one and posts `allocation_uuid` to `POST /api/admin/servers`. The port is effectively random, from whatever rows exist.
- **Self-serve create** (extension `routes/servers.rs:161-175`) calls `NodeAllocation::get_random` inside a configured `port_start..port_end` and returns 409 "no free port is left" when the range is full.
- **Client Network page** (`web/src/features/settings/sectionsResources.tsx:554-703`) adds allocations, gated by `allocation_limit`.
- Allocations reach Wings as `allocations.mappings {ip: [ports]}` (P/shared/src/models/server/mod.rs:1908-2015).
- The address shown to users is `${ip_alias || ip}:${port}` (e.g. ServerDetail.tsx:149, HomePage.tsx:74).

So "allocate, check conflicts, give it to Wings, have Docker publish it, show IP:port" **already works end to end**. What's missing:
1. **Pools.** Ports only exist if an admin created `node_allocations` rows, one by one or as a list.
2. **Reachability.** Nothing ensures OCI lets the port in. Today that means a manual NSG or Security List edit in the OCI console.

### 1.3 Extension hooks available
- Background tasks (`initialize_background_tasks`, extension lib.rs:95-104), admin and client routers under `/h0rizon`, our own migrations (`h0_*` tables) and the `h0_settings` row.
- Model handlers exist for `Server` create/delete and `ServerAllocation` delete (P/shared/src/models/mod.rs, server/mod.rs:2408,3074, server_allocation.rs:410). `NodeAllocation` has none; it uses direct SQL. Our extension registers no model handlers today.

### 1.4 OCI facts
- **No official Oracle Rust SDK.** `oci-rust-sdk` (unofficial, AGPL-3.0, 1 star) is not suitable. Request signing plus the instance-principal federation flow is about 250 lines of Rust (reqwest, rsa, sha2). Reference: Oracle's Python SDK signers. [Verified: https://docs.oracle.com/en-us/iaas/Content/API/Concepts/signingrequests.htm; oci-python-sdk `auth/federation_client.py`]
- **Limits:** 120 rules per NSG (ingress + egress), 5 NSGs per VNIC, 25 rules per add/remove call. [Verified: https://docs.oracle.com/en-us/iaas/Content/General/Concepts/servicelimits.htm]
- **Rule fields:** `direction`, `protocol` ("6" TCP, "17" UDP), `source` + `sourceType` (CIDR_BLOCK), `tcpOptions`/`udpOptions.destinationPortRange{min,max}`, `isStateless` and a free-text `description`, used for the ownership tag. [Verified: oci-go-sdk core/add_security_rule_details.go, tcp_options.go, port_range.go]
- **REST** [Verified: oci-go-sdk core/core_virtualnetwork_client.go:79,558,10026,14047,16359]: host `https://iaas.<region>.oraclecloud.com`; `GET /20160918/networkSecurityGroups/{id}`; `GET …/{id}/securityRules?direction=INGRESS` (next page in `opc-next-page`); `POST …/{id}/actions/addSecurityRules {securityRules}` (25 per call); `POST …/{id}/actions/removeSecurityRules {securityRuleIds}`.
- **Signing and Instance Principals** [Verified: oci-go-sdk common/http_signer.go, common/auth/federation_client.go, utils.go]: see the header of `src/networking/oci/principal.rs`. The federation keyId uses the SHA-256 fingerprint (`fed-x509-sha256`), as the Go SDK does today.
- **[Unverified]:** the `description` length limit (our tag is 44 characters), whether new rules show up in a list call at once (the panel only marks a rule open once it is listed), and Oracle's 429 guidance (we retry 429/5xx up to 4 times with backoff and honour `Retry-After`).
- **IAM:** adding or removing rules needs `manage network-security-groups`; `read vnics` covers attachment lookup. Dynamic group rule `instance.id = '<ocid>'`. [Verified: corepolicyreference.htm, callingservicesfrominstances.htm]
- **This host:** il-jerusalem-1, VM.Standard.A1.Flex, one VNIC. The instance's compartment is the tenancy root [Verified 2026-11-28: IMDS v2]. Whether the VNIC already has an NSG, and what the subnet's Security List opens, is **unknown**: it can't be read without OCI credentials.

## 2. Key consequence of the hybrid design
With one pre-opened range (TCP + UDP 20000–30000), **normal server creation never calls OCI**. The OCI API is only used:
- once, to create the two range rules (or confirm they exist),
- for an admin's exceptional out-of-range port,
- by the reconcile task (check, repair).

That makes the OCI piece small and low-risk. Most of the value is in **pools** (creating and keeping `node_allocations` rows for a range) and in **creation always drawing from a pool**.

## 3. Stage 2: proposed design (extension v1.7 and app)

### 3.1 Data (one migration `2026112xxxxxxx_h0_networking`)
Reuse `node_allocations` for the ports themselves; no second allocation table.
- `h0_port_pools(uuid, node_uuid FK nodes CASCADE, name, ip inet, ip_alias, start_port, end_port, enabled, created, updated)`, with CHECK 1024 ≤ start ≤ end ≤ 65535. No protocol column: a pool always opens TCP and UDP, because Wings publishes both.
- `h0_firewall_rules(uuid, provider 'oci', external_id NULL, kind 'pool'|'exception', pool_uuid NULL, port_start, port_end, protocol 'tcp'|'udp', source_cidr, status 'pending'|'active'|'removing'|'failed', last_error, created, updated)`, unique on `(provider, protocol, port_start, port_end, source_cidr)`. Many allocations share one pool rule. An exception rule is per port.
- `h0_firewall_ops(uuid, rule_uuid, op 'add'|'remove'|'sync', status, attempts, last_error, created, updated)`: a small queue the background task drains with backoff.
- Settings in `h0_settings`: `oci_enabled`, `oci_auth` ('instance_principal' | 'api_key'), `oci_region`, `oci_nsg_id`, `oci_source_cidr` (default `0.0.0.0/0`). If an API key is ever used, it lives in the panel's env file, not the DB or the browser.
- Ownership tag: `description = "h0rizon:<rule uuid>"`. The panel only ever removes rules carrying a tag it has in `h0_firewall_rules`.

### 3.2 Backend (Rust, `extension/.../src/networking/`)
- `provider.rs`: `trait FirewallProvider { ensure_open(rule), ensure_closed(rule), list_owned(), status() }`, the seam for other clouds.
- `oci/sign.rs`: HTTP signatures. `oci/principal.rs`: IMDS certs, then federation token, cached and refreshed at exp − 60 s and on 401. `oci/nsg.rs`: list/add/remove security rules, with 429/5xx retry, backoff and a timeout.
- `pools.rs`: on pool create or enable, insert the missing `node_allocations` rows through core's `create_many` (ON CONFLICT DO NOTHING) in chunks, and queue the pool's two firewall rules. On disable, delete only **unassigned** rows in the range; assigned ones stay until their server is gone.
- `reconcile.rs`: a background task every 10 min, plus "Sync now". It compares owned rules with OCI, re-adds missing ones, removes owned rules with no pool or allocation, flags other rules as "external, untouched" and logs every change to activity.
- **Exceptions:** an admin route adds a port outside all pools. It refuses a deny-list (22, 80, 443, 2022, 5432, 6379, 8000, 8080, and any port with a host listener) and anything below 1024 except the mail ports 25, 465, 587 and 993 (`MAIL_PORTS`; self-hosted mail), which open TCP only (one rule instead of two; migration `20261204000000_h0_mail_ports` relaxes the `h0_port_exceptions.port` CHECK). It inserts the allocation and the rule as `pending`, calls OCI, and marks the rule `active` only after it shows up in a fresh list. Release uses the `ServerAllocation` delete handler or the reconcile pass: remove the rule only if it is an exception and nothing else uses the port.
- **Server creation:** no core change. The admin wizard and self-serve already pick from `node_allocations`. They just have to pick from pool ports: self-serve uses the pool range instead of its own `port_start/port_end` setting, and the wizard filters `available` to pool ports. "Ready" stays what it is today (container running, mcstatus ping from the extension). An NSG rule existing is never treated as "ready".
- **Rate limit:** admin networking writes go through `state.cache.ratelimit`.

### 3.3 Routes (admin, permission `nodes.allocations` or a new `h0rizon.networking`)
`GET /api/admin/h0rizon/networking` (status, pools, counts, last sync, failed ops) · `PUT …/settings` · `POST …/test` (auth, then get NSG, then list rules; read-only) · `POST/PATCH/DELETE …/pools[/{pool}]` · `POST …/exceptions` · `POST …/sync` · `GET …/activity`. Responses never include tokens, keys or the full OCID set beyond what's needed to display them.

### 3.4 UI
Admin › Infrastructure › **Networking**: a new entry in `AdminSidebar.tsx:94-114` with pages Overview, Pools, Allocations and Activity, built from design-system components (check `docs/DESIGN_SYSTEM_CATALOG.md` first; gaps go in DESIGN_GAPS). The user dashboard already shows IP:port. Add a "TCP + UDP" hint where useful.

### 3.5 Tests
- Rust unit tests: signer (a known vector from Oracle's docs), the token cache, the reconcile diff (missing, stale, external), the port deny-list and pool boundaries, and idempotent pool fill.
- Mocked OCI tests using a local HTTP stub: 401, 429, 5xx, timeout, rule limit reached.
- `deploy/image/check.sh` runs the migration on the throwaway DB.
- Vitest + MSW for the pages.
- Not testable here: real OCI. The first live test is the owner-approved "Test connection" (read-only), then one pool rule.

## 4. Owner steps in OCI (documented in a runbook when built)
1. Create the NSG `h0rizon-game` in the VCN and attach it to the panel VM's VNIC.
2. Create the dynamic group `h0rizon-panel` with `instance.id = '<this instance ocid>'`.
3. Add the policy: `Allow dynamic-group h0rizon-panel to manage network-security-groups in compartment <c>` and `… to read vnics in compartment <c>`.
4. Paste the NSG OCID into Networking settings, then press Test.

Then, with approval: the extension deploy (it restarts the panel), the first pool, and the first real rule add.

## 5. Owner decisions (2026-11-28)
1. **Protocol:** each pool opens TCP + UDP, with two NSG rules per pool. Wings stays stock.
2. **Scope:** the full design in §3: pools, the OCI provider with Instance Principals and hand-written Rust signing, exceptions, reconcile, Admin › Networking, tests, runbook.
3. **First pool:** 20000–30000.
4. **Existing allocations** (including Halevi's 25565) are left as they are. Pools apply to new servers only, and reconcile never touches rules it didn't create.

REST paths and bodies were confirmed from the OCI Go SDK on 2026-11-28 (§1.4). Still needed before going live: owner approval to deploy (it restarts the panel), the owner's OCI console steps (§4), and approval for the first real rule add.

## 6. As built (2026-11-28)
- Extension **1.7**: `src/networking/` (`mod.rs` pools, exceptions, ledger and sync; `provider.rs` the
  `FirewallProvider` trait `check/list/add/remove`; `reconcile.rs` the pure plan; `oci/` sign, principal, nsg;
  `task.rs`), routes in `src/routes/networking.rs`, migration `20261128000000_h0_networking`.
- **No ops queue.** Instead of `h0_firewall_ops`, each sync drives the ledger (`h0_firewall_rules`) toward what the
  enabled pools and exceptions want: missing rules are added, unwanted owned rules removed, and a failure is kept
  on the row (`failed`, `last_error`) for the next sync to retry. Activity goes to `h0_network_events`.
- **Exceptions** get their own table `h0_port_exceptions` (FK to `node_allocations` ON DELETE CASCADE, so deleting
  the allocation in Nodes closes the port on the next sync). An exception reuses an existing allocation (and keeps
  it on removal) or makes one. Removing one is refused while a server uses the port. Exceptions stay open after a
  server is deleted, until an admin removes them. "Host listener" checks aren't possible from the panel's
  container, so only the deny-list applies.
- **Pools may not overlap** anywhere (one NSG serves every node), and a pool range may not contain a denied port.
  Deleting a pool removes its range's **unused** allocations, including ones made by hand; switching it off only
  closes its rules.
- **Wizard:** `GET /api/admin/h0rizon/networking/nodes/{node}/pick` preselects a random free pool port; a node
  without pools keeps the old first-free choice. **Self-serve:** draws from the node's pools; no pool = its own
  range as before.
- **Nodes › Allocations** loads at most 2000 rows; it now says so and points to Networking.
- Not built: per-pool source CIDR, IPv6-only checks beyond CIDR syntax, a provider other than OCI.
- **Review fixes (reviewer, 2026-11-28):** a tag counts only in its exact spelling (`h0rizon:` + hyphenated
  lowercase uuid); an unwanted rule is kept while its replacement for the same protocol and ports isn't open, so a
  failed add never closes a port; pool and exception deletes lock the allocations (`FOR UPDATE`) before checking
  use, so a server being created on one of those ports at that moment keeps it; syncs hold a Postgres advisory lock
  as well as an in-process one (more than one panel process); `addSecurityRules` is retried only on 429, never after
  a 5xx or timeout (the rules may exist; the next sync re-lists); the region rule is the same in Rust, SQL and the app.
