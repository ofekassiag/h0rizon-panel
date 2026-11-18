//! Preset routes (extension v0.8, docs/marketplace-api-presets-community.md "Presets"):
//! - client `/api/client/h0rizon/market/presets…` (any signed-in user, D-M3),
//! - server `/api/client/servers/{server}/h0rizon/market/presets/{capture,applied,plan}` (the engine's file
//!   permissions; the plan then runs through `POST …/market/jobs` like any other),
//! - admin `/api/admin/h0rizon/market/{queue,presets/{id}/{action}}` (`settings.read` / `settings.update`, like the
//!   v0.6 featured and flags routes).
//!
//! Every write is rate-limited per user; creating writes take an optional `Idempotency-Key`; every moderation
//! action writes an `h0_market_events` row and an admin activity-log entry.

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

pub(crate) mod common {
    use axum::http::HeaderMap;
    use shared::{GetState, response::ApiResponse};

    pub const WRITE_LIMIT: u64 = 30;
    pub const WRITE_WINDOW: u64 = 60;

    pub async fn write_limit(state: &GetState, name: &str, user: uuid::Uuid) -> Result<(), ApiResponse> {
        state.cache.ratelimit(format!("h0rizon/{name}"), WRITE_LIMIT, WRITE_WINDOW, user.to_string()).await
    }

    /// `Idempotency-Key` (optional): Ok(None) without one; Err for a malformed one.
    pub fn idem_key(headers: &HeaderMap) -> Result<Option<String>, ApiResponse> {
        match headers.get("idempotency-key").and_then(|v| v.to_str().ok()) {
            None => Ok(None),
            Some(k) if crate::selfserve::valid_key(k) => Ok(Some(k.to_string())),
            Some(_) => Err(crate::market::engine::service::bad("the Idempotency-Key must be 8–64 letters, digits, - or _")),
        }
    }

    pub fn idem_cache(scope: &str, user: uuid::Uuid, key: &str) -> String {
        format!("h0rizon::idem::{scope}::{user}::{key}")
    }

    /// The id a previous request with this key created.
    pub async fn idem_get(state: &GetState, scope: &str, user: uuid::Uuid, key: Option<&str>) -> Option<uuid::Uuid> {
        let key = key?;
        let s: String = state.cache.get(&idem_cache(scope, user, key)).await.ok()??;
        uuid::Uuid::parse_str(&s).ok()
    }

