//! Database access for the engine (migration `20261116000000_h0_market_engine`): jobs, the installs index and the
//! event history. Runtime `sqlx::query` only (SQLX_OFFLINE builds).

use chrono::{DateTime, Utc};
use serde_json::{Value, json};
use shared::{
    State,
    database::Database,
    models::{
        CreatableModel,
        server_activity::{CreateServerActivityOptions, ServerActivity},
    },
};
use sqlx::Row;

use super::{manifest::Manifest, plan::Plan, runner::RestoreState};

pub const ACTIVE_STATES: &[&str] = &["queued", "waiting_restart", "running", "cancelling", "rolling_back"];
pub const FINAL_STATES: &[&str] = &["succeeded", "failed", "rolled_back", "cancelled"];
pub const ROLLBACK_DAYS: i64 = 14;
pub const EVENT_RETENTION_DAYS: i64 = 365;

#[derive(Clone, Debug)]
pub struct JobRow {
    pub id: uuid::Uuid,
    pub user_uuid: uuid::Uuid,
    pub server_uuid: uuid::Uuid,
    pub instance_slug: String,
    pub kind: String,
    pub plan: Value,
    pub plan_sha256: String,
    pub state: String,
    pub step: i32,
    pub total: i32,
    pub journal: Value,
    pub restore_point: Option<Value>,
    pub error: Option<Value>,
    pub progress: Option<Value>,
    pub on_restart: bool,
    pub cancel_requested: bool,
    pub rollback_of: Option<uuid::Uuid>,
    pub scope: Option<Value>,
    pub ip: Option<String>,
    pub restore_cleaned: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

macro_rules! job_cols {
    () => {
        "id, user_uuid, server_uuid, instance_slug, kind, plan, plan_sha256, state, step, total, journal, \
    restore_point, error, progress, on_restart, cancel_requested, rollback_of, scope, ip, restore_cleaned, created_at, updated_at"
    };
}

fn map_job(r: &sqlx::postgres::PgRow) -> Result<JobRow, sqlx::Error> {
    Ok(JobRow {
        id: r.try_get("id")?,
        user_uuid: r.try_get("user_uuid")?,
        server_uuid: r.try_get("server_uuid")?,
        instance_slug: r.try_get("instance_slug")?,
        kind: r.try_get("kind")?,
        plan: r.try_get("plan")?,
        plan_sha256: r.try_get("plan_sha256")?,
        state: r.try_get("state")?,
        step: r.try_get("step")?,
        total: r.try_get("total")?,
        journal: r.try_get("journal")?,
        restore_point: r.try_get("restore_point")?,
        error: r.try_get("error")?,
        progress: r.try_get("progress")?,
        on_restart: r.try_get("on_restart")?,
        cancel_requested: r.try_get("cancel_requested")?,
        rollback_of: r.try_get("rollback_of")?,
        scope: r.try_get("scope")?,
        ip: r.try_get("ip")?,
        restore_cleaned: r.try_get("restore_cleaned")?,
        created_at: r.try_get("created_at")?,
        updated_at: r.try_get("updated_at")?,
    })
}

impl JobRow {
    pub fn plan(&self) -> Option<Plan> {
        serde_json::from_value(self.plan.clone()).ok()
    }

    pub fn restore(&self) -> RestoreState {
        self.restore_point.clone().and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default()
    }

    pub fn journal(&self) -> Vec<super::runner::Entry> {
        serde_json::from_value(self.journal.clone()).unwrap_or_default()
    }

    pub fn can_cancel(&self) -> bool {
        matches!(self.state.as_str(), "queued" | "waiting_restart" | "running") && !self.cancel_requested
    }

    /// A finished job can be rolled back from its restore point within 14 days (not a rollback itself).
    pub fn can_rollback(&self) -> bool {
        self.state == "succeeded"
            && self.kind != "rollback"
            && !self.restore_cleaned
            && Utc::now().signed_duration_since(self.created_at).num_days() < ROLLBACK_DAYS
            && self.journal().iter().any(|e| !e.undo.is_empty())
    }

