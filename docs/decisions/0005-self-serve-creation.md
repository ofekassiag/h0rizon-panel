# ADR 0005: Self-serve server creation through the extension
Status: Accepted · Date: 2026-11-09 · **Built 2026-11-12 as extension v0.2, not installed** (owner go-ahead needed: [runbook](../runbooks/extension-v0.2-selfserve.md)).

**As built (differs from the plan below):** route `POST /api/client/h0rizon/servers`; tables `h0_selfserve_config`
(admin settings, off by default) and `h0_quotas`; no `h0_provision_jobs` table. Idempotency: `external_id =
h0rizon:<user>:<key>` + a per-user lock, because core's `servers.external_id` isn't unique. The quota counts only
those servers. Admin permissions are core ones (`servers.*`, `users.*`); no `h0rizon.servers.create` permission yet.
Servers are not suspended during setup (ADR 0006 not built). Rollback: switch self-serve off, or reinstall v0.1.

## Context
- `POST /api/admin/servers` requires admin permissions. [Verified: live openapi.json]
- The owner wants regular users to create servers.

## Decision
1. Add `POST /api/client/h0rizon/servers` with a required `Idempotency-Key` header.
2. The extension validates:
   - the per-user quota (`h0_quotas`)
   - that the software is in the allowed catalog
   - node capacity and a free allocation
3. It then creates the server through core server-creation code (the same path as the admin route), with `owner_uuid` set to the caller, the H0rizon egg, and `suspended` until setup succeeds. Jobs are stored in `h0_provision_jobs`.

## Consequences
- A privileged operation is exposed to users, so quotas, rate limits, audit and idempotency are mandatory.
- Registration is currently **enabled** on the instance. The owner must decide whether anyone may register and create servers.

## Rollback
Disable the route through the permission `h0rizon.servers.create`, or set the default quota to 0.