    pub async fn idem_set(state: &GetState, scope: &str, user: uuid::Uuid, key: Option<&str>, id: uuid::Uuid) {
        if let Some(key) = key {
            let _ = state.cache.set(&idem_cache(scope, user, key), 24 * 3600, &id.to_string()).await;
        }
    }
}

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

    use super::common::{idem_get, idem_key, idem_set, write_limit};
    use crate::market::{
        engine::{
            service::{bad, err},
            store as engine_store,
        },
        presets::{
            access,
            manifest as pm,
            service::{self, GalleryIn, line, text, unprocessable, viewer},
            store::{self, ListQuery, MetaUpdate, NewPreset},
        },
    };

    #[derive(Deserialize)]
    pub struct ListParams {
        q: Option<String>,
        tag: Option<String>,
        kind: Option<String>,
        software: Option<String>,
        version: Option<String>,
        sort: Option<String>,
        offset: Option<i64>,
        limit: Option<i64>,
    }

    fn opt(s: &Option<String>) -> Option<&str> {
        s.as_deref().map(str::trim).filter(|s| !s.is_empty())
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)))]
    pub async fn list(state: GetState, permissions: GetPermissionManager, user: GetUser, Query(q): Query<ListParams>) -> ApiResponseResult {
        let qq = match opt(&q.q) {
            Some(x) => Some(crate::market::clean_query(x).ok_or_else(|| bad("the search is too long"))?),
            None => None,
        };
        let tag = opt(&q.tag).map(str::to_ascii_lowercase);
        if tag.as_deref().is_some_and(|t| t.len() > 24) {
            return Err(bad("invalid tag"));
        }
        let kind = opt(&q.kind);
        if kind.is_some_and(|k| k != "preset" && k != "bundle") {
            return Err(bad("kind must be preset or bundle"));
        }
        let software = opt(&q.software);
        if software.is_some_and(|s| !pm::SOFTWARE.contains(&s)) {
            return Err(bad("unknown software"));
        }
        let version = opt(&q.version);
        if version.is_some_and(|v| !crate::market::valid_game_version(v)) {
            return Err(bad("invalid version"));
        }
        let sort = opt(&q.sort).unwrap_or("popular");
        if !["popular", "new", "updated", "rating"].contains(&sort) {
            return Err(bad("sort must be popular, new, updated or rating"));
        }
        let lq = ListQuery {
            q: qq.as_deref(),
            tag: tag.as_deref(),
            kind,
            software,
            version,
            sort,
            offset: q.offset.unwrap_or(0).clamp(0, 10_000),
            limit: q.limit.unwrap_or(service::PAGE).clamp(1, service::MAX_PAGE),
        };
        let (rows, total) = store::list_public(&state.database, &lq).await?;
        let v = viewer(&permissions, user.uuid);
        let presets = service::cards(&state, &rows, &v).await?;
        ApiResponse::new_serialized(json!({ "presets": presets, "total": total })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)))]
    pub async fn mine(state: GetState, permissions: GetPermissionManager, user: GetUser) -> ApiResponseResult {
        let rows = store::mine(&state.database, user.uuid).await?;
        let v = viewer(&permissions, user.uuid);
        let presets = service::cards(&state, &rows, &v).await?;
        ApiResponse::new_serialized(json!({ "presets": presets })).ok()
    }

    #[derive(Deserialize)]
    pub struct SuggestParams {
        path: Option<String>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("path" = String, Query, description = "Relative config path")))]
    pub async fn suggestions(state: GetState, _user: GetUser, Query(q): Query<SuggestParams>) -> ApiResponseResult {
        let path = pm::check_file_path(q.path.as_deref().unwrap_or("").trim()).map_err(bad)?;
        let s = store::suggestions(&state.database, &path).await?;
        ApiResponse::new_serialized(json!({ "suggestions": s })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)), params(("preset" = String, Path, description = "Slug or id")))]
    pub async fn get(state: GetState, permissions: GetPermissionManager, user: GetUser, Path(preset): Path<String>) -> ApiResponseResult {
        let v = viewer(&permissions, user.uuid);
        let p = service::visible(&state, &preset, &v).await?;
        ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn get_version(state: GetState, permissions: GetPermissionManager, user: GetUser, Path((preset, version)): Path<(String, String)>) -> ApiResponseResult {
        let v = viewer(&permissions, user.uuid);
        let p = service::visible(&state, &preset, &v).await?;
        let versions = store::versions(&state.database, p.id).await?;
        let g = p.gate();
        let Some(x) = versions.iter().find(|x| x.version == version && g.version_visible(&v, &x.status)) else {
            return Err(err(StatusCode::NOT_FOUND, "version not found"));
        };
        ApiResponse::new_serialized(json!({ "version": {
            "id": x.id, "version": x.version, "changelog": x.changelog, "created_at": x.created_at.to_rfc3339(),
            "status": x.status, "verified_build": x.verified_build, "manifest": x.manifest,
        }}))
        .ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct CreatePayload {
        name: String,
        #[serde(default)]
        summary: String,
        #[serde(default)]
        body: String,
        #[serde(default)]
        tags: Vec<String>,
        #[serde(default = "preset_kind")]
        kind: String,
        #[serde(default = "private")]
        visibility: String,
        version: String,
        #[serde(default)]
        changelog: String,
        #[schema(value_type = Object)]
        manifest: Value,
        /// Slug of the preset this one remixes.
        based_on: Option<String>,
        cover_url: Option<String>,
        #[serde(default)]
        gallery: Vec<GalleryIn>,
    }

    fn preset_kind() -> String {
        "preset".into()
    }

    fn private() -> String {
        "private".into()
    }

    #[utoipa::path(post, path = "/", responses((status = CREATED, body = Value), (status = UNPROCESSABLE_ENTITY, body = ApiError)), request_body = inline(CreatePayload))]
    pub async fn create(state: GetState, permissions: GetPermissionManager, user: GetUser, headers: HeaderMap, shared::Payload(d): shared::Payload<CreatePayload>) -> ApiResponseResult {
        let key = idem_key(&headers)?;
        let v = viewer(&permissions, user.uuid);
        if let Some(id) = idem_get(&state, "preset", user.uuid, key.as_deref()).await
            && let Some(p) = store::preset_by_id(&state.database, id).await?
        {
            return ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).ok();
        }
        write_limit(&state, "presets-write", user.uuid).await?;
        let name = line(&d.name, 3, service::MAX_NAME, "the name").map_err(bad)?;
        let summary = text(&d.summary, service::MAX_SUMMARY, "the summary").map_err(bad)?;
        let body = text(&d.body, service::MAX_BODY, "the description").map_err(bad)?;
        let tags = service::tags(&d.tags).map_err(bad)?;
        if d.kind != "preset" && d.kind != "bundle" {
            return Err(bad("kind must be preset or bundle"));
        }
        let visibility = service::visibility(&d.visibility).map_err(bad)?;
        let changelog = text(&d.changelog, service::MAX_CHANGELOG, "the changelog").map_err(bad)?;
        let cover = d.cover_url.as_deref().map(str::trim).filter(|s| !s.is_empty()).map(service::https_url).transpose().map_err(bad)?;
        let gallery = service::gallery(&d.gallery).map_err(bad)?;
        let m = service::manifest_for(&d.manifest, &d.kind, d.version.trim()).map_err(unprocessable)?;
        access::create_gate(&v, store::count_owned(&state.database, user.uuid).await?).map_err(|e| err(StatusCode::CONFLICT, e))?;
        let based_on = match d.based_on.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(b) => Some(service::visible(&state, b, &v).await?.id),
            None => None,
        };
        let slug = service::free_slug(&state, &name).await?;
        let id = store::insert_preset(
            &state.database,
            &NewPreset {
                slug: &slug,
                publisher: user.uuid,
                name: &name,
                summary: &summary,
                body: &body,
                kind: &d.kind,
                tags: &tags,
                visibility: &visibility,
                based_on,
                cover_url: cover.as_deref(),
                gallery,
                version: d.version.trim(),
                changelog: &changelog,
                manifest: m.to_value(),
                manifest_sha256: &m.sha256(),
            },
        )
        .await?;
        idem_set(&state, "preset", user.uuid, key.as_deref(), id).await;
        engine_store::event(&state.database, user.uuid, None, None, None, "preset_create", json!({"preset_id": id, "slug": slug}), "draft", None).await;
        let p = store::preset_by_id(&state.database, id).await?.ok_or_else(|| err(StatusCode::INTERNAL_SERVER_ERROR, "the preset vanished"))?;
        ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).with_status(StatusCode::CREATED).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct UpdatePayload {
        name: Option<String>,
        summary: Option<String>,
        body: Option<String>,
        tags: Option<Vec<String>>,
        visibility: Option<String>,
        /// An https URL, or null / "" to clear it.
        #[serde(default, deserialize_with = "some_option")]
        cover_url: Option<Option<String>>,
        gallery: Option<Vec<GalleryIn>>,
    }

    fn some_option<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<String>>, D::Error> {
        Ok(Some(Option::<String>::deserialize(d)?))
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = FORBIDDEN, body = ApiError)), request_body = inline(UpdatePayload))]
    pub async fn put(state: GetState, permissions: GetPermissionManager, user: GetUser, Path(preset): Path<String>, shared::Payload(d): shared::Payload<UpdatePayload>) -> ApiResponseResult {
        write_limit(&state, "presets-write", user.uuid).await?;
        let v = viewer(&permissions, user.uuid);
        let p = service::editable(&state, &preset, &v).await?;
        let cover_url = match d.cover_url {
            None => None,
            Some(None) => Some(None),
            Some(Some(u)) if u.trim().is_empty() => Some(None),
            Some(Some(u)) => Some(Some(service::https_url(u.trim()).map_err(bad)?)),
        };
        let m = MetaUpdate {
            name: d.name.as_deref().map(|n| line(n, 3, service::MAX_NAME, "the name")).transpose().map_err(bad)?,
            summary: d.summary.as_deref().map(|s| text(s, service::MAX_SUMMARY, "the summary")).transpose().map_err(bad)?,
            body: d.body.as_deref().map(|s| text(s, service::MAX_BODY, "the description")).transpose().map_err(bad)?,
            tags: d.tags.as_deref().map(service::tags).transpose().map_err(bad)?,
            visibility: d.visibility.as_deref().map(service::visibility).transpose().map_err(bad)?,
            cover_url,
            gallery: d.gallery.as_deref().map(service::gallery).transpose().map_err(bad)?,
        };
        store::update_meta(&state.database, p.id, &m).await?;
        let p = store::preset_by_id(&state.database, p.id).await?.ok_or_else(|| err(StatusCode::NOT_FOUND, "preset not found"))?;
        ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = FORBIDDEN, body = ApiError)))]
    pub async fn delete(state: GetState, permissions: GetPermissionManager, user: GetUser, Path(preset): Path<String>) -> ApiResponseResult {
        let v = viewer(&permissions, user.uuid);
        let p = service::visible(&state, &preset, &v).await?;
        if !p.gate().mine(&v) {
            return Err(err(StatusCode::FORBIDDEN, "only the owner can delete this preset"));
        }
        store::soft_delete(&state.database, p.id).await?;
        engine_store::event(&state.database, user.uuid, None, None, None, "preset_delete", json!({"preset_id": p.id, "slug": p.slug}), "deleted", None).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct VersionPayload {
        version: String,
        #[serde(default)]
        changelog: String,
        #[schema(value_type = Object)]
        manifest: Value,
    }

    #[utoipa::path(post, path = "/", responses((status = CREATED, body = Value), (status = CONFLICT, body = ApiError)), request_body = inline(VersionPayload))]
    pub async fn add_version(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        headers: HeaderMap,
        Path(preset): Path<String>,
        shared::Payload(d): shared::Payload<VersionPayload>,
    ) -> ApiResponseResult {
        let key = idem_key(&headers)?;
        let v = viewer(&permissions, user.uuid);
        let p = service::editable(&state, &preset, &v).await?;
        if idem_get(&state, "preset-version", user.uuid, key.as_deref()).await.is_some() {
            return ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).ok();
        }
        write_limit(&state, "presets-write", user.uuid).await?;
        if p.publisher_suspended {
            return Err(err(StatusCode::FORBIDDEN, "your publisher account is suspended"));
        }
        let changelog = text(&d.changelog, service::MAX_CHANGELOG, "the changelog").map_err(bad)?;
        let m = service::manifest_for(&d.manifest, &p.kind, d.version.trim()).map_err(unprocessable)?;
        let status = p.gate().new_version_status(p.publisher_verified);
        if status == "pending" {
            access::submit_limit(&v, store::count_pending(&state.database, user.uuid).await?).map_err(|e| err(StatusCode::CONFLICT, e))?;
        }
        let Some(id) = store::insert_version(&state.database, p.id, d.version.trim(), &m.to_value(), &m.sha256(), &changelog, status, user.uuid).await? else {
            return Err(err(StatusCode::CONFLICT, format!("version {} exists already", d.version.trim())));
        };
        idem_set(&state, "preset-version", user.uuid, key.as_deref(), id).await;
        engine_store::event(&state.database, user.uuid, None, None, None, "preset_version", json!({"preset_id": p.id, "version": d.version.trim()}), status, None).await;
        let p = store::preset_by_id(&state.database, p.id).await?.ok_or_else(|| err(StatusCode::NOT_FOUND, "preset not found"))?;
        ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).with_status(StatusCode::CREATED).ok()
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = CONFLICT, body = ApiError), (status = TOO_MANY_REQUESTS, body = ApiError)))]
    pub async fn submit(state: GetState, permissions: GetPermissionManager, user: GetUser, Path(preset): Path<String>) -> ApiResponseResult {
        let v = viewer(&permissions, user.uuid);
        let p = service::visible(&state, &preset, &v).await?;
        p.gate().can_submit(&v).map_err(|e| err(StatusCode::CONFLICT, e))?;
        access::submit_limit(&v, store::count_pending(&state.database, user.uuid).await?).map_err(|e| err(StatusCode::CONFLICT, e))?;
        // re-validate what goes to the queue (the secret scan and the rules may have changed since it was saved)
        for x in store::versions(&state.database, p.id).await?.iter().filter(|x| x.status == "draft" || x.status == "rejected") {
            service::manifest_for(&x.manifest, &p.kind, &x.version).map_err(unprocessable)?;
        }
        state.cache.ratelimit("h0rizon/presets-submit", 1, 60, user.uuid.to_string()).await?;
        store::submit(&state.database, p.id).await?;
        engine_store::event(&state.database, user.uuid, None, None, None, "preset_submit", json!({"preset_id": p.id, "slug": p.slug}), "pending", None).await;
        let p = store::preset_by_id(&state.database, p.id).await?.ok_or_else(|| err(StatusCode::NOT_FOUND, "preset not found"))?;
        ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).ok()
    }

    #[utoipa::path(post, path = "/", responses((status = CREATED, body = Value), (status = NOT_FOUND, body = ApiError)))]
    pub async fn remix(state: GetState, permissions: GetPermissionManager, user: GetUser, headers: HeaderMap, Path(preset): Path<String>) -> ApiResponseResult {
        let key = idem_key(&headers)?;
        let v = viewer(&permissions, user.uuid);
        if let Some(id) = idem_get(&state, "preset-remix", user.uuid, key.as_deref()).await
            && let Some(p) = store::preset_by_id(&state.database, id).await?
        {
            return ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).ok();
        }
        write_limit(&state, "presets-write", user.uuid).await?;
        let src = service::visible(&state, &preset, &v).await?;
        let (ver, m) = service::version_for(&state, &src, &v, None).await?;
        access::create_gate(&v, store::count_owned(&state.database, user.uuid).await?).map_err(|e| err(StatusCode::CONFLICT, e))?;
        let name: String = format!("{} (remix)", src.name).chars().take(service::MAX_NAME).collect();
        let slug = service::free_slug(&state, &name).await?;
        let id = store::insert_preset(
            &state.database,
            &NewPreset {
                slug: &slug,
                publisher: user.uuid,
                name: &name,
                summary: &src.summary,
                body: &src.body,
                kind: &src.kind,
                tags: &src.tags,
                visibility: "private",
                based_on: Some(src.id),
                cover_url: None,
                gallery: json!([]),
                version: &ver.version,
                changelog: &format!("Remix of {} {}.", src.name, ver.version),
                manifest: m.to_value(),
                manifest_sha256: &m.sha256(),
            },
        )
        .await?;
        idem_set(&state, "preset-remix", user.uuid, key.as_deref(), id).await;
        engine_store::event(&state.database, user.uuid, None, None, None, "preset_remix", json!({"preset_id": id, "of": src.id}), "draft", None).await;
        let p = store::preset_by_id(&state.database, id).await?.ok_or_else(|| err(StatusCode::INTERNAL_SERVER_ERROR, "the preset vanished"))?;
        ApiResponse::new_serialized(json!({ "preset": service::detail_for(&state, &p, &v).await? })).with_status(StatusCode::CREATED).ok()
    }
}

