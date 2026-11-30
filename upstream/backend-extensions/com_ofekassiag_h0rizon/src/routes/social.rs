//! Marketplace social routes (Marketplace prototype, D-046; `market::social`), client
//! `/api/client/h0rizon/market/…`, any signed-in user, only their own rows are written:
//! - `GET social?items=p:id,…` (≤100) and `GET {provider}/projects/{project}/social`: score, up, down, my_vote,
//!   watchers, watching,
//! - `PUT|DELETE {provider}/projects/{project}/vote` (`{value: 1|-1}`),
//! - `PUT|DELETE {provider}/projects/{project}/watch` (`{category, title?, icon_url?}`), `GET watches`,
//! - `GET {provider}/projects/{project}/together`: add-ons most often installed beside it (counts only, over the
//!   caller's servers; the whole panel for full admins),
//! - collections, one item at a time: `GET {provider}/projects/{project}/collections` (mine, with `contains`),
//!   `POST collections/{id}/items`, `DELETE collections/{id}/items/{provider}/{project}`.

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod client {
    use axum::{
        extract::{Path, Query},
        http::StatusCode,
    };
    use serde::Deserialize;
    use serde_json::{Value, json};
    use shared::{
        ApiError, GetState,
        models::user::{GetPermissionManager, GetUser},
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::market::{
        Category, Provider,
        community::{
            store,
            validate::{self, ItemIn},
        },
        engine::service::{bad, err},
        presets::{self, service::viewer},
        social,
    };

    fn key(provider: &str, project: &str) -> Result<(String, String), ApiResponse> {
        social::validate(provider, project).map_err(bad)
    }

    #[derive(Deserialize)]
    pub struct BatchQuery {
        items: Option<String>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)), params(
        ("items" = String, Query, description = "provider:project, comma separated, at most 100"),
    ))]
    pub async fn batch(state: GetState, user: GetUser, Query(q): Query<BatchQuery>) -> ApiResponseResult {
        let keys = social::parse_items(q.items.as_deref().unwrap_or("")).map_err(bad)?;
        ApiResponse::new_serialized(json!({ "items": social::social(&state.database, user.uuid, &keys).await? })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)))]
    pub async fn one(state: GetState, user: GetUser, Path((provider, project)): Path<(String, String)>) -> ApiResponseResult {
        let (p, id) = key(&provider, &project)?;
        ApiResponse::new_serialized(json!({ "social": social::one(&state.database, user.uuid, &p, &id).await? })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct VotePayload {
        /// 1 (up) or -1 (down).
        value: i64,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError), (status = TOO_MANY_REQUESTS, body = ApiError)), request_body = inline(VotePayload))]
    pub async fn vote(state: GetState, user: GetUser, Path((provider, project)): Path<(String, String)>, shared::Payload(d): shared::Payload<VotePayload>) -> ApiResponseResult {
        let (p, id) = key(&provider, &project)?;
        let v = social::valid_vote(d.value).map_err(bad)?;
        state.cache.ratelimit("h0rizon/vote", 120, 3600, user.uuid.to_string()).await?;
        social::set_vote(&state.database, user.uuid, &p, &id, Some(v)).await?;
        ApiResponse::new_serialized(json!({ "social": social::one(&state.database, user.uuid, &p, &id).await? })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError), (status = TOO_MANY_REQUESTS, body = ApiError)))]
    pub async fn unvote(state: GetState, user: GetUser, Path((provider, project)): Path<(String, String)>) -> ApiResponseResult {
        let (p, id) = key(&provider, &project)?;
        state.cache.ratelimit("h0rizon/vote", 120, 3600, user.uuid.to_string()).await?;
        social::set_vote(&state.database, user.uuid, &p, &id, None).await?;
        ApiResponse::new_serialized(json!({ "social": social::one(&state.database, user.uuid, &p, &id).await? })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct WatchPayload {
        /// Registry category id (plugin, mod, …; preset for local).
        category: String,
        title: Option<String>,
        icon_url: Option<String>,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError), (status = NOT_FOUND, body = ApiError), (status = CONFLICT, body = ApiError), (status = TOO_MANY_REQUESTS, body = ApiError), (status = BAD_GATEWAY, body = ApiError)), request_body = inline(WatchPayload))]
    pub async fn watch(state: GetState, permissions: GetPermissionManager, user: GetUser, Path((provider, project)): Path<(String, String)>, shared::Payload(d): shared::Payload<WatchPayload>) -> ApiResponseResult {
        let (p, id) = key(&provider, &project)?;
        let w = social::watch_in(&p, &d.category, d.title.as_deref(), d.icon_url.as_deref()).map_err(bad)?;
        state.cache.ratelimit("h0rizon/watch", 60, 3600, user.uuid.to_string()).await?;
        // only real projects: a preset the caller can see, or a provider project the catalog finds (cached lookup);
        // SpigotMC is read in the browser, so its numeric id is taken as given
        if p == "local" {
            presets::service::visible(&state, &id, &viewer(&permissions, user.uuid)).await?;
        } else if let Some(pv) = Provider::parse(&p) {
            let cat = Category::parse(&w.category).ok_or_else(|| bad("unknown category"))?;
            match social::provider_project_exists(&state, pv, &id, cat).await {
                Ok(Some(true)) => {}
                Ok(Some(false)) => return Err(err(StatusCode::NOT_FOUND, "project not found")),
                Ok(None) => return Err(bad("CurseForge is not set up on this panel")),
                Err(e) => return Err(err(StatusCode::BAD_GATEWAY, format!("could not reach {}: {e}", pv.name()))),
            }
        }
        if !social::watch(&state.database, user.uuid, &p, &id, &w).await? {
            return Err(err(StatusCode::CONFLICT, format!("you can watch at most {} add-ons", social::MAX_WATCHES)));
        }
        ApiResponse::new_serialized(json!({ "social": social::one(&state.database, user.uuid, &p, &id).await? })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError), (status = TOO_MANY_REQUESTS, body = ApiError)))]
    pub async fn unwatch(state: GetState, user: GetUser, Path((provider, project)): Path<(String, String)>) -> ApiResponseResult {
        let (p, id) = key(&provider, &project)?;
        state.cache.ratelimit("h0rizon/watch", 60, 3600, user.uuid.to_string()).await?;
        social::unwatch(&state.database, user.uuid, &p, &id).await?;
        ApiResponse::new_serialized(json!({ "social": social::one(&state.database, user.uuid, &p, &id).await? })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)))]
    pub async fn watches(state: GetState, user: GetUser) -> ApiResponseResult {
        ApiResponse::new_serialized(json!({ "watches": social::watches(&state.database, user.uuid).await? })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)))]
    pub async fn together(state: GetState, user: GetUser, Path((provider, project)): Path<(String, String)>) -> ApiResponseResult {
        let (p, id) = key(&provider, &project)?;
        // full admins see the whole panel; everyone else only the servers they can open
        let viewer = (!user.admin).then_some(user.uuid);
        let (servers, items) = social::together(&state.database, &p, &id, viewer).await?;
        let scope = if viewer.is_some() { "mine" } else { "panel" };
        ApiResponse::new_serialized(json!({ "servers": servers, "min_servers": social::TOGETHER_MIN_SERVERS, "scope": scope, "items": items })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)))]
    pub async fn my_collections_for(state: GetState, user: GetUser, Path((provider, project)): Path<(String, String)>) -> ApiResponseResult {
        let (p, id) = key(&provider, &project)?;
        ApiResponse::new_serialized(json!({ "collections": store::mine_with_item(&state.database, user.uuid, &p, &id).await? })).ok()
    }

    async fn own_collection(state: &GetState, user: uuid::Uuid, id: &str) -> Result<store::CollectionRow, ApiResponse> {
        let id = uuid::Uuid::parse_str(id).map_err(|_| err(StatusCode::NOT_FOUND, "collection not found"))?;
        match store::collection(&state.database, user, id).await? {
            Some(c) if c.owner == user => Ok(c),
            Some(c) if c.public => Err(err(StatusCode::FORBIDDEN, "only the owner can change this collection")),
            _ => Err(err(StatusCode::NOT_FOUND, "collection not found")),
        }
    }

    async fn collection_json(state: &GetState, user: uuid::Uuid, id: uuid::Uuid) -> Result<Value, ApiResponse> {
        let c = store::collection(&state.database, user, id).await?.ok_or_else(|| err(StatusCode::NOT_FOUND, "collection not found"))?;
        let mut j = c.to_json(user);
        j["items"] = json!(store::items(&state.database, c.id).await?);
        Ok(j)
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError), (status = NOT_FOUND, body = ApiError), (status = CONFLICT, body = ApiError)), request_body = inline(ItemIn))]
    pub async fn add_item(state: GetState, user: GetUser, Path(id): Path<String>, shared::Payload(d): shared::Payload<ItemIn>) -> ApiResponseResult {
        let c = own_collection(&state, user.uuid, &id).await?;
        let item = validate::item(&ItemIn { provider: d.provider.trim().to_ascii_lowercase(), project_id: d.project_id.trim().to_string(), ..d }).map_err(bad)?;
        state.cache.ratelimit("h0rizon/collections", 30, 60, user.uuid.to_string()).await?;
        if !store::add_item(&state.database, c.id, &item, validate::MAX_ITEMS).await? {
            return Err(err(StatusCode::CONFLICT, format!("a collection holds at most {} items", validate::MAX_ITEMS)));
        }
        ApiResponse::new_serialized(json!({ "collection": collection_json(&state, user.uuid, c.id).await? })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError), (status = NOT_FOUND, body = ApiError)))]
    pub async fn remove_item(state: GetState, user: GetUser, Path((id, provider, project)): Path<(String, String, String)>) -> ApiResponseResult {
        let c = own_collection(&state, user.uuid, &id).await?;
        let (p, pid) = key(&provider, &project)?;
        state.cache.ratelimit("h0rizon/collections", 30, 60, user.uuid.to_string()).await?;
        store::remove_item(&state.database, c.id, &p, &pid).await?;
        ApiResponse::new_serialized(json!({ "collection": collection_json(&state, user.uuid, c.id).await? })).ok()
    }
}

pub fn client_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/market/social", r(OpenApiRouter::new().routes(routes!(client::batch))))
        .nest("/market/watches", r(OpenApiRouter::new().routes(routes!(client::watches))))
        .nest("/market/{provider}/projects/{project}/social", r(OpenApiRouter::new().routes(routes!(client::one))))
        .nest("/market/{provider}/projects/{project}/vote", r(OpenApiRouter::new().routes(routes!(client::vote, client::unvote))))
        .nest("/market/{provider}/projects/{project}/watch", r(OpenApiRouter::new().routes(routes!(client::watch, client::unwatch))))
        .nest("/market/{provider}/projects/{project}/together", r(OpenApiRouter::new().routes(routes!(client::together))))
        .nest("/market/{provider}/projects/{project}/collections", r(OpenApiRouter::new().routes(routes!(client::my_collections_for))))
        .nest("/market/collections/{id}/items", r(OpenApiRouter::new().routes(routes!(client::add_item))))
        .nest("/market/collections/{id}/items/{provider}/{project}", r(OpenApiRouter::new().routes(routes!(client::remove_item))))
        .with_state(state.clone())
}
