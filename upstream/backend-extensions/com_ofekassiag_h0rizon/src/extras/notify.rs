//! Notification store (design system NotificationCenter). Calagopus 1.2.9 gives extensions no event hooks
//! (the `Extension` trait offers initialize, CLI, routers, email templates, background tasks, shutdown handlers,
//! index.html, permissions, settings, update checks and calls between extensions, but nothing that fires on a core
//! event [Verified: shared/src/extensions/mod.rs @ release-1.2.9]), so producers poll core tables from the extras task:
//! - crashes: `server_activities` rows with event `server:crash.detected` (Wings logs them with `exit_code` and
//!   `oom_killed` [Verified: wings application/src/server/mod.rs]),
//! - finished and failed backups: `server_backups.completed` / `successful`,
//! - content updates found by the install engine (`h0_market_installs.latest_version_*`),
//! - failed schedule runs (`extras::schedruns`), new builds (`extras::builds`), stop-when-empty (`extras::automation`)
//!   and presets published by creators someone follows (`extras::follow`),
//! - new versions of add-ons someone watches (`market::social::produce_watches`, every 6 hours).
//!
//! Recipients are the server owner plus subusers holding the permission that would let them see the source.
//! Every insert is idempotent per user through `dedupe`; rows live 30 days and at most 200 per user.

use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{Value, json};
use shared::database::Database;
use sqlx::Row;

pub const KINDS: &[&str] = &["crash", "backup", "backup_failed", "update", "build", "automation", "schedule_failed", "follow", "health_poor", "setup_ready", "setup_failed", "schedule_ran", "maintenance", "memory_high", "watch"];
pub const RETENTION_DAYS: i32 = 30;
pub const PER_USER: i64 = 200;
pub const PAGE: i64 = 50;

#[derive(Clone, Debug, PartialEq)]
pub struct New {
    pub server: Option<uuid::Uuid>,
    pub kind: &'static str,
    pub title: String,
    pub body: String,
    pub link: Option<String>,
    pub dedupe: String,
}

fn clip(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}

impl New {
    /// Clamps the text to the table's limits.
    pub fn clean(mut self) -> Self {
        self.title = clip(&self.title, 200);
        self.body = clip(&self.body, 500);
        self.link = self.link.map(|l| clip(&l, 300));
        self.dedupe = clip(&self.dedupe, 300);
        self
    }
}

/// Owner plus subusers who hold `permission` on the server.
pub async fn recipients(db: &Database, server: uuid::Uuid, permission: &str) -> Result<Vec<uuid::Uuid>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT owner_uuid AS u FROM servers WHERE uuid = $1 \
         UNION SELECT user_uuid AS u FROM server_subusers WHERE server_uuid = $1 AND $2 = ANY(permissions)",
    )
    .bind(server)
    .bind(permission)
    .fetch_all(db.read())
    .await?;
    rows.iter().map(|r| r.try_get("u")).collect()
}

/// Inserts one notification per user (skipping ones they already have with this `dedupe`). Returns rows added.
pub async fn push(db: &Database, users: &[uuid::Uuid], n: New) -> Result<u64, sqlx::Error> {
    if users.is_empty() {
        return Ok(0);
    }
    let n = n.clean();
    Ok(sqlx::query(
        "INSERT INTO h0_notifications (user_uuid, server_uuid, kind, title, body, link, dedupe) \
         SELECT u, $2, $3, $4, $5, $6, $7 FROM unnest($1::uuid[]) AS u \
         ON CONFLICT (user_uuid, dedupe) DO NOTHING",
    )
    .bind(users)
    .bind(n.server)
    .bind(n.kind)
    .bind(&n.title)
    .bind(&n.body)
    .bind(&n.link)
    .bind(&n.dedupe)
    .execute(db.write())
    .await?
    .rows_affected())
}

/// Sends to everyone who may see `permission` on the server.
pub async fn to_server(db: &Database, server: uuid::Uuid, permission: &str, n: New) -> Result<u64, sqlx::Error> {
    let users = recipients(db, server, permission).await?;
    push(db, &users, n).await
}

#[derive(Serialize)]
pub struct Item {
    pub id: i64,
    pub kind: String,
    pub title: String,
    pub body: String,
    pub link: Option<String>,
    pub server_uuid: Option<uuid::Uuid>,
    pub created: String,
    pub read: bool,
}