    /// `{job:{…}}` body for the SPA (frontend/src/lib/marketEngine.ts `Job`).
    pub fn to_json(&self) -> Value {
        let items = self.plan.get("items").cloned().unwrap_or_else(|| json!([]));
        let restore = self.restore();
        let error = self.error.clone().map(|e| match e {
            Value::String(s) => json!({ "message": s }),
            other => other,
        });
        json!({
            "id": self.id,
            "kind": self.kind,
            "state": self.state,
            "step": self.step,
            "total": self.total,
            "progress": self.progress.clone().unwrap_or_else(|| json!({"bytes_done": null, "current": null})),
            "items": items,
            "error": error,
            "restore_point": { "backup_uuid": restore.backup_uuid, "snapshot_dir": restore.snapshot_dir },
            "instance": if self.instance_slug.is_empty() { Value::Null } else { json!(self.instance_slug) },
            "on_restart": self.on_restart,
            "rollback_of": self.rollback_of,
            "created_at": self.created_at.to_rfc3339(),
            "updated_at": self.updated_at.to_rfc3339(),
            "can_cancel": self.can_cancel(),
            "can_rollback": self.can_rollback(),
        })
    }
}

pub enum Insert {
    Created(JobRow),
    /// The same Idempotency-Key was used before: that job.
    Existing(JobRow),
    /// Another job is active on this target.
    Busy,
}

#[allow(clippy::too_many_arguments)]
pub async fn insert_job(
    db: &Database,
    user: uuid::Uuid,
    server: uuid::Uuid,
    slug: &str,
    kind: &str,
    key: &str,
    plan: &Plan,
    state: &str,
    on_restart: bool,
    rollback_of: Option<uuid::Uuid>,
    scope: &Value,
    ip: Option<String>,
) -> Result<Insert, sqlx::Error> {
    if let Some(r) = sqlx::query(concat!("SELECT ", job_cols!(), " FROM h0_market_jobs WHERE user_uuid = $1 AND idempotency_key = $2"))
        .bind(user)
        .bind(key)
        .fetch_optional(db.read())
        .await?
    {
        return Ok(Insert::Existing(map_job(&r)?));
    }
    let res = sqlx::query(concat!(
        "INSERT INTO h0_market_jobs (user_uuid, server_uuid, instance_slug, kind, idempotency_key, plan, plan_sha256, state, \
         total, on_restart, rollback_of, scope, ip) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING ", job_cols!()
    ))
    .bind(user)
    .bind(server)
    .bind(slug)
    .bind(kind)
    .bind(key)
    .bind(serde_json::to_value(plan).unwrap_or(Value::Null))
    .bind(&plan.sha256)
    .bind(state)
    .bind(plan.ops.len() as i32)
    .bind(on_restart)
    .bind(rollback_of)
    .bind(scope)
    .bind(ip)
    .fetch_one(db.write())
    .await;
    match res {
        Ok(r) => Ok(Insert::Created(map_job(&r)?)),
        Err(sqlx::Error::Database(e)) if e.is_unique_violation() => {
            // either the idempotency key (a concurrent retry) or the one-job-per-target index
            if let Some(r) = sqlx::query(concat!("SELECT ", job_cols!(), " FROM h0_market_jobs WHERE user_uuid = $1 AND idempotency_key = $2"))
                .bind(user)
                .bind(key)
                .fetch_optional(db.read())
                .await?
            {
                return Ok(Insert::Existing(map_job(&r)?));
            }
            Ok(Insert::Busy)
        }
        Err(e) => Err(e),
    }
}

pub async fn get_job(db: &Database, server: uuid::Uuid, id: uuid::Uuid) -> Result<Option<JobRow>, sqlx::Error> {
    let r = sqlx::query(concat!("SELECT ", job_cols!(), " FROM h0_market_jobs WHERE id = $1 AND server_uuid = $2"))
        .bind(id)
        .bind(server)
        .fetch_optional(db.read())
        .await?;
    r.as_ref().map(map_job).transpose()
}

pub async fn job_by_id(db: &Database, id: uuid::Uuid) -> Result<Option<JobRow>, sqlx::Error> {
    let r = sqlx::query(concat!("SELECT ", job_cols!(), " FROM h0_market_jobs WHERE id = $1")).bind(id).fetch_optional(db.read()).await?;
    r.as_ref().map(map_job).transpose()
}

pub async fn list_jobs(db: &Database, server: uuid::Uuid, limit: i64) -> Result<Vec<JobRow>, sqlx::Error> {
    let rows = sqlx::query(concat!("SELECT ", job_cols!(), " FROM h0_market_jobs WHERE server_uuid = $1 ORDER BY created_at DESC LIMIT $2"))
        .bind(server)
        .bind(limit)
        .fetch_all(db.read())
        .await?;
    rows.iter().map(map_job).collect()
}

/// Last succeeded job on a target that can still be rolled back.
pub async fn last_rollbackable(db: &Database, server: uuid::Uuid, slug: &str) -> Result<Option<JobRow>, sqlx::Error> {
    let rows = sqlx::query(concat!(
        "SELECT ", job_cols!(), " FROM h0_market_jobs WHERE server_uuid = $1 AND instance_slug = $2 AND state = 'succeeded' \
         AND kind <> 'rollback' ORDER BY created_at DESC LIMIT 5"
    ))
    .bind(server)
    .bind(slug)
    .fetch_all(db.read())
    .await?;
    Ok(rows.iter().filter_map(|r| map_job(r).ok()).find(JobRow::can_rollback))
}

/// Claim one runnable job (`FOR UPDATE SKIP LOCKED`): queued, or running/cancelling/rolling_back with a stale
/// heartbeat (the panel restarted mid-job), skipping ids this process already runs.
pub async fn claim_next(db: &Database, busy: &[uuid::Uuid]) -> Result<Option<JobRow>, sqlx::Error> {
    let r = sqlx::query(concat!(
        "UPDATE h0_market_jobs SET state = CASE WHEN state = 'queued' THEN 'running' ELSE state END, heartbeat = now(), updated_at = now() \
         WHERE id = (SELECT id FROM h0_market_jobs WHERE NOT (id = ANY($1)) AND (state = 'queued' OR \
           (state IN ('running', 'cancelling', 'rolling_back') AND (heartbeat IS NULL OR heartbeat < now() - interval '90 seconds'))) \
           ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING ", job_cols!()
    ))
    .bind(busy)
    .fetch_optional(db.write())
    .await?;
    r.as_ref().map(map_job).transpose()
}

pub async fn heartbeat(db: &Database, id: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_jobs SET heartbeat = now() WHERE id = $1").bind(id).execute(db.write()).await?;
    Ok(())
}

pub async fn save_progress(
    db: &Database,
    id: uuid::Uuid,
    step: i32,
    journal: &Value,
    restore: &Value,
    progress: &Value,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE h0_market_jobs SET step = $2, journal = $3, restore_point = $4, progress = $5, heartbeat = now(), updated_at = now() WHERE id = $1",
    )
    .bind(id)
    .bind(step)
    .bind(journal)
    .bind(restore)
    .bind(progress)
    .execute(db.write())
    .await?;
    Ok(())
}

