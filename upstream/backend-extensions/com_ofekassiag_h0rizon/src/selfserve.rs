//! Self-serve server creation: settings, quotas and the counting rules (ADR 0005, migration
//! `20261112080000_h0_selfserve`). Routes live in `routes::client` (users) and `routes::admin` (admins).
//!
//! Servers created here carry `external_id = "h0rizon:<user uuid>:<idempotency key>"`. That marks them as
//! self-serve (only those count against the quota) and makes a retried request find the server it already made.
//! Core doesn't make `servers.external_id` unique (only an index), so creation is serialised per user instead.

use serde::{Deserialize, Serialize};
use sqlx::Row;
use std::{
    collections::HashMap,
    sync::{Arc, LazyLock},
};
use utoipa::ToSchema;

pub const EXTERNAL_ID_PREFIX: &str = "h0rizon:";

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Config {
    /// Master switch. Off (the default) means nobody can self-serve, whatever their quota.
    pub enabled: bool,
    /// Node new servers are placed on.
    pub node_uuid: Option<uuid::Uuid>,
    /// Egg new servers use (meant to be "H0rizon Minecraft (multi-instance)").
    pub egg_uuid: Option<uuid::Uuid>,
    pub memory_mb: i64,
    pub disk_mb: i64,
    /// 100 = one core.
    pub cpu_percent: i32,
    /// A free port in this range (inclusive) on the node becomes the server's address.
    pub port_start: i32,
    pub port_end: i32,
    pub backups: i32,
    pub schedules: i32,
}

impl Config {
    /// Ready to create servers: switched on and pointing at a node and an egg.
    pub fn usable(&self) -> bool {
        self.enabled && self.node_uuid.is_some() && self.egg_uuid.is_some()
    }

    /// Mirrors the CHECK constraints in the migration, so admins get a readable error instead of a 500.
    pub fn validate(&self) -> Result<(), &'static str> {
        if !(256..=1_048_576).contains(&self.memory_mb) {
            return Err("memory must be between 256 MiB and 1 TiB");
        }
        if !(1024..=104_857_600).contains(&self.disk_mb) {
            return Err("disk must be between 1 GiB and 100 TiB");
        }
        if !(0..=10_000).contains(&self.cpu_percent) {
            return Err("cpu must be between 0 (unlimited) and 10000 percent");
        }
        if !(1024..=65_535).contains(&self.port_start) || !(1024..=65_535).contains(&self.port_end) {
            return Err("ports must be between 1024 and 65535");
        }
        if self.port_end < self.port_start {
            return Err("the port range ends before it starts");
        }
        if !(0..=100).contains(&self.backups) || !(0..=100).contains(&self.schedules) {
            return Err("backups and schedules must be between 0 and 100");
        }
        if self.enabled && (self.node_uuid.is_none() || self.egg_uuid.is_none()) {
            return Err("pick a node and an egg before turning self-serve on");
        }
        Ok(())
    }
}

pub async fn load_config(db: &shared::database::Database) -> Result<Config, sqlx::Error> {
    let row = sqlx::query(
        "SELECT enabled, node_uuid, egg_uuid, memory_mb, disk_mb, cpu_percent, port_start, port_end, backups, schedules \
         FROM h0_selfserve_config WHERE id",
    )
    .fetch_one(db.read())
    .await?;
    Ok(Config {
        enabled: row.try_get("enabled")?,
        node_uuid: row.try_get("node_uuid")?,
        egg_uuid: row.try_get("egg_uuid")?,
        memory_mb: row.try_get("memory_mb")?,
        disk_mb: row.try_get("disk_mb")?,
        cpu_percent: row.try_get("cpu_percent")?,
        port_start: row.try_get("port_start")?,
        port_end: row.try_get("port_end")?,
        backups: row.try_get("backups")?,
        schedules: row.try_get("schedules")?,
    })
}

pub async fn save_config(db: &shared::database::Database, c: &Config) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE h0_selfserve_config SET enabled = $1, node_uuid = $2, egg_uuid = $3, memory_mb = $4, disk_mb = $5, \
         cpu_percent = $6, port_start = $7, port_end = $8, backups = $9, schedules = $10, updated = now() WHERE id",
    )
    .bind(c.enabled)
    .bind(c.node_uuid)
    .bind(c.egg_uuid)
    .bind(c.memory_mb)
    .bind(c.disk_mb)
    .bind(c.cpu_percent)
    .bind(c.port_start)
    .bind(c.port_end)
    .bind(c.backups)
    .bind(c.schedules)
    .execute(db.write())
    .await?;
    Ok(())
}

/// The user's quota; 0 when the admin never set one (D-007).
pub async fn quota(db: &shared::database::Database, user: uuid::Uuid) -> Result<i32, sqlx::Error> {
    let row = sqlx::query("SELECT max_servers FROM h0_quotas WHERE user_uuid = $1")
        .bind(user)
        .fetch_optional(db.read())
        .await?;
    Ok(match row {
        Some(r) => r.try_get("max_servers")?,
        None => 0,
    })
}