pub async fn list(db: &Database, user: uuid::Uuid, unread_only: bool, before: Option<i64>, limit: i64) -> Result<Vec<Item>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, kind, title, body, link, server_uuid, created_at, read_at FROM h0_notifications \
         WHERE user_uuid = $1 AND (NOT $2 OR read_at IS NULL) AND ($3::bigint IS NULL OR id < $3) \
         ORDER BY id DESC LIMIT $4",
    )
    .bind(user)
    .bind(unread_only)
    .bind(before)
    .bind(limit.clamp(1, PAGE))
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            let at: DateTime<Utc> = r.try_get("created_at")?;
            Ok(Item {
                id: r.try_get("id")?,
                kind: r.try_get("kind")?,
                title: r.try_get("title")?,
                body: r.try_get("body")?,
                link: r.try_get("link")?,
                server_uuid: r.try_get("server_uuid")?,
                created: at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
                read: r.try_get::<Option<DateTime<Utc>>, _>("read_at")?.is_some(),
            })
        })
        .collect()
}

pub async fn unread(db: &Database, user: uuid::Uuid) -> Result<i64, sqlx::Error> {
    sqlx::query("SELECT count(*) AS n FROM h0_notifications WHERE user_uuid = $1 AND read_at IS NULL")
        .bind(user)
        .fetch_one(db.read())
        .await?
        .try_get("n")
}

/// Marks the user's own notifications read: the given ids, or all of them.
pub async fn mark_read(db: &Database, user: uuid::Uuid, ids: Option<&[i64]>) -> Result<u64, sqlx::Error> {
    let q = match ids {
        Some(ids) => sqlx::query("UPDATE h0_notifications SET read_at = now() WHERE user_uuid = $1 AND read_at IS NULL AND id = ANY($2)")
            .bind(user)
            .bind(ids),
        None => sqlx::query("UPDATE h0_notifications SET read_at = now() WHERE user_uuid = $1 AND read_at IS NULL").bind(user),
    };
    Ok(q.execute(db.write()).await?.rows_affected())
}

pub async fn prune(db: &Database) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_notifications WHERE created_at < now() - make_interval(days => $1)")
        .bind(RETENTION_DAYS)
        .execute(db.write())
        .await?;
    sqlx::query(
        "DELETE FROM h0_notifications n USING (SELECT id, row_number() OVER (PARTITION BY user_uuid ORDER BY id DESC) AS rn \
         FROM h0_notifications) x WHERE n.id = x.id AND x.rn > $1",
    )
    .bind(PER_USER)
    .execute(db.write())
    .await?;
    Ok(())
}

/* ---------------- cursors ---------------- */

/// Where `producer` stopped; the first run starts now (no backfill of old events).
pub async fn cursor(db: &Database, producer: &str) -> Result<DateTime<Utc>, sqlx::Error> {
    let row = sqlx::query(
        "INSERT INTO h0_notify_cursors (producer, cursor_at) VALUES ($1, now()) \
         ON CONFLICT (producer) DO UPDATE SET producer = EXCLUDED.producer RETURNING cursor_at",
    )
    .bind(producer)
    .fetch_one(db.write())
    .await?;
    row.try_get("cursor_at")
}

pub async fn advance(db: &Database, producer: &str, to: DateTime<Utc>) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_notify_cursors SET cursor_at = GREATEST(cursor_at, $2), updated_at = now() WHERE producer = $1")
        .bind(producer)
        .bind(to)
        .execute(db.write())
        .await?;
    Ok(())
}

/* ---------------- message text (pure) ---------------- */

pub fn server_link(server: uuid::Uuid, page: &str) -> String {
    if page.is_empty() { format!("/servers/{server}") } else { format!("/servers/{server}/{page}") }
}

pub fn crash_message(server: uuid::Uuid, name: &str, at: DateTime<Utc>, data: &Value) -> New {
    let oom = data.get("oom_killed").and_then(Value::as_bool).unwrap_or(false);
    let code = data.get("exit_code").and_then(Value::as_i64);
    let body = if oom {
        "It ran out of memory. Wings restarts it if crash detection is on.".to_string()
    } else {
        match code {
            Some(c) => format!("The process ended with exit code {c}. Wings restarts it if crash detection is on."),
            None => "The process ended unexpectedly. Wings restarts it if crash detection is on.".to_string(),
        }
    };
    New {
        server: Some(server),
        kind: "crash",
        title: format!("{name} crashed"),
        body,
        link: Some(server_link(server, "")),
        dedupe: format!("crash:{server}:{}", at.timestamp()),
    }
}

pub fn human_bytes(b: i64) -> String {
    let b = b.max(0) as f64;
    const U: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    let mut v = b;
    let mut i = 0;
    while v >= 1000.0 && i < U.len() - 1 {
        v /= 1000.0;
        i += 1;
    }
    if i == 0 { format!("{} B", b as i64) } else { format!("{v:.0} {}", U[i]) }
}

