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

mod fleet {
    use axum::{extract::Path, http::StatusCode};
    use serde::Serialize;
    use shared::{
        ApiError, GetState,
        models::user::GetPermissionManager,
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::fleet::FleetServer;

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        servers: Vec<FleetServer>,
    }

    /// Players, game version and whether an icon is known, for every server that can answer a ping.
    #[utoipa::path(get, path = "/servers/status", responses(
        (status = OK, body = inline(Response)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn status(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let servers = crate::fleet::status(&state).await?;
        ApiResponse::new_serialized(Response { servers }).ok()
    }

    /// The server's Minecraft icon (server-icon.png, as the game sent it in its last status answer).
    #[utoipa::path(get, path = "/servers/{server}/icon", responses(
        (status = OK, content_type = "image/png", body = Vec<u8>),
        (status = FORBIDDEN, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(
        ("server" = uuid::Uuid, description = "The server ID"),
    ))]
    pub async fn icon(state: GetState, permissions: GetPermissionManager, Path(server): Path<uuid::Uuid>) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        match crate::fleet::icon(&state, server).await? {
            Some(png) => ApiResponse::new(axum::body::Body::from(png))
                .with_header("Content-Type", "image/png")
                .with_header("Cache-Control", "private, max-age=300")
                .ok(),
            None => ApiResponse::error("no icon").with_status(StatusCode::NOT_FOUND).ok(),
        }
    }
}

mod views {
    use axum::{extract::Path, http::StatusCode};
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{
            admin_activity::GetAdminActivityLogger,
            user::{GetPermissionManager, GetUser},
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use sqlx::Row;
    use utoipa::ToSchema;

    use crate::views::{MAX_VIEWS_PER_USER, name_ok, validate_query};

    #[derive(ToSchema, Serialize)]
    pub struct View {
        id: uuid::Uuid,
        name: String,
        #[schema(value_type = Object)]
        query: serde_json::Value,
        shared: bool,
        /// true when the caller made it (only then can they rename, share or delete it)
        mine: bool,
        owner_username: String,
    }

    #[derive(ToSchema, Serialize)]
    pub struct ListResponse {
        views: Vec<View>,
    }

    #[derive(ToSchema, Deserialize)]
    pub struct Create {
        name: String,
        #[schema(value_type = Object)]
        query: serde_json::Value,
        #[serde(default)]
        shared: bool,
    }

    #[derive(ToSchema, Deserialize)]
    pub struct Update {
        name: Option<String>,
        shared: Option<bool>,
    }

    macro_rules! select {
        () => {
            "SELECT v.id, v.name, v.query, v.shared, v.user_uuid, u.username \
             FROM h0_server_views v JOIN users u ON u.uuid = v.user_uuid"
        };
    }

    fn view(r: &sqlx::postgres::PgRow, me: uuid::Uuid) -> Result<View, sqlx::Error> {
        let owner: uuid::Uuid = r.try_get("user_uuid")?;
        Ok(View {
            id: r.try_get("id")?,
            name: r.try_get("name")?,
            query: r.try_get("query")?,
            shared: r.try_get("shared")?,
            mine: owner == me,
            owner_username: r.try_get::<String, _>("username")?,
        })
    }

    fn bad(msg: &str) -> ApiResponseResult {
        ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST).ok()
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(ListResponse)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn list(state: GetState, permissions: GetPermissionManager, user: GetUser) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let rows = sqlx::query(concat!(select!(), " WHERE v.user_uuid = $1 OR v.shared ORDER BY v.name, v.created"))
            .bind(user.uuid)
            .fetch_all(state.database.read())
            .await?;
        let views = rows.iter().map(|r| view(r, user.uuid)).collect::<Result<Vec<_>, _>>()?;
        ApiResponse::new_serialized(ListResponse { views }).ok()
    }

