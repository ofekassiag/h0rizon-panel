//! "Planned maintenance on node1" (v1.2): admin notices for one node or every node, plus core's own node
//! maintenance flag (`nodes.maintenance_enabled` [Verified: shared/src/models/node/mod.rs]). Users see the notices that
//! touch nodes their servers run on (owner or subuser), and get one bell notification per notice when it is created.

use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use shared::database::Database;
use sqlx::Row;
use utoipa::ToSchema;

use super::notify::{self, New};

pub const MAX_ACTIVE: i64 = 50;

#[derive(Clone, Debug, Deserialize, ToSchema)]
pub struct NoticeIn {
    /// null = every node.
    pub node_uuid: Option<uuid::Uuid>,
    pub title: String,
    #[serde(default)]
    pub body: String,
    /// RFC 3339.
    pub starts_at: String,
    pub ends_at: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Notice {
    pub node: Option<uuid::Uuid>,
    pub title: String,
    pub body: String,
    pub starts: DateTime<Utc>,
    pub ends: DateTime<Utc>,
}

pub fn validate(n: &NoticeIn, now: DateTime<Utc>) -> Result<Notice, String> {
    let title = n.title.trim();
    if title.is_empty() || title.chars().count() > 120 || title.chars().any(char::is_control) {
        return Err("the title is one line of 1 to 120 characters".into());
    }
    let body = n.body.trim();
    if body.chars().count() > 1000 {
        return Err("the text can be at most 1000 characters".into());
    }
    let parse = |s: &str| DateTime::parse_from_rfc3339(s).map(|d| d.with_timezone(&Utc)).map_err(|_| "times must be RFC 3339".to_string());
    let (starts, ends) = (parse(&n.starts_at)?, parse(&n.ends_at)?);
    if ends <= starts {
        return Err("the end must be after the start".into());
    }
    if ends <= now {
        return Err("the maintenance is already over".into());
    }
    if ends - starts > chrono::Duration::days(14) {
        return Err("a maintenance window can be at most 14 days".into());
    }
    Ok(Notice { node: n.node_uuid, title: title.into(), body: body.into(), starts, ends })
}

fn row_json(r: &sqlx::postgres::PgRow) -> Result<Value, sqlx::Error> {
    let s: DateTime<Utc> = r.try_get("starts_at")?;
    let e: DateTime<Utc> = r.try_get("ends_at")?;
    Ok(json!({
        "id": r.try_get::<uuid::Uuid, _>("id")?,
        "node_uuid": r.try_get::<Option<uuid::Uuid>, _>("node_uuid")?,
        "node_name": r.try_get::<Option<String>, _>("node_name")?,
        "title": r.try_get::<String, _>("title")?,
        "body": r.try_get::<String, _>("body")?,
        "starts_at": s.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
        "ends_at": e.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
    }))
}

const COLS: &str = "m.id, m.node_uuid, n.name AS node_name, m.title, m.body, m.starts_at, m.ends_at";

/// Admin list: every notice not over yet (and the last 7 days of finished ones).
pub async fn list_all(db: &Database) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(sqlx::AssertSqlSafe(format!("SELECT {COLS} FROM h0_maintenance m LEFT JOIN nodes n ON n.uuid = m.node_uuid WHERE m.ends_at > now() - interval '7 days' ORDER BY m.starts_at LIMIT 200")))
        .fetch_all(db.read())
        .await?;
    rows.iter().map(row_json).collect()
}

pub async fn count_active(db: &Database) -> Result<i64, sqlx::Error> {
    sqlx::query("SELECT count(*) AS n FROM h0_maintenance WHERE ends_at > now()").fetch_one(db.read()).await?.try_get("n")
}

pub async fn insert(db: &Database, n: &Notice, by: uuid::Uuid) -> Result<uuid::Uuid, sqlx::Error> {
    sqlx::query("INSERT INTO h0_maintenance (node_uuid, title, body, starts_at, ends_at, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id")
        .bind(n.node)
        .bind(&n.title)
        .bind(&n.body)
        .bind(n.starts)
        .bind(n.ends)
        .bind(by)
        .fetch_one(db.write())
        .await?
        .try_get("id")
}

pub async fn update(db: &Database, id: uuid::Uuid, n: &Notice) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query("UPDATE h0_maintenance SET node_uuid = $2, title = $3, body = $4, starts_at = $5, ends_at = $6, updated_at = now() WHERE id = $1")
        .bind(id)
        .bind(n.node)
        .bind(&n.title)
        .bind(&n.body)
        .bind(n.starts)
        .bind(n.ends)
        .execute(db.write())
        .await?
        .rows_affected()
        > 0)
}

