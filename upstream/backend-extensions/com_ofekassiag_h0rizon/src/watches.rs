//! Server watches (extension 1.6, owner 2026-11-25: "tell me when this server crashes or goes over 90% memory").
//! An admin turns them on in a server's Focus sheet (`GET|PUT /api/admin/h0rizon/servers/{server}/watch`). The
//! `h0_extras` task then, once a minute:
//! - crashes: `notify::produce_crashes` also sends each `server:crash.detected` to the server's crash watchers;
//! - memory: asks each node with watched servers for `GET /api/servers/utilization` (the same Wings call as
//!   `fleet::status`) and tells a watcher when a running server's memory is at or over their share of the memory
//!   set on the server (`servers.memory` MiB, the number the panel shows; Wings' own limit adds the overhead and is
//!   the host's RAM for an unlimited server, so it isn't used). Unlimited servers (0) never alert. At most one
//!   memory alert per server and watcher per hour (`dedupe` by hour).
//! Only full admins (`users.admin`) can keep watches: the routes refuse others, and the producers skip them.

use std::collections::HashMap;
use std::time::Duration;

use chrono::Utc;
use shared::{
    State,
    database::Database,
    models::{ByUuid, node::Node},
};
use sqlx::Row;

use crate::extras::notify::{self, New};

pub const MIN_PCT: i16 = 50;
pub const MAX_PCT: i16 = 100;
const NODE_TIMEOUT: Duration = Duration::from_secs(5);

/// A watcher's settings for one server.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Watch {
    pub crash: bool,
    pub memory_pct: Option<i16>,
}

/// None when the share is out of range.
pub fn valid_pct(p: Option<i16>) -> Result<Option<i16>, &'static str> {
    match p {
        Some(v) if !(MIN_PCT..=MAX_PCT).contains(&v) => Err("memory_pct must be 50 to 100"),
        _ => Ok(p),
    }
}

/// At or over `pct` % of a limit; an unlimited server (limit 0) never is.
pub fn over(used: u64, limit: u64, pct: i16) -> bool {
    limit > 0 && (used as u128) * 100 >= (limit as u128) * (pct as u128)
}

pub fn memory_message(server: uuid::Uuid, name: &str, used: u64, limit: u64, pct: i16, hour: &str) -> New {
    let share = if limit > 0 { (used as u128 * 100 / limit as u128) as u64 } else { 0 };
    New {
        server: Some(server),
        kind: "memory_high",
        title: format!("{name} is using {share}% of its memory"),
        body: format!(
            "{} of {} (your alert is at {pct}%). It may slow down or be stopped when it runs out.",
            notify::human_bytes(used as i64),
            notify::human_bytes(limit as i64)
        ),
        link: Some(notify::server_link(server, "")),
        dedupe: format!("memory_high:{server}:{hour}"),
    }
}

pub async fn get(db: &Database, user: uuid::Uuid, server: uuid::Uuid) -> Result<Watch, sqlx::Error> {
    let row = sqlx::query("SELECT crash, memory_pct FROM h0_server_watches WHERE user_uuid = $1 AND server_uuid = $2")
        .bind(user)
        .bind(server)
        .fetch_optional(db.read())
        .await?;
    Ok(match row {
        Some(r) => Watch { crash: r.try_get("crash")?, memory_pct: r.try_get("memory_pct")? },
        None => Watch::default(),
    })
}

/// Saves the watch; one with nothing on is deleted.
pub async fn put(db: &Database, user: uuid::Uuid, server: uuid::Uuid, w: Watch) -> Result<(), sqlx::Error> {
    if !w.crash && w.memory_pct.is_none() {
        sqlx::query("DELETE FROM h0_server_watches WHERE user_uuid = $1 AND server_uuid = $2")
            .bind(user)
            .bind(server)
            .execute(db.write())
            .await?;
        return Ok(());
    }
    sqlx::query(
        "INSERT INTO h0_server_watches (user_uuid, server_uuid, crash, memory_pct) VALUES ($1, $2, $3, $4) \
         ON CONFLICT (user_uuid, server_uuid) DO UPDATE SET crash = EXCLUDED.crash, memory_pct = EXCLUDED.memory_pct",
    )
    .bind(user)
    .bind(server)
    .bind(w.crash)
    .bind(w.memory_pct)
    .execute(db.write())
    .await?;
    Ok(())
}

