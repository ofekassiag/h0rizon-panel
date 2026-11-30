//! Community routes (extension v0.9, docs/marketplace-api-presets-community.md "Community"):
//! client `/api/client/h0rizon/market/…` reviews, reports, publishers, collections (any signed-in user; every
//! write rate-limited per user), admin `/api/admin/h0rizon/market/{reviews,publishers,reports}/…` (`settings.update`;
//! each action writes an `h0_market_events` row and an admin activity-log entry). The queue and preset moderation
//! are in `routes::presets`.

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod client {
    use axum::{
        extract::{Path, Query},
        http::{HeaderMap, StatusCode},
    };
    use serde::Deserialize;
    use serde_json::{Value, json};
    use shared::{
        ApiError, GetState,
        models::user::{GetPermissionManager, GetUser},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use super::super::presets::common::{idem_get, idem_key, idem_set};
    use crate::market::{
        community::{
            store,
            validate::{self, ItemIn},
        },
        engine::{
            service::{bad, err},
            store as engine_store,
        },
        moderation,
        presets::{self, service::viewer},
    };

    const REVIEWS_PAGE: i64 = 20;

    fn valid_listing(provider: &str, project: &str) -> Result<(), ApiResponse> {
        validate::listing(provider, project).map_err(bad)
    }

    /// A local listing must be a preset the viewer can see.
    async fn check_local(state: &GetState, permissions: &shared::models::user::PermissionManager, user: uuid::Uuid, provider: &str, project: &str) -> Result<Option<presets::store::PresetRow>, ApiResponse> {
        if provider != "local" {
            return Ok(None);
        }
        let v = viewer(permissions, user);
        Ok(Some(presets::service::visible(state, project, &v).await?))
    }

    #[derive(Deserialize)]
    pub struct OffsetQuery {
        offset: Option<i64>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn reviews(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        Path((provider, project)): Path<(String, String)>,
        Query(q): Query<OffsetQuery>,
    ) -> ApiResponseResult {
        valid_listing(&provider, &project)?;
        check_local(&state, &permissions, user.uuid, &provider, &project).await?;
        let (avg, count, dist) = validate::summary(&store::review_counts(&state.database, &provider, &project).await?);
        let rows = store::reviews(&state.database, &provider, &project, user.uuid, q.offset.unwrap_or(0).clamp(0, 10_000), REVIEWS_PAGE).await?;
        ApiResponse::new_serialized(json!({
            "summary": {"avg": avg, "count": count, "dist": dist},
            "reviews": rows.iter().map(|r| r.to_json(user.uuid)).collect::<Vec<_>>(),
        }))
        .ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct ReviewPayload {
        rating: i64,
        #[serde(default)]
        body: String,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError), (status = TOO_MANY_REQUESTS, body = ApiError)), request_body = inline(ReviewPayload))]
    pub async fn put_review(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        Path((provider, project)): Path<(String, String)>,
        shared::Payload(d): shared::Payload<ReviewPayload>,
    ) -> ApiResponseResult {
        valid_listing(&provider, &project)?;
        let (rating, body) = validate::review(d.rating, &d.body).map_err(bad)?;
        if let Some(p) = check_local(&state, &permissions, user.uuid, &provider, &project).await?
            && p.publisher_uuid == user.uuid
        {
            return Err(err(StatusCode::FORBIDDEN, "you can't review your own preset"));
        }
        if moderation::banned(&state.database, user.uuid).await? {
            return Err(err(StatusCode::FORBIDDEN, "a moderator stopped you from posting reviews on this panel"));
        }
        state.cache.ratelimit("h0rizon/reviews", 10, 3600, user.uuid.to_string()).await?;
        let rules = moderation::rules(&state.database).await?;
        let verified = store::verified_install(&state.database, &provider, &project, user.uuid).await?;
        if rules.installed_only && !verified {
            return Err(err(StatusCode::FORBIDDEN, "only people who installed it through this panel can review it"));
        }
        let held = moderation::hold_reason(&rules, &body);
        if store::upsert_review(&state.database, &provider, &project, user.uuid, rating, &body, verified, held.as_deref()).await?.is_none() {
            return Err(err(StatusCode::FORBIDDEN, "your review of this listing was hidden by a moderator"));
        }
        let outcome = if held.is_some() { "held" } else { "saved" };
        engine_store::event(&state.database, user.uuid, None, None, None, "review", json!({"provider": provider, "project_id": project, "rating": rating}), outcome, None).await;
        let r = store::my_review(&state.database, &provider, &project, user.uuid).await?.ok_or_else(|| err(StatusCode::NOT_FOUND, "review not found"))?;
        ApiResponse::new_serialized(json!({ "review": r.to_json(user.uuid) })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn delete_review(state: GetState, user: GetUser, Path((provider, project)): Path<(String, String)>) -> ApiResponseResult {
        valid_listing(&provider, &project)?;
        state.cache.ratelimit("h0rizon/reviews", 10, 3600, user.uuid.to_string()).await?;
        if !store::delete_review(&state.database, &provider, &project, user.uuid).await? {
            return Err(err(StatusCode::NOT_FOUND, "you haven't reviewed this"));
        }
        engine_store::event(&state.database, user.uuid, None, None, None, "review", json!({"provider": provider, "project_id": project}), "deleted", None).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct ReportPayload {
        target_kind: String,
        target_ref: String,
        reason: String,
        #[serde(default)]
        body: String,
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = TOO_MANY_REQUESTS, body = ApiError)), request_body = inline(ReportPayload))]
    pub async fn report(state: GetState, user: GetUser, shared::Payload(d): shared::Payload<ReportPayload>) -> ApiResponseResult {
        let (target, body) = validate::report(&d.target_kind, &d.target_ref, &d.reason, &d.body).map_err(bad)?;
        state.cache.ratelimit("h0rizon/reports", 1, 60, user.uuid.to_string()).await?;
        let id = store::insert_report(&state.database, &d.target_kind, &target, user.uuid, &d.reason, &body).await?;
        engine_store::event(&state.database, user.uuid, None, None, None, "report", json!({"report": id, "target_kind": d.target_kind, "target_ref": target, "reason": d.reason}), "open", None).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn publisher(state: GetState, permissions: GetPermissionManager, user: GetUser, Path(uuid): Path<String>) -> ApiResponseResult {
        let id = uuid::Uuid::parse_str(&uuid).map_err(|_| bad("invalid publisher"))?;
        let v = viewer(&permissions, user.uuid);
        let Some(p) = store::publisher(&state.database, id).await? else { return Err(err(StatusCode::NOT_FOUND, "publisher not found")) };
        if p.suspended && !v.moderator && id != user.uuid {
            return Err(err(StatusCode::NOT_FOUND, "publisher not found"));
        }
        let rows = presets::store::by_publisher(&state.database, id).await?;
        let cards = presets::service::cards(&state, &rows, &v).await?;
        let mut pj = p.to_json();
        if v.moderator {
            pj["suspended"] = json!(p.suspended);
        }
        // v1.2: releases and "On your servers"
        let releases = store::releases(&state.database, id).await?;
        let on_your_servers = store::presets_on_my_servers(&state.database, user.uuid, id).await?;
        ApiResponse::new_serialized(json!({ "publisher": pj, "presets": cards, "releases": releases, "on_your_servers": on_your_servers })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct PublisherPayload {
        display_name: String,
        #[serde(default)]
        bio: String,
        /// v1.2: when none of these four is sent all are kept; when any is sent, the ones left out are cleared.
        /// Links: ≤5 `{label, url}` (https).
        links: Option<Vec<validate::LinkIn>>,
        location: Option<String>,
        languages: Option<Vec<String>>,
        /// Display names (not accounts), ≤10.
        team: Option<Vec<String>>,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)), request_body = inline(PublisherPayload))]
    pub async fn put_me(state: GetState, user: GetUser, shared::Payload(d): shared::Payload<PublisherPayload>) -> ApiResponseResult {
        let (name, bio) = validate::publisher(&d.display_name, &d.bio).map_err(bad)?;
        let extra = if d.links.is_some() || d.location.is_some() || d.languages.is_some() || d.team.is_some() {
            Some(
                validate::publisher_extra(
                    d.links.as_deref().unwrap_or_default(),
                    d.location.as_deref().unwrap_or_default(),
                    d.languages.as_deref().unwrap_or_default(),
                    d.team.as_deref().unwrap_or_default(),
                )
                .map_err(bad)?,
            )
        } else {
            None
        };
        state.cache.ratelimit("h0rizon/publisher", 10, 3600, user.uuid.to_string()).await?;
        store::upsert_publisher(&state.database, user.uuid, &name, &bio, extra.as_ref()).await?;
        let p = store::publisher(&state.database, user.uuid).await?.ok_or_else(|| err(StatusCode::NOT_FOUND, "publisher not found"))?;
        ApiResponse::new_serialized(json!({ "publisher": p.to_json() })).ok()
    }

    /* ---------------- collections ---------------- */

    #[derive(Deserialize)]
    pub struct CollectionsQuery {
        mine: Option<bool>,
        public: Option<bool>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)))]
    pub async fn collections(state: GetState, user: GetUser, Query(q): Query<CollectionsQuery>) -> ApiResponseResult {
        let mine = q.mine.unwrap_or(false) || !q.public.unwrap_or(false);
        let rows = store::collections(&state.database, user.uuid, mine).await?;
        ApiResponse::new_serialized(json!({ "collections": rows.iter().map(|c| c.to_json(user.uuid)).collect::<Vec<_>>() })).ok()
    }

    async fn visible_collection(state: &GetState, permissions: &shared::models::user::PermissionManager, user: uuid::Uuid, id: &str) -> Result<store::CollectionRow, ApiResponse> {
        let id = uuid::Uuid::parse_str(id).map_err(|_| err(StatusCode::NOT_FOUND, "collection not found"))?;
        match store::collection(&state.database, user, id).await? {
            Some(c) if c.public || c.owner == user || viewer(permissions, user).moderator => Ok(c),
            _ => Err(err(StatusCode::NOT_FOUND, "collection not found")),
        }
    }

    async fn collection_json(state: &GetState, c: &store::CollectionRow, user: uuid::Uuid) -> Result<Value, ApiResponse> {
        let mut j = c.to_json(user);
        j["items"] = json!(store::items(&state.database, c.id).await?);
        Ok(j)
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn get_collection(state: GetState, permissions: GetPermissionManager, user: GetUser, Path(id): Path<String>) -> ApiResponseResult {
        let c = visible_collection(&state, &permissions, user.uuid, &id).await?;
        ApiResponse::new_serialized(json!({ "collection": collection_json(&state, &c, user.uuid).await? })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct CollectionPayload {
        name: String,
        #[serde(default)]
        description: String,
        #[serde(default)]
        public: bool,
        #[serde(default)]
        items: Vec<ItemIn>,
    }

    #[utoipa::path(post, path = "/", responses((status = CREATED, body = Value), (status = BAD_REQUEST, body = ApiError)), request_body = inline(CollectionPayload))]
    pub async fn create_collection(state: GetState, user: GetUser, headers: HeaderMap, shared::Payload(d): shared::Payload<CollectionPayload>) -> ApiResponseResult {
        let key = idem_key(&headers)?;
        if let Some(id) = idem_get(&state, "collection", user.uuid, key.as_deref()).await
            && let Some(c) = store::collection(&state.database, user.uuid, id).await?
        {
            return ApiResponse::new_serialized(json!({ "collection": collection_json(&state, &c, user.uuid).await? })).ok();
        }
        let out = validate::collection(&d.name, &d.description, &d.items).map_err(bad)?;
        state.cache.ratelimit("h0rizon/collections", 30, 60, user.uuid.to_string()).await?;
        if store::count_collections(&state.database, user.uuid).await? >= validate::MAX_COLLECTIONS {
            return Err(err(StatusCode::CONFLICT, format!("you can have at most {} collections", validate::MAX_COLLECTIONS)));
        }
        let id = store::create_collection(&state.database, user.uuid, &out, d.public).await?;
        idem_set(&state, "collection", user.uuid, key.as_deref(), id).await;
        let c = store::collection(&state.database, user.uuid, id).await?.ok_or_else(|| err(StatusCode::NOT_FOUND, "collection not found"))?;
        ApiResponse::new_serialized(json!({ "collection": collection_json(&state, &c, user.uuid).await? })).with_status(StatusCode::CREATED).ok()
    }

    async fn own_collection(state: &GetState, user: uuid::Uuid, id: &str) -> Result<store::CollectionRow, ApiResponse> {
        let id = uuid::Uuid::parse_str(id).map_err(|_| err(StatusCode::NOT_FOUND, "collection not found"))?;
        match store::collection(&state.database, user, id).await? {
            Some(c) if c.owner == user => Ok(c),
            Some(c) if c.public => Err(err(StatusCode::FORBIDDEN, "only the owner can change this collection")),
            _ => Err(err(StatusCode::NOT_FOUND, "collection not found")),
        }
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = FORBIDDEN, body = ApiError)), request_body = inline(CollectionPayload))]
    pub async fn put_collection(state: GetState, user: GetUser, Path(id): Path<String>, shared::Payload(d): shared::Payload<CollectionPayload>) -> ApiResponseResult {
        let c = own_collection(&state, user.uuid, &id).await?;
        let out = validate::collection(&d.name, &d.description, &d.items).map_err(bad)?;
        state.cache.ratelimit("h0rizon/collections", 30, 60, user.uuid.to_string()).await?;
        store::update_collection(&state.database, c.id, &out, d.public).await?;
        let c = store::collection(&state.database, user.uuid, c.id).await?.ok_or_else(|| err(StatusCode::NOT_FOUND, "collection not found"))?;
        ApiResponse::new_serialized(json!({ "collection": collection_json(&state, &c, user.uuid).await? })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = FORBIDDEN, body = ApiError)))]
    pub async fn delete_collection(state: GetState, user: GetUser, Path(id): Path<String>) -> ApiResponseResult {
        let c = own_collection(&state, user.uuid, &id).await?;
        store::delete_collection(&state.database, c.id).await?;
        ApiResponse::new_serialized(json!({})).ok()
    }

    async fn set_follow(state: &GetState, permissions: &shared::models::user::PermissionManager, user: uuid::Uuid, id: &str, on: bool) -> ApiResponseResult {
        let c = visible_collection(state, permissions, user, id).await?;
        state.cache.ratelimit("h0rizon/collections", 30, 60, user.to_string()).await?;
        store::follow(&state.database, c.id, user, on).await?;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn follow(state: GetState, permissions: GetPermissionManager, user: GetUser, Path(id): Path<String>) -> ApiResponseResult {
        set_follow(&state, &permissions, user.uuid, &id, true).await
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn unfollow(state: GetState, permissions: GetPermissionManager, user: GetUser, Path(id): Path<String>) -> ApiResponseResult {
        set_follow(&state, &permissions, user.uuid, &id, false).await
    }
}

mod admin {
    use axum::{extract::Path, http::StatusCode};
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
        community::{store, validate},
        engine::{
            service::{bad, err},
            store as engine_store,
        },
    };

    #[derive(ToSchema, Deserialize, Default)]
    pub struct ReasonPayload {
        reason: Option<String>,
    }

    fn reason(r: Option<String>, required: bool) -> Result<Option<String>, ApiResponse> {
        let r = r.map(|r| validate::body(&r, 1000, "the reason")).transpose().map_err(bad)?.filter(|r| !r.is_empty());
        if required && r.is_none() {
            return Err(bad("give a reason"));
        }
        Ok(r)
    }

    async fn record(state: &GetState, user: uuid::Uuid, logger: &GetAdminActivityLogger, action: &str, detail: Value) {
        engine_store::event(&state.database, user, None, None, None, "moderate", detail.clone(), action, None).await;
        logger.log("h0rizon:market.moderate", detail).await;
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)), request_body = inline(ReasonPayload))]
    pub async fn hide_review(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path(id): Path<String>,
        shared::Payload(d): shared::Payload<ReasonPayload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let id = uuid::Uuid::parse_str(&id).map_err(|_| bad("invalid review id"))?;
        let r = reason(d.reason, true)?.unwrap_or_default();
        let Some((provider, project)) = store::hide_review(&state.database, id, user.uuid, &r).await? else { return Err(err(StatusCode::NOT_FOUND, "review not found")) };
        record(&state, user.uuid, &activity_logger, "hide_review", json!({"review": id, "provider": provider, "project_id": project, "reason": r})).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)), request_body = inline(ReasonPayload))]
    pub async fn moderate_publisher(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path((uuid, action)): Path<(String, String)>,
        shared::Payload(d): shared::Payload<ReasonPayload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let id = uuid::Uuid::parse_str(&uuid).map_err(|_| bad("invalid publisher"))?;
        if !["verify", "unverify", "suspend", "unsuspend"].contains(&action.as_str()) {
            return Err(err(StatusCode::NOT_FOUND, "unknown action"));
        }
        if id == user.uuid && action == "suspend" {
            return Err(bad("you can't suspend yourself"));
        }
        let r = reason(d.reason, action == "suspend")?;
        if store::publisher(&state.database, id).await?.is_none() || !store::moderate_publisher(&state.database, id, &action, r.as_deref()).await? {
            return Err(err(StatusCode::NOT_FOUND, "publisher not found"));
        }
        record(&state, user.uuid, &activity_logger, &format!("{action}_publisher"), json!({"publisher": id, "action": action, "reason": r})).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct ResolvePayload {
        resolution: String,
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)), request_body = inline(ResolvePayload))]
    pub async fn resolve_report(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path(id): Path<String>,
        shared::Payload(d): shared::Payload<ResolvePayload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let id = uuid::Uuid::parse_str(&id).map_err(|_| bad("invalid report id"))?;
        let resolution = validate::one_line(&d.resolution, 1, 500, "the resolution").map_err(bad)?;
        if !store::resolve_report(&state.database, id, user.uuid, &resolution).await? {
            return Err(err(StatusCode::NOT_FOUND, "no open report with that id"));
        }
        record(&state, user.uuid, &activity_logger, "resolve_report", json!({"report": id, "resolution": resolution})).await;
        ApiResponse::new_serialized(json!({})).ok()
    }
}

