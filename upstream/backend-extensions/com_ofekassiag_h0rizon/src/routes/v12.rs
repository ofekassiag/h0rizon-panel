//! Extension v1.2 routes (plan.md §3/§4 [ext] items; see `extras` for how each one works).
//! - server (`/api/client/servers/{server}/h0rizon/…`, session + server access checked by the parent router):
//!   `GET schedules/extras` (`schedules.read`), `PUT schedules/{schedule}/tell` (`schedules.read`),
//!   `PUT|DELETE schedules/{schedule}/once` (`schedules.update` + `schedules.delete`),
//!   `PUT|DELETE schedules/{schedule}/players-condition` (`schedules.update`), `GET|PUT|DELETE setup/notify`,
//!   `GET subusers/activity` (`subusers.read`), `GET backups/storage`, `GET backups/{backup}/failure`
//!   (`backups.read`), `GET files/changes` (`files.read`), `GET|POST bans/timed`, `DELETE bans/timed/{id}`
//!   (`control.console`), `GET|PUT firewall/notes` (`firewall.read` / `firewall.update`).
//! - client (`/api/client/h0rizon/…`, any signed-in user, their own servers only): `GET attention`,
//!   `GET maintenance`, `GET shared/owners`.
//! - admin (`/api/admin/h0rizon/…`): `GET|PUT backup-quota` (`settings.read` / `settings.update`),
//!   `GET|PUT servers/{server}/backup-quota` (`servers.read` / `servers.update`), `GET|POST maintenance`,
//!   `PUT|DELETE maintenance/{id}` (`nodes.read` / `nodes.update`).
//! - auth (`/api/auth/h0rizon/…`, public): `GET nodes/online` → `{online}` only.

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod server {
    use axum::{
        extract::{Path, Query},
        http::StatusCode,
    };
    use serde::Deserialize;
    use serde_json::{Value, json};
    use shared::{
        ApiError, GetState,
        models::{
            server::{GetServer, GetServerActivityLogger},
            server_schedule::ServerSchedule,
            user::{GetPermissionManager, GetUser},
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use sqlx::Row;
    use utoipa::ToSchema;

    use crate::{
        extras::{backups, bans, filechanges, firewall, people, schedruns, schedx, setupwatch},
        market::engine::{
            service::{bad, err},
            wings::Scope,
        },
    };

    async fn schedule_of(state: &GetState, server: uuid::Uuid, id: &str) -> Result<ServerSchedule, ApiResponse> {
        let id = uuid::Uuid::parse_str(id).map_err(|_| bad("invalid schedule"))?;
        ServerSchedule::by_server_uuid_uuid(&state.database, server, id)
            .await
            .map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
            .ok_or_else(|| err(StatusCode::NOT_FOUND, "schedule not found"))
    }

    /* ---------------- schedules ---------------- */

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn schedule_extras(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer) -> ApiResponseResult {
        permissions.has_server_permission("schedules.read")?;
        let db = &state.database;
        let tell = schedruns::my_modes(db, server.uuid, user.uuid).await?;
        let once = sqlx::query("SELECT schedule_uuid, last_error FROM h0_schedule_once WHERE server_uuid = $1").bind(server.uuid).fetch_all(db.read()).await?;
        let once: serde_json::Map<String, Value> = once
            .iter()
            .map(|r| Ok((r.try_get::<uuid::Uuid, _>("schedule_uuid")?.to_string(), json!({"last_error": r.try_get::<Option<String>, _>("last_error")?}))))
            .collect::<Result<_, sqlx::Error>>()?;
        let conds = sqlx::query("SELECT schedule_uuid, max_players, marker_present FROM h0_schedule_player_conditions WHERE server_uuid = $1").bind(server.uuid).fetch_all(db.read()).await?;
        let conds: serde_json::Map<String, Value> = conds
            .iter()
            .map(|r| {
                let n = r.try_get::<i32, _>("max_players")? as i64;
                Ok((r.try_get::<uuid::Uuid, _>("schedule_uuid")?.to_string(), json!({"max_players": n, "marker": schedx::marker(n), "marker_present": r.try_get::<Option<bool>, _>("marker_present")?})))
            })
            .collect::<Result<_, sqlx::Error>>()?;
        ApiResponse::new_serialized(json!({ "tell": tell, "default_tell": "failure", "once": once, "player_conditions": conds })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct TellPayload {
        /// `failure` | `always` | `never`.
        mode: String,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)), params(
        ("server" = String, Path, description = "The server ID"), ("schedule" = String, Path, description = "The schedule ID"),
    ), request_body = inline(TellPayload))]
    pub async fn put_tell(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Path((_s, id)): Path<(String, String)>, shared::Payload(d): shared::Payload<TellPayload>) -> ApiResponseResult {
        permissions.has_server_permission("schedules.read")?;
        if !schedruns::MODES.contains(&d.mode.as_str()) {
            return Err(bad("mode must be failure, always or never"));
        }
        let s = schedule_of(&state, server.uuid, &id).await?;
        state.cache.ratelimit("h0rizon/schedules", 60, 3600, user.uuid.to_string()).await?;
        schedruns::set_mode(&state.database, server.uuid, s.uuid, user.uuid, &d.mode).await?;
        ApiResponse::new_serialized(json!({ "mode": d.mode })).ok()
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID"), ("schedule" = String, Path, description = "The schedule ID")))]
    pub async fn put_once(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, activity: GetServerActivityLogger, Path((_s, id)): Path<(String, String)>) -> ApiResponseResult {
        permissions.has_server_permission("schedules.update")?;
        permissions.has_server_permission("schedules.delete")?;
        let s = schedule_of(&state, server.uuid, &id).await?;
        state.cache.ratelimit("h0rizon/schedules", 60, 3600, user.uuid.to_string()).await?;
        schedx::set_once(&state.database, server.uuid, s.uuid, user.uuid, &Scope::from_credential(permissions.scope())).await?;
        activity.log("server:h0rizon.schedule.once", json!({"schedule": s.uuid, "once": true})).await;
        ApiResponse::new_serialized(json!({ "once": true })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID"), ("schedule" = String, Path, description = "The schedule ID")))]
    pub async fn delete_once(state: GetState, permissions: GetPermissionManager, server: GetServer, activity: GetServerActivityLogger, Path((_s, id)): Path<(String, String)>) -> ApiResponseResult {
        permissions.has_server_permission("schedules.update")?;
        let s = schedule_of(&state, server.uuid, &id).await?;
        schedx::clear_once(&state.database, s.uuid).await?;
        activity.log("server:h0rizon.schedule.once", json!({"schedule": s.uuid, "once": false})).await;
        ApiResponse::new_serialized(json!({ "once": false })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct ConditionPayload {
        /// Runs only while fewer than this many players are online (1 to 1000).
        max_players: i64,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)), params(
        ("server" = String, Path, description = "The server ID"), ("schedule" = String, Path, description = "The schedule ID"),
    ), request_body = inline(ConditionPayload))]
    pub async fn put_condition(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Path((_s, id)): Path<(String, String)>, shared::Payload(d): shared::Payload<ConditionPayload>) -> ApiResponseResult {
        permissions.has_server_permission("schedules.update")?;
        let n = schedx::valid_max(d.max_players).map_err(bad)?;
        let s = schedule_of(&state, server.uuid, &id).await?;
        state.cache.ratelimit("h0rizon/schedules", 60, 3600, user.uuid.to_string()).await?;
        schedx::set_condition(&state.database, server.uuid, s.uuid, n, user.uuid).await?;
        let m = schedx::marker(n);
        // the marker appears within a minute; the SPA adds `condition` to the schedule through core's schedule API
        ApiResponse::new_serialized(json!({ "max_players": n, "marker": m, "condition": {"type": "file_exists", "file": m} })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID"), ("schedule" = String, Path, description = "The schedule ID")))]
    pub async fn delete_condition(state: GetState, permissions: GetPermissionManager, server: GetServer, Path((_s, id)): Path<(String, String)>) -> ApiResponseResult {
        permissions.has_server_permission("schedules.update")?;
        let s = schedule_of(&state, server.uuid, &id).await?;
        if let Some((srv, n)) = schedx::clear_condition(&state.database, s.uuid).await?
            && let Ok(client) = crate::market::engine::wings::client_for(&state, &server).await
            && let Err(e) = schedx::write_marker(&client, srv, n, false).await
        {
            tracing::debug!("h0rizon: removing a player marker failed: {e:#}");
        }
        ApiResponse::new_serialized(json!({})).ok()
    }

    /* ---------------- setup notify ---------------- */

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn get_setup_notify(state: GetState, user: GetUser, server: GetServer) -> ApiResponseResult {
        ApiResponse::new_serialized(json!({ "notify": setupwatch::watching(&state.database, server.uuid, user.uuid).await? })).ok()
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = CONFLICT, body = ApiError)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn put_setup_notify(state: GetState, user: GetUser, server: GetServer) -> ApiResponseResult {
        let status: Option<String> = sqlx::query("SELECT status::text AS s FROM servers WHERE uuid = $1").bind(server.uuid).fetch_one(state.database.read()).await?.try_get("s")?;
        if status.as_deref() != Some("INSTALLING") {
            return Err(err(StatusCode::CONFLICT, "the server isn't setting up"));
        }
        setupwatch::watch(&state.database, server.uuid, user.uuid).await?;
        ApiResponse::new_serialized(json!({ "notify": true })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn delete_setup_notify(state: GetState, user: GetUser, server: GetServer) -> ApiResponseResult {
        setupwatch::unwatch(&state.database, server.uuid, user.uuid).await?;
        ApiResponse::new_serialized(json!({ "notify": false })).ok()
    }

    /* ---------------- users, backups, files ---------------- */

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn subuser_activity(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        permissions.has_server_permission("subusers.read")?;
        ApiResponse::new_serialized(people::subuser_activity(&state.database, server.uuid).await?).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn backup_storage(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        permissions.has_server_permission("backups.read")?;
        ApiResponse::new_serialized(backups::storage(&state.database, server.uuid).await?).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)), params(("server" = String, Path, description = "The server ID"), ("backup" = String, Path, description = "The backup ID")))]
    pub async fn backup_failure(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, Path((_s, id)): Path<(String, String)>) -> ApiResponseResult {
        permissions.has_server_permission("backups.read")?;
        let id = uuid::Uuid::parse_str(&id).map_err(|_| bad("invalid backup"))?;
        let row = sqlx::query("SELECT successful, completed FROM server_backups WHERE uuid = $1 AND server_uuid = $2").bind(id).bind(server.uuid).fetch_optional(state.database.read()).await?;
        let Some(row) = row else { return Err(err(StatusCode::NOT_FOUND, "backup not found")) };
        let done: Option<chrono::NaiveDateTime> = row.try_get("completed")?;
        if done.is_none() || row.try_get::<bool, _>("successful")? {
            return ApiResponse::new_serialized(json!({ "failed": false, "reason": null, "lines": [] })).ok();
        }
        state.cache.ratelimit("h0rizon/backup-failure", 30, 3600, user.uuid.to_string()).await?;
        let (st, srv) = (state.clone(), server.0.clone());
        let v: Value = state
            .cache
            .cached(&format!("h0rizon/backup-failure/{id}"), 600, || async move { backups::failure_reason(&st, &srv, id).await })
            .await
            .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("could not read the node's log: {e}")))?;
        let mut v = v;
        v["failed"] = json!(true);
        ApiResponse::new_serialized(v).ok()
    }

    #[derive(Deserialize)]
    pub struct ChangesQuery {
        file: Option<String>,
        limit: Option<i64>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn file_changes(state: GetState, permissions: GetPermissionManager, mut server: GetServer, Query(q): Query<ChangesQuery>) -> ApiResponseResult {
        permissions.has_server_permission("files.read")?;
        let file = q.file.filter(|f| !f.is_empty() && f.len() <= 1024);
        let mut items = filechanges::recent(&state.database, server.uuid, file.as_deref(), q.limit.unwrap_or(50)).await?;
        // a subuser never sees paths their ignored-files list hides (as core files routes do)
        items.retain(|c| !server.is_ignored(&c.file, false));
        ApiResponse::new_serialized(json!({ "changes": items, "counting": "lines added and removed; moved lines are not counted" })).ok()
    }

    /* ---------------- timed bans ---------------- */

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn list_bans(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        permissions.has_server_permission("control.console")?;
        ApiResponse::new_serialized(json!({ "bans": bans::pending(&state.database, server.uuid).await? })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct BanPayload {
        player: String,
        #[serde(default)]
        reason: String,
        /// 5 minutes to 365 days.
        minutes: i64,
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError), (status = CONFLICT, body = ApiError)), params(
        ("server" = String, Path, description = "The server ID"),
    ), request_body = inline(BanPayload))]
    pub async fn create_ban(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        server: GetServer,
        activity: GetServerActivityLogger,
        shared::Payload(d): shared::Payload<BanPayload>,
    ) -> ApiResponseResult {
        permissions.has_server_permission("control.console")?;
        let player = bans::valid_player(&d.player).map_err(bad)?;
        let reason = bans::valid_reason(&d.reason).map_err(bad)?;
        let minutes = bans::valid_minutes(d.minutes).map_err(bad)?;
        if bans::count_pending(&state.database, server.uuid).await? >= bans::MAX_PENDING {
            return Err(err(StatusCode::CONFLICT, format!("at most {} timed bans per server", bans::MAX_PENDING)));
        }
        state.cache.ratelimit("h0rizon/bans", 60, 3600, user.uuid.to_string()).await?;
        let cmd = bans::ban_command(&player, &reason);
        bans::send(&state, &server, cmd.clone()).await.map_err(|e| err(StatusCode::BAD_GATEWAY, format!("could not send the ban: {e}")))?;
        activity.log("server:console.command", json!({ "command": cmd })).await;
        let until = chrono::Utc::now() + chrono::Duration::minutes(minutes);
        let id = bans::insert(&state.database, server.uuid, &player, &reason, until, user.uuid, &Scope::from_credential(permissions.scope())).await?;
        ApiResponse::new_serialized(json!({ "id": id, "player": player, "unban_at": until.to_rfc3339_opts(chrono::SecondsFormat::Secs, true) })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = Value), (status = NOT_FOUND, body = ApiError)), params(("server" = String, Path, description = "The server ID"), ("id" = String, Path, description = "The timed ban ID")))]
    pub async fn cancel_ban(state: GetState, permissions: GetPermissionManager, server: GetServer, Path((_s, id)): Path<(String, String)>) -> ApiResponseResult {
        permissions.has_server_permission("control.console")?;
        let id = uuid::Uuid::parse_str(&id).map_err(|_| bad("invalid id"))?;
        if !bans::cancel(&state.database, server.uuid, id).await? {
            return Err(err(StatusCode::NOT_FOUND, "timed ban not found"));
        }
        ApiResponse::new_serialized(json!({ "note": "The timer is off; the player stays banned until someone pardons them." })).ok()
    }

    /* ---------------- firewall notes ---------------- */

    #[utoipa::path(get, path = "/", responses((status = OK, body = Value)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn firewall_notes(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        permissions.has_server_permission("firewall.read")?;
        ApiResponse::new_serialized(json!({ "rules": firewall::notes(&state.database, server.uuid).await? })).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct NotePayload {
        /// The rule's position in core's current list.
        index: usize,
        /// Empty removes the note.
        note: String,
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = Value), (status = BAD_REQUEST, body = ApiError)), params(("server" = String, Path, description = "The server ID")), request_body = inline(NotePayload))]
    pub async fn put_firewall_note(state: GetState, permissions: GetPermissionManager, user: GetUser, server: GetServer, shared::Payload(d): shared::Payload<NotePayload>) -> ApiResponseResult {
        permissions.has_server_permission("firewall.update")?;
        let note = firewall::valid_note(&d.note).map_err(bad)?;
        let rules = firewall::rules(&state.database, server.uuid).await?;
        let Some(rule) = rules.get(d.index) else { return Err(bad("no rule at that position")) };
        state.cache.ratelimit("h0rizon/firewall-notes", 60, 3600, user.uuid.to_string()).await?;
        firewall::set_note(&state.database, server.uuid, &firewall::rule_key(rule), note.as_deref(), user.uuid).await?;
        ApiResponse::new_serialized(json!({ "rules": firewall::notes(&state.database, server.uuid).await? })).ok()
    }
}