/// Admins watching `server` for crashes (still admins: a demoted user stops getting them).
pub async fn crash_watchers(db: &Database, server: uuid::Uuid) -> Result<Vec<uuid::Uuid>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT w.user_uuid FROM h0_server_watches w JOIN users u ON u.uuid = w.user_uuid \
         WHERE w.server_uuid = $1 AND w.crash AND u.admin",
    )
    .bind(server)
    .fetch_all(db.read())
    .await?;
    rows.iter().map(|r| r.try_get("user_uuid")).collect()
}

/// The memory check (see the module docs).
pub async fn produce_memory(state: &State) -> anyhow::Result<()> {
    let rows = sqlx::query(
        "SELECT w.user_uuid, w.memory_pct, s.uuid, s.name, s.node_uuid, s.memory FROM h0_server_watches w \
         JOIN servers s ON s.uuid = w.server_uuid JOIN users u ON u.uuid = w.user_uuid \
         WHERE w.memory_pct IS NOT NULL AND s.memory > 0 AND u.admin",
    )
    .fetch_all(state.database.read())
    .await?;
    if rows.is_empty() {
        return Ok(());
    }
    // node → [(watcher, pct, server, name, limit bytes)]
    let mut by_node: HashMap<uuid::Uuid, Vec<(uuid::Uuid, i16, uuid::Uuid, String, u64)>> = HashMap::new();
    for r in &rows {
        let mib: i64 = r.try_get("memory")?;
        by_node.entry(r.try_get("node_uuid")?).or_default().push((
            r.try_get("user_uuid")?,
            r.try_get("memory_pct")?,
            r.try_get("uuid")?,
            r.try_get("name")?,
            (mib.max(0) as u64).saturating_mul(1024 * 1024),
        ));
    }
    let hour = Utc::now().format("%Y-%m-%dT%H").to_string();
    for (node_id, watched) in by_node {
        let Ok(Some(node)) = Node::by_uuid_optional_cached(&state.database, node_id).await else { continue };
        let Ok(client) = node.api_client(&state.database).await else { continue };
        let usage = match tokio::time::timeout(NODE_TIMEOUT, client.get_servers_utilization()).await {
            Ok(Ok(m)) => m,
            _ => continue,
        };
        for (user, pct, server, name, limit) in watched {
            let Some(u) = usage.get(&server) else { continue };
            let running = matches!(u.state, wings_api::ServerState::Running | wings_api::ServerState::Starting);
            if running && over(u.memory_bytes, limit, pct) {
                let n = memory_message(server, &name, u.memory_bytes, limit, pct, &hour);
                if let Err(e) = notify::push(&state.database, &[user], n).await {
                    tracing::debug!(server = %server, "h0rizon: memory alert failed: {e:#}");
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn over_needs_a_limit_and_compares_the_share() {
        assert!(over(900, 1000, 90));
        assert!(!over(899, 1000, 90));
        assert!(!over(5_000, 0, 90));
        assert!(over(u64::MAX, u64::MAX, 100));
    }

    #[test]
    fn pct_must_be_50_to_100() {
        assert_eq!(valid_pct(None), Ok(None));
        assert_eq!(valid_pct(Some(90)), Ok(Some(90)));
        assert!(valid_pct(Some(49)).is_err());
        assert!(valid_pct(Some(101)).is_err());
    }

    #[test]
    fn memory_message_says_the_share_and_dedupes_by_hour() {
        let id = uuid::Uuid::nil();
        let n = memory_message(id, "smp", 1_932_735_284, 2_147_483_648, 90, "2026-11-25T10");
        assert_eq!(n.kind, "memory_high");
        assert_eq!(n.title, "smp is using 90% of its memory");
        assert!(n.body.contains("your alert is at 90%"));
        assert_eq!(n.dedupe, format!("memory_high:{id}:2026-11-25T10"));
    }
}
