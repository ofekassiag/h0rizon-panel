//! `/api/client/servers/{server}/h0rizon/market/...`: the install engine (extension v0.7, MARKETPLACE_PLAN.md §5).
//! Session + server access are checked by the parent router (409 while installing/transferring/restoring/suspended);
//! every route also checks the core file permissions an equivalent core route would, and refuses a suspended or
//! installing server itself (even for admins).

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod h {
    use axum::{
        extract::{Path, Query},
        http::{HeaderMap, StatusCode},
    };
    use serde::Deserialize;
    use serde_json::{Value, json};
    use shared::{
        ApiError, GetState,
        models::{
            server::{GetServer, GetServerActivityLogger, Server},
            user::{GetPermissionManager, GetUser, PermissionManager},
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::market::engine::{
        diagnose,
        manifest::Manifest,
        paths,
        plan,
        service::{self, Confirm, ReqItem, ReqOptions, bad, err},
        store::{self, Insert},
        target, updates,
        wings::{self, Scope},
    };

    const USER_LIMIT: u64 = 60;
    const USER_WINDOW_SECS: u64 = 60;
    const READ: &[&str] = &["files.read", "files.read-content"];

    fn need(pm: &PermissionManager, perms: &[&str]) -> Result<(), ApiResponse> {
        for p in perms {
            pm.has_server_permission(p)?;
        }
        Ok(())
    }

    fn available(server: &Server) -> Result<(), ApiResponse> {
        match server.unavailable_reason() {
            Some(r) => Err(err(StatusCode::CONFLICT, r)),
            None => Ok(()),
        }
    }

    async fn limit(state: &GetState, user: &GetUser) -> Result<(), ApiResponse> {
        state.cache.ratelimit("h0rizon/market", USER_LIMIT, USER_WINDOW_SECS, user.uuid.to_string()).await
    }

    fn job_id(p: &[String]) -> Result<uuid::Uuid, ApiResponse> {
        p.iter().rev().find_map(|s| uuid::Uuid::parse_str(s).ok().filter(|_| s.len() == 36)).ok_or_else(|| bad("invalid job id"))
    }

    #[derive(Deserialize)]
    pub struct TargetQuery {
        target: Option<String>,
    }

    /* ---------------- targets ---------------- */

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = CONFLICT, body = ApiError)))]
    pub async fn targets(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        need(&permissions, &["files.read-content"])?;
        available(&server)?;
        let client = wings::client_for(&state, &server).await?;
        let list = target::list(&client, &server).await.map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?;
        ApiResponse::new_serialized(json!({ "targets": list })).ok()
    }

    /* ---------------- plans ---------------- */

    #[derive(ToSchema, Deserialize)]
    pub struct PlanPayload {
        /// Instance slug; null = the classic root (or the active instance).
        target: Option<String>,
        items: Vec<ReqItem>,
        #[serde(default)]
        options: ReqOptions,
    }

    async fn respond_plan(state: &GetState, p: plan::Plan) -> ApiResponseResult {
        service::cache_plan(state, &p).await;
        ApiResponse::new_serialized(json!({ "plan": p })).ok()
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)), request_body = inline(PlanPayload))]
    pub async fn plan_install(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        shared::Payload(data): shared::Payload<PlanPayload>,
    ) -> ApiResponseResult {
        need(&permissions, READ)?;
        available(&server)?;
        limit(&state, &user).await?;
        let c = service::ctx(&state, &server, user.uuid, data.target.as_deref()).await?;
        let p = service::plan_install(&c, &data.items, &data.options).await?;
        respond_plan(&state, p).await
    }

    #[derive(ToSchema, Deserialize)]
    pub struct RemovePayload {
        target: Option<String>,
        paths: Vec<String>,
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value)), request_body = inline(RemovePayload))]
    pub async fn plan_remove(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        shared::Payload(data): shared::Payload<RemovePayload>,
    ) -> ApiResponseResult {
        need(&permissions, READ)?;
        available(&server)?;
        limit(&state, &user).await?;
        let c = service::ctx(&state, &server, user.uuid, data.target.as_deref()).await?;
        let p = service::plan_remove(&c, &data.paths).await?;
        respond_plan(&state, p).await
    }

    #[derive(ToSchema, Deserialize)]
    pub struct UpdateItem {
        path: String,
    }

    #[derive(ToSchema, Deserialize)]
    pub struct UpdatePayload {
        target: Option<String>,
        /// Paths to update; empty or missing = everything with an update.
        #[serde(default)]
        items: Vec<UpdateItem>,
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value)), request_body = inline(UpdatePayload))]
    pub async fn plan_update(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        shared::Payload(data): shared::Payload<UpdatePayload>,
    ) -> ApiResponseResult {
        need(&permissions, READ)?;
        available(&server)?;
        limit(&state, &user).await?;
        if data.items.len() > service::MAX_PATHS {
            return Err(bad("too many items"));
        }
        let c = service::ctx(&state, &server, user.uuid, data.target.as_deref()).await?;
        let paths: Vec<String> = data.items.into_iter().map(|i| i.path).collect();
        let p = service::plan_update(&c, &paths).await?;
        respond_plan(&state, p).await
    }

    /* ---------------- jobs ---------------- */

    #[derive(ToSchema, Deserialize)]
    pub struct JobPayload {
        plan_sha256: String,
        #[serde(default)]
        confirm: Confirm,
        #[serde(default)]
        on_restart: bool,
    }

    fn plan_permissions(p: &plan::Plan) -> Vec<&'static str> {
        let mut v: Vec<&'static str> = p.ops.iter().flat_map(|o| o.permissions().iter().copied()).collect();
        v.sort_unstable();
        v.dedup();
        v
    }

    #[allow(clippy::too_many_arguments)]
    #[utoipa::path(post, path = "/", responses(
        (status = CREATED, body = Value), (status = OK, body = Value), (status = CONFLICT, body = ApiError), (status = GONE, body = ApiError),
    ), params(("Idempotency-Key" = String, Header, description = "8–64 letters, digits, - or _")), request_body = inline(JobPayload))]
    pub async fn start_job(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        ip: shared::GetIp,
        activity_logger: GetServerActivityLogger,
        headers: HeaderMap,
        shared::Payload(data): shared::Payload<JobPayload>,
    ) -> ApiResponseResult {
        available(&server)?;
        let Some(key) = headers.get("idempotency-key").and_then(|v| v.to_str().ok()) else {
            return Err(bad("an Idempotency-Key header is required"));
        };
        if !crate::selfserve::valid_key(key) {
            return Err(bad("the Idempotency-Key must be 8–64 letters, digits, - or _"));
        }
        let Some(p) = service::load_plan(&state, &data.plan_sha256, user.uuid, server.uuid).await else {
            return Err(err(StatusCode::GONE, "this plan is unknown, expired (plans last 10 minutes) or was changed; review it again"));
        };
        // blocked, accept_destructive, typed name: checked before permissions so the answer is the same for everyone
        if let Err(e) = service::confirm_gate(&p, &data.confirm, false, true) {
            return Err(err(StatusCode::CONFLICT, e));
        }
        for perm in plan_permissions(&p) {
            permissions.has_server_permission(perm)?;
        }
        let client = wings::client_for(&state, &server).await?;
        let running = wings::is_running(&client, server.uuid).await.unwrap_or(true);
        if let Err(e) = service::confirm_gate(&p, &data.confirm, running, data.on_restart) {
            return Err(err(StatusCode::CONFLICT, e));
        }
        let job_state = if data.on_restart && running { "waiting_restart" } else { "queued" };
        let scope = serde_json::to_value(Scope::from_credential(permissions.scope())).unwrap_or(Value::Null);
        let slug = p.target.instance.clone().unwrap_or_default();
        let res = store::insert_job(&state.database, user.uuid, server.uuid, &slug, &p.kind, key, &p, job_state, data.on_restart, None, &scope, Some(ip.0.to_string())).await?;
        match res {
            Insert::Existing(j) => ApiResponse::new_serialized(json!({ "job": j.to_json() })).ok(),
            Insert::Busy => Err(err(StatusCode::CONFLICT, "another marketplace job is running on this target; wait for it to finish")),
            Insert::Created(j) => {
                store::event(&state.database, user.uuid, Some(server.uuid), Some(&slug), Some(j.id), &p.kind, json!({"items": p.items}), job_state, None).await;
                activity_logger.log("h0rizon:market.job.create", json!({"job": j.id, "kind": p.kind, "instance": slug, "plan_sha256": p.sha256, "on_restart": data.on_restart})).await;
                ApiResponse::new_serialized(json!({ "job": j.to_json() })).with_status(StatusCode::CREATED).ok()
            }
        }
    }

    #[derive(Deserialize)]
    pub struct ListQuery {
        limit: Option<i64>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)))]
    pub async fn list_jobs(state: GetState, permissions: GetPermissionManager, server: GetServer, Query(q): Query<ListQuery>) -> ApiResponseResult {
        need(&permissions, &["files.read"])?;
        let jobs = store::list_jobs(&state.database, server.uuid, q.limit.unwrap_or(20).clamp(1, 100)).await?;
        ApiResponse::new_serialized(json!({ "jobs": jobs.iter().map(store::JobRow::to_json).collect::<Vec<_>>() })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)), params(("server" = String, Path, description = "The server ID"), ("id" = String, Path, description = "The job ID")))]
    pub async fn get_job(state: GetState, permissions: GetPermissionManager, server: GetServer, Path((_srv, jid)): Path<(String, String)>) -> ApiResponseResult {
        need(&permissions, &["files.read"])?;
        let id = job_id(&[jid])?;
        match store::get_job(&state.database, server.uuid, id).await? {
            Some(j) => ApiResponse::new_serialized(json!({ "job": j.to_json() })).ok(),
            None => Err(err(StatusCode::NOT_FOUND, "job not found")),
        }
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = CONFLICT, body = ApiError)), params(("server" = String, Path, description = "The server ID"), ("id" = String, Path, description = "The job ID")))]
    pub async fn cancel_job(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        activity_logger: GetServerActivityLogger,
        Path((_srv, jid)): Path<(String, String)>,
    ) -> ApiResponseResult {
        let id = job_id(&[jid])?;
        let Some(j) = store::get_job(&state.database, server.uuid, id).await? else { return Err(err(StatusCode::NOT_FOUND, "job not found")) };
        if let Some(pl) = j.plan() {
            for perm in plan_permissions(&pl) {
                permissions.has_server_permission(perm)?;
            }
        }
        match store::request_cancel(&state.database, id).await? {
            Some(new_state) => {
                store::event(&state.database, user.uuid, Some(server.uuid), Some(&j.instance_slug), Some(id), "cancel", json!({"kind": j.kind}), &new_state, None).await;
                activity_logger.log("h0rizon:market.job.cancel", json!({"job": id, "state": new_state})).await;
                let j = store::get_job(&state.database, server.uuid, id).await?.map(|j| j.to_json()).unwrap_or(Value::Null);
                ApiResponse::new_serialized(json!({ "job": j })).ok()
            }
            None => Err(err(StatusCode::CONFLICT, "this job can't be cancelled any more")),
        }
    }

    #[utoipa::path(post, path = "/", responses((status = CREATED, body = Value), (status = CONFLICT, body = ApiError)), params(("server" = String, Path, description = "The server ID"), ("id" = String, Path, description = "The job ID")))]
    pub async fn rollback_job(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        ip: shared::GetIp,
        activity_logger: GetServerActivityLogger,
        Path((_srv, jid)): Path<(String, String)>,
    ) -> ApiResponseResult {
        available(&server)?;
        let id = job_id(&[jid])?;
        let Some(j) = store::get_job(&state.database, server.uuid, id).await? else { return Err(err(StatusCode::NOT_FOUND, "job not found")) };
        if !j.can_rollback() {
            return Err(err(StatusCode::CONFLICT, "this job can't be rolled back (only finished jobs, within 14 days, with a restore point)"));
        }
        let Some(orig) = j.plan() else { return Err(err(StatusCode::CONFLICT, "the job's plan is unreadable")) };
        for perm in plan_permissions(&orig) {
            permissions.has_server_permission(perm)?;
        }
        let client = wings::client_for(&state, &server).await?;
        if wings::is_running(&client, server.uuid).await.unwrap_or(true) {
            return Err(err(StatusCode::CONFLICT, "stop the server before rolling back"));
        }
        let mut rp = plan::new_plan("rollback", server.uuid, user.uuid, orig.target.clone(), &chrono::Utc::now().to_rfc3339());
        rp.items = orig.items.clone();
        rp.restore_point = orig.restore_point.clone();
        let rp = plan::seal(rp);
        let scope = serde_json::to_value(Scope::from_credential(permissions.scope())).unwrap_or(Value::Null);
        let key = format!("rollback-{}", j.id.simple());
        match store::insert_job(&state.database, user.uuid, server.uuid, &j.instance_slug, "rollback", &key, &rp, "queued", false, Some(j.id), &scope, Some(ip.0.to_string())).await? {
            Insert::Existing(r) => ApiResponse::new_serialized(json!({ "job": r.to_json() })).ok(),
            Insert::Busy => Err(err(StatusCode::CONFLICT, "another marketplace job is running on this target")),
            Insert::Created(r) => {
                store::event(&state.database, user.uuid, Some(server.uuid), Some(&j.instance_slug), Some(r.id), "rollback", json!({"of": j.id, "items": orig.items}), "queued", None).await;
                activity_logger.log("h0rizon:market.job.rollback", json!({"job": r.id, "of": j.id})).await;
                ApiResponse::new_serialized(json!({ "job": r.to_json() })).with_status(StatusCode::CREATED).ok()
            }
        }
    }

    /* ---------------- installed content ---------------- */

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("target" = Option<String>, Query, description = "Instance slug")))]
    pub async fn installed(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Query(q): Query<TargetQuery>) -> ApiResponseResult {
        need(&permissions, READ)?;
        available(&server)?;
        let c = service::ctx(&state, &server, user.uuid, q.target.as_deref()).await?;
        let m = service::read_manifest(&c).await?;
        let files = service::content_files(&c).await?;
        let unknown = service::unknown_files(&m, &files);
        ApiResponse::new_serialized(service::installed_view(&c, &m, unknown).await?).ok()
    }

    /* ---------------- recommendations (2026-11-29, D-045) ---------------- */

    /// Add-ons this target is missing, scored from its software and version, what it has, its memory, crashes and
    /// players, and what other targets on this panel with the same add-ons also have (`market::recommend`).
    /// Cached 5 minutes per target.
    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = crate::market::recommend::Recommendations),
        (status = CONFLICT, body = ApiError),
    ), params(("target" = Option<String>, Query, description = "Instance slug")))]
    pub async fn recommendations(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Query(q): Query<TargetQuery>) -> ApiResponseResult {
        use crate::market::recommend as rec;
        need(&permissions, READ)?;
        available(&server)?;
        let c = service::ctx(&state, &server, user.uuid, q.target.as_deref()).await?;
        // the manifest is read every time so an install or removal changes the cache key at once
        let m = service::read_manifest(&c).await.unwrap_or_default();
        let mut ids: Vec<&str> = m.items.iter().map(|i| i.project_id.as_str()).collect();
        ids.sort_unstable();
        let mut h = std::collections::hash_map::DefaultHasher::new();
        std::hash::Hash::hash(&ids, &mut h);
        let key = format!("h0rizon::recommend::v2::{}::{}::{:x}", server.uuid, c.slug(), std::hash::Hasher::finish(&h));
        let st = state.clone();
        let out: rec::Recommendations = state
            .cache
            .cached(&key, 300, || async move {
                let software = c.profile.software.clone();
                let category = rec::kind(software.as_deref());
                let mut f = rec::Facts { name: c.target.name.clone(), software, version: c.profile.version.clone(), ..Default::default() };
                let Some(cat) = category else {
                    return Ok::<_, anyhow::Error>(rec::Recommendations { software: f.software, version: f.version, category: None, items: vec![] });
                };
                // what it has: the manifest, files it doesn't list, and indexed titles
                for i in &m.items {
                    f.installed_ids.insert(i.project_id.clone());
                    f.installed_names.push(i.project_id.to_ascii_lowercase());
                    f.installed_names.push(rec::file_name(&i.path));
                }
                if let Ok(files) = service::content_files(&c).await {
                    f.installed_names.extend(service::unknown_files(&m, &files).iter().map(|u| rec::file_name(&u.path)));
                }
                for r in store::installs(&st.database, server.uuid, &c.slug()).await? {
                    f.installed_ids.insert(r.item.project_id.clone());
                    f.installed_names.extend(r.title.map(|t| t.to_ascii_lowercase()));
                }
                (f.mem_avg, f.mem_peak) = rec::memory(&c.client, &server).await;
                (f.crashes_7d, f.oom_7d, f.peak_players_7d) = rec::history(&st.database, server.uuid).await?;
                let peers = rec::peers(&st.database, server.uuid, &c.slug(), cat.id()).await?;
                let projects = rec::resolve(&st, &rec::keys(&f, &peers)).await?;
                let items = rec::verified(&st, rec::rank(&f, &peers, &projects), &c.profile).await;
                Ok(rec::Recommendations { software: f.software, version: f.version, category: Some(cat.id().to_string()), items })
            })
            .await
            .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("recommendations failed: {e}")))?;
        ApiResponse::new_serialized(out).ok()
    }

    async fn no_active_job(state: &GetState, server: uuid::Uuid, slug: &str) -> Result<(), ApiResponse> {
        let jobs = store::list_jobs(&state.database, server, 20).await?;
        if jobs.iter().any(|j| j.instance_slug == slug && store::ACTIVE_STATES.contains(&j.state.as_str())) {
            return Err(err(StatusCode::CONFLICT, "a marketplace job is running on this target; try again when it's done"));
        }
        Ok(())
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value)), params(("target" = Option<String>, Query, description = "Instance slug")))]
    pub async fn reconcile(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Query(q): Query<TargetQuery>) -> ApiResponseResult {
        need(&permissions, &["files.read-content"])?;
        available(&server)?;
        limit(&state, &user).await?;
        let c = service::ctx(&state, &server, user.uuid, q.target.as_deref()).await?;
        no_active_job(&state, server.uuid, &c.slug()).await?;
        let (m, changed, unknown) = service::reconcile(&c).await?;
        // writing the manifest is a file write (files.create); without it only the index is rebuilt
        if changed && permissions.has_server_permission("files.create").is_ok() {
            service::write_manifest(&c, &m).await?;
        }
        store::event(&state.database, user.uuid, Some(server.uuid), Some(&c.slug()), None, "reconcile", json!({"items": m.items.len()}), "succeeded", Some(json!({"changed": changed, "unknown": unknown.len()}))).await;
        ApiResponse::new_serialized(service::installed_view(&c, &m, unknown).await?).ok()
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value)), params(("target" = Option<String>, Query, description = "Instance slug")))]
    pub async fn updates_check(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Query(q): Query<TargetQuery>) -> ApiResponseResult {
        need(&permissions, READ)?;
        available(&server)?;
        limit(&state, &user).await?;
        let c = service::ctx(&state, &server, user.uuid, q.target.as_deref()).await?;
        let m = service::read_manifest(&c).await?;
        store::reindex(&state.database, server.uuid, &c.slug(), &m, user.uuid).await.map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
        let (latest, list) = updates::check(&state, service::cf_key(&state).await, &c.profile, &m)
            .await
            .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("could not check for updates: {e}")))?;
        for i in m.items.iter().filter(|i| updates::checkable(i)) {
            let l = latest.get(&i.path).map(|v| (v.id.as_str(), v.version_number.as_str()));
            store::set_latest(&state.database, server.uuid, &c.slug(), &i.path, l).await?;
        }
        // v1.2: compatibility of every installed version ("Version mismatch"); a failure doesn't fail the update check
        let compat = match updates::installed_compat(&state, service::cf_key(&state).await, &c.profile, &m).await {
            Ok(r) => {
                store::set_compat(&state.database, server.uuid, &c.slug(), &r).await?;
                r.into_iter().map(|(p, (s, why))| (p, json!({"status": s, "reason": why}))).collect::<serde_json::Map<String, Value>>()
            }
            Err(e) => {
                tracing::debug!("h0rizon: compatibility check failed: {e:#}");
                serde_json::Map::new()
            }
        };
        ApiResponse::new_serialized(json!({ "updates": list, "compat": compat, "checked_at": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true) })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct SettingsPayload {
        /// `release` | `beta`.
        channel: Option<String>,
        /// path → pinned.
        #[serde(default)]
        pins: std::collections::BTreeMap<String, bool>,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value)), request_body = inline(SettingsPayload), params(("target" = Option<String>, Query, description = "Instance slug")))]
    pub async fn settings(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        activity_logger: GetServerActivityLogger,
        Query(q): Query<TargetQuery>,
        shared::Payload(data): shared::Payload<SettingsPayload>,
    ) -> ApiResponseResult {
        need(&permissions, &["files.read-content", "files.create"])?;
        available(&server)?;
        if data.pins.len() > 2000 {
            return Err(bad("too many pins"));
        }
        let c = service::ctx(&state, &server, user.uuid, q.target.as_deref()).await?;
        no_active_job(&state, server.uuid, &c.slug()).await?;
        let mut m: Manifest = service::read_manifest(&c).await?;
        if let Some(ch) = data.channel.as_deref() {
            if ch != "release" && ch != "beta" {
                return Err(bad("channel must be release or beta"));
            }
            m.channel = ch.into();
        }
        for (path, pinned) in &data.pins {
            let Ok(p) = paths::normalize(path) else { return Err(bad(format!("invalid path {path:?}"))) };
            if !m.set_pin(&p, *pinned) {
                return Err(bad(format!("{p} isn't in the installed list")));
            }
        }
        service::write_manifest(&c, &m).await?;
        store::reindex(&state.database, server.uuid, &c.slug(), &m, user.uuid).await.map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
        let detail = json!({"channel": m.channel, "pins": data.pins});
        store::event(&state.database, user.uuid, Some(server.uuid), Some(&c.slug()), None, "settings", detail.clone(), "succeeded", None).await;
        activity_logger.log("h0rizon:market.settings", detail).await;
        ApiResponse::new_serialized(json!({})).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("target" = Option<String>, Query, description = "Instance slug")))]
    pub async fn diagnose(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Query(q): Query<TargetQuery>) -> ApiResponseResult {
        need(&permissions, &["files.read-content"])?;
        available(&server)?;
        let c = service::ctx(&state, &server, user.uuid, q.target.as_deref()).await?;
        let m = service::read_manifest(&c).await.unwrap_or_default();
        let log = wings::read_tail(&c.client, server.uuid, &c.abs("logs/latest.log"), diagnose::TAIL_BYTES, 64 * 1024 * 1024)
            .await
            .map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?
            .unwrap_or_default();
        let findings = diagnose::analyze(&log, &m.items, c.profile.java);
        if !findings.is_empty() {
            // a crash on a target that carries a preset counts against the preset's health (§13 #11)
            crate::market::presets::service::note_crash(&state, server.uuid, &c.slug(), user.uuid).await;
        }
        let rollback = if findings.is_empty() { None } else { store::last_rollbackable(&state.database, server.uuid, &c.slug()).await?.map(|j| j.id) };
        ApiResponse::new_serialized(json!({ "findings": findings, "rollback_job": rollback })).ok()
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/market/targets", r(OpenApiRouter::new().routes(routes!(h::targets))))
        .nest("/market/plan", r(OpenApiRouter::new().routes(routes!(h::plan_install))))
        .nest("/market/plan/remove", r(OpenApiRouter::new().routes(routes!(h::plan_remove))))
        .nest("/market/plan/update", r(OpenApiRouter::new().routes(routes!(h::plan_update))))
        .nest("/market/jobs", r(OpenApiRouter::new().routes(routes!(h::start_job, h::list_jobs))))
        .nest("/market/jobs/{id}", r(OpenApiRouter::new().routes(routes!(h::get_job))))
        .nest("/market/jobs/{id}/cancel", r(OpenApiRouter::new().routes(routes!(h::cancel_job))))
        .nest("/market/jobs/{id}/rollback", r(OpenApiRouter::new().routes(routes!(h::rollback_job))))
        .nest("/market/installed", r(OpenApiRouter::new().routes(routes!(h::installed))))
        .nest("/market/installed/reconcile", r(OpenApiRouter::new().routes(routes!(h::reconcile))))
        .nest("/market/updates/check", r(OpenApiRouter::new().routes(routes!(h::updates_check))))
        .nest("/market/settings", r(OpenApiRouter::new().routes(routes!(h::settings))))
        .nest("/market/diagnose", r(OpenApiRouter::new().routes(routes!(h::diagnose))))
        .nest("/market/recommendations", r(OpenApiRouter::new().routes(routes!(h::recommendations))))
        .with_state(state.clone())
}
