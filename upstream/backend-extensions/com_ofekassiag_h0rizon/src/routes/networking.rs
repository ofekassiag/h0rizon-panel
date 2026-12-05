//! `/api/admin/h0rizon/networking/...` (extension 1.7): Admin › Infrastructure › Networking.
//! Reads need `nodes.read`; pools, exceptions, sync and test need `nodes.allocations`; firewall settings need
//! `settings.update`. Writes are rate-limited per admin. No response carries a token, key or certificate.

use axum::{
    extract::{Path, Query},
    http::StatusCode,
};
use serde::{Deserialize, Serialize};
use shared::{
    ApiError, GetState, State,
    models::{
        admin_activity::GetAdminActivityLogger,
        user::{GetPermissionManager, GetUser},
    },
    response::{ApiResponse, ApiResponseResult},
};
use sqlx::Row;
use utoipa::ToSchema;
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::networking::{
    self, Exception, ExceptionInput, Failure, Pool, PoolInput, PoolPatch, Refusal, Rule, Settings, Status, SyncReport,
    provider::CheckStep,
};

const WRITE_LIMIT: u64 = 30;
const CLOUD_LIMIT: u64 = 6;

async fn limit(state: &State, what: &str, n: u64, user: uuid::Uuid) -> Result<(), ApiResponse> {
    state.cache.ratelimit(format!("h0rizon/networking-{what}"), n, 60, user.to_string()).await
}

fn refused(f: Failure) -> ApiResponseResult {
    match f {
        Failure::Refused(Refusal::Bad(m)) => ApiResponse::error(&m).with_status(StatusCode::BAD_REQUEST).ok(),
        Failure::Refused(Refusal::Conflict(m)) => ApiResponse::error(&m).with_status(StatusCode::CONFLICT).ok(),
        Failure::Refused(Refusal::NotFound(m)) => ApiResponse::error(m).with_status(StatusCode::NOT_FOUND).ok(),
        Failure::Db(e) => Err(e.into()),
    }
}

#[derive(ToSchema, Serialize)]
pub struct Overview {
    settings: Settings,
    status: Status,
    pools: Vec<Pool>,
    exceptions: Vec<Exception>,
    rules: Vec<Rule>,
    /// Rules the current pools and exceptions want, against the panel's cap.
    max_rules: usize,
    denied_ports: &'static [i32],
    /// Privileged ports an exception may still open (TCP only).
    mail_ports: &'static [i32],
}

#[utoipa::path(get, path = "/", responses(
    (status = OK, body = inline(Overview)),
    (status = FORBIDDEN, body = ApiError),
))]
pub async fn overview(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.read")?;
    let (settings, status) = networking::load_settings(&state.database).await?;
    ApiResponse::new_serialized(Overview {
        settings,
        status,
        pools: networking::pools(&state.database).await?,
        exceptions: networking::exceptions(&state.database).await?,
        rules: networking::rules(&state.database).await?,
        max_rules: networking::MAX_RULES,
        denied_ports: networking::DENIED_PORTS,
        mail_ports: networking::MAIL_PORTS,
    })
    .ok()
}

#[utoipa::path(put, path = "/settings", responses(
    (status = OK, body = inline(Settings)),
    (status = BAD_REQUEST, body = ApiError),
    (status = FORBIDDEN, body = ApiError),
), request_body = inline(Settings))]
pub async fn put_settings(
    state: GetState,
    permissions: GetPermissionManager,
    user: GetUser,
    activity_logger: GetAdminActivityLogger,
    shared::Payload(data): shared::Payload<Settings>,
) -> ApiResponseResult {
    permissions.has_admin_permission("settings.update")?;
    limit(&state, "write", WRITE_LIMIT, user.uuid).await?;
    let data = data.normalised();
    if let Err(m) = data.validate() {
        return ApiResponse::error(&m).with_status(StatusCode::BAD_REQUEST).ok();
    }
    let (before, _) = networking::load_settings(&state.database).await?;
    networking::save_settings(&state.database, &data).await?;
    activity_logger.log("h0rizon:networking.settings", serde_json::to_value(&data).unwrap_or_default()).await;
    if before != data {
        networking::event(
            &state.database,
            "info",
            match (before.firewall.as_str(), data.firewall.as_str()) {
                ("none", "oci") => "OCI firewall switched on".to_string(),
                ("oci", "none") => "Cloud firewall switched off (existing rules are left as they are)".to_string(),
                _ => "Firewall settings changed".to_string(),
            },
            serde_json::json!({ "by": user.username }),
        )
        .await;
        networking::WAKE.notify_one();
    }
    ApiResponse::new_serialized(data).ok()
}