pub async fn set_state(db: &Database, id: uuid::Uuid, state: &str, error: Option<Value>) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_jobs SET state = $2, error = COALESCE($3, error), updated_at = now(), heartbeat = now() WHERE id = $1")
        .bind(id)
        .bind(state)
        .bind(error)
        .execute(db.write())
        .await?;
    Ok(())
}

pub async fn cancel_requested(db: &Database, id: uuid::Uuid) -> bool {
    sqlx::query("SELECT cancel_requested FROM h0_market_jobs WHERE id = $1")
        .bind(id)
        .fetch_optional(db.read())
        .await
        .ok()
        .flatten()
        .and_then(|r| r.try_get::<bool, _>("cancel_requested").ok())
        .unwrap_or(false)
}

/// Cancel: queued/waiting jobs end at once; a running one is flagged for the runner (→ cancelled or rolled_back).
/// Returns the new state, None when the job can't be cancelled.
pub async fn request_cancel(db: &Database, id: uuid::Uuid) -> Result<Option<String>, sqlx::Error> {
    let r = sqlx::query(
        "UPDATE h0_market_jobs SET state = CASE WHEN state IN ('queued', 'waiting_restart') THEN 'cancelled' ELSE 'cancelling' END, \
         cancel_requested = true, updated_at = now() WHERE id = $1 AND state IN ('queued', 'waiting_restart', 'running') RETURNING state",
    )
    .bind(id)
    .fetch_optional(db.write())
    .await?;
    Ok(r.and_then(|r| r.try_get("state").ok()))
}