mod client {
    use shared::{
        GetState,
        models::user::GetUser,
        response::{ApiResponse, ApiResponseResult},
    };

    use crate::extras::{attention, maintenance, people};

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)))]
    pub async fn attention(state: GetState, user: GetUser) -> ApiResponseResult {
        ApiResponse::new_serialized(serde_json::json!({ "servers": attention::for_user(&state.database, user.uuid).await?, "refresh_secs": 300 })).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)))]
    pub async fn maintenance(state: GetState, user: GetUser) -> ApiResponseResult {
        ApiResponse::new_serialized(maintenance::for_user(&state.database, user.uuid).await?).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)))]
    pub async fn owners(state: GetState, user: GetUser) -> ApiResponseResult {
        ApiResponse::new_serialized(people::owners(&state.database, user.uuid).await?).ok()
    }
}

mod admin {
    use axum::{extract::Path, http::StatusCode};
    use serde::Deserialize;
    use serde_json::json;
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

    use crate::{
        extras::{backups, maintenance},
        market::engine::service::{bad, err},
    };

    #[derive(ToSchema, Deserialize)]
    pub struct QuotaPayload {
        /// Bytes (1 MiB to 1 PiB); null removes it.
        quota_bytes: Option<i64>,
    }

    fn quota(q: Option<i64>) -> Result<Option<i64>, ApiResponse> {
        q.map(backups::valid_quota).transpose().map_err(bad)
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value), (status = FORBIDDEN, body = ApiError)))]
    pub async fn get_default_quota(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("settings.read")?;
        ApiResponse::new_serialized(json!({ "quota_bytes": backups::default_quota(&state.database).await?, "enforced": false })).ok()
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = serde_json::Value), (status = BAD_REQUEST, body = ApiError)), request_body = inline(QuotaPayload))]
    pub async fn put_default_quota(state: GetState, permissions: GetPermissionManager, activity: GetAdminActivityLogger, shared::Payload(d): shared::Payload<QuotaPayload>) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        let q = quota(d.quota_bytes)?;
        backups::set_default_quota(&state.database, q).await?;
        activity.log("h0rizon:backup-quota.default", json!({ "quota_bytes": q })).await;
        ApiResponse::new_serialized(json!({ "quota_bytes": q, "enforced": false })).ok()
    }

    async fn server_exists(state: &GetState, id: &str) -> Result<uuid::Uuid, ApiResponse> {
        let id = uuid::Uuid::parse_str(id).map_err(|_| bad("invalid server"))?;
        let found = sqlx::query("SELECT 1 FROM servers WHERE uuid = $1").bind(id).fetch_optional(state.database.read()).await.map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
        found.map(|_| id).ok_or_else(|| err(StatusCode::NOT_FOUND, "server not found"))
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value), (status = NOT_FOUND, body = ApiError)), params(("server" = String, Path, description = "The server ID")))]
    pub async fn get_server_quota(state: GetState, permissions: GetPermissionManager, Path(server): Path<String>) -> ApiResponseResult {
        permissions.has_admin_permission("servers.read")?;
        let id = server_exists(&state, &server).await?;
        let mut v = backups::storage(&state.database, id).await?;
        v["server_quota_bytes"] = json!(backups::server_quota(&state.database, id).await?);
        ApiResponse::new_serialized(v).ok()
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = serde_json::Value), (status = BAD_REQUEST, body = ApiError)), params(("server" = String, Path, description = "The server ID")), request_body = inline(QuotaPayload))]
    pub async fn put_server_quota(
        state: GetState,
        permissions: GetPermissionManager,
        user: GetUser,
        activity: GetAdminActivityLogger,
        Path(server): Path<String>,
        shared::Payload(d): shared::Payload<QuotaPayload>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("servers.update")?;
        let id = server_exists(&state, &server).await?;
        let q = quota(d.quota_bytes)?;
        backups::set_server_quota(&state.database, id, q, user.uuid).await?;
        activity.log("h0rizon:backup-quota.server", json!({ "server": id, "quota_bytes": q })).await;
        let mut v = backups::storage(&state.database, id).await?;
        v["server_quota_bytes"] = json!(q);
        ApiResponse::new_serialized(v).ok()
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value), (status = FORBIDDEN, body = ApiError)))]
    pub async fn list_maintenance(state: GetState, permissions: GetPermissionManager) -> ApiResponseResult {
        permissions.has_admin_permission("nodes.read")?;
        ApiResponse::new_serialized(json!({ "notices": maintenance::list_all(&state.database).await? })).ok()
    }

    async fn checked(state: &GetState, d: &maintenance::NoticeIn) -> Result<maintenance::Notice, ApiResponse> {
        let n = maintenance::validate(d, chrono::Utc::now()).map_err(bad)?;
        if let Some(node) = n.node
            && !maintenance::node_exists(&state.database, node).await.map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
        {
            return Err(err(StatusCode::NOT_FOUND, "node not found"));
        }
        Ok(n)
    }

    #[utoipa::path(post, path = "/", responses((status = OK, body = serde_json::Value), (status = BAD_REQUEST, body = ApiError)), request_body = inline(maintenance::NoticeIn))]
    pub async fn create_maintenance(state: GetState, permissions: GetPermissionManager, user: GetUser, activity: GetAdminActivityLogger, shared::Payload(d): shared::Payload<maintenance::NoticeIn>) -> ApiResponseResult {
        permissions.has_admin_permission("nodes.update")?;
        let n = checked(&state, &d).await?;
        if maintenance::count_active(&state.database).await? >= maintenance::MAX_ACTIVE {
            return Err(err(StatusCode::CONFLICT, format!("at most {} notices at a time", maintenance::MAX_ACTIVE)));
        }
        let id = maintenance::insert(&state.database, &n, user.uuid).await?;
        let node_name: Option<String> = match n.node {
            Some(node) => sqlx::query("SELECT name FROM nodes WHERE uuid = $1").bind(node).fetch_optional(state.database.read()).await?.map(|r| r.try_get("name")).transpose()?,
            None => None,
        };
        let told = maintenance::announce(&state.database, id, &n, node_name.as_deref()).await?;
        activity.log("h0rizon:maintenance.create", json!({ "id": id, "node": n.node, "title": n.title })).await;
        ApiResponse::new_serialized(json!({ "id": id, "notified": told })).ok()
    }

    #[utoipa::path(put, path = "/", responses((status = OK, body = serde_json::Value), (status = NOT_FOUND, body = ApiError)), params(("id" = String, Path, description = "The notice ID")), request_body = inline(maintenance::NoticeIn))]
    pub async fn update_maintenance(state: GetState, permissions: GetPermissionManager, activity: GetAdminActivityLogger, Path(id): Path<String>, shared::Payload(d): shared::Payload<maintenance::NoticeIn>) -> ApiResponseResult {
        permissions.has_admin_permission("nodes.update")?;
        let id = uuid::Uuid::parse_str(&id).map_err(|_| bad("invalid id"))?;
        let n = checked(&state, &d).await?;
        if !maintenance::update(&state.database, id, &n).await? {
            return Err(err(StatusCode::NOT_FOUND, "notice not found"));
        }
        activity.log("h0rizon:maintenance.update", json!({ "id": id })).await;
        ApiResponse::new_serialized(json!({ "id": id })).ok()
    }

    #[utoipa::path(delete, path = "/", responses((status = OK, body = serde_json::Value), (status = NOT_FOUND, body = ApiError)), params(("id" = String, Path, description = "The notice ID")))]
    pub async fn delete_maintenance(state: GetState, permissions: GetPermissionManager, activity: GetAdminActivityLogger, Path(id): Path<String>) -> ApiResponseResult {
        permissions.has_admin_permission("nodes.update")?;
        let id = uuid::Uuid::parse_str(&id).map_err(|_| bad("invalid id"))?;
        if !maintenance::delete(&state.database, id).await? {
            return Err(err(StatusCode::NOT_FOUND, "notice not found"));
        }
        activity.log("h0rizon:maintenance.delete", json!({ "id": id })).await;
        ApiResponse::new_serialized(json!({})).ok()
    }
}

