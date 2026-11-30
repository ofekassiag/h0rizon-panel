//! Marketplace moderation, phase 3 (owner 2026-11-30, D-046; `market::moderation`).
//! Admin `/api/admin/h0rizon/market/…` (`settings.read` to look, `settings.update` to act; every action writes an
//! `h0_market_events` "moderate" row, which the audit feed reads, and an admin activity-log entry):
//! - `GET moderation` held reviews, review bans, blocked add-ons and the rules; `PUT moderation/rules`
//! - `GET audit?before=` moderation and Discover changes, newest first
//! - `POST reviews/{id}/publish` (a held review), `POST reviews/{id}/ban` (hide it and stop its author reviewing),
//!   `DELETE review-bans/{uuid}`
//! - `POST blocked` / `DELETE blocked/{provider}/{project}` (a whole-project `malicious` flag)
//!
//! Client `GET /api/client/h0rizon/market/review-rules`: the rules players may know (no word list).

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod admin {
    use axum::{
        extract::{Path, Query},
        http::StatusCode,
    };
    use serde::Deserialize;
    use serde_json::{Value, json};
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
        community::validate,
        engine::{
            service::{bad, err},
            store as engine_store,
        },
        moderation::{self, BlockInput, Rules},
    };

    async fn record(state: &GetState, user: uuid::Uuid, logger: &GetAdminActivityLogger, action: &str, detail: Value) {
        engine_store::event(&state.database, user, None, None, None, "moderate", detail.clone(), action, None).await;
        logger.log("h0rizon:market.moderate", detail).await;
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = FORBIDDEN, body = ApiError)))]
    pub async fn overview(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        ApiResponse::new_serialized(json!({
            "held": moderation::held(&state.database).await?,
            "bans": moderation::bans(&state.database).await?,
            "blocked": moderation::blocked(&state.database).await?,
            "rules": moderation::rules(&state.database).await?,
        }))
        .ok()
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)), request_body = inline(Rules))]
    pub async fn put_rules(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(d): shared::Payload<Rules>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let rules = moderation::validate_rules(d).map_err(bad)?;
        moderation::put_rules(&state.database, &rules, user.uuid).await?;
        let mut detail = rules.public();
        detail["words"] = json!(rules.words.len());
        record(&state, user.uuid, &activity_logger, "rules", detail).await;
        ApiResponse::new_serialized(json!({ "rules": rules })).ok()
    }

    #[derive(Deserialize)]
    pub struct AuditQuery {
        before: Option<i64>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = FORBIDDEN, body = ApiError)))]
    pub async fn audit(state: GetState, permissions: GetPermissionManager, Query(q): Query<AuditQuery>) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        let entries = moderation::audit(&state.database, q.before.filter(|b| *b > 0), 100).await?;
        ApiResponse::new_serialized(json!({ "entries": entries })).ok()
    }

    fn review_id(id: &str) -> Result<uuid::Uuid, ApiResponse> {
        uuid::Uuid::parse_str(id).map_err(|_| bad("invalid review id"))
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn publish(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path(id): Path<String>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let id = review_id(&id)?;
        let Some((provider, project)) = moderation::publish_held(&state.database, id).await? else {
            return Err(err(StatusCode::NOT_FOUND, "no held review with that id"));
        };
        record(&state, user.uuid, &activity_logger, "publish_review", json!({"review": id, "provider": provider, "project_id": project})).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct ReasonPayload {
        reason: String,
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)), request_body = inline(ReasonPayload))]
    pub async fn ban(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path(id): Path<String>,
        shared::Payload(d): shared::Payload<ReasonPayload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let id = review_id(&id)?;
        let reason = validate::one_line(&d.reason, 1, 500, "the reason").map_err(bad)?;
        match moderation::review_author(&state.database, id).await? {
            None => return Err(err(StatusCode::NOT_FOUND, "review not found")),
            Some(a) if a == user.uuid => return Err(bad("you can't stop yourself from reviewing")),
            Some(_) => {}
        }
        let Some((author, provider, project)) = moderation::ban_author(&state.database, id, user.uuid, &reason).await? else {
            return Err(err(StatusCode::NOT_FOUND, "review not found"));
        };
        record(&state, user.uuid, &activity_logger, "ban_reviewer", json!({"review": id, "user": author, "provider": provider, "project_id": project, "reason": reason})).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn unban(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path(uuid): Path<String>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let who = uuid::Uuid::parse_str(&uuid).map_err(|_| bad("invalid user"))?;
        if !moderation::unban(&state.database, who).await? {
            return Err(err(StatusCode::NOT_FOUND, "they aren't stopped from reviewing"));
        }
        record(&state, user.uuid, &activity_logger, "unban_reviewer", json!({"user": who})).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)), request_body = inline(BlockInput))]
    pub async fn block(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(d): shared::Payload<BlockInput>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        validate::listing(&d.provider, &d.project_id).map_err(bad)?;
        let b = BlockInput {
            title: validate::one_line(&d.title, 1, 120, "the name").map_err(bad)?,
            reason: validate::one_line(&d.reason, 1, 500, "the reason").map_err(bad)?,
            ..d
        };
        moderation::block(&state.database, &b, user.uuid).await?;
        record(&state, user.uuid, &activity_logger, "block", json!({"provider": b.provider, "project_id": b.project_id, "title": b.title, "reason": b.reason})).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn unblock(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path((provider, project)): Path<(String, String)>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        validate::listing(&provider, &project).map_err(bad)?;
        let Some(title) = moderation::unblock(&state.database, &provider, &project).await? else {
            return Err(err(StatusCode::NOT_FOUND, "that isn't blocked"));
        };
        record(&state, user.uuid, &activity_logger, "unblock", json!({"provider": provider, "project_id": project, "title": title})).await;
        ApiResponse::new_serialized(json!({})).ok()
    }
}

mod client {
    use shared::{
        GetState,
        models::user::GetUser,
        response::{ApiResponse, ApiResponseResult},
    };

    use crate::market::moderation;

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)))]
    pub async fn rules(state: GetState, _user: GetUser) -> ApiResponseResult {
        let r = moderation::rules(&state.database).await?;
        ApiResponse::new_serialized(serde_json::json!({ "rules": r.public() })).ok()
    }
}

pub fn admin_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/market/moderation", r(OpenApiRouter::new().routes(routes!(admin::overview))))
        .nest("/market/moderation/rules", r(OpenApiRouter::new().routes(routes!(admin::put_rules))))
        .nest("/market/audit", r(OpenApiRouter::new().routes(routes!(admin::audit))))
        .nest("/market/reviews/{id}/publish", r(OpenApiRouter::new().routes(routes!(admin::publish))))
        .nest("/market/reviews/{id}/ban", r(OpenApiRouter::new().routes(routes!(admin::ban))))
        .nest("/market/review-bans/{uuid}", r(OpenApiRouter::new().routes(routes!(admin::unban))))
        .nest("/market/blocked", r(OpenApiRouter::new().routes(routes!(admin::block))))
        .nest("/market/blocked/{provider}/{project}", r(OpenApiRouter::new().routes(routes!(admin::unblock))))
        .with_state(state.clone())
}

pub fn client_router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new().nest("/market/review-rules", OpenApiRouter::new().routes(routes!(client::rules)).with_state(state.clone()))
}
