//! Extension v1.0 routes (`extras`, REBUILD_PLAN §4.6):
//! - server (`/api/client/servers/{server}/h0rizon/…`, session + server access checked by the parent router):
//!   `GET health` (`control.read-console`: the score reads the console log), `GET|PUT automation`
//!   (PUT needs `control.stop`), `GET schedules/runs` (`schedules.read`).
//! - client (`/api/client/h0rizon/…`, any signed-in user, only their own rows): `GET notifications`,
//!   `POST notifications/read`, `GET market/follows`, `GET|PUT|DELETE market/{provider}/authors/{author}/follow`.

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod server {
    use axum::http::StatusCode;
    use serde::Deserialize;
    use serde_json::json;
    use shared::{
        ApiError, GetState,
        models::{
            server::{GetServer, GetServerActivityLogger},
            user::{GetPermissionManager, GetUser},
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::{
        extras::{automation, health, schedruns},
        market::engine::{service::err, wings::Scope},
    };

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value), (status = UNAUTHORIZED, body = ApiError)), params(
        ("server" = uuid::Uuid, description = "The server ID"),
    ))]
    pub async fn health(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        permissions.has_server_permission("control.read-console")?;
        let h = health::current(&state, &server).await.map_err(|e| err(StatusCode::BAD_GATEWAY, format!("could not read the server: {e}")))?;
        let history = health::history(&state.database, server.uuid).await?;
        let now = chrono::Utc::now().timestamp();
        let trend = health::trend(&history, now, h.score);
        ApiResponse::new_serialized(json!({
            "health": h,
            "window_hours": 24,
            "refresh_secs": health::CACHE_TTL_SECS,
            "trend_7d": trend,
            "history": history.iter().filter_map(|(ts, s)| Some(json!({
                "at": chrono::DateTime::<chrono::Utc>::from_timestamp(*ts, 0)?.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
                "score": s,
            }))).collect::<Vec<_>>(),
        }))
        .ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)), params(("server" = uuid::Uuid, description = "The server ID")))]
    pub async fn get_automation(state: GetState, user: GetUser, server: GetServer) -> ApiResponseResult {
        let s = automation::get(&state.database, server.uuid).await?;
        let mine = s.set_by == Some(user.uuid);
        ApiResponse::new_serialized(json!({ "automation": s, "set_by_me": mine, "player_source": "ping" })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct AutomationPayload {
        /// 5 to 1440; null switches it off.
        stop_when_empty_minutes: Option<i64>,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = serde_json::Value), (status = BAD_REQUEST, body = ApiError)), params(
        ("server" = uuid::Uuid, description = "The server ID"),
    ), request_body = inline(AutomationPayload))]
    pub async fn put_automation(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        activity: GetServerActivityLogger,
        shared::Payload(d): shared::Payload<AutomationPayload>,
    ) -> ApiResponseResult {
        // the stop later runs as this user, so they must be allowed to stop it now
        permissions.has_server_permission("control.stop")?;
        let minutes = match d.stop_when_empty_minutes {
            None => None,
            Some(m) => Some(automation::valid_minutes(m).map_err(|e| err(StatusCode::BAD_REQUEST, e))?),
        };
        state.cache.ratelimit("h0rizon/automation", 30, 3600, user.uuid.to_string()).await?;
        automation::set(&state.database, server.uuid, minutes, user.uuid, &Scope::from_credential(permissions.scope())).await?;
        activity.log("server:h0rizon.automation", json!({ "stop_when_empty_minutes": minutes })).await;
        let s = automation::get(&state.database, server.uuid).await?;
        ApiResponse::new_serialized(json!({ "automation": s, "set_by_me": s.set_by == Some(user.uuid), "player_source": "ping" })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)), params(("server" = uuid::Uuid, description = "The server ID")))]
    pub async fn schedule_runs(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        permissions.has_server_permission("schedules.read")?;
        let runs = schedruns::for_server(&state.database, server.uuid).await?;
        ApiResponse::new_serialized(json!({ "schedules": runs, "resolution_secs": 60, "keep_days": schedruns::KEEP_DAYS })).ok()
    }
}