pub fn backup_message(server: uuid::Uuid, server_name: &str, backup: uuid::Uuid, name: &str, bytes: i64, ok: bool) -> New {
    New {
        server: Some(server),
        kind: if ok { "backup" } else { "backup_failed" },
        title: if ok { "Backup finished".into() } else { "Backup failed".into() },
        body: if ok { format!("{name} · {} · {server_name}", human_bytes(bytes)) } else { format!("{name} · {server_name}. Try again from Files › Backups.") },
        link: Some(server_link(server, "files?tab=backups")),
        dedupe: format!("backup:{backup}"),
    }
}

pub fn update_message(server: uuid::Uuid, server_name: &str, path: &str, title: &str, version: &str, version_id: &str) -> New {
    New {
        server: Some(server),
        kind: "update",
        title: format!("{title} {version} is out"),
        body: format!("Installed on {server_name}. Update it from Content."),
        link: Some(server_link(server, "content")),
        dedupe: format!("update:{server}:{path}:{version_id}"),
    }
}

/* ---------------- producers ---------------- */

pub async fn produce_crashes(db: &Database) -> anyhow::Result<()> {
    let since = cursor(db, "crash").await?;
    let rows = sqlx::query(
        "SELECT a.server_uuid, a.created, a.data, s.name FROM server_activities a JOIN servers s ON s.uuid = a.server_uuid \
         WHERE a.event = 'server:crash.detected' AND a.created > $1 ORDER BY a.created LIMIT 500",
    )
    .bind(since.naive_utc())
    .fetch_all(db.read())
    .await?;
    let mut last = since;
    for r in &rows {
        let server: uuid::Uuid = r.try_get("server_uuid")?;
        let at = r.try_get::<chrono::NaiveDateTime, _>("created")?.and_utc();
        let data: Value = r.try_get("data")?;
        let name: String = r.try_get("name")?;
        to_server(db, server, "control.read-console", crash_message(server, &name, at, &data)).await?;
        // admins who asked to hear about this server's crashes (watches, extension 1.6); dedupe per user keeps an
        // owner who also watches it from getting it twice
        let watchers = crate::watches::crash_watchers(db, server).await?;
        push(db, &watchers, crash_message(server, &name, at, &data)).await?;
        last = last.max(at);
    }
    advance(db, "crash", last).await?;
    Ok(())
}

/// The health score fell into Poor (below 40): once a day per server while it stays there (dedupe by day).
pub fn health_poor_message(server: uuid::Uuid, name: &str, score: i64, top: Option<&str>, day: &str) -> Option<New> {
    if score >= 40 {
        return None;
    }
    Some(New {
        server: Some(server),
        kind: "health_poor",
        title: format!("{name} needs attention · health {score}"),
        body: match top {
            Some(t) => format!("Biggest problem: {t}. Open the health score to see what to fix."),
            None => "Open the health score to see what to fix.".to_string(),
        },
        link: Some(server_link(server, "")),
        dedupe: format!("health_poor:{server}:{day}"),
    })
}

pub async fn produce_backups(db: &Database) -> anyhow::Result<()> {
    let since = cursor(db, "backup").await?;
    let rows = sqlx::query(
        "SELECT b.uuid, b.server_uuid, b.name, b.bytes, b.successful, b.completed, s.name AS server_name \
         FROM server_backups b JOIN servers s ON s.uuid = b.server_uuid \
         WHERE b.completed > $1 AND b.deleted IS NULL ORDER BY b.completed LIMIT 500",
    )
    .bind(since.naive_utc())
    .fetch_all(db.read())
    .await?;
    let mut last = since;
    for r in &rows {
        let server: uuid::Uuid = r.try_get("server_uuid")?;
        let at = r.try_get::<chrono::NaiveDateTime, _>("completed")?.and_utc();
        let n = backup_message(server, &r.try_get::<String, _>("server_name")?, r.try_get("uuid")?, &r.try_get::<String, _>("name")?, r.try_get("bytes")?, r.try_get("successful")?);
        to_server(db, server, "backups.read", n).await?;
        last = last.max(at);
    }
    advance(db, "backup", last).await?;
    Ok(())
}