pub async fn delete(db: &Database, id: uuid::Uuid) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query("DELETE FROM h0_maintenance WHERE id = $1").bind(id).execute(db.write()).await?.rows_affected() > 0)
}

pub async fn node_exists(db: &Database, node: uuid::Uuid) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query("SELECT 1 FROM nodes WHERE uuid = $1").bind(node).fetch_optional(db.read()).await?.is_some())
}

const USER_NODES: &str = "SELECT DISTINCT s.node_uuid FROM servers s WHERE s.owner_uuid = $1 \
     OR EXISTS (SELECT 1 FROM server_subusers su WHERE su.server_uuid = s.uuid AND su.user_uuid = $1)";

/// What a user sees: notices not over yet for their nodes (or every node), and their nodes in maintenance mode.
pub async fn for_user(db: &Database, user: uuid::Uuid) -> Result<Value, sqlx::Error> {
    let rows = sqlx::query(sqlx::AssertSqlSafe(format!(
        "SELECT {COLS} FROM h0_maintenance m LEFT JOIN nodes n ON n.uuid = m.node_uuid \
         WHERE m.ends_at > now() AND (m.node_uuid IS NULL OR m.node_uuid IN ({USER_NODES})) ORDER BY m.starts_at LIMIT 50"
    )))
    .bind(user)
    .fetch_all(db.read())
    .await?;
    let notices: Vec<Value> = rows.iter().map(row_json).collect::<Result<_, _>>()?;
    let flagged = sqlx::query(sqlx::AssertSqlSafe(format!("SELECT uuid, name FROM nodes WHERE maintenance_enabled AND uuid IN ({USER_NODES}) ORDER BY name LIMIT 50")))
        .bind(user)
        .fetch_all(db.read())
        .await?;
    let nodes: Vec<Value> = flagged.iter().map(|r| Ok(json!({"uuid": r.try_get::<uuid::Uuid, _>("uuid")?, "name": r.try_get::<String, _>("name")?}))).collect::<Result<_, sqlx::Error>>()?;
    Ok(json!({ "notices": notices, "nodes_in_maintenance": nodes }))
}

/// One bell notification per notice to everyone with a server on the node (or every user with a server).
pub async fn announce(db: &Database, id: uuid::Uuid, n: &Notice, node_name: Option<&str>) -> Result<u64, sqlx::Error> {
    let rows = match n.node {
        Some(node) => sqlx::query(
            "SELECT DISTINCT u FROM (SELECT owner_uuid AS u FROM servers WHERE node_uuid = $1 \
             UNION SELECT su.user_uuid AS u FROM server_subusers su JOIN servers s ON s.uuid = su.server_uuid WHERE s.node_uuid = $1) x LIMIT 10000",
        )
        .bind(node)
        .fetch_all(db.read())
        .await?,
        None => sqlx::query("SELECT DISTINCT u FROM (SELECT owner_uuid AS u FROM servers UNION SELECT user_uuid AS u FROM server_subusers) x LIMIT 10000").fetch_all(db.read()).await?,
    };
    let users: Vec<uuid::Uuid> = rows.iter().map(|r| r.try_get("u")).collect::<Result<_, _>>()?;
    let when = n.starts.format("%-d %b %H:%M UTC").to_string();
    let msg = New {
        server: None,
        kind: "maintenance",
        title: match node_name {
            Some(name) => format!("Planned maintenance on {name}"),
            None => "Planned maintenance".to_string(),
        },
        body: format!("{} · from {when}", n.title),
        link: Some("/".into()),
        dedupe: format!("maintenance:{id}"),
    };
    notify::push(db, &users, msg).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(s: &str, e: &str) -> NoticeIn {
        NoticeIn { node_uuid: None, title: "Disk swap".into(), body: String::new(), starts_at: s.into(), ends_at: e.into() }
    }

    #[test]
    fn validates_windows() {
        let now = DateTime::parse_from_rfc3339("2026-11-18T00:00:00Z").unwrap().with_timezone(&Utc);
        assert!(validate(&input("2026-11-20T02:00:00Z", "2026-11-20T04:00:00Z"), now).is_ok());
        assert!(validate(&input("2026-11-20T04:00:00Z", "2026-11-20T02:00:00Z"), now).is_err());
        assert!(validate(&input("2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"), now).is_err());
        assert!(validate(&input("2026-11-20T00:00:00Z", "2026-12-20T00:00:00Z"), now).is_err());
        assert!(validate(&input("tomorrow", "2026-11-20T00:00:00Z"), now).is_err());
        let mut bad = input("2026-11-20T02:00:00Z", "2026-11-20T04:00:00Z");
        bad.title = " ".into();
        assert!(validate(&bad, now).is_err());
    }
}