pub async fn waiting_due(db: &Database) -> Result<Vec<JobRow>, sqlx::Error> {
    let rows = sqlx::query(concat!(
        "UPDATE h0_market_jobs SET last_state_check = now() WHERE id IN (SELECT id FROM h0_market_jobs WHERE state = 'waiting_restart' \
         AND (last_state_check IS NULL OR last_state_check < now() - interval '30 seconds') LIMIT 50) RETURNING ", job_cols!()
    ))
    .fetch_all(db.write())
    .await?;
    rows.iter().map(map_job).collect()
}

pub async fn release_waiting(db: &Database, id: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_jobs SET state = 'queued', updated_at = now() WHERE id = $1 AND state = 'waiting_restart'")
        .bind(id)
        .execute(db.write())
        .await?;
    Ok(())
}

pub async fn mark_original_rolled_back(db: &Database, id: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_jobs SET state = 'rolled_back', updated_at = now() WHERE id = $1 AND state = 'succeeded'")
        .bind(id)
        .execute(db.write())
        .await?;
    Ok(())
}

/// Restore folders older than 14 days still on disk: `(job id, server, snapshot dir)`.
pub async fn expired_restores(db: &Database) -> Result<Vec<(uuid::Uuid, uuid::Uuid, uuid::Uuid, Option<String>)>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, server_uuid, user_uuid, restore_point->>'snapshot_dir' AS dir FROM h0_market_jobs WHERE NOT restore_cleaned \
         AND state IN ('succeeded', 'failed', 'rolled_back', 'cancelled') AND created_at < now() - interval '14 days' LIMIT 100",
    )
    .fetch_all(db.read())
    .await?;
    rows.iter().map(|r| Ok((r.try_get("id")?, r.try_get("server_uuid")?, r.try_get("user_uuid")?, r.try_get("dir")?))).collect()
}

pub async fn mark_restore_cleaned(db: &Database, id: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_jobs SET restore_cleaned = true WHERE id = $1").bind(id).execute(db.write()).await?;
    Ok(())
}

/// Retention + rows of deleted servers (no foreign keys into core tables, so they are dropped here).
pub async fn prune(db: &Database) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_market_events WHERE at < now() - interval '365 days'").execute(db.write()).await?;
    sqlx::query("DELETE FROM h0_market_installs WHERE NOT EXISTS (SELECT 1 FROM servers s WHERE s.uuid = h0_market_installs.server_uuid)")
        .execute(db.write())
        .await?;
    sqlx::query(
        "DELETE FROM h0_market_jobs WHERE state IN ('succeeded', 'failed', 'rolled_back', 'cancelled') \
         AND NOT EXISTS (SELECT 1 FROM servers s WHERE s.uuid = h0_market_jobs.server_uuid)",
    )
    .execute(db.write())
    .await?;
    Ok(())
}