mod server {
    use axum::{extract::Query, http::StatusCode};
    use serde::Deserialize;
    use serde_json::json;
    use shared::{
        ApiError, GetState,
        models::{
            server::GetServer,
            user::{GetPermissionManager, GetUser},
        },
        response::{ApiResponse, ApiResponseResult},
    };

    use crate::market::{
        engine::service::{self as es, err},
        presets::service::{self, CaptureReq, PlanReq},
    };

    const READ: &[&str] = &["files.read", "files.read-content"];

    fn need(pm: &shared::models::user::PermissionManager, perms: &[&str]) -> Result<(), ApiResponse> {
        for p in perms {
            pm.has_server_permission(p)?;
        }
        Ok(())
    }

    fn available(server: &shared::models::server::Server) -> Result<(), ApiResponse> {
        match server.unavailable_reason() {
            Some(r) => Err(err(StatusCode::CONFLICT, r)),
            None => Ok(()),
        }
    }

    async fn limit(state: &GetState, user: uuid::Uuid) -> Result<(), ApiResponse> {
        // shared with the engine routes: they all reach providers or read many files
        state.cache.ratelimit("h0rizon/market", 60, 60, user.to_string()).await
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = UNPROCESSABLE_ENTITY, body = ApiError)), request_body = inline(CaptureReq))]
    pub async fn capture(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, shared::Payload(d): shared::Payload<CaptureReq>) -> ApiResponseResult {
        need(&permissions, READ)?;
        available(&server)?;
        limit(&state, user.uuid).await?;
        ApiResponse::new_serialized(service::capture(&state, &server, user.uuid, &d).await?).ok()
    }

    #[derive(Deserialize)]
    pub struct TargetQuery {
        target: Option<String>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("target" = Option<String>, Query, description = "Instance slug")))]
    pub async fn applied(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Query(q): Query<TargetQuery>) -> ApiResponseResult {
        need(&permissions, READ)?;
        available(&server)?;
        ApiResponse::new_serialized(service::applied_view(&state, &server, user.uuid, &permissions, q.target.as_deref()).await?).ok()
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = CONFLICT, body = ApiError)), request_body = inline(PlanReq))]
    pub async fn plan(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, shared::Payload(d): shared::Payload<PlanReq>) -> ApiResponseResult {
        need(&permissions, READ)?;
        available(&server)?;
        limit(&state, user.uuid).await?;
        let (plan, diff) = service::plan(&state, &server, user.uuid, &permissions, &d).await?;
        es::cache_plan(&state, &plan).await;
        ApiResponse::new_serialized(json!({ "plan": plan, "diff": diff })).ok()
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
        engine::{
            service::{bad, err},
            store as engine_store,
        },
        presets::{
            access,
            service::{self, text, viewer},
            store,
        },
    };

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = FORBIDDEN, body = ApiError)))]
    pub async fn queue(state: GetState, permissions: GetPermissionManager, user: GetUser) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        let v = viewer(&permissions, user.uuid);
        let rows = store::queue(&state.database).await?;
        let presets: Vec<store::PresetRow> = rows.iter().map(|(p, _)| p.clone()).collect();
        let cards = service::cards(&state, &presets, &v).await?;
        let items: Vec<Value> = rows
            .iter()
            .zip(cards)
            .map(|((p, ver), card)| {
                json!({
                    "preset": card,
                    "version": ver.version,
                    "version_id": ver.id,
                    "changelog": ver.changelog,
                    "manifest": ver.manifest,
                    "submitted_at": p.submitted_at.unwrap_or(ver.created_at).to_rfc3339(),
                })
            })
            .collect();
        let reports = super::community_admin_reports(&state).await?;
        ApiResponse::new_serialized(json!({ "presets": items, "reports": reports })).ok()
    }

    #[derive(ToSchema, Deserialize, Default)]
    pub struct ReasonPayload {
        reason: Option<String>,
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = CONFLICT, body = ApiError)), request_body = inline(ReasonPayload))]
    pub async fn moderate(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity_logger: GetAdminActivityLogger,
        Path((preset, action)): Path<(String, String)>,
        shared::Payload(payload): shared::Payload<ReasonPayload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let reason = payload.reason.map(|r| text(&r, 1000, "the reason")).transpose().map_err(bad)?.filter(|r| !r.is_empty());
        let Some(p) = store::preset_by_ref(&state.database, &preset).await? else { return Err(err(StatusCode::NOT_FOUND, "preset not found")) };
        match action.as_str() {
            "approve" | "reject" | "remove" => {
                if action == "reject" && reason.is_none() {
                    return Err(bad("give the author a reason"));
                }
                let (status, from, to) = access::moderate(&action, &p.status).map_err(|e| err(StatusCode::CONFLICT, e))?;
                if action == "approve" {
                    // what goes public is validated once more
                    for x in store::versions(&state.database, p.id).await?.iter().filter(|x| x.status == "pending") {
                        service::manifest_for(&x.manifest, &p.kind, &x.version).map_err(service::unprocessable)?;
                    }
                }
                store::moderate(&state.database, p.id, status, from, to, reason.as_deref()).await?;
            }
            "official" | "unofficial" => store::set_official(&state.database, p.id, action == "official").await?,
            "verify-build" => {
                let Some(cur) = p.current_version else { return Err(err(StatusCode::CONFLICT, "the preset has no published version to verify")) };
                store::set_verified_build(&state.database, cur, user.uuid, true).await?;
            }
            _ => return Err(err(StatusCode::NOT_FOUND, "unknown action")),
        }
        let detail = json!({"preset_id": p.id, "slug": p.slug, "action": action, "reason": reason});
        engine_store::event(&state.database, user.uuid, None, None, None, "moderate", detail.clone(), &action, None).await;
        activity_logger.log("h0rizon:market.moderate", detail).await;
        ApiResponse::new_serialized(json!({})).ok()
    }
}