#[derive(ToSchema, Serialize)]
pub struct TestResponse {
    ok: bool,
    steps: Vec<CheckStep>,
}

/// Read-only: signs in, reads the NSG and lists its rules with the settings sent (saved or not).
#[utoipa::path(post, path = "/test", responses(
    (status = OK, body = inline(TestResponse)),
    (status = BAD_REQUEST, body = ApiError),
    (status = FORBIDDEN, body = ApiError),
), request_body = inline(Settings))]
pub async fn test(
    state: GetState,
    permissions: GetPermissionManager,
    user: GetUser,
    shared::Payload(data): shared::Payload<Settings>,
) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.allocations")?;
    limit(&state, "cloud", CLOUD_LIMIT, user.uuid).await?;
    let data = Settings { firewall: "oci".into(), ..data.normalised() };
    if let Err(m) = data.validate() {
        return ApiResponse::error(&m).with_status(StatusCode::BAD_REQUEST).ok();
    }
    let steps = networking::check(&data).await;
    let ok = !steps.is_empty() && steps.iter().all(|s| s.ok);
    networking::event(
        &state.database,
        if ok { "info" } else { "warn" },
        if ok { "Connection test passed".to_string() } else { "Connection test failed".to_string() },
        serde_json::json!({ "by": user.username, "steps": steps }),
    )
    .await;
    ApiResponse::new_serialized(TestResponse { ok, steps }).ok()
}

#[utoipa::path(post, path = "/sync", responses(
    (status = OK, body = inline(SyncReport)),
    (status = FORBIDDEN, body = ApiError),
))]
pub async fn sync(state: GetState, permissions: GetPermissionManager, user: GetUser) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.allocations")?;
    limit(&state, "cloud", CLOUD_LIMIT, user.uuid).await?;
    ApiResponse::new_serialized(networking::sync(&state.database).await?).ok()
}

#[derive(ToSchema, Serialize)]
pub struct PoolCreated {
    uuid: uuid::Uuid,
    /// New allocations made for the range (ports that already existed are kept as they were).
    created: u64,
}

#[utoipa::path(post, path = "/pools", responses(
    (status = OK, body = inline(PoolCreated)),
    (status = BAD_REQUEST, body = ApiError),
    (status = CONFLICT, body = ApiError),
    (status = FORBIDDEN, body = ApiError),
    (status = NOT_FOUND, body = ApiError),
), request_body = inline(PoolInput))]
pub async fn create_pool(
    state: GetState,
    permissions: GetPermissionManager,
    user: GetUser,
    activity_logger: GetAdminActivityLogger,
    shared::Payload(data): shared::Payload<PoolInput>,
) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.allocations")?;
    limit(&state, "write", WRITE_LIMIT, user.uuid).await?;
    let (uuid, created) = match networking::create_pool(&state.database, &data).await {
        Ok(x) => x,
        Err(f) => return refused(f),
    };
    let detail = serde_json::json!({
        "pool": uuid, "name": data.name.trim(), "node": data.node_uuid, "ip": data.ip.trim(),
        "start_port": data.start_port, "end_port": data.end_port, "created": created,
    });
    activity_logger.log("h0rizon:networking.pool.create", detail.clone()).await;
    networking::event(
        &state.database,
        "info",
        format!("Pool “{}” made: ports {}–{}, {created} new allocations", data.name.trim(), data.start_port, data.end_port),
        detail,
    )
    .await;
    networking::WAKE.notify_one();
    ApiResponse::new_serialized(PoolCreated { uuid, created }).ok()
}

#[derive(ToSchema, Serialize)]
pub struct PoolUpdated {
    /// Allocations made again when the pool was switched back on.
    created: u64,
}