/* ---------------- events + core activity ---------------- */

#[allow(clippy::too_many_arguments)]
pub async fn event(
    db: &Database,
    user: uuid::Uuid,
    server: Option<uuid::Uuid>,
    slug: Option<&str>,
    job: Option<uuid::Uuid>,
    action: &str,
    subject: Value,
    outcome: &str,
    detail: Option<Value>,
) {
    let res = sqlx::query(
        "INSERT INTO h0_market_events (user_uuid, server_uuid, instance_slug, job_id, action, subject, outcome, detail) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(user)
    .bind(server)
    .bind(slug.filter(|s| !s.is_empty()))
    .bind(job)
    .bind(action)
    .bind(subject)
    .bind(outcome)
    .bind(detail)
    .execute(db.write())
    .await;
    if let Err(e) = res {
        tracing::warn!("h0rizon: recording a marketplace event failed: {e:#}");
    }
}

/// Core server activity log entry (same table the core `ServerActivityLogger` writes), for work the runner does
/// outside a request.
pub async fn activity(state: &State, server: uuid::Uuid, user: uuid::Uuid, event: &str, data: Value) {
    let options = CreateServerActivityOptions {
        server_uuid: server,
        user_uuid: Some(user),
        impersonator_uuid: None,
        api_key_uuid: None,
        schedule_uuid: None,
        event: event.into(),
        ip: None,
        data,
        created: None,
    };
    if let Err(e) = ServerActivity::create(state, options).await {
        tracing::warn!("h0rizon: server activity log failed: {e:#}");
    }
}

pub async fn history(db: &Database, user: uuid::Uuid, before: Option<i64>, limit: i64) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, at, server_uuid, instance_slug, job_id, action, subject, outcome FROM h0_market_events \
         WHERE user_uuid = $1 AND ($2::bigint IS NULL OR id < $2) ORDER BY id DESC LIMIT $3",
    )
    .bind(user)
    .bind(before)
    .bind(limit)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            let at: DateTime<Utc> = r.try_get("at")?;
            Ok(json!({
                "id": r.try_get::<i64, _>("id")?,
                "at": at.to_rfc3339(),
                "server_uuid": r.try_get::<Option<uuid::Uuid>, _>("server_uuid")?,
                "instance_slug": r.try_get::<Option<String>, _>("instance_slug")?,
                "job_id": r.try_get::<Option<uuid::Uuid>, _>("job_id")?,
                "action": r.try_get::<String, _>("action")?,
                "subject": r.try_get::<Value, _>("subject")?,
                "outcome": r.try_get::<String, _>("outcome")?,
            }))
        })
        .collect()
}

/* ---------------- installs index ---------------- */

#[derive(Clone, Debug)]
pub struct InstallRow {
    pub server_uuid: uuid::Uuid,
    pub instance_slug: String,
    pub item: super::manifest::Item,
    pub title: Option<String>,
    pub icon_url: Option<String>,
    pub latest_version_id: Option<String>,
    pub latest_version_number: Option<String>,
    /// v1.2: `ok` | `mismatch` | `unknown` (null = not checked since the version changed), why, and when checked.
    pub compat: Option<String>,
    pub compat_reason: Option<String>,
    pub checked_at: Option<DateTime<Utc>>,
}