pub fn client_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/market/{provider}/projects/{project}/reviews", r(OpenApiRouter::new().routes(routes!(client::reviews))))
        .nest("/market/{provider}/projects/{project}/reviews/mine", r(OpenApiRouter::new().routes(routes!(client::put_review, client::delete_review))))
        .nest("/market/reports", r(OpenApiRouter::new().routes(routes!(client::report))))
        .nest("/market/publishers/me", r(OpenApiRouter::new().routes(routes!(client::put_me))))
        .nest("/market/publishers/{uuid}", r(OpenApiRouter::new().routes(routes!(client::publisher))))
        .nest("/market/collections", r(OpenApiRouter::new().routes(routes!(client::collections, client::create_collection))))
        .nest("/market/collections/{id}", r(OpenApiRouter::new().routes(routes!(client::get_collection, client::put_collection, client::delete_collection))))
        .nest("/market/collections/{id}/follow", r(OpenApiRouter::new().routes(routes!(client::follow, client::unfollow))))
        .with_state(state.clone())
}

pub fn admin_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/market/reviews/{id}/hide", r(OpenApiRouter::new().routes(routes!(admin::hide_review))))
        .nest("/market/publishers/{uuid}/{action}", r(OpenApiRouter::new().routes(routes!(admin::moderate_publisher))))
        .nest("/market/reports/{id}/resolve", r(OpenApiRouter::new().routes(routes!(admin::resolve_report))))
        .with_state(state.clone())
}

