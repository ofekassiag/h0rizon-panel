//! Timed bans (v1.2, Players "Ban for 1 day"). Vanilla bans are permanent, so the extension sends `ban <name>
//! <reason>` now and `pardon <name>` when the time is up, both through Wings' console command API (the call core's
//! client command route makes, `post_servers_server_commands` after `control.console`, logging
//! `server:console.command` [Verified: backend/src/routes/api/client/servers/_server_/command.rs @ release-1.2.9]).
//! The unban runs **as the user who set the ban** (access and `control.console` re-checked, like stop-when-empty).
//! A server that is offline when the time is up is unbanned the first minute it runs again.

use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::json;
use shared::{State, database::Database};
use sqlx::Row;

use crate::market::engine::{
    store as engine_store,
    wings::{self, Scope},
};

pub const MIN_MINUTES: i64 = 5;
pub const MAX_MINUTES: i64 = 365 * 24 * 60;
pub const MAX_PENDING: i64 = 200;

/// Java names (3-16 letters, digits, underscore), optionally with the `.` prefix Geyser gives Bedrock players.
pub fn valid_player(name: &str) -> Result<String, String> {
    let n = name.trim();
    let core = n.strip_prefix('.').unwrap_or(n);
    if (1..=16).contains(&core.len()) && core.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        Ok(n.to_string())
    } else {
        Err("that isn't a Minecraft player name".into())
    }
}

/// One line, no control characters, at most 100 characters.
pub fn valid_reason(r: &str) -> Result<String, String> {
    let r = r.trim();
    if r.chars().any(char::is_control) {
        return Err("the reason must be one line".into());
    }
    if r.chars().count() > 100 {
        return Err("the reason can be at most 100 characters".into());
    }
    Ok(r.to_string())
}

pub fn valid_minutes(m: i64) -> Result<i64, String> {
    if (MIN_MINUTES..=MAX_MINUTES).contains(&m) { Ok(m) } else { Err(format!("the ban can last {MIN_MINUTES} minutes to 365 days")) }
}

pub fn ban_command(player: &str, reason: &str) -> String {
    if reason.is_empty() { format!("ban {player}") } else { format!("ban {player} {reason}") }
}

pub fn pardon_command(player: &str) -> String {
    format!("pardon {player}")
}

#[derive(Serialize)]
pub struct TimedBan {
    pub id: uuid::Uuid,
    pub player: String,
    pub reason: String,
    pub unban_at: String,
    pub set_by: uuid::Uuid,
    pub last_error: Option<String>,
}

pub async fn pending(db: &Database, server: uuid::Uuid) -> Result<Vec<TimedBan>, sqlx::Error> {
    let rows = sqlx::query("SELECT id, player, reason, unban_at, set_by, last_error FROM h0_timed_bans WHERE server_uuid = $1 AND done_at IS NULL ORDER BY unban_at LIMIT 500")
        .bind(server)
        .fetch_all(db.read())
        .await?;
    rows.iter()
        .map(|r| {
            let at: DateTime<Utc> = r.try_get("unban_at")?;
            Ok(TimedBan {
                id: r.try_get("id")?,
                player: r.try_get("player")?,
                reason: r.try_get("reason")?,
                unban_at: at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
                set_by: r.try_get("set_by")?,
                last_error: r.try_get("last_error")?,
            })
        })
        .collect()
}

pub async fn count_pending(db: &Database, server: uuid::Uuid) -> Result<i64, sqlx::Error> {
    sqlx::query("SELECT count(*) AS n FROM h0_timed_bans WHERE server_uuid = $1 AND done_at IS NULL").bind(server).fetch_one(db.read()).await?.try_get("n")
}

/// Records the unban (replacing a pending one for the same player).
pub async fn insert(db: &Database, server: uuid::Uuid, player: &str, reason: &str, unban_at: DateTime<Utc>, user: uuid::Uuid, scope: &Scope) -> Result<uuid::Uuid, sqlx::Error> {
    let mut tx = db.write().begin().await?;
    sqlx::query("DELETE FROM h0_timed_bans WHERE server_uuid = $1 AND lower(player) = lower($2) AND done_at IS NULL").bind(server).bind(player).execute(&mut *tx).await?;
    let id: uuid::Uuid = sqlx::query("INSERT INTO h0_timed_bans (server_uuid, player, reason, unban_at, set_by, scope) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id")
        .bind(server)
        .bind(player)
        .bind(reason)
        .bind(unban_at)
        .bind(user)
        .bind(serde_json::to_value(scope).unwrap_or_default())
        .fetch_one(&mut *tx)
        .await?
        .try_get("id")?;
    tx.commit().await?;
    Ok(id)
}