mod public {
    use serde_json::json;
    use shared::{
        GetState,
        response::{ApiResponse, ApiResponseResult},
    };

    #[utoipa::path(get, path = "/", responses((status = OK, body = serde_json::Value)))]
    pub async fn nodes_online(state: GetState) -> ApiResponseResult {
        let n = crate::extras::nodes::online(&state).await.unwrap_or(0);
        ApiResponse::new_serialized(json!({ "online": n })).ok()
    }
}

pub fn server_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/schedules/extras", r(OpenApiRouter::new().routes(routes!(server::schedule_extras))))
        .nest("/schedules/{schedule}/tell", r(OpenApiRouter::new().routes(routes!(server::put_tell))))
        .nest("/schedules/{schedule}/once", r(OpenApiRouter::new().routes(routes!(server::put_once, server::delete_once))))
        .nest("/schedules/{schedule}/players-condition", r(OpenApiRouter::new().routes(routes!(server::put_condition, server::delete_condition))))
        .nest("/setup/notify", r(OpenApiRouter::new().routes(routes!(server::get_setup_notify, server::put_setup_notify, server::delete_setup_notify))))
        .nest("/subusers/activity", r(OpenApiRouter::new().routes(routes!(server::subuser_activity))))
        .nest("/backups/storage", r(OpenApiRouter::new().routes(routes!(server::backup_storage))))
        .nest("/backups/{backup}/failure", r(OpenApiRouter::new().routes(routes!(server::backup_failure))))
        .nest("/files/changes", r(OpenApiRouter::new().routes(routes!(server::file_changes))))
        .nest("/bans/timed", r(OpenApiRouter::new().routes(routes!(server::list_bans, server::create_ban))))
        .nest("/bans/timed/{id}", r(OpenApiRouter::new().routes(routes!(server::cancel_ban))))
        .nest("/firewall/notes", r(OpenApiRouter::new().routes(routes!(server::firewall_notes, server::put_firewall_note))))
        .with_state(state.clone())
}

