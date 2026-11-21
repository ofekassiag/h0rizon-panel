//! SetupProgress "Notify me when it's ready" (v1.2). A user asks to be told; once a minute the extras task looks at
//! every watched server and, when core's `servers.status` is no longer `installing` (NULL = ready, `install_failed`
//! = failed; the enum is `server_status` in SCREAMING_SNAKE_CASE [Verified: shared/src/models/server/mod.rs]),
//! sends the bell notification and drops the watch. Watches older than 2 days are dropped silently.

use shared::database::Database;
use sqlx::Row;

use super::notify::{self, New};

pub async fn watching(db: &Database, server: uuid::Uuid, user: uuid::Uuid) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query("SELECT 1 FROM h0_setup_watch WHERE server_uuid = $1 AND user_uuid = $2").bind(server).bind(user).fetch_optional(db.read()).await?.is_some())
}

pub async fn watch(db: &Database, server: uuid::Uuid, user: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO h0_setup_watch (server_uuid, user_uuid) VALUES ($1, $2) ON CONFLICT DO NOTHING").bind(server).bind(user).execute(db.write()).await?;
    Ok(())
}

pub async fn unwatch(db: &Database, server: uuid::Uuid, user: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_setup_watch WHERE server_uuid = $1 AND user_uuid = $2").bind(server).bind(user).execute(db.write()).await?;
    Ok(())
}

/// The message for a finished setup; None while it is still installing.
pub fn message(server: uuid::Uuid, name: &str, status: Option<&str>) -> Option<New> {
    let (kind, title, body) = match status {
        None => ("setup_ready", format!("{name} is ready"), "Setup finished. Start it and invite your friends.".to_string()),
        Some("INSTALL_FAILED") => ("setup_failed", format!("{name} couldn't finish setting up"), "Open it to see what went wrong and try again.".to_string()),
        _ => return None,
    };
    Some(New { server: Some(server), kind, title, body, link: Some(notify::server_link(server, "")), dedupe: format!("{kind}:{server}:{}", chrono::Utc::now().timestamp() / 60) })
}

pub async fn produce(db: &Database) -> anyhow::Result<()> {
    sqlx::query("DELETE FROM h0_setup_watch WHERE created_at < now() - interval '2 days'").execute(db.write()).await?;
    let rows = sqlx::query(
        "SELECT w.server_uuid, w.user_uuid, s.name, s.status::text AS status FROM h0_setup_watch w JOIN servers s ON s.uuid = w.server_uuid LIMIT 1000",
    )
    .fetch_all(db.read())
    .await?;
    for r in &rows {
        let server: uuid::Uuid = r.try_get("server_uuid")?;
        let user: uuid::Uuid = r.try_get("user_uuid")?;
        let status: Option<String> = r.try_get("status")?;
        if let Some(n) = message(server, &r.try_get::<String, _>("name")?, status.as_deref()) {
            notify::push(db, &[user], n).await?;
            unwatch(db, server, user).await?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ready_failed_or_still_installing() {
        let id = uuid::Uuid::nil();
        let n = message(id, "smp", None).unwrap();
        assert_eq!((n.kind, n.title.as_str()), ("setup_ready", "smp is ready"));
        assert_eq!(message(id, "smp", Some("INSTALL_FAILED")).unwrap().kind, "setup_failed");
        assert!(message(id, "smp", Some("INSTALLING")).is_none());
        assert!(message(id, "smp", Some("RESTORING_BACKUP")).is_none());
    }
}