/// Rebuild the index of one target from its manifest (the disk is authoritative). Keeps cached titles and update
/// results for rows whose version didn't change.
pub async fn reindex(db: &Database, server: uuid::Uuid, slug: &str, m: &Manifest, user: uuid::Uuid) -> anyhow::Result<()> {
    let mut tx = db.write().begin().await?;
    let paths: Vec<String> = m.items.iter().map(|i| i.path.clone()).collect();
    sqlx::query("DELETE FROM h0_market_installs WHERE server_uuid = $1 AND instance_slug = $2 AND NOT (path = ANY($3))")
        .bind(server)
        .bind(slug)
        .bind(&paths)
        .execute(&mut *tx)
        .await?;
    for i in &m.items {
        let installed_at = DateTime::parse_from_rfc3339(&i.installed_at).map(|d| d.with_timezone(&Utc)).unwrap_or_else(|_| Utc::now());
        sqlx::query(
            "INSERT INTO h0_market_installs (server_uuid, instance_slug, category, provider, project_id, version_id, version_number, path, \
             sha512, sha1, size, origin, required_by, pinned, installed_by, installed_at) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) \
             ON CONFLICT (server_uuid, instance_slug, path) DO UPDATE SET category = EXCLUDED.category, provider = EXCLUDED.provider, \
             project_id = EXCLUDED.project_id, \
             latest_version_id = CASE WHEN h0_market_installs.version_id = EXCLUDED.version_id THEN h0_market_installs.latest_version_id END, \
             latest_version_number = CASE WHEN h0_market_installs.version_id = EXCLUDED.version_id THEN h0_market_installs.latest_version_number END, \
             compat = CASE WHEN h0_market_installs.version_id = EXCLUDED.version_id THEN h0_market_installs.compat END, \
             compat_reason = CASE WHEN h0_market_installs.version_id = EXCLUDED.version_id THEN h0_market_installs.compat_reason END, \
             version_id = EXCLUDED.version_id, version_number = EXCLUDED.version_number, sha512 = EXCLUDED.sha512, sha1 = EXCLUDED.sha1, \
             size = EXCLUDED.size, origin = EXCLUDED.origin, required_by = EXCLUDED.required_by, pinned = EXCLUDED.pinned, \
             installed_at = EXCLUDED.installed_at",
        )
        .bind(server)
        .bind(slug)
        .bind(&i.category)
        .bind(&i.provider)
        .bind(&i.project_id)
        .bind(&i.version_id)
        .bind(&i.version_number)
        .bind(&i.path)
        .bind(&i.sha512)
        .bind(&i.sha1)
        .bind(i.size)
        .bind(&i.origin)
        .bind(&i.required_by)
        .bind(i.pinned)
        .bind(user)
        .bind(installed_at)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

fn map_install(r: &sqlx::postgres::PgRow) -> Result<InstallRow, sqlx::Error> {
    let at: DateTime<Utc> = r.try_get("installed_at")?;
    Ok(InstallRow {
        server_uuid: r.try_get("server_uuid")?,
        instance_slug: r.try_get("instance_slug")?,
        item: super::manifest::Item {
            category: r.try_get("category")?,
            provider: r.try_get("provider")?,
            project_id: r.try_get("project_id")?,
            version_id: r.try_get("version_id")?,
            version_number: r.try_get("version_number")?,
            path: r.try_get("path")?,
            sha512: r.try_get("sha512")?,
            sha1: r.try_get("sha1")?,
            size: r.try_get("size")?,
            origin: r.try_get("origin")?,
            pinned: r.try_get("pinned")?,
            installed_at: at.to_rfc3339(),
            job_id: None,
            required_by: r.try_get("required_by")?,
        },
        title: r.try_get("title")?,
        icon_url: r.try_get("icon_url")?,
        latest_version_id: r.try_get("latest_version_id")?,
        latest_version_number: r.try_get("latest_version_number")?,
        compat: r.try_get("compat")?,
        compat_reason: r.try_get("compat_reason")?,
        checked_at: r.try_get("checked_at")?,
    })
}

macro_rules! install_cols {
    () => {
        "server_uuid, instance_slug, category, provider, project_id, version_id, version_number, path, sha512, sha1, \
    size, origin, pinned, installed_at, required_by, title, icon_url, latest_version_id, latest_version_number, compat, compat_reason, checked_at"
    };
}

pub async fn installs(db: &Database, server: uuid::Uuid, slug: &str) -> Result<Vec<InstallRow>, sqlx::Error> {
    let rows = sqlx::query(concat!("SELECT ", install_cols!(), " FROM h0_market_installs WHERE server_uuid = $1 AND instance_slug = $2 ORDER BY path"))
        .bind(server)
        .bind(slug)
        .fetch_all(db.read())
        .await?;
    rows.iter().map(map_install).collect()
}

pub async fn installs_for_servers(db: &Database, servers: &[uuid::Uuid], category: Option<&str>, has_update: bool) -> Result<Vec<InstallRow>, sqlx::Error> {
    let rows = sqlx::query(concat!(
        "SELECT ", install_cols!(), " FROM h0_market_installs WHERE server_uuid = ANY($1) AND ($2::text IS NULL OR category = $2) \
         AND (NOT $3 OR (latest_version_id IS NOT NULL AND latest_version_id <> version_id AND NOT pinned)) \
         ORDER BY server_uuid, instance_slug, path LIMIT 2000"
    ))
    .bind(servers)
    .bind(category)
    .bind(has_update)
    .fetch_all(db.read())
    .await?;
    rows.iter().map(map_install).collect()
}

/// Distinct servers with indexed content (library candidates).
pub async fn indexed_servers(db: &Database) -> Result<Vec<uuid::Uuid>, sqlx::Error> {
    let rows = sqlx::query("SELECT DISTINCT server_uuid FROM h0_market_installs LIMIT 5000").fetch_all(db.read()).await?;
    rows.iter().map(|r| r.try_get("server_uuid")).collect()
}

/// Targets with indexed content, least recently checked first (the daily update check, §13 #16).
pub async fn indexed_targets(db: &Database, limit: i64) -> Result<Vec<(uuid::Uuid, String)>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT server_uuid, instance_slug, min(coalesce(checked_at, 'epoch'::timestamptz)) AS c FROM h0_market_installs \
         GROUP BY server_uuid, instance_slug ORDER BY c LIMIT $1",
    )
    .bind(limit)
    .fetch_all(db.read())
    .await?;
    rows.iter().map(|r| Ok((r.try_get("server_uuid")?, r.try_get("instance_slug")?))).collect()
}