pub fn client_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/attention", r(OpenApiRouter::new().routes(routes!(client::attention))))
        .nest("/maintenance", r(OpenApiRouter::new().routes(routes!(client::maintenance))))
        .nest("/shared/owners", r(OpenApiRouter::new().routes(routes!(client::owners))))
        .with_state(state.clone())
}

pub fn admin_router(state: &State) -> OpenApiRouter<State> {
    let r = |router: OpenApiRouter<State>| router.with_state(state.clone());
    OpenApiRouter::new()
        .nest("/backup-quota", r(OpenApiRouter::new().routes(routes!(admin::get_default_quota, admin::put_default_quota))))
        .nest("/servers/{server}/backup-quota", r(OpenApiRouter::new().routes(routes!(admin::get_server_quota, admin::put_server_quota))))
        .nest("/maintenance", r(OpenApiRouter::new().routes(routes!(admin::list_maintenance, admin::create_maintenance))))
        .nest("/maintenance/{id}", r(OpenApiRouter::new().routes(routes!(admin::update_maintenance, admin::delete_maintenance))))
        .with_state(state.clone())
}

pub fn auth_router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new().nest("/nodes/online", OpenApiRouter::new().routes(routes!(public::nodes_online)).with_state(state.clone())).with_state(state.clone())
}
