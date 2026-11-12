# ADR 0006: Backend-enforced first-run setup gate
Status: Accepted · Date: 2026-11-09 · **Not built yet** (2026-11-12). Note: the instance pipeline it would reuse is now the core-API flow of [ADR 0007](0007-instances-on-core-files.md), not `h0_provision_jobs`.

## Context
- Before initial setup completes, the user must not reach power, console, files or management functions, and enforcement must happen on the backend.
- Core client server routes return 409 while a server is installing or suspended. [Verified: docs/source; exact behaviour for `install_failed` is Unverified]

## Decision
- A server created by the wizard starts **suspended** (core flag `suspended`, settable via admin PATCH [Verified: openapi]).
- The extension listens for `ServerEvent::InstallCompleted{successful}`. On success it marks the instance ready and unsuspends the server. On failure the server stays suspended and the job becomes `failed`, with a retry option.
- Users with no ready server see only the wizard. Extension routes other than setup and catalog return 403 `setup_required`.
- The wizard and normal instance creation share one provisioning pipeline (`h0_provision_jobs`).

## Consequences
The gate relies on native Calagopus suspension, so even the old UI and the API respect it.

## Rollback
Unsuspend manually through the admin UI on old.ofekassiag.com.