    #[utoipa::path(post, path = "/", responses(
        (status = OK, body = inline(View)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Create))]
    pub async fn create(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Create>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let name = data.name.trim().to_string();
        if !name_ok(&name) {
            return bad("name must be 1 to 60 characters");
        }
        if let Err(msg) = validate_query(&data.query) {
            return bad(msg);
        }
        // count and insert in one transaction under a per-user lock, so two quick saves can't pass 50 together
        let mut tx = state.database.write().begin().await?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 7392))")
            .bind(user.uuid)
            .execute(&mut *tx)
            .await?;
        let count: i64 = sqlx::query("SELECT count(*) AS n FROM h0_server_views WHERE user_uuid = $1")
            .bind(user.uuid)
            .fetch_one(&mut *tx)
            .await?
            .try_get("n")?;
        if count >= MAX_VIEWS_PER_USER {
            return bad("you already have 50 saved views");
        }
        let id: uuid::Uuid = sqlx::query(
            "INSERT INTO h0_server_views (user_uuid, name, query, shared) VALUES ($1, $2, $3, $4) RETURNING id",
        )
        .bind(user.uuid)
        .bind(&name)
        .bind(&data.query)
        .bind(data.shared)
        .fetch_one(&mut *tx)
        .await?
        .try_get("id")?;
        tx.commit().await?;
        activity_logger.log("h0rizon:views.create", serde_json::json!({ "id": id, "name": name })).await;
        let row = sqlx::query(concat!(select!(), " WHERE v.id = $1"))
            .bind(id)
            .fetch_one(state.database.write())
            .await?;
        ApiResponse::new_serialized(view(&row, user.uuid)?).ok()
    }

    #[utoipa::path(patch, path = "/{view}", responses(
        (status = OK, body = inline(View)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(("view" = uuid::Uuid, description = "The view ID")), request_body = inline(Update))]
    pub async fn update(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path(id): Path<uuid::Uuid>,
        shared::Payload(data): shared::Payload<Update>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let name = data.name.map(|n| n.trim().to_string());
        if name.as_deref().is_some_and(|n| !name_ok(n)) {
            return bad("name must be 1 to 60 characters");
        }
        let done = sqlx::query(
            "UPDATE h0_server_views SET name = COALESCE($3, name), shared = COALESCE($4, shared) \
             WHERE id = $1 AND user_uuid = $2",
        )
        .bind(id)
        .bind(user.uuid)
        .bind(&name)
        .bind(data.shared)
        .execute(state.database.write())
        .await?;
        if done.rows_affected() == 0 {
            return ApiResponse::error("view not found").with_status(StatusCode::NOT_FOUND).ok();
        }
        activity_logger.log("h0rizon:views.update", serde_json::json!({ "id": id })).await;
        let row = sqlx::query(concat!(select!(), " WHERE v.id = $1"))
            .bind(id)
            .fetch_one(state.database.write())
            .await?;
        ApiResponse::new_serialized(view(&row, user.uuid)?).ok()
    }

    #[utoipa::path(delete, path = "/{view}", responses(
        (status = OK, body = inline(serde_json::Value)),
        (status = FORBIDDEN, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(("view" = uuid::Uuid, description = "The view ID")))]
    pub async fn delete(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path(id): Path<uuid::Uuid>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let done = sqlx::query("DELETE FROM h0_server_views WHERE id = $1 AND user_uuid = $2")
            .bind(id)
            .bind(user.uuid)
            .execute(state.database.write())
            .await?;
        if done.rows_affected() == 0 {
            return ApiResponse::error("view not found").with_status(StatusCode::NOT_FOUND).ok();
        }
        activity_logger.log("h0rizon:views.delete", serde_json::json!({ "id": id })).await;
        ApiResponse::new_serialized(serde_json::json!({})).ok()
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
        /// Whether CurseForge takes the stored key: false = refused, null = no key or CurseForge unreachable.
        accepted: Option<bool>,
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
        let key = crate::market::curseforge_key(&state.database).await?;
        let accepted = match &key {
            Some(k) => crate::market::check_curseforge_key(&state.client, k).await,
            None => None,
        };
        ApiResponse::new_serialized(Status { configured: key.is_some(), accepted }).ok()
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
        // saved either way (CurseForge may be refusing this server rather than the key); the answer tells the admin
        let accepted = match key {
            Some(k) => crate::market::check_curseforge_key(&state.client, k).await,
            None => None,
        };
        ApiResponse::new_serialized(Status { configured: key.is_some(), accepted }).ok()
    }
}