/// Self-serve servers the user owns now (deleted ones free their slot). Read from the primary so a server
/// created a moment ago is counted.
pub async fn used(db: &shared::database::Database, user: uuid::Uuid) -> Result<i64, sqlx::Error> {
    let row = sqlx::query("SELECT COUNT(*) AS n FROM servers WHERE owner_uuid = $1 AND external_id LIKE $2")
        .bind(user)
        .bind(format!("{EXTERNAL_ID_PREFIX}%"))
        .fetch_one(db.write())
        .await?;
    row.try_get("n")
}

/// A server this user already created with this idempotency key.
pub async fn existing(
    db: &shared::database::Database,
    user: uuid::Uuid,
    external_id: &str,
) -> Result<Option<uuid::Uuid>, sqlx::Error> {
    let row = sqlx::query("SELECT uuid FROM servers WHERE owner_uuid = $1 AND external_id = $2 LIMIT 1")
        .bind(user)
        .bind(external_id)
        .fetch_optional(db.write())
        .await?;
    row.map(|r| r.try_get("uuid")).transpose()
}

/// Is this a server the self-serve route made for `owner`? Servers made in the classic admin, existing servers and
/// other users' servers never match, so the setup routes cannot touch them.
pub fn is_self_serve(external_id: Option<&str>, owner: uuid::Uuid) -> bool {
    external_id.is_some_and(|e| e.starts_with(&format!("{EXTERNAL_ID_PREFIX}{owner}:")))
}

/// Where a self-serve server is in its first-run setup, as the SPA's setup screen needs it (ADR 0006).
#[derive(ToSchema, Serialize, Clone, Debug, PartialEq, Eq)]
pub struct SetupState {
    /// Made by the self-serve route (otherwise nothing below applies and the panel shows no setup screen).
    pub self_serve: bool,
    /// `installing`, `install_failed`, `ready`, or `busy` for any other core status (restore, transfer, ...).
    pub phase: &'static str,
    /// A failed install can be retried from the setup screen.
    pub can_retry: bool,
}

/// `status` is the core `servers.status` enum as text (`INSTALLING`, `INSTALL_FAILED`, ...) or NULL.
pub fn setup_state(external_id: Option<&str>, owner: uuid::Uuid, status: Option<&str>) -> SetupState {
    let self_serve = is_self_serve(external_id, owner);
    let phase = match status {
        None => "ready",
        Some("INSTALLING") => "installing",
        Some("INSTALL_FAILED") => "install_failed",
        Some(_) => "busy",
    };
    SetupState { self_serve, phase, can_retry: self_serve && phase == "install_failed" }
}

/// Reads the columns `setup_state` needs for a server this user owns; `None` when it isn't theirs (or doesn't exist),
/// which the routes answer with 404 so server ids of other people are never confirmed.
pub async fn load_setup_state(
    db: &shared::database::Database,
    user: uuid::Uuid,
    server: uuid::Uuid,
) -> Result<Option<SetupState>, sqlx::Error> {
    let row = sqlx::query("SELECT external_id, status::text AS status FROM servers WHERE uuid = $1 AND owner_uuid = $2")
        .bind(server)
        .bind(user)
        .fetch_optional(db.write())
        .await?;
    let Some(row) = row else { return Ok(None) };
    let external_id: Option<String> = row.try_get("external_id")?;
    let status: Option<String> = row.try_get("status")?;
    Ok(Some(setup_state(external_id.as_deref(), user, status.as_deref())))
}

#[derive(ToSchema, Serialize, Clone)]
pub struct QuotaRow {
    pub user_uuid: uuid::Uuid,
    pub username: String,
    pub max_servers: i32,
    pub used: i64,
}

pub async fn list_quotas(db: &shared::database::Database) -> Result<Vec<QuotaRow>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT q.user_uuid, u.username, q.max_servers, \
           (SELECT COUNT(*) FROM servers s WHERE s.owner_uuid = q.user_uuid AND s.external_id LIKE $1) AS used \
         FROM h0_quotas q JOIN users u ON u.uuid = q.user_uuid ORDER BY u.username",
    )
    .bind(format!("{EXTERNAL_ID_PREFIX}%"))
    .fetch_all(db.read())
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(QuotaRow {
                user_uuid: r.try_get("user_uuid")?,
                username: r.try_get::<String, _>("username")?,
                max_servers: r.try_get("max_servers")?,
                used: r.try_get("used")?,
            })
        })
        .collect()
}

/// Sets a quota; 0 removes the row (same meaning, keeps the table small).
pub async fn set_quota(db: &shared::database::Database, user: uuid::Uuid, max: i32) -> Result<(), sqlx::Error> {
    if max == 0 {
        sqlx::query("DELETE FROM h0_quotas WHERE user_uuid = $1").bind(user).execute(db.write()).await?;
    } else {
        sqlx::query(
            "INSERT INTO h0_quotas (user_uuid, max_servers) VALUES ($1, $2) \
             ON CONFLICT (user_uuid) DO UPDATE SET max_servers = EXCLUDED.max_servers, updated = now()",
        )
        .bind(user)
        .bind(max)
        .execute(db.write())
        .await?;
    }
    Ok(())
}

