//! People facts core's client API doesn't give (v1.2):
//! - Shared "by Alex": the owner's **username** of every server the caller is a subuser of (no email, no real name).
//! - Users "Last active" / "Invite sent · not joined": per subuser of a server, the newest server activity they caused
//!   on it, and whether their account was ever used. Core makes an account without a password when a subuser is
//!   added by an unknown email and mails them a link [Verified: shared/src/models/server_subuser.rs `create`], so
//!   "not joined" = no password, no OAuth link, no session and no activity on the server.
//! Nothing is recorded: both are read from core tables when asked.

use chrono::NaiveDateTime;
use serde_json::{Value, json};
use shared::database::Database;
use sqlx::Row;

pub async fn owners(db: &Database, user: uuid::Uuid) -> Result<Value, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT s.uuid, u.username FROM server_subusers su JOIN servers s ON s.uuid = su.server_uuid JOIN users u ON u.uuid = s.owner_uuid \
         WHERE su.user_uuid = $1 AND s.owner_uuid <> $1 ORDER BY s.name LIMIT 1000",
    )
    .bind(user)
    .fetch_all(db.read())
    .await?;
    let mut out = serde_json::Map::new();
    for r in &rows {
        out.insert(r.try_get::<uuid::Uuid, _>("uuid")?.to_string(), json!({ "username": r.try_get::<String, _>("username")? }));
    }
    Ok(json!({ "owners": out }))
}

pub async fn subuser_activity(db: &Database, server: uuid::Uuid) -> Result<Value, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT su.user_uuid, \
         (SELECT max(a.created) FROM server_activities a WHERE a.server_uuid = su.server_uuid AND a.user_uuid = su.user_uuid) AS last_active, \
         (u.password IS NOT NULL OR EXISTS (SELECT 1 FROM user_sessions x WHERE x.user_uuid = u.uuid) \
            OR EXISTS (SELECT 1 FROM user_oauth_links o WHERE o.user_uuid = u.uuid)) AS used \
         FROM server_subusers su JOIN users u ON u.uuid = su.user_uuid WHERE su.server_uuid = $1 LIMIT 500",
    )
    .bind(server)
    .fetch_all(db.read())
    .await?;
    let mut out = serde_json::Map::new();
    for r in &rows {
        let last: Option<NaiveDateTime> = r.try_get("last_active")?;
        let used: bool = r.try_get::<Option<bool>, _>("used")?.unwrap_or(true);
        out.insert(
            r.try_get::<uuid::Uuid, _>("user_uuid")?.to_string(),
            json!({
                "last_active": last.map(|t| t.and_utc().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)),
                "joined": joined(used, last.is_some()),
            }),
        );
    }
    Ok(json!({ "subusers": out, "source": "server activity" }))
}

pub fn joined(account_used: bool, active_here: bool) -> bool {
    account_used || active_here
}

#[cfg(test)]
mod tests {
    #[test]
    fn invite_not_joined_only_without_any_use() {
        assert!(!super::joined(false, false));
        assert!(super::joined(true, false));
        assert!(super::joined(false, true));
    }
}