#[utoipa::path(patch, path = "/pools/{pool}", responses(
    (status = OK, body = inline(PoolUpdated)),
    (status = BAD_REQUEST, body = ApiError),
    (status = CONFLICT, body = ApiError),
    (status = FORBIDDEN, body = ApiError),
    (status = NOT_FOUND, body = ApiError),
), params(("pool" = uuid::Uuid, description = "The pool ID")), request_body = inline(PoolPatch))]
pub async fn update_pool(
    state: GetState,
    permissions: GetPermissionManager,
    user: GetUser,
    activity_logger: GetAdminActivityLogger,
    Path(pool): Path<uuid::Uuid>,
    shared::Payload(data): shared::Payload<PoolPatch>,
) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.allocations")?;
    limit(&state, "write", WRITE_LIMIT, user.uuid).await?;
    let created = match networking::update_pool(&state.database, pool, &data).await {
        Ok(x) => x,
        Err(f) => return refused(f),
    };
    let detail = serde_json::json!({ "pool": pool, "enabled": data.enabled, "name": data.name, "ip_alias": data.ip_alias });
    activity_logger.log("h0rizon:networking.pool.update", detail.clone()).await;
    if let Some(on) = data.enabled {
        networking::event(
            &state.database,
            "info",
            if on { "Pool switched on".to_string() } else { "Pool switched off: its ports close, servers keep their allocations".to_string() },
            detail,
        )
        .await;
        networking::WAKE.notify_one();
    }
    ApiResponse::new_serialized(PoolUpdated { created }).ok()
}

#[derive(ToSchema, Serialize)]
pub struct PoolDeleted {
    /// Unused allocations removed from the range.
    removed: u64,
}

#[utoipa::path(delete, path = "/pools/{pool}", responses(
    (status = OK, body = inline(PoolDeleted)),
    (status = FORBIDDEN, body = ApiError),
    (status = NOT_FOUND, body = ApiError),
), params(("pool" = uuid::Uuid, description = "The pool ID")))]
pub async fn delete_pool(
    state: GetState,
    permissions: GetPermissionManager,
    user: GetUser,
    activity_logger: GetAdminActivityLogger,
    Path(pool): Path<uuid::Uuid>,
) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.allocations")?;
    limit(&state, "write", WRITE_LIMIT, user.uuid).await?;
    let removed = match networking::delete_pool(&state.database, pool).await {
        Ok(x) => x,
        Err(f) => return refused(f),
    };
    let detail = serde_json::json!({ "pool": pool, "removed": removed });
    activity_logger.log("h0rizon:networking.pool.delete", detail.clone()).await;
    networking::event(&state.database, "info", format!("Pool deleted, {removed} unused allocations removed"), detail).await;
    networking::WAKE.notify_one();
    ApiResponse::new_serialized(PoolDeleted { removed }).ok()
}

#[derive(ToSchema, Serialize)]
pub struct ExceptionCreated {
    uuid: uuid::Uuid,
}

#[utoipa::path(post, path = "/exceptions", responses(
    (status = OK, body = inline(ExceptionCreated)),
    (status = BAD_REQUEST, body = ApiError),
    (status = CONFLICT, body = ApiError),
    (status = FORBIDDEN, body = ApiError),
    (status = NOT_FOUND, body = ApiError),
), request_body = inline(ExceptionInput))]
pub async fn create_exception(
    state: GetState,
    permissions: GetPermissionManager,
    user: GetUser,
    activity_logger: GetAdminActivityLogger,
    shared::Payload(data): shared::Payload<ExceptionInput>,
) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.allocations")?;
    limit(&state, "write", WRITE_LIMIT, user.uuid).await?;
    let uuid = match networking::create_exception(&state.database, &data).await {
        Ok(x) => x,
        Err(f) => return refused(f),
    };
    let detail = serde_json::json!({ "exception": uuid, "node": data.node_uuid, "ip": data.ip.trim(), "port": data.port, "reason": data.reason });
    activity_logger.log("h0rizon:networking.exception.create", detail.clone()).await;
    networking::event(&state.database, "info", format!("Exception asked for: port {} ({})", data.port, if networking::MAIL_PORTS.contains(&data.port) { "TCP" } else { "TCP and UDP" }), detail).await;
    networking::WAKE.notify_one();
    ApiResponse::new_serialized(ExceptionCreated { uuid }).ok()
}