/// Idempotency keys come from the client: short, plain characters only (they end up in `external_id`).
pub fn valid_key(key: &str) -> bool {
    (8..=64).contains(&key.len()) && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Server names: 3–64 characters after trimming, no control characters (core allows 3–255).
pub fn clean_name(name: &str) -> Option<String> {
    let n = name.trim();
    let chars = n.chars().count();
    ((3..=64).contains(&chars) && !n.chars().any(char::is_control)).then(|| n.to_string())
}

/// One creation at a time per user, so two parallel requests can't both pass the quota check. The panel runs
/// as one process (`APP_PRIMARY=true`), so an in-process lock is enough.
static LOCKS: LazyLock<std::sync::Mutex<HashMap<uuid::Uuid, Arc<tokio::sync::Mutex<()>>>>> =
    LazyLock::new(Default::default);

pub fn user_lock(user: uuid::Uuid) -> Arc<tokio::sync::Mutex<()>> {
    let mut locks = LOCKS.lock().unwrap_or_else(|e| e.into_inner());
    // drop locks nobody holds, so the map doesn't grow forever
    if locks.len() > 1024 {
        locks.retain(|_, l| Arc::strong_count(l) > 1);
    }
    locks.entry(user).or_default().clone()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cfg() -> Config {
        Config {
            enabled: false,
            node_uuid: None,
            egg_uuid: None,
            memory_mb: 4096,
            disk_mb: 20480,
            cpu_percent: 200,
            port_start: 25565,
            port_end: 25665,
            backups: 2,
            schedules: 5,
        }
    }

    #[test]
    fn config_rules() {
        assert!(cfg().validate().is_ok());
        assert!(!cfg().usable());
        let mut c = cfg();
        c.enabled = true;
        assert!(c.validate().is_err(), "enabled without node/egg");
        c.node_uuid = Some(uuid::Uuid::nil());
        c.egg_uuid = Some(uuid::Uuid::nil());
        assert!(c.validate().is_ok() && c.usable());
        let mut c = cfg();
        c.port_end = 25000;
        assert!(c.validate().is_err());
        let mut c = cfg();
        c.memory_mb = 100;
        assert!(c.validate().is_err());
        let mut c = cfg();
        c.port_start = 80;
        assert!(c.validate().is_err());
    }

    #[test]
    fn keys_and_names() {
        assert!(valid_key("a1b2c3d4-e5f6"));
        assert!(!valid_key("short"));
        assert!(!valid_key("has space in it"));
        assert!(!valid_key(&"x".repeat(65)));
        assert_eq!(clean_name("  My Server  ").as_deref(), Some("My Server"));
        assert_eq!(clean_name("ab"), None);
        assert_eq!(clean_name("bad\nname"), None);
        assert_eq!(clean_name(&"é".repeat(64)).map(|s| s.chars().count()), Some(64));
        assert_eq!(clean_name(&"é".repeat(65)), None);
    }

    #[test]
    fn setup_state_rules() {
        let me = uuid::Uuid::new_v4();
        let other = uuid::Uuid::new_v4();
        let mine = format!("h0rizon:{me}:abcd1234");
        let theirs = format!("h0rizon:{other}:abcd1234");
        let st = |e: Option<&str>, s: Option<&str>| setup_state(e, me, s);
        assert_eq!(st(Some(&mine), Some("INSTALLING")), SetupState { self_serve: true, phase: "installing", can_retry: false });
        assert_eq!(st(Some(&mine), Some("INSTALL_FAILED")), SetupState { self_serve: true, phase: "install_failed", can_retry: true });
        assert_eq!(st(Some(&mine), None), SetupState { self_serve: true, phase: "ready", can_retry: false });
        assert_eq!(st(Some(&mine), Some("RESTORING_BACKUP")).phase, "busy");
        // never self-serve: no external id, someone else's id, or an admin-made id; so never retryable here
        assert!(!st(None, Some("INSTALL_FAILED")).can_retry);
        assert!(!st(Some(&theirs), Some("INSTALL_FAILED")).can_retry);
        assert!(!st(Some("panel-import-7"), Some("INSTALL_FAILED")).can_retry);
        assert!(!st(Some("h0rizon:"), Some("INSTALL_FAILED")).self_serve);
    }

    #[tokio::test]
    async fn per_user_lock_serialises() {
        let u = uuid::Uuid::new_v4();
        let a = user_lock(u);
        let b = user_lock(u);
        assert!(Arc::ptr_eq(&a, &b));
        let _g = a.lock().await;
        assert!(b.try_lock().is_err());
        assert!(!Arc::ptr_eq(&user_lock(uuid::Uuid::new_v4()), &a));
    }
}