/// Cancels the timer (the player stays banned until someone pardons them).
pub async fn cancel(db: &Database, server: uuid::Uuid, id: uuid::Uuid) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query("DELETE FROM h0_timed_bans WHERE id = $1 AND server_uuid = $2 AND done_at IS NULL").bind(id).bind(server).execute(db.write()).await?.rows_affected() > 0)
}

pub async fn send(state: &State, server: &shared::models::server::Server, command: String) -> anyhow::Result<()> {
    let client = wings::client_for(state, server).await?;
    client.post_servers_server_commands(server.uuid, &wings_api::servers_server_commands::post::RequestBody { commands: vec![command.into()] }).await?;
    Ok(())
}

async fn set_error(db: &Database, id: uuid::Uuid, e: &str) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_timed_bans SET last_error = $2 WHERE id = $1").bind(id).bind(e).execute(db.write()).await?;
    Ok(())
}

/// Unbans every player whose time is up on a running server.
pub async fn tick(state: &State) -> anyhow::Result<()> {
    let db = &state.database;
    let rows = sqlx::query("SELECT id, server_uuid, player, set_by, scope FROM h0_timed_bans WHERE done_at IS NULL AND unban_at <= now() ORDER BY (last_error IS NOT NULL), unban_at LIMIT 200")
        .fetch_all(db.read())
        .await?;
    for r in &rows {
        let id: uuid::Uuid = r.try_get("id")?;
        let server_uuid: uuid::Uuid = r.try_get("server_uuid")?;
        let player: String = r.try_get("player")?;
        let user: uuid::Uuid = r.try_get("set_by")?;
        let scope: Scope = serde_json::from_value(r.try_get("scope")?).unwrap_or_default();
        let Some((server, pm)) = wings::server_for_user(state, user, server_uuid, &scope).await? else {
            set_error(db, id, "The person who set this ban no longer has access to the server.").await?;
            continue;
        };
        if pm.has_server_permission("control.console").is_err() {
            set_error(db, id, "The person who set this ban may no longer use the console.").await?;
            continue;
        }
        if server.unavailable_reason().is_some() {
            set_error(db, id, "The server is unavailable; the unban waits until it is back.").await?;
            continue;
        }
        let Ok(client) = wings::client_for(state, &server).await else {
            set_error(db, id, "The node could not be reached; the unban waits until it is back.").await?;
            continue;
        };
        match client.get_servers_server(server.uuid).await {
            Ok(s) if matches!(s.state, wings_api::ServerState::Running) => {}
            _ => continue,
        }
        let cmd = pardon_command(&player);
        if let Err(e) = send(state, &server, cmd.clone()).await {
            set_error(db, id, &format!("Couldn't send the unban: {e}")).await?;
            continue;
        }
        sqlx::query("UPDATE h0_timed_bans SET done_at = now(), last_error = NULL WHERE id = $1").bind(id).execute(db.write()).await?;
        engine_store::activity(state, server.uuid, user, "server:console.command", json!({"command": cmd, "h0rizon": "timed-ban"})).await;
    }
    Ok(())
}

pub async fn prune(db: &Database) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_timed_bans WHERE done_at < now() - interval '30 days'").execute(db.write()).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_reasons_and_commands() {
        assert_eq!(valid_player(" Steve_01 "), Ok("Steve_01".into()));
        assert_eq!(valid_player(".BedrockGuy"), Ok(".BedrockGuy".into()));
        assert!(valid_player("bad name").is_err());
        assert!(valid_player("x; op me").is_err());
        assert!(valid_player(&"a".repeat(17)).is_err());
        assert!(valid_reason("griefing\nop Steve").is_err());
        assert_eq!(valid_reason("  griefing "), Ok("griefing".into()));
        assert_eq!(ban_command("Steve", ""), "ban Steve");
        assert_eq!(ban_command("Steve", "griefing"), "ban Steve griefing");
        assert_eq!(pardon_command("Steve"), "pardon Steve");
        assert!(valid_minutes(4).is_err());
        assert_eq!(valid_minutes(1440), Ok(1440));
    }
}
