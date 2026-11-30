//! Marketplace badges and home layout (round 4, owner answer 4; `market::showcase`).
//! Admin: `GET`/`PUT /api/admin/h0rizon/market/badges` and `/market/layout` (`settings.read` / `settings.update`).
//! Client: `GET /api/client/h0rizon/market/badges` (badges and which items carry them) and `/market/layout`.

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod admin {
    use axum::http::StatusCode;
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{
            admin_activity::GetAdminActivityLogger,
            user::{GetPermissionManager, GetUser},
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::market::showcase::{self, Badge, BadgeInput, Layout};

    #[derive(ToSchema, Serialize)]
    pub struct BadgesResponse {
        badges: Vec<Badge>,
    }

    #[derive(ToSchema, Deserialize)]
    pub struct BadgesPayload {
        /// Replaces every badge and placement, in this order; built-in badges must stay.
        badges: Vec<BadgeInput>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = inline(BadgesResponse)), (status = FORBIDDEN, body = ApiError)))]
    pub async fn get_badges(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        ApiResponse::new_serialized(BadgesResponse { badges: showcase::list_badges(&state.database).await? }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(BadgesResponse)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(BadgesPayload))]
    pub async fn put_badges(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<BadgesPayload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let builtin = showcase::builtin_slugs(&state.database).await?;
        let items = match showcase::validate_badges(data.badges, &builtin) {
            Ok(i) => i,
            Err(msg) => return ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST).ok(),
        };
        showcase::replace_badges(&state.database, &items, user.uuid).await?;
        activity_logger.log("h0rizon:market.badges", serde_json::json!({ "count": items.len() })).await;
        ApiResponse::new_serialized(BadgesResponse { badges: showcase::list_badges(&state.database).await? }).ok()
    }

    #[derive(ToSchema, Serialize)]
    pub struct LayoutResponse {
        layout: Layout,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = inline(LayoutResponse)), (status = FORBIDDEN, body = ApiError)))]
    pub async fn get_layout(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        ApiResponse::new_serialized(LayoutResponse { layout: showcase::get_layout(&state.database).await? }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(LayoutResponse)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Layout))]
    pub async fn put_layout(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Layout>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let layout = match showcase::validate_layout(data) {
            Ok(l) => l,
            Err(msg) => return ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST).ok(),
        };
        showcase::put_layout(&state.database, &layout, user.uuid).await?;
        // the moderation audit feed shows Discover publishes too
        let custom: Vec<&str> = layout.shelves.iter().filter(|s| s.kind == "custom").filter_map(|s| s.title.as_deref()).collect();
        crate::market::engine::store::event(
            &state.database, user.uuid, None, None, None, "layout",
            serde_json::json!({ "shelves": layout.shelves.len(), "custom": custom, "trending": layout.trending.mode }),
            "publish", None,
        )
        .await;
        activity_logger.log("h0rizon:market.layout", serde_json::json!({ "shelves": layout.shelves.len() })).await;
        ApiResponse::new_serialized(LayoutResponse { layout }).ok()
    }
}

mod client {
    use shared::{
        GetState,
        models::user::GetUser,
        response::{ApiResponse, ApiResponseResult},
    };

    use crate::market::showcase;

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)))]
    pub async fn badges(state: GetState, _user: GetUser) -> ApiResponseResult {
        let list = showcase::list_badges(&state.database).await?;
        ApiResponse::new_serialized(showcase::client_view(&list)).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)))]
    pub async fn layout(state: GetState, _user: GetUser) -> ApiResponseResult {
        let layout = showcase::get_layout(&state.database).await?;
        ApiResponse::new_serialized(serde_json::json!({ "layout": layout })).ok()
    }
}

pub fn admin_router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest("/market/badges", OpenApiRouter::new().routes(routes!(admin::get_badges, admin::put_badges)).with_state(state.clone()))
        .nest("/market/layout", OpenApiRouter::new().routes(routes!(admin::get_layout, admin::put_layout)).with_state(state.clone()))
}

pub fn client_router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest("/market/badges", OpenApiRouter::new().routes(routes!(client::badges)).with_state(state.clone()))
        .nest("/market/layout", OpenApiRouter::new().routes(routes!(client::layout)).with_state(state.clone()))
}