#[cfg(test)]
mod tests {
    /// The merged client and admin path tables (v0.7 market + v0.8 presets + v0.9 community) must not conflict in
    /// axum's matcher (a conflict panics when the panel builds its router).
    #[test]
    fn route_tables_do_not_conflict() {
        let client = [
            "/market/providers", "/market/{provider}/search", "/market/{provider}/projects/{project}/versions", "/market/categories",
            "/market/home", "/market/flags/check", "/market/{provider}/projects/{project}", "/market/{provider}/authors/{author}",
            "/market/library", "/market/library/history", "/market/presets", "/market/presets/mine", "/market/presets/config-suggestions",
            "/market/presets/{preset}", "/market/presets/{preset}/versions", "/market/presets/{preset}/versions/{version}",
            "/market/presets/{preset}/submit", "/market/presets/{preset}/remix", "/market/{provider}/projects/{project}/reviews",
            "/market/{provider}/projects/{project}/reviews/mine", "/market/reports", "/market/publishers/me", "/market/publishers/{uuid}",
            "/market/collections", "/market/collections/{id}", "/market/collections/{id}/follow",
            // phase 3 moderation
            "/market/review-rules",
            // v1.0 extras
            "/notifications", "/notifications/read", "/market/follows", "/market/{provider}/authors/{author}/follow",
            // Marketplace prototype social (routes::social)
            "/market/social", "/market/watches", "/market/{provider}/projects/{project}/social", "/market/{provider}/projects/{project}/vote",
            "/market/{provider}/projects/{project}/watch", "/market/{provider}/projects/{project}/together",
            "/market/{provider}/projects/{project}/collections", "/market/collections/{id}/items",
            "/market/collections/{id}/items/{provider}/{project}",
        ];
        let admin = [
            "/market/curseforge", "/market/sources", "/market/featured", "/market/flags", "/market/queue", "/market/presets/{preset}/{action}",
            "/market/reviews/{id}/hide", "/market/publishers/{uuid}/{action}", "/market/reports/{id}/resolve",
            "/market/moderation", "/market/moderation/rules", "/market/audit", "/market/reviews/{id}/publish", "/market/reviews/{id}/ban",
            "/market/review-bans/{uuid}", "/market/blocked", "/market/blocked/{provider}/{project}",
        ];
        for set in [&client[..], &admin[..]] {
            let mut r: axum::Router = axum::Router::new();
            for p in set {
                r = r.route(p, axum::routing::get(|| async {}));
            }
            drop(r);
        }
    }
}
