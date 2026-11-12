# Calagopus extension system (panel 1.2.9)
Sources: docs `/docs/panel/extensions` and its concepts pages; source `shared/src/extensions/mod.rs` and `backend/src/lib.rs::mount_extension_routes`.

## Packaging
- **Archive:** a `.c7s.zip` containing `Metadata.toml` (`package_name` = 3 dotted segments, `name`, `panel_version` semver, `license_text`), a Rust crate (`Cargo.toml`, `src/lib.rs`), an optional `frontend/`, and `migrations/<ts>_<name>/{up,down}.sql`.
- **CLI:** `panel-rs extensions init|add|apply --profile balanced|update|export|resync` and `panel-rs database-migrator create <pkg>`.
- **Compilation:** extensions are compiled in. Installing, updating or removing one needs a rebuild, either with the `calagopus/panel:heavy` image (`bins/heavy-supervisor`, which caches binaries in `./build/binaries`) or from source.
- **Admin API:** `/api/admin/extensions/manage/{add,rebuild,status,logs,restart}` [Verified: live openapi].

## Backend `Extension` trait (`pub struct ExtensionStruct: Default`)
| Method | Use for H0rizon |
|---|---|
| `initialize(state)` | keep state handle, HTTP client |
| `initialize_router(state, ExtensionRouteBuilder)` | `add_client_api_router` (/api/client), `add_client_server_api_router` (/api/client/servers/{server}, with server auth), `add_admin_api_router` |
| `initialize_background_tasks(BackgroundTaskBuilder)` | `add_task` / `add_cron_task` (primary instance only): provisioning reconciler, catalog refresh |
| `initialize_permissions(ExtensionPermissionsBuilder)` | register `h0rizon.*` permission groups |
| `initialize_shutdown_handlers`, `initialize_cli`, `initialize_email_templates`, `initialize_index_html`, `settings_deserializer`, `check_for_updates`, `process_call` | settings page, optional |

Other capabilities:
- **Model hooks:** `CreatableModel`, `UpdatableModel` and `DeletableModel` before/after listeners run inside the transaction and can cancel the operation. `EventEmittingModel` provides events such as `ServerEvent::InstallStarted` and `InstallCompleted{successful}`.
- **Model extensions:** add columns to core models. H0rizon does not use this; it keeps its own tables.
- **Routes** appear in `/openapi.json` automatically, so frontend types can be generated from them.

## Frontend extensions
- **Entry point:** `class X extends Extension` with `ctx.extensionRegistry.enterRoutes(...)`, page slots, and `overrides.ts` (`defineOverride`).
- **H0rizon use:** not used for the new UI (ADR 0001). An optional small admin card for quotas could be added later.

## Security and limitations
- **Trust:** extensions are fully trusted in-process code with no sandbox.
- **Version pinning:** `panel_version` must match the running panel. A mismatch fails the whole heavy rebuild.
- **Route collisions:** a collision marks the later extension as failed.
- **Overrides:** a given file can be overridden by only one extension.
- **[Unverified] Hook coverage:** whether a before-hook exists for the client reinstall action, which we need to block truncate on multi-instance servers. Check this in the template and source during Phase 3.
- **[Unverified] Internal APIs:** the exact Rust functions for creating a server from an extension. Expect to reuse the same model call as `backend/src/routes/api/admin/servers/mod.rs` POST.