pub async fn produce_updates(db: &Database) -> anyhow::Result<()> {
    let rows = sqlx::query(
        "SELECT i.server_uuid, i.path, coalesce(i.title, i.project_id) AS title, i.latest_version_id, \
         coalesce(i.latest_version_number, i.latest_version_id) AS latest, s.name AS server_name \
         FROM h0_market_installs i JOIN servers s ON s.uuid = i.server_uuid \
         WHERE i.latest_version_id IS NOT NULL AND i.latest_version_id <> i.version_id AND NOT i.pinned LIMIT 2000",
    )
    .fetch_all(db.read())
    .await?;
    for r in &rows {
        let server: uuid::Uuid = r.try_get("server_uuid")?;
        let n = update_message(
            server,
            &r.try_get::<String, _>("server_name")?,
            &r.try_get::<String, _>("path")?,
            &r.try_get::<String, _>("title")?,
            &r.try_get::<String, _>("latest")?,
            &r.try_get::<String, _>("latest_version_id")?,
        );
        to_server(db, server, "files.read", n).await?;
    }
    Ok(())
}

pub fn item_json(items: &[Item], unread: i64) -> Value {
    let next = if items.len() as i64 >= PAGE { items.last().map(|i| i.id) } else { None };
    json!({ "items": items, "unread": unread, "next": next })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn u() -> uuid::Uuid {
        uuid::Uuid::from_u128(0x1234)
    }

    #[test]
    fn crash_text() {
        let at = DateTime::<Utc>::from_timestamp(1_800_000_000, 0).unwrap();
        let n = crash_message(u(), "survival-smp", at, &json!({"oom_killed": true, "exit_code": 137}));
        assert_eq!(n.title, "survival-smp crashed");
        assert!(n.body.starts_with("It ran out of memory"));
        assert_eq!(n.kind, "crash");
        assert_eq!(n.dedupe, format!("crash:{}:1800000000", u()));
        assert_eq!(n.link.as_deref(), Some(format!("/servers/{}", u()).as_str()));
        let n = crash_message(u(), "s", at, &json!({"exit_code": 1}));
        assert!(n.body.contains("exit code 1"));
        let n = crash_message(u(), "s", at, &json!({}));
        assert!(n.body.contains("unexpectedly"));
    }

    #[test]
    fn backup_text() {
        let b = uuid::Uuid::from_u128(9);
        let n = backup_message(u(), "smp", b, "Automatic", 812_000_000, true);
        assert_eq!((n.kind, n.title.as_str(), n.body.as_str()), ("backup", "Backup finished", "Automatic · 812 MB · smp"));
        assert_eq!(n.link.as_deref(), Some(format!("/servers/{}/files?tab=backups", u()).as_str()));
        let n = backup_message(u(), "smp", b, "Nightly", 0, false);
        assert_eq!(n.kind, "backup_failed");
        assert_eq!(n.dedupe, format!("backup:{b}"));
    }

    #[test]
    fn update_text() {
        let n = update_message(u(), "smp", "plugins/LuckPerms.jar", "LuckPerms", "5.4.145", "abc");
        assert_eq!(n.title, "LuckPerms 5.4.145 is out");
        assert_eq!(n.body, "Installed on smp. Update it from Content.");
        assert_eq!(n.dedupe, format!("update:{}:plugins/LuckPerms.jar:abc", u()));
    }

    #[test]
    fn clean_clamps_lengths() {
        let n = New { server: None, kind: "build", title: "x".repeat(500), body: "y".repeat(900), link: Some("z".repeat(400)), dedupe: "d".repeat(400) }.clean();
        assert_eq!(n.title.chars().count(), 200);
        assert_eq!(n.body.chars().count(), 500);
        assert_eq!(n.link.unwrap().len(), 300);
        assert_eq!(n.dedupe.len(), 300);
    }

    #[test]
    fn bytes() {
        assert_eq!(human_bytes(0), "0 B");
        assert_eq!(human_bytes(999), "999 B");
        assert_eq!(human_bytes(812_000_000), "812 MB");
        assert_eq!(human_bytes(2_400_000_000), "2 GB");
    }

    #[test]
    fn poor_health_notifies_once_a_day_and_only_below_40() {
        let id = uuid::Uuid::nil();
        assert!(health_poor_message(id, "smp", 40, None, "2026-11-18").is_none());
        let n = health_poor_message(id, "smp", 31, Some("Memory is near the limit"), "2026-11-18").unwrap();
        assert_eq!(n.kind, "health_poor");
        assert_eq!(n.title, "smp needs attention · health 31");
        assert!(n.body.contains("Memory is near the limit"));
        assert_eq!(n.dedupe, format!("health_poor:{id}:2026-11-18"));
    }

    #[test]
    fn every_kind_is_allowed_by_the_table() {
        let sql = include_str!("../../migrations/20261202000000_h0_market_social/up.sql");
        for k in KINDS {
            assert!(sql.contains(&format!("'{k}'")), "{k}");
        }
    }
}
