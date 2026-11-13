//! `/api/client/h0rizon/market/library…` (MARKETPLACE_PLAN.md §5 "Library"): everything the signed-in user's
//! servers carry, and their marketplace history. Only servers the user can still access are returned, filtered with
//! core `Server::by_user_uuids` (owner, subuser or admin `servers.read`, the same rule core's server list uses).

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod h {
    use std::collections::HashMap;

    use axum::extract::Query;
    use serde::Deserialize;
    use serde_json::{Value, json};
    use shared::{
        GetState,
        models::{
            server::Server,
            user::{GetPermissionManager, GetUser},
        },
        response::{ApiResponse, ApiResponseResult},
    };

    use crate::market::{
        Category, curation,
        engine::{service, store},
    };

    #[derive(Deserialize)]
    pub struct LibraryQuery {
        category: Option<String>,
        server: Option<uuid::Uuid>,
        has_update: Option<bool>,
    }

    async fn accessible(state: &GetState, pm: &shared::models::user::PermissionManager, uuids: &[uuid::Uuid]) -> Result<HashMap<uuid::Uuid, String>, ApiResponse> {
        if uuids.is_empty() {
            return Ok(HashMap::new());
        }
        let servers = Server::by_user_uuids(&state.database, pm, uuids).await?;
        Ok(servers.into_iter().map(|s| (s.uuid, s.name.to_string())).collect())
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(
        ("category" = Option<String>, Query, description = "Registry category id"),
        ("server" = Option<uuid::Uuid>, Query, description = "Only this server"),
        ("has_update" = Option<bool>, Query, description = "Only items with an update"),
    ))]
    pub async fn library(state: GetState, permissions: GetPermissionManager, _user: GetUser, Query(q): Query<LibraryQuery>) -> ApiResponseResult {
        let category = match q.category.as_deref().filter(|c| !c.is_empty()) {
            Some(c) => Some(Category::parse(c).ok_or_else(|| service::bad("unknown category"))?.id()),
            None => None,
        };
        let candidates: Vec<uuid::Uuid> = match q.server {
            Some(s) => vec![s],
            None => store::indexed_servers(&state.database).await?,
        };
        let names = accessible(&state, &permissions, &candidates).await?;
        let uuids: Vec<uuid::Uuid> = names.keys().copied().collect();
        let rows = store::installs_for_servers(&state.database, &uuids, category, q.has_update.unwrap_or(false)).await?;
        let fq: Vec<curation::FlagQuery> = rows
            .iter()
            .filter(|r| !r.item.project_id.is_empty())
            .map(|r| curation::FlagQuery { provider: r.item.provider.clone(), project_id: r.item.project_id.clone(), version_id: Some(r.item.version_id.clone()) })
            .collect();
        let flags = curation::check_flags(&state.database, &fq).await.unwrap_or_default();
        let items: Vec<Value> = rows
            .iter()
            .map(|r| {
                let mut v = service::item_json(&r.item, Some(r), service::worst_flag(&flags, &r.item.provider, &r.item.project_id, &r.item.version_id));
                v["server"] = json!(r.server_uuid);
                v["server_name"] = json!(names.get(&r.server_uuid));
                v["instance"] = if r.instance_slug.is_empty() { Value::Null } else { json!(r.instance_slug) };
                v
            })
            .collect();
        ApiResponse::new_serialized(json!({ "items": items })).ok()
    }

    #[derive(Deserialize)]
    pub struct HistoryQuery {
        before: Option<i64>,
        limit: Option<i64>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(
        ("before" = Option<i64>, Query, description = "Only events with a smaller id (paging)"),
        ("limit" = Option<i64>, Query, description = "1 to 100, default 50"),
    ))]
    pub async fn history(state: GetState, permissions: GetPermissionManager, user: GetUser, Query(q): Query<HistoryQuery>) -> ApiResponseResult {
        let limit = q.limit.unwrap_or(50).clamp(1, 100);
        let events = store::history(&state.database, user.uuid, q.before, limit).await?;
        let servers: Vec<uuid::Uuid> = events
            .iter()
            .filter_map(|e| e.get("server_uuid").and_then(Value::as_str).and_then(|s| uuid::Uuid::parse_str(s).ok()))
            .collect::<std::collections::BTreeSet<_>>()
            .into_iter()
            .collect();
        let ok = accessible(&state, &permissions, &servers).await?;
        let events: Vec<Value> = events
            .into_iter()
            .filter(|e| match e.get("server_uuid").and_then(Value::as_str).and_then(|s| uuid::Uuid::parse_str(s).ok()) {
                Some(s) => ok.contains_key(&s),
                None => true,
            })
            .collect();
        ApiResponse::new_serialized(json!({ "events": events })).ok()
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest("/market/library", OpenApiRouter::new().routes(routes!(h::library)).with_state(state.clone()))
        .nest("/market/library/history", OpenApiRouter::new().routes(routes!(h::history)).with_state(state.clone()))
        .with_state(state.clone())
}
