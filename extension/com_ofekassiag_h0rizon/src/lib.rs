//! H0rizon Panel extension `com.ofekassiag.h0rizon` (plan.md §8).
//!
//! v0.1 routes (read-only):
//! - `GET /api/client/servers/{server}/h0rizon/minecraft/status`: Server List Ping to the server's own
//!   primary allocation through the Wings query tunnel (port pinned, so no SSRF), cached 10 s.
//! - `GET /api/client/h0rizon/minecraft/profiles/{name}`: Mojang name → UUID lookup for offline
//!   whitelist/op adds, cached 1 h, rate-limited per user.
//!
//! v0.2 (self-serve creation, ADR 0005; tables `h0_selfserve_config`, `h0_quotas`):
//! - `GET /api/client/h0rizon/servers/quota`, `POST /api/client/h0rizon/servers` (Idempotency-Key).
//! - `GET|PUT /api/admin/h0rizon/selfserve`, `GET /api/admin/h0rizon/quotas`, `PUT /api/admin/h0rizon/quotas/{user}`.

use shared::{
    State,
    extensions::{Extension, ExtensionRouteBuilder},
};

mod routes;
pub mod selfserve;
pub mod slp;

#[derive(Default)]
pub struct ExtensionStruct;

#[async_trait::async_trait]
impl Extension for ExtensionStruct {
    async fn initialize(&mut self, _state: State) {
        tracing::info!("com.ofekassiag.h0rizon initialized");
    }

    async fn initialize_router(&mut self, state: State, builder: ExtensionRouteBuilder) -> ExtensionRouteBuilder {
        builder
            .add_client_server_api_router(|routes| routes.nest("/h0rizon", routes::server::router(&state)))
            .add_client_api_router(|routes| routes.nest("/h0rizon", routes::client::router(&state)))
            .add_admin_api_router(|routes| routes.nest("/h0rizon", routes::admin::router(&state)))
    }
}
