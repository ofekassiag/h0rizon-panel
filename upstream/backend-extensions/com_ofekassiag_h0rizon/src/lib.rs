//! H0rizon Panel extension `com.ofekassiag.h0rizon` (plan.md §8).
//!
//! v0.1 routes (read-only):
//! - `GET /api/client/servers/{server}/h0rizon/minecraft/status`: Server List Ping to the server's own
//!   primary allocation through the Wings query tunnel (port pinned, so no SSRF), cached 10 s.
//! - `GET /api/client/h0rizon/minecraft/profiles/{name}`: Mojang name → UUID lookup for offline
//!   whitelist/op adds, cached 1 h, rate-limited per user.
//!
//! v0.5 (marketplace, plan.md §29; migration `20261114000000_h0_market` adds `h0_settings.curseforge_api_key`):
//! - `GET /api/client/h0rizon/market/providers`, `GET /api/client/h0rizon/market/{provider}/search`,
//!   `GET /api/client/h0rizon/market/{provider}/projects/{project}/versions`.
//! - `GET|PUT /api/admin/h0rizon/market/curseforge` (`{"configured": bool}` / `{"api_key": string|null}`).
//!
//! v0.6 (catalog, MARKETPLACE_PLAN.md §3-§5; migration `20261115000000_h0_market_featured` adds
//! `h0_market_featured`, `h0_market_flags`): under `/api/client/h0rizon/market/`: `categories`, `home?category`,
//! `{provider}/projects/{project}` (detail), `{provider}/authors/{author}`, `POST flags/check`; search and versions
//! accept `category`, `sort`, `server_side` and return extra fields. Admin `GET|PUT /api/admin/h0rizon/market/featured`
//! and `GET|PUT /api/admin/h0rizon/market/flags` (settings.read / settings.update).
//!
//! v0.7 (install engine, MARKETPLACE_PLAN.md §5/§7; migration `20261116000000_h0_market_engine` adds `h0_market_jobs`,
//! `h0_market_installs`, `h0_market_events`; background task `h0_market_engine`): under
//! `/api/client/servers/{server}/h0rizon/market/`: `targets`, `plan`, `plan/remove`, `plan/update`, `jobs`, `jobs/{id}`,
//! `jobs/{id}/cancel`, `jobs/{id}/rollback`, `installed`, `installed/reconcile`, `updates/check`, `settings`, `diagnose`;
//! client `market/library`, `market/library/history`. See `market::engine`.
//!
//! v0.8 (presets, MARKETPLACE_PLAN.md §8 + docs/marketplace-api-presets-community.md; migration
//! `20261117000000_h0_market_presets` adds `h0_market_presets`, `h0_market_preset_versions`,
//! `h0_market_preset_applications`): client `market/presets…` (list, mine, detail, versions, create, edit, delete,
//! submit, remix, config-suggestions), server `market/presets/{capture,applied,plan}` (preset plans run as
//! `preset_create` / `preset_apply` jobs of the v0.7 engine), admin `market/queue` and
//! `market/presets/{id}/{approve|reject|remove|verify-build}`; the engine task also runs a daily update check.
//! See `market::presets`.
//!
//! v0.9 (community, MARKETPLACE_PLAN.md §4 + docs/marketplace-api-presets-community.md; migration
//! `20261118000000_h0_market_community` adds `h0_market_publishers`, `h0_market_reviews`, `h0_market_reports`,
//! `h0_market_collections`, `h0_market_collection_items`, `h0_market_collection_follows`): client
//! `market/{provider}/projects/{project}/reviews[/mine]`, `market/reports`, `market/publishers/{me|uuid}`,
//! `market/collections[/{id}[/follow]]`; admin `market/reviews/{id}/hide`,
//! `market/publishers/{uuid}/{verify|unverify|suspend|unsuspend}`, `market/reports/{id}/resolve` (open reports also
//! appear in `market/queue`). See `market::community`.
//!
//! v1.0 (extras, REBUILD_PLAN §4.6 / M7; migration `20261119000000_h0_extras` adds `h0_health_samples`,
//! `h0_notifications`, `h0_notify_cursors`, `h0_market_follows`, `h0_automation`, `h0_schedule_runs`,
//! `h0_software_builds`; background task `h0_extras`): server `health`, `automation` (GET|PUT), `schedules/runs`;
//! client `notifications`, `notifications/read`, `market/follows`, `market/{provider}/authors/{author}/follow`
//! (GET|PUT|DELETE). See `extras`.
//!
//! v0.4 (setup gate, ADR 0006; no tables): `GET /api/client/h0rizon/servers/{server}/setup` and
//! `POST /api/client/h0rizon/servers/{server}/setup/retry` (own self-serve server only).
//!
//! v1.3 (Create-server wizard, migration `20261122000000_h0_wizard_style` adds `h0_settings.create_wizard_style`):
//! - `GET|PUT /api/admin/h0rizon/settings/wizard` (`{"software_style": "sentence" | "map" | "catalog"}`).
//!
//! v0.3 (player history, ADR 0008; tables `h0_player_samples`, `h0_settings`; background task `h0_player_history`):
//! - `GET /api/client/servers/{server}/h0rizon/minecraft/players/history?start&end&points`.
//! - `GET|PUT /api/admin/h0rizon/player-history` (`{"enabled": bool}`).
//!
//! v0.2 (self-serve creation, ADR 0005; tables `h0_selfserve_config`, `h0_quotas`):
//! - `GET /api/client/h0rizon/servers/quota`, `POST /api/client/h0rizon/servers` (Idempotency-Key).
//! v1.6 (server watches, owner 2026-11-25; table `h0_server_watches`, notification kind `memory_high`):
//! - `GET|PUT /api/admin/h0rizon/servers/{server}/watch` `{crash, memory_pct}`: tell me when this server crashes or
//!   its memory passes memory_pct % of its limit (`watches.rs`, checked by the `h0_extras` task once a minute).
//! v1.7 (networking, owner 2026-11-28; tables `h0_port_pools`, `h0_port_exceptions`, `h0_firewall_rules`,
//! `h0_network_events`; docs/design/port-allocator-oci.md): `GET /api/admin/h0rizon/networking`,
//! `PUT .../settings`, `POST .../test|sync|pools|exceptions`, `PATCH|DELETE .../pools/{pool}`,
//! `DELETE .../exceptions/{exception}`, `GET .../activity`, `GET .../nodes/{node}/pick`; the `h0_networking` task
//! syncs the OCI network security group every 10 minutes; self-serve draws its port from the node's pools.
//! - `GET|PUT /api/admin/h0rizon/selfserve`, `GET /api/admin/h0rizon/quotas`, `PUT /api/admin/h0rizon/quotas/{user}`.

