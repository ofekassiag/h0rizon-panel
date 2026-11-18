//! Recent changes "· 2 lines" (v1.2). Core logs every editor save as `server:file.write` with Wings' `revision_id`
//! [Verified: backend/src/routes/api/client/servers/_server_/files/write.rs @ release-1.2.9], and Wings keeps each
//! save as a revision holding the content **after** the write (`record_edit`) [Verified: wings
//! application/src/server/diff/manager.rs @ release-1.2.9]. Once a minute the extras task takes new saves, reads that
//! revision and the one before it, and stores how many lines were added and removed. Counting is by line (a moved
//! line counts as unchanged). Files over 512 KiB, the first save of a file and saves with file history off get a
//! `note` instead of counts.

use chrono::{DateTime, Utc};
use serde::Serialize;
use shared::{State, database::Database};
use sqlx::Row;
use std::collections::HashMap;
use tokio::io::AsyncReadExt;

use super::notify;

pub const MAX_BYTES: u64 = 512 * 1024;
const BATCH: i64 = 100;

/// Lines added and removed between two texts (multiset of lines).
pub fn line_delta(before: &str, after: &str) -> (i64, i64) {
    let mut count: HashMap<&str, i64> = HashMap::new();
    for l in before.lines() {
        *count.entry(l).or_default() += 1;
    }
    let mut added = 0;
    for l in after.lines() {
        match count.get_mut(l) {
            Some(n) if *n > 0 => *n -= 1,
            _ => added += 1,
        }
    }
    let removed = count.values().sum();
    (added, removed)
}

async fn read_revision(client: &wings_api::client::WingsClient, server: uuid::Uuid, file: &str, id: i64) -> anyhow::Result<Option<String>> {
    let q = wings_api::servers_server_files_revisions_revision::get::Query { file: Some(file.into()), ..Default::default() };
    let mut reader = client.get_servers_server_files_revisions_revision(server, id, &q).await?;
    let mut buf = Vec::new();
    (&mut reader).take(MAX_BYTES + 1).read_to_end(&mut buf).await?;
    if buf.len() as u64 > MAX_BYTES {
        return Ok(None);
    }
    Ok(Some(String::from_utf8_lossy(&buf).into_owned()))
}

/// (added, removed, note) for one save.
async fn measure(state: &State, server_uuid: uuid::Uuid, file: &str, revision: i64) -> anyhow::Result<(Option<i64>, Option<i64>, Option<&'static str>)> {
    let Some(server) = <shared::models::server::Server as shared::models::ByUuid>::by_uuid_optional(&state.database, server_uuid).await? else {
        return Ok((None, None, Some("server gone")));
    };
    let client = crate::market::engine::wings::client_for(state, &server).await?;
    let q = wings_api::servers_server_files_revisions::get::Query { file: Some(file.into()), ..Default::default() };
    let list = client.get_servers_server_files_revisions(server_uuid, &q).await?.revisions;
    let Some(prev) = list.iter().filter(|r| r.id < revision).map(|r| r.id).max() else {
        return Ok((None, None, Some("first saved version")));
    };
    let (Some(after), Some(before)) = (read_revision(&client, server_uuid, file, revision).await?, read_revision(&client, server_uuid, file, prev).await?) else {
        return Ok((None, None, Some("too large to count")));
    };
    let (a, r) = line_delta(&before, &after);
    Ok((Some(a), Some(r), None))
}

pub async fn produce(state: &State) -> anyhow::Result<()> {
    let db = &state.database;
    let since = notify::cursor(db, "file_changes").await?;
    let rows = sqlx::query(
        "SELECT server_uuid, created, data FROM server_activities WHERE event = 'server:file.write' AND created > $1 ORDER BY created LIMIT $2",
    )
    .bind(since.naive_utc())
    .bind(BATCH)
    .fetch_all(db.read())
    .await?;
    let mut last = since;
    for r in &rows {
        let server: uuid::Uuid = r.try_get("server_uuid")?;
        let at = r.try_get::<chrono::NaiveDateTime, _>("created")?.and_utc();
        let data: serde_json::Value = r.try_get("data")?;
        last = last.max(at);
        let (Some(file), Some(revision)) = (data.get("file").and_then(|v| v.as_str()), data.get("revision_id").and_then(|v| v.as_i64())) else { continue };
        if revision <= 0 || file.len() > 1024 {
            continue;
        }
        let (added, removed, note) = match measure(state, server, file, revision).await {
            Ok(m) => m,
            Err(e) => {
                tracing::debug!(server = %server, "h0rizon: counting changed lines failed: {e:#}");
                (None, None, Some("couldn't read the file history"))
            }
        };
        sqlx::query(
            "INSERT INTO h0_file_changes (server_uuid, revision_id, file, added, removed, note, at) VALUES ($1, $2, $3, $4, $5, $6, $7) \
             ON CONFLICT DO NOTHING",
        )
        .bind(server)
        .bind(revision)
        .bind(file)
        .bind(added.map(|n| n.min(i32::MAX as i64) as i32))
        .bind(removed.map(|n| n.min(i32::MAX as i64) as i32))
        .bind(note)
        .bind(at)
        .execute(db.write())
        .await?;
    }
    notify::advance(db, "file_changes", last).await?;
    Ok(())
}

#[derive(Serialize)]
pub struct Change {
    pub revision_id: i64,
    pub file: String,
    pub added: Option<i32>,
    pub removed: Option<i32>,
    pub note: Option<String>,
    pub at: String,
}

pub async fn recent(db: &Database, server: uuid::Uuid, file: Option<&str>, limit: i64) -> Result<Vec<Change>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT revision_id, file, added, removed, note, at FROM h0_file_changes WHERE server_uuid = $1 AND ($2::text IS NULL OR file = $2) \
         ORDER BY at DESC LIMIT $3",
    )
    .bind(server)
    .bind(file)
    .bind(limit.clamp(1, 200))
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            let at: DateTime<Utc> = r.try_get("at")?;
            Ok(Change {
                revision_id: r.try_get("revision_id")?,
                file: r.try_get("file")?,
                added: r.try_get("added")?,
                removed: r.try_get("removed")?,
                note: r.try_get("note")?,
                at: at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
            })
        })
        .collect()
}

pub async fn prune(db: &Database) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_file_changes WHERE at < now() - interval '90 days'").execute(db.write()).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_added_and_removed_lines() {
        assert_eq!(line_delta("a\nb\nc\n", "a\nb\nc\n"), (0, 0));
        assert_eq!(line_delta("a\nb\nc", "a\nB\nc\nd"), (2, 1));
        assert_eq!(line_delta("", "x\ny"), (2, 0));
        assert_eq!(line_delta("x\nx", "x"), (0, 1));
        assert_eq!(line_delta("a\nb", "b\na"), (0, 0));
    }
}
