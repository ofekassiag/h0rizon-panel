//! `/api/client/servers/{server}/h0rizon/...` (session + server access checked by the parent router;
//! the parent also answers 409 while the server is installing, transferring or suspended).

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod minecraft_status {
    use compact_str::ToCompactString;
    use shared::{
        ApiError, GetState,
        models::{server::GetServer, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use std::time::Duration;

    use crate::mcstatus::{StatusResponse as Response, cache_key, ping_with_icon, store_icon};

    const TIMEOUT: Duration = Duration::from_secs(4);
    const CACHE_TTL_SECS: u64 = 10;

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = UNAUTHORIZED, body = ApiError),
    ), params(
        ("server" = uuid::Uuid, description = "The server ID", example = "123e4567-e89b-12d3-a456-426614174000"),
    ))]
    pub async fn route(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        // The player list is the same information the console shows.
        permissions.has_server_permission("control.read-console")?;

        let allocation = server
            .allocation
            .as_ref()
            .ok_or_else(|| ApiResponse::error("server has no primary allocation"))?;
        let port = allocation.allocation.port as u16;
        let host = allocation
            .allocation
            .ip_alias
            .clone()
            .unwrap_or_else(|| allocation.allocation.ip.ip().to_compact_string());
        let server_uuid = server.uuid;
        let node = server.node.clone(); // Fetchable<Node> is Clone, not Copy (Node is not Copy)
        let st = state.clone();

        // The player-history task refreshes this same key every minute; a request inside the 10 s window reuses it.
        let response = state
            .cache
            .cached(&cache_key(server_uuid), CACHE_TTL_SECS, || async move {
                let client = node.fetch_cached(&st.database).await?.api_client(&st.database).await?;
                let (status, icon) = ping_with_icon(&client, server_uuid, &host, port, TIMEOUT).await;
                store_icon(&st, server_uuid, icon).await;
                Ok::<_, anyhow::Error>(status)
            })
            .await?;

        ApiResponse::new_serialized(response).ok()
    }
}

mod minecraft_icon {
    use axum::http::StatusCode;
    use shared::{
        ApiError, GetState,
        models::server::GetServer,
        response::{ApiResponse, ApiResponseResult},
    };

    /// The server's Minecraft icon (server-icon.png from its last status answer). Never pings: the status route and
    /// the player-history task fill the cache.
    #[utoipa::path(get, path = "/", responses(
        (status = OK, content_type = "image/png", body = Vec<u8>),
        (status = UNAUTHORIZED, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(
        ("server" = uuid::Uuid, description = "The server ID", example = "123e4567-e89b-12d3-a456-426614174000"),
    ))]
    pub async fn route(state: GetState, server: GetServer) -> ApiResponseResult {
        match crate::fleet::icon(&state, server.uuid).await? {
            Some(png) => ApiResponse::new(axum::body::Body::from(png))
                .with_header("Content-Type", "image/png")
                .with_header("Cache-Control", "private, max-age=300")
                .ok(),
            None => ApiResponse::error("no icon").with_status(StatusCode::NOT_FOUND).ok(),
        }
    }
}

mod players_history {
    use axum::{extract::Query, http::StatusCode};
    use chrono::{DateTime, SecondsFormat, Utc};
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{server::GetServer, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::playerhistory as ph;

    #[derive(ToSchema, Deserialize)]
    pub struct Params {
        /// Start of the range, inclusive.
        pub start: DateTime<Utc>,
        /// End of the range, exclusive. At most 7 days after `start`.
        pub end: DateTime<Utc>,
        /// Maximum number of points (1 to 200; larger values are lowered to 200). Buckets are merged (peak kept)
        /// when the range holds more.
        pub points: Option<i64>,
    }

    #[derive(ToSchema, Serialize)]
    pub struct Point {
        /// RFC 3339 UTC start of the bucket.
        start: String,
        /// Peak players seen in the bucket.
        players: i32,
        max_players: i32,
    }

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        /// Ascending by `start`. Only buckets that have data: a gap means offline or not recorded.
        points: Vec<Point>,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = BAD_REQUEST, body = ApiError),
        (status = UNAUTHORIZED, body = ApiError),
    ), params(
        ("server" = uuid::Uuid, description = "The server ID", example = "123e4567-e89b-12d3-a456-426614174000"),
        ("start" = DateTime<Utc>, Query, description = "Start of the range, inclusive", example = "2026-01-01T00:00:00Z"),
        ("end" = DateTime<Utc>, Query, description = "End of the range, exclusive (at most 7 days after start)", example = "2026-01-02T00:00:00Z"),
        ("points" = Option<i64>, Query, description = "Maximum points, 1 to 200 (default 200)", example = "48"),
    ))]
    pub async fn route(
        state: GetState,
        permissions: GetPermissionManager,
        server: GetServer,
        Query(params): Query<Params>,
    ) -> ApiResponseResult {
        permissions.has_server_permission("control.read-console")?;

        let (start, end) = (params.start.timestamp(), params.end.timestamp());
        if end <= start {
            return ApiResponse::error("end must be after start").with_status(StatusCode::BAD_REQUEST).ok();
        }
        if end - start > ph::MAX_RANGE_SECS {
            return ApiResponse::error("the range can be at most 7 days").with_status(StatusCode::BAD_REQUEST).ok();
        }

        let rows = ph::load(&state.database, server.uuid, start, end).await?;
        let width = ph::point_width(end - start, params.points.unwrap_or(ph::MAX_POINTS));
        let points = ph::downsample(&rows, width)
            .into_iter()
            .filter_map(|(ts, players, max_players)| {
                Some(Point {
                    start: DateTime::<Utc>::from_timestamp(ts, 0)?.to_rfc3339_opts(SecondsFormat::Secs, true),
                    players,
                    max_players,
                })
            })
            .collect();
        ApiResponse::new_serialized(Response { points }).ok()
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest(
            "/minecraft/status",
            OpenApiRouter::new().routes(routes!(minecraft_status::route)).with_state(state.clone()),
        )
        .nest(
            "/minecraft/icon",
            OpenApiRouter::new().routes(routes!(minecraft_icon::route)).with_state(state.clone()),
        )
        .nest(
            "/minecraft/players/history",
            OpenApiRouter::new().routes(routes!(players_history::route)).with_state(state.clone()),
        )
        // v0.7 install engine
        .merge(super::engine::router(state))
        // v0.8 presets
        .merge(super::presets::server_router(state))
        // v1.0 extras
        .merge(super::extras::server_router(state))
        .merge(super::v12::server_router(state))
        .with_state(state.clone())
}