mod client {
    use axum::{
        extract::{Path, Query},
        http::StatusCode,
    };
    use serde::Deserialize;
    use serde_json::json;
    use shared::{
        ApiError, GetState,
        models::user::GetUser,
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::{
        extras::{follow, notify},
        market::engine::service::{bad, err},
    };

    #[derive(Deserialize)]
    pub struct ListQuery {
        unread: Option<bool>,
        before: Option<i64>,
        limit: Option<i64>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value), (status = UNAUTHORIZED, body = ApiError)))]
    pub async fn notifications(state: GetState, user: GetUser, Query(q): Query<ListQuery>) -> ApiResponseResult {
        let items = notify::list(&state.database, user.uuid, q.unread.unwrap_or(false), q.before, q.limit.unwrap_or(notify::PAGE)).await?;
        let unread = notify::unread(&state.database, user.uuid).await?;
        ApiResponse::new_serialized(notify::item_json(&items, unread)).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct ReadPayload {
        #[serde(default)]
        ids: Option<Vec<i64>>,
        #[serde(default)]
        all: bool,
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = serde_json::Value), (status = BAD_REQUEST, body = ApiError)), request_body = inline(ReadPayload))]
    pub async fn read(state: GetState, user: GetUser, shared::Payload(d): shared::Payload<ReadPayload>) -> ApiResponseResult {
        let ids = match (d.all, d.ids) {
            (true, _) => None,
            (false, Some(ids)) if !ids.is_empty() && ids.len() <= 200 => Some(ids),
            _ => return Err(bad("give ids (1 to 200) or all: true")),
        };
        notify::mark_read(&state.database, user.uuid, ids.as_deref()).await?;
        ApiResponse::new_serialized(json!({ "unread": notify::unread(&state.database, user.uuid).await? })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)))]
    pub async fn follows(state: GetState, user: GetUser) -> ApiResponseResult {
        ApiResponse::new_serialized(json!({ "follows": follow::list(&state.database, user.uuid).await? })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value), (status = BAD_REQUEST, body = ApiError)))]
    pub async fn follow_state(state: GetState, user: GetUser, Path((provider, author)): Path<(String, String)>) -> ApiResponseResult {
        let (p, a) = follow::validate(&provider, &author).map_err(bad)?;
        ApiResponse::new_serialized(follow::state(&state.database, user.uuid, &p, &a).await?).ok()
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = serde_json::Value), (status = BAD_REQUEST, body = ApiError), (status = TOO_MANY_REQUESTS, body = ApiError)))]
    pub async fn follow(state: GetState, user: GetUser, Path((provider, author)): Path<(String, String)>) -> ApiResponseResult {
        let (p, a) = follow::validate(&provider, &author).map_err(bad)?;
        if p == "h0rizon" && a == user.uuid.to_string() {
            return Err(bad("you can't follow yourself"));
        }
        state.cache.ratelimit("h0rizon/follow", 60, 3600, user.uuid.to_string()).await?;
        if follow::count(&state.database, user.uuid).await? >= follow::MAX_FOLLOWS {
            return Err(err(StatusCode::CONFLICT, format!("you can follow at most {} creators", follow::MAX_FOLLOWS)));
        }
        follow::follow(&state.database, user.uuid, &p, &a).await?;
        ApiResponse::new_serialized(follow::state(&state.database, user.uuid, &p, &a).await?).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = serde_json::Value), (status = BAD_REQUEST, body = ApiError)))]
    pub async fn unfollow(state: GetState, user: GetUser, Path((provider, author)): Path<(String, String)>) -> ApiResponseResult {
        let (p, a) = follow::validate(&provider, &author).map_err(bad)?;
        state.cache.ratelimit("h0rizon/follow", 60, 3600, user.uuid.to_string()).await?;
        follow::unfollow(&state.database, user.uuid, &p, &a).await?;
        ApiResponse::new_serialized(follow::state(&state.database, user.uuid, &p, &a).await?).ok()
    }
}

pub fn server_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/health", r(OpenApiRouter::new().routes(routes!(server::health))))
        .nest("/automation", r(OpenApiRouter::new().routes(routes!(server::get_automation, server::put_automation))))
        .nest("/schedules/runs", r(OpenApiRouter::new().routes(routes!(server::schedule_runs))))
        .with_state(state.clone())
}

pub fn client_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/notifications", r(OpenApiRouter::new().routes(routes!(client::notifications))))
        .nest("/notifications/read", r(OpenApiRouter::new().routes(routes!(client::read))))
        .nest("/market/follows", r(OpenApiRouter::new().routes(routes!(client::follows))))
        .nest("/market/{provider}/authors/{author}/follow", r(OpenApiRouter::new().routes(routes!(client::follow_state, client::follow, client::unfollow))))
        .with_state(state.clone())
}
