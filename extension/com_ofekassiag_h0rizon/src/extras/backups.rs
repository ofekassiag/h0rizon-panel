//! Backups (v1.2): a storage quota per server for "812 MB of 20 GiB" (admins set it per server, with a panel-wide
//! default; Calagopus has only a backup *count* limit, and nothing stops Wings from going over, so the quota is
//! shown, not enforced), and the reason a backup failed, read from Wings' own log: Wings logs
//! `failed to create backup <uuid> (adapter = …) for <server>: <error>` [Verified: wings
//! application/src/routes/api/servers/_server_/backup/mod.rs @ release-1.2.9]. Only lines that name the backup are
//! returned, so nothing about other servers on the node leaks.

use serde_json::{Value, json};
use shared::{State, database::Database};
use sqlx::Row;
use tokio::io::AsyncReadExt;

pub const MAX_QUOTA: i64 = 1 << 50;
const LOG_LINES: u64 = 10_000;
const LOG_MAX_BYTES: u64 = 8 * 1024 * 1024;

pub fn valid_quota(b: i64) -> Result<i64, String> {
    if (1 << 20..=MAX_QUOTA).contains(&b) { Ok(b) } else { Err("the quota must be 1 MiB to 1 PiB".into()) }
}

pub async fn default_quota(db: &Database) -> Result<Option<i64>, sqlx::Error> {
    sqlx::query("SELECT backup_quota_default_bytes FROM h0_settings WHERE id").fetch_one(db.read()).await?.try_get("backup_quota_default_bytes")
}

pub async fn set_default_quota(db: &Database, b: Option<i64>) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_settings SET backup_quota_default_bytes = $1, updated = now() WHERE id").bind(b).execute(db.write()).await?;
    Ok(())
}

pub async fn server_quota(db: &Database, server: uuid::Uuid) -> Result<Option<i64>, sqlx::Error> {
    sqlx::query("SELECT quota_bytes FROM h0_backup_quotas WHERE server_uuid = $1").bind(server).fetch_optional(db.read()).await?.map(|r| r.try_get("quota_bytes")).transpose()
}

pub async fn set_server_quota(db: &Database, server: uuid::Uuid, b: Option<i64>, by: uuid::Uuid) -> Result<(), sqlx::Error> {
    match b {
        Some(b) => sqlx::query(
            "INSERT INTO h0_backup_quotas (server_uuid, quota_bytes, set_by) VALUES ($1, $2, $3) \
             ON CONFLICT (server_uuid) DO UPDATE SET quota_bytes = EXCLUDED.quota_bytes, set_by = EXCLUDED.set_by, updated_at = now()",
        )
        .bind(server)
        .bind(b)
        .bind(by)
        .execute(db.write())
        .await?,
        None => sqlx::query("DELETE FROM h0_backup_quotas WHERE server_uuid = $1").bind(server).execute(db.write()).await?,
    };
    Ok(())
}

/// Used bytes (every backup not deleted) and the quota that applies (server, else default, else none).
pub async fn storage(db: &Database, server: uuid::Uuid) -> Result<Value, sqlx::Error> {
    let used: i64 = sqlx::query("SELECT coalesce(sum(bytes), 0)::bigint AS n, count(*) AS c FROM server_backups WHERE server_uuid = $1 AND deleted IS NULL")
        .bind(server)
        .fetch_one(db.read())
        .await?
        .try_get("n")?;
    let own = server_quota(db, server).await?;
    let quota = match own {
        Some(q) => Some(q),
        None => default_quota(db).await?,
    };
    Ok(json!({
        "used_bytes": used,
        "quota_bytes": quota,
        "source": if own.is_some() { "server" } else if quota.is_some() { "default" } else { "none" },
        "over": quota.is_some_and(|q| used > q),
        "enforced": false,
    }))
}

/// Lines naming the backup, newest last, at most `keep`; the `: <error>` part of the create-failure line as reason.
pub fn failure_lines(log: &str, backup: uuid::Uuid, keep: usize) -> (Vec<String>, Option<String>) {
    let id = backup.to_string();
    let strip = regex::Regex::new(r"\x1b\[[0-9;]*m").expect("static regex");
    let lines: Vec<String> = log.lines().filter(|l| l.contains(&id)).map(|l| strip.replace_all(l, "").chars().take(500).collect()).collect();
    let tail: Vec<String> = lines.iter().rev().take(keep).rev().cloned().collect();
    let reason = lines.iter().rev().find_map(|l| {
        let i = l.find("failed to create backup")?;
        let rest = &l[i..];
        let for_at = rest.find(" for ")?;
        let colon = rest[for_at..].find(": ")?;
        Some(rest[for_at + colon + 2..].trim().to_string()).filter(|s| !s.is_empty())
    });
    (tail, reason)
}

/// Reads the newest uncompressed Wings log of the backup's node and looks for the backup.
pub async fn failure_reason(state: &State, server: &shared::models::server::Server, backup: uuid::Uuid) -> anyhow::Result<Value> {
    let client = crate::market::engine::wings::client_for(state, server).await?;
    let files = client.get_system_logs().await?.log_files;
    let Some(f) = files.iter().filter(|f| matches!(f.compression_type, wings_api::CompressionType::None)).max_by_key(|f| f.last_modified) else {
        return Ok(json!({ "reason": null, "lines": [], "searched": null }));
    };
    let q = wings_api::system_logs_file::get::Query { lines: Some(LOG_LINES), ..Default::default() };
    let mut reader = client.get_system_logs_file(&f.name, &q).await?;
    let mut buf = Vec::new();
    (&mut reader).take(LOG_MAX_BYTES).read_to_end(&mut buf).await?;
    let (lines, reason) = failure_lines(&String::from_utf8_lossy(&buf), backup, 10);
    Ok(json!({ "reason": reason, "lines": lines, "searched": { "file": f.name, "lines": LOG_LINES } }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_backup_and_its_reason() {
        let b = uuid::Uuid::from_u128(7);
        let log = format!(
            "2026-11-18 INFO starting backup {b}\n2026-11-18 INFO other {}\n\x1b[31m2026-11-18 ERROR failed to create backup {b} (adapter = Wings) for s1: No space left on device\x1b[0m\n",
            uuid::Uuid::from_u128(8)
        );
        let (lines, reason) = failure_lines(&log, b, 10);
        assert_eq!(lines.len(), 2);
        assert!(!lines[1].contains('\x1b'));
        assert_eq!(reason.as_deref(), Some("No space left on device"));
        assert_eq!(failure_lines("nothing", b, 10), (vec![], None));
    }

    #[test]
    fn quota_range() {
        assert!(valid_quota(0).is_err());
        assert_eq!(valid_quota(20 << 30), Ok(20 << 30));
    }
}