use shared::{
    State,
    extensions::{Extension, ExtensionRouteBuilder, background_tasks::BackgroundTaskBuilder},
};

pub mod extras;
pub mod fleet;
pub mod market;
pub mod mcstatus;
pub mod networking;
pub mod playerhistory;
mod routes;
pub mod selfserve;
pub mod slp;
pub mod views;
pub mod watches;

/// The crate's version and description from Cargo.toml, read by the compiled-in registration
/// (`upstream/backend-extensions/internal-list/src/lib.rs`) so the panel never reports a stale version.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const DESCRIPTION: &str = env!("CARGO_PKG_DESCRIPTION");

#[derive(Default)]
pub struct ExtensionStruct;

#[async_trait::async_trait]
impl Extension for ExtensionStruct {
    async fn initialize(&mut self, _state: State) {
        tracing::info!("com.ofekassiag.h0rizon initialized");
    }

    async fn initialize_background_tasks(
        &mut self,
        _state: State,
        builder: BackgroundTaskBuilder,
    ) -> BackgroundTaskBuilder {
        builder.add_task("h0_player_history", playerhistory::run).await;
        builder.add_task("h0_market_engine", market::engine::task::run).await;
        builder.add_task("h0_extras", extras::task::run).await;
        builder.add_task("h0_networking", networking::task::run).await;
        builder
    }

    async fn initialize_router(&mut self, state: State, builder: ExtensionRouteBuilder) -> ExtensionRouteBuilder {
        builder
            .add_client_server_api_router(|routes| routes.nest("/h0rizon", routes::server::router(&state)))
            .add_client_api_router(|routes| routes.nest("/h0rizon", routes::client::router(&state)))
            .add_admin_api_router(|routes| routes.nest("/h0rizon", routes::admin::router(&state)))
            .add_auth_api_router(|routes| routes.nest("/h0rizon", routes::v12::auth_router(&state)))
    }
}