mod market_sources {
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{admin_activity::GetAdminActivityLogger, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize)]
    pub struct SourcesStatus {
        /// Source ids currently disabled by an administrator (`modrinth`, `hangar`, `curseforge`, `spigot`, `ftb`, `atlauncher`).
        disabled: Vec<String>,
    }

    #[derive(ToSchema, Deserialize)]
    pub struct Payload {
        #[serde(default)]
        disabled: Vec<String>,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(SourcesStatus)),
        (status = FORBIDDEN, body = ApiError),
    ))]
    pub async fn get(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        let disabled = crate::market::disabled_sources(&state.database).await?;
        ApiResponse::new_serialized(SourcesStatus { disabled }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(SourcesStatus)),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Payload))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Payload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let disabled = crate::market::set_disabled_sources(&state.database, &data.disabled).await?;
        activity_logger.log("h0rizon:market.sources", serde_json::json!({ "disabled": &disabled })).await;
        ApiResponse::new_serialized(SourcesStatus { disabled }).ok()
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

mod watch {
    use axum::{extract::Path, http::StatusCode};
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

    use crate::watches::{self, Watch};

    #[derive(ToSchema, Serialize, Deserialize)]
    pub struct Body {
        /// tell me when it crashes
        crash: bool,
        /// tell me when its memory is at or over this share of its limit (50 to 100), or null for never
        memory_pct: Option<i16>,
    }

    async fn exists(state: &shared::State, server: uuid::Uuid) -> Result<bool, sqlx::Error> {
        Ok(sqlx::query("SELECT 1 FROM servers WHERE uuid = $1")
            .bind(server)
            .fetch_optional(state.database.read())
            .await?
            .is_some())
    }

    fn missing() -> ApiResponseResult {
        ApiResponse::error("server not found").with_status(StatusCode::NOT_FOUND).ok()
    }

    /// Alerts are sent to full admins only (see watches.rs); others get 403, and the sheet hides the bell.
    fn not_admin() -> ApiResponseResult {
        ApiResponse::error("only administrators can set server alerts").with_status(StatusCode::FORBIDDEN).ok()
    }

    #[utoipa::path(get, path = "/servers/{server}/watch", responses(
        (status = OK, body = inline(Body)),
        (status = FORBIDDEN, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(("server" = uuid::Uuid, description = "The server ID")))]
    pub async fn get(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        Path(server): Path<uuid::Uuid>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        if !user.admin {
            return not_admin();
        }
        if !exists(&state, server).await? {
            return missing();
        }
        let w = watches::get(&state.database, user.uuid, server).await?;
        ApiResponse::new_serialized(Body { crash: w.crash, memory_pct: w.memory_pct }).ok()
    }

    #[utoipa::path(put, path = "/servers/{server}/watch", responses(
        (status = OK, body = inline(Body)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
    ), params(("server" = uuid::Uuid, description = "The server ID")), request_body = inline(Body))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path(server): Path<uuid::Uuid>,
        shared::Payload(data): shared::Payload<Body>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        if !user.admin {
            return not_admin();
        }
        let memory_pct = match watches::valid_pct(data.memory_pct) {
            Ok(p) => p,
            Err(msg) => return ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST).ok(),
        };
        if !exists(&state, server).await? {
            return missing();
        }
        watches::put(&state.database, user.uuid, server, Watch { crash: data.crash, memory_pct }).await?;
        activity_logger
            .log(
                "h0rizon:servers.watch",
                serde_json::json!({ "server": server, "crash": data.crash, "memory_pct": memory_pct }),
            )
            .await;
        ApiResponse::new_serialized(Body { crash: data.crash, memory_pct }).ok()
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
            "/views",
            OpenApiRouter::new()
                .routes(routes!(views::list, views::create))
                .routes(routes!(views::update, views::delete))
                .with_state(state.clone()),
        )
        // flat, not nested: v12 already serves /servers/{server}/backup-quota
        .merge(
            OpenApiRouter::new()
                .routes(routes!(fleet::status))
                .routes(routes!(fleet::icon))
                .routes(routes!(watch::get, watch::put))
                .with_state(state.clone()),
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
            "/market/sources",
            OpenApiRouter::new().routes(routes!(market_sources::get, market_sources::put)).with_state(state.clone()),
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
        .merge(super::moderation::admin_router(state))
        .merge(super::v12::admin_router(state))
        .merge(super::home::admin_router(state))
        .nest("/networking", super::networking::router(state))
        .nest("/quotas", OpenApiRouter::new().routes(routes!(quotas::route)).with_state(state.clone()))
        .nest("/quotas/{user}", OpenApiRouter::new().routes(routes!(quota::route)).with_state(state.clone()))
        .with_state(state.clone())
}
