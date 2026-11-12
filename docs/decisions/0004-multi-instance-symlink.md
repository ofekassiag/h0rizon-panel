# ADR 0004: Multiple instances per server via instances/<slug> + active symlink
Status: Accepted by owner (with documented risks) · Date: 2026-11-09 · **Authority and install revised by [ADR 0007](0007-instances-on-core-files.md) (2026-11-12): marker files instead of `H0_*` variables.**

## Context
- The owner's prototype lets one server hold several instances (for example a Velocity proxy next to Paper).
- Calagopus maps one server to one container, with its volume at `/home/container`.
- The Wings filesystem uses cap-std: symlinks must resolve inside the server root. [Verified: wings server/filesystem/cap/mod.rs]

## Decision
- **Layout:** `/home/container/instances/<slug>/`, with `/home/container/active -> instances/<slug>` as a *relative* symlink.
- **Authority:** the active instance is recorded in the egg variable `H0_ACTIVE`. That variable is the source of truth; the symlink is derived from it.
- **Swap at boot:** the H0rizon egg's startup recreates the symlink atomically (`ln -sfn` to a temporary link, then `mv -T`) before it starts the instance. Wrong or missing links therefore self-heal.
- **Install:** installing an instance uses the core reinstall with `truncate_directory=false` and `H0_INSTANCE` / `H0_SOFTWARE` / `H0_VERSION` set. The egg install script writes only into `/mnt/server/instances/$H0_INSTANCE`.

## Consequences and conflicts with Calagopus design
- **One at a time:** only one instance runs per server. A proxy and a backend cannot run at the same time inside one server, so use two servers for that.
- **Shared limits:** RAM, disk, port and backups are per server, not per instance. Per-instance backups use `ignored_files`.
- **Truncating reinstalls:** a reinstall with truncate (from the old UI, for example) wipes all instances. The extension blocks this through a before-hook if possible [Unverified: hook availability for reinstall]; otherwise it is documented and the UI warns.
- **Existing server:** the existing server is converted to the layout only on an explicit, backed-up user action.

## Rollback
1. Set `H0_ACTIVE`, then move `instances/<slug>/*` back to the root.
2. Switch the server back to its original egg.
