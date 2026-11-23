//! `/api/admin/h0rizon/...` — self-serve settings and quotas. The parent admin router already requires an
//! admin (or a role with admin permissions); each route checks the specific core admin permission.

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod config {
    use axum::http::StatusCode;
    use serde::Serialize;
    use shared::{
        ApiError, GetState,
        models::{ByUuid, admin_activity::GetAdminActivityLogger, nest_egg::NestEgg, node::Node, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::selfserve::Config;

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        config: Config,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn get(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let config = crate::selfserve::load_config(&state.database).await?;
        ApiResponse::new_serialized(Response { config }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), request_body = inline(Config))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(config): shared::Payload<Config>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("servers.create")?;
        if let Err(msg) = config.validate() {
            return ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST).ok();
        }
        if let Some(node) = config.node_uuid
            && Node::by_uuid_optional(&state.database, node).await?.is_none()
        {
            return ApiResponse::error("node not found").with_status(StatusCode::NOT_FOUND).ok();
        }
        if let Some(egg) = config.egg_uuid {
            let Some(egg) = NestEgg::by_uuid_optional(&state.database, egg).await? else {
                return ApiResponse::error("egg not found").with_status(StatusCode::NOT_FOUND).ok();
            };
            if egg.startup_commands.is_empty() || egg.docker_images.is_empty() {
                return ApiResponse::error("that egg has no startup command or Docker image")
                    .with_status(StatusCode::BAD_REQUEST)
                    .ok();
            }
        }
        crate::selfserve::save_config(&state.database, &config).await?;
        activity_logger
            .log("h0rizon:selfserve.update", serde_json::to_value(&config).unwrap_or_default())
            .await;
        ApiResponse::new_serialized(Response { config }).ok()
    }
}

mod quotas {
    use serde::Serialize;
    use shared::{
        ApiError, GetState,
        models::user::GetPermissionManager,
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        quotas: Vec<crate::selfserve::QuotaRow>,
    }

    /// Users with a quota above 0 (everyone else has 0).
    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn route(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("users.read")?;
        let quotas = crate::selfserve::list_quotas(&state.database).await?;
        ApiResponse::new_serialized(Response { quotas }).ok()
    }
}

mod quota {
    use axum::{extract::Path, http::StatusCode};
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{ByUuid, admin_activity::GetAdminActivityLogger, user::GetPermissionManager, user::User},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Deserialize, Serialize)]
    pub struct Payload {
        /// 0–100; 0 removes the user's quota.
        max_servers: i32,
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(Payload)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(
        ("user" = uuid::Uuid, description = "The user ID"),
    ), request_body = inline(Payload))]
    pub async fn route(
        state: GetState,
        permissions: GetPermissionManager,
        activity_logger: GetAdminActivityLogger,
        Path(user): Path<uuid::Uuid>,
        shared::Payload(data): shared::Payload<Payload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("users.update")?;
        if !(0..=100).contains(&data.max_servers) {
            return ApiResponse::error("max_servers must be between 0 and 100")
                .with_status(StatusCode::BAD_REQUEST)
                .ok();
        }
        if User::by_uuid_optional(&state.database, user).await?.is_none() {
            return ApiResponse::error("user not found").with_status(StatusCode::NOT_FOUND).ok();
        }
        crate::selfserve::set_quota(&state.database, user, data.max_servers).await?;
        activity_logger
            .log("h0rizon:quota.update", serde_json::json!({ "user": user, "max_servers": data.max_servers }))
            .await;
        ApiResponse::new_serialized(data).ok()
    }
}

mod player_history {
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{admin_activity::GetAdminActivityLogger, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize, Deserialize)]
    pub struct Settings {
        /// Whether the panel pings running servers once a minute and records player counts (ADR 0008).
        enabled: bool,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Settings)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn get(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let enabled = crate::playerhistory::enabled(&state.database).await?;
        ApiResponse::new_serialized(Settings { enabled }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(Settings)),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Settings))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Settings>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("servers.update")?;
        crate::playerhistory::set_enabled(&state.database, data.enabled).await?;
        activity_logger.log("h0rizon:player-history.update", serde_json::json!({ "enabled": data.enabled })).await;
        ApiResponse::new_serialized(data).ok()
    }
}

mod wizard {
    use axum::http::StatusCode;
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{admin_activity::GetAdminActivityLogger, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use sqlx::Row;
    use utoipa::ToSchema;

    const STYLES: [&str; 3] = ["sentence", "map", "catalog"];

    #[derive(ToSchema, Serialize, Deserialize)]
    pub struct Settings {
        /// The Create-server wizard's software step: `sentence`, `map` or `catalog`.
        software_style: String,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Settings)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn get(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let row = sqlx::query("SELECT create_wizard_style FROM h0_settings WHERE id")
            .fetch_one(state.database.read())
            .await?;
        ApiResponse::new_serialized(Settings { software_style: row.try_get("create_wizard_style")? }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(Settings)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Settings))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Settings>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        if !STYLES.contains(&data.software_style.as_str()) {
            return ApiResponse::error("software_style must be sentence, map or catalog")
                .with_status(StatusCode::BAD_REQUEST)
                .ok();
        }
        sqlx::query("UPDATE h0_settings SET create_wizard_style = $1, updated = now() WHERE id")
            .bind(&data.software_style)
            .execute(state.database.write())
            .await?;
        activity_logger
            .log("h0rizon:wizard.update", serde_json::json!({ "software_style": data.software_style }))
            .await;
        ApiResponse::new_serialized(data).ok()
    }
}