#[derive(ToSchema, Serialize)]
pub struct Done {
    ok: bool,
}

#[utoipa::path(delete, path = "/exceptions/{exception}", responses(
    (status = OK, body = inline(Done)),
    (status = CONFLICT, body = ApiError),
    (status = FORBIDDEN, body = ApiError),
    (status = NOT_FOUND, body = ApiError),
), params(("exception" = uuid::Uuid, description = "The exception ID")))]
pub async fn delete_exception(
    state: GetState,
    permissions: GetPermissionManager,
    user: GetUser,
    activity_logger: GetAdminActivityLogger,
    Path(exception): Path<uuid::Uuid>,
) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.allocations")?;
    limit(&state, "write", WRITE_LIMIT, user.uuid).await?;
    if let Err(f) = networking::delete_exception(&state.database, exception).await {
        return refused(f);
    }
    let detail = serde_json::json!({ "exception": exception });
    activity_logger.log("h0rizon:networking.exception.delete", detail.clone()).await;
    networking::event(&state.database, "info", "Exception removed; its port closes on the next sync", detail).await;
    networking::WAKE.notify_one();
    ApiResponse::new_serialized(Done { ok: true }).ok()
}

#[derive(Deserialize, utoipa::IntoParams)]
pub struct ActivityQuery {
    /// Events older than this id (for "Show older").
    before: Option<i64>,
}

#[derive(ToSchema, Serialize)]
pub struct ActivityResponse {
    events: Vec<networking::Event>,
}

#[utoipa::path(get, path = "/activity", responses(
    (status = OK, body = inline(ActivityResponse)),
    (status = FORBIDDEN, body = ApiError),
), params(ActivityQuery))]
pub async fn activity(
    state: GetState,
    permissions: GetPermissionManager,
    Query(q): Query<ActivityQuery>,
) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.read")?;
    ApiResponse::new_serialized(ActivityResponse { events: networking::events(&state.database, q.before, 50).await? }).ok()
}

#[derive(ToSchema, Serialize)]
pub struct PickedAllocation {
    uuid: uuid::Uuid,
    ip: String,
    ip_alias: Option<String>,
    port: i32,
}

#[derive(ToSchema, Serialize)]
pub struct PickResponse {
    /// false when the node has no enabled pool (callers keep their own choice).
    pools: bool,
    /// A random free pool port; null when every pool port is taken.
    allocation: Option<PickedAllocation>,
}

/// For Admin › Create server: a random free port from the node's pools.
#[utoipa::path(get, path = "/nodes/{node}/pick", responses(
    (status = OK, body = inline(PickResponse)),
    (status = FORBIDDEN, body = ApiError),
), params(("node" = uuid::Uuid, description = "The node ID")))]
pub async fn pick(state: GetState, permissions: GetPermissionManager, Path(node): Path<uuid::Uuid>) -> ApiResponseResult {
    permissions.has_admin_permission("nodes.read")?;
    let (pools, allocation) = match networking::pick(&state.database, node).await? {
        networking::Pick::NoPools => (false, None),
        networking::Pick::Full => (true, None),
        networking::Pick::Found(uuid) => {
            let r = sqlx::query("SELECT host(ip) AS ip, ip_alias, port FROM node_allocations WHERE uuid = $1")
                .bind(uuid)
                .fetch_one(state.database.read())
                .await?;
            (true, Some(PickedAllocation { uuid, ip: r.try_get("ip")?, ip_alias: r.try_get("ip_alias")?, port: r.try_get("port")? }))
        }
    };
    ApiResponse::new_serialized(PickResponse { pools, allocation }).ok()
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .routes(routes!(overview))
        .routes(routes!(put_settings))
        .routes(routes!(test))
        .routes(routes!(sync))
        .routes(routes!(create_pool))
        .routes(routes!(update_pool, delete_pool))
        .routes(routes!(create_exception))
        .routes(routes!(delete_exception))
        .routes(routes!(activity))
        .routes(routes!(pick))
        .with_state(state.clone())
}
