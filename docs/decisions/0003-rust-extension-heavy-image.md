# ADR 0003: One Rust extension, deployed with calagopus/panel:heavy
Status: Accepted · Date: 2026-11-09 · **Implemented 2026-11-11**: `calagopus/panel:1.2.9-heavy`, extension v0.1 (Minecraft status + Mojang lookup, no tables). Instances turned out not to need it ([ADR 0007](0007-instances-on-core-files.md)). How it works: [HOW_IT_WORKS.md §6](../HOW_IT_WORKS.md#6-the-h0rizon-extension). **Superseded in part by [ADR 0009](0009-fork.md) (2026-11-21):** the fork compiles the extension into its own image, so the heavy image is no longer needed after the cutover.

## Context
Several features need server-side logic that core lacks:
- self-serve creation
- multi-instance metadata and activation
- the setup gate
- version catalogs
- the player ping

Calagopus backend extensions implement `Extension` (shared/src/extensions/mod.rs). They can add routes, migrations, background tasks, permissions and model hooks. They are **compiled into the panel binary**, which requires the `:heavy` image. Extensions are fully trusted. [Verified: docs /docs/panel/extensions/*, source]

## Decision
- Ship a single extension `com.ofekassiag.h0rizon`, versioned in this repo under `extension/`.
- Change the compose image to `calagopus/panel:heavy` only after the owner approves the change, and only after a DB and encryption-key backup.

## Consequences
- **Rebuild:** every update rebuilds the panel. Builds take minutes and use several GB of RAM; the host has 23 GiB.
- **Version pinning:** `Metadata.toml` `panel_version` must match the running panel, so each Calagopus upgrade needs an extension compatibility check.
- **Separate deploys:** the frontend is unaffected and deploys independently.

## Rollback
1. Disable the extension, or revert the image to `:latest` with the prior binary cache.
2. Extension tables stay in place (uninstall keeps data), and `down.sql` is available.