mod curseforge {
    use axum::http::StatusCode;
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{admin_activity::GetAdminActivityLogger, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize)]
    pub struct Status {
        /// Whether a key is stored. The key itself is never returned.
        configured: bool,
    }

    #[derive(ToSchema, Deserialize)]
    pub struct Payload {
        /// The CurseForge API key, or null to remove it.
        api_key: Option<String>,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Status)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn get(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        let configured = crate::market::curseforge_key(&state.database).await?.is_some();
        ApiResponse::new_serialized(Status { configured }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(Status)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Payload))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Payload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let key = data.api_key.as_deref().map(str::trim).filter(|k| !k.is_empty());
        if key.is_some_and(|k| !crate::market::valid_api_key(k)) {
            return ApiResponse::error("that doesn't look like a CurseForge API key")
                .with_status(StatusCode::BAD_REQUEST)
                .ok();
        }
        crate::market::set_curseforge_key(&state.database, key).await?;
        // the key itself never goes into the activity log
        activity_logger.log("h0rizon:market.curseforge", serde_json::json!({ "configured": key.is_some() })).await;
        ApiResponse::new_serialized(Status { configured: key.is_some() }).ok()
    }
}

mod market_featured {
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

    use crate::market::{
        Category,
        curation::{self, FeaturedInput, FeaturedRow},
    };

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        items: Vec<FeaturedRow>,
    }

    #[derive(ToSchema, Deserialize)]
    pub struct Payload {
        /// Replaces every row; at most 100. `section` = `featured` or a category id.
        items: Vec<FeaturedInput>,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn get(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        let items = curation::list_featured(&state.database).await?;
        ApiResponse::new_serialized(Response { items }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Payload))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Payload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let items = match curation::validate_featured(data.items) {
            Ok(i) => i,
            Err(msg) => return ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST).ok(),
        };
        curation::replace_featured(&state.database, &items, user.uuid).await?;
        for c in Category::ALL {
            if let Err(err) = state.cache.invalidate(&curation::home_cache_key(c)).await {
                tracing::warn!("could not drop the cached marketplace home: {err:#}");
            }
        }
        activity_logger.log("h0rizon:market.featured", serde_json::json!({ "count": items.len() })).await;
        let items = curation::list_featured(&state.database).await?;
        ApiResponse::new_serialized(Response { items }).ok()
    }
}

mod market_flags {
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

    use crate::market::curation::{self, FlagInput, FlagRow};

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        items: Vec<FlagRow>,
    }

    #[derive(ToSchema, Deserialize)]
    pub struct Payload {
        /// Replaces every flag; at most 500. `version_id` null = the whole project.
        items: Vec<FlagInput>,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn get(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        let items = curation::list_flags(&state.database).await?;
        ApiResponse::new_serialized(Response { items }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Payload))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Payload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let items = match curation::validate_flags(data.items) {
            Ok(i) => i,
            Err(msg) => return ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST).ok(),
        };
        curation::replace_flags(&state.database, &items, user.uuid).await?;
        activity_logger.log("h0rizon:market.flags", serde_json::json!({ "count": items.len() })).await;
        let items = curation::list_flags(&state.database).await?;
        ApiResponse::new_serialized(Response { items }).ok()
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest(
            "/selfserve",
            OpenApiRouter::new().routes(routes!(config::get, config::put)).with_state(state.clone()),
        )
        .nest(
            "/player-history",
            OpenApiRouter::new().routes(routes!(player_history::get, player_history::put)).with_state(state.clone()),
        )
        .nest(
            "/settings/wizard",
            OpenApiRouter::new().routes(routes!(wizard::get, wizard::put)).with_state(state.clone()),
        )
        .nest(
            "/market/curseforge",
            OpenApiRouter::new().routes(routes!(curseforge::get, curseforge::put)).with_state(state.clone()),
        )
        .nest(
            "/market/featured",
            OpenApiRouter::new().routes(routes!(market_featured::get, market_featured::put)).with_state(state.clone()),
        )
        .nest(
            "/market/flags",
            OpenApiRouter::new().routes(routes!(market_flags::get, market_flags::put)).with_state(state.clone()),
        )
        // v0.8 moderation queue
        .merge(super::presets::admin_router(state))
        .merge(super::showcase::admin_router(state))
        .merge(super::community::admin_router(state))
        .merge(super::v12::admin_router(state))
        .nest("/quotas", OpenApiRouter::new().routes(routes!(quotas::route)).with_state(state.clone()))
        .nest("/quotas/{user}", OpenApiRouter::new().routes(routes!(quota::route)).with_state(state.clone()))
        .with_state(state.clone())
}