pub async fn set_latest(db: &Database, server: uuid::Uuid, slug: &str, path: &str, latest: Option<(&str, &str)>) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE h0_market_installs SET latest_version_id = $4, latest_version_number = $5, checked_at = now() \
         WHERE server_uuid = $1 AND instance_slug = $2 AND path = $3",
    )
    .bind(server)
    .bind(slug)
    .bind(path)
    .bind(latest.map(|l| l.0))
    .bind(latest.map(|l| l.1))
    .execute(db.write())
    .await?;
    Ok(())
}

/// v1.2: stores the compatibility check results of one target (paths not in `results` are left as they were).
pub async fn set_compat(db: &Database, server: uuid::Uuid, slug: &str, results: &std::collections::HashMap<String, (&'static str, Option<String>)>) -> Result<(), sqlx::Error> {
    for (path, (status, reason)) in results {
        sqlx::query("UPDATE h0_market_installs SET compat = $4, compat_reason = $5, checked_at = now() WHERE server_uuid = $1 AND instance_slug = $2 AND path = $3")
            .bind(server)
            .bind(slug)
            .bind(path)
            .bind(*status)
            .bind(reason.as_deref().map(|r| r.chars().take(300).collect::<String>()))
            .execute(db.write())
            .await?;
    }
    Ok(())
}

pub async fn set_meta(db: &Database, provider: &str, project: &str, title: Option<&str>, icon: Option<&str>) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_installs SET title = $3, icon_url = $4 WHERE provider = $1 AND project_id = $2")
        .bind(provider)
        .bind(project)
        .bind(title)
        .bind(icon)
        .execute(db.write())
        .await?;
    Ok(())
}