pub fn client_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/market/presets", r(OpenApiRouter::new().routes(routes!(client::list, client::create))))
        .nest("/market/presets/mine", r(OpenApiRouter::new().routes(routes!(client::mine))))
        .nest("/market/presets/config-suggestions", r(OpenApiRouter::new().routes(routes!(client::suggestions))))
        .nest("/market/presets/{preset}", r(OpenApiRouter::new().routes(routes!(client::get, client::put, client::delete))))
        .nest("/market/presets/{preset}/versions", r(OpenApiRouter::new().routes(routes!(client::add_version))))
        .nest("/market/presets/{preset}/versions/{version}", r(OpenApiRouter::new().routes(routes!(client::get_version))))
        .nest("/market/presets/{preset}/submit", r(OpenApiRouter::new().routes(routes!(client::submit))))
        .nest("/market/presets/{preset}/remix", r(OpenApiRouter::new().routes(routes!(client::remix))))
        .with_state(state.clone())
}

pub fn server_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/market/presets/capture", r(OpenApiRouter::new().routes(routes!(server::capture))))
        .nest("/market/presets/applied", r(OpenApiRouter::new().routes(routes!(server::applied))))
        .nest("/market/presets/plan", r(OpenApiRouter::new().routes(routes!(server::plan))))
        .with_state(state.clone())
}

pub fn admin_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/market/queue", r(OpenApiRouter::new().routes(routes!(admin::queue))))
        .nest("/market/presets/{preset}/{action}", r(OpenApiRouter::new().routes(routes!(admin::moderate))))
        .with_state(state.clone())
}

/// Open community reports for the queue (v0.9).
pub(crate) async fn community_admin_reports(state: &shared::GetState) -> Result<Vec<serde_json::Value>, shared::response::ApiResponse> {
    Ok(crate::market::community::store::open_reports(&state.database).await?)
}
