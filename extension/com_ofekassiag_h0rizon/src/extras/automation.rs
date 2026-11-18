//! Stop when empty (design system ServerSettings › Automation, REBUILD_PLAN §4.6). Once a minute the extras task
//! asks every server with the setting on how many players are online (Server List Ping through the Wings query
//! tunnel, the v0.1 code, reusing the status cache the player-history task fills) and, after N minutes with nobody
//! on, stops it through Wings' power API, the same call core's client power route makes
//! (backend/src/routes/api/client/servers/_server_/power.rs @ release-1.2.9: `post_servers_server_power` with
//! `Stop`), and logs `server:power.action` like core does.
//!
//! The stop runs **as the user who switched the setting on**: before every stop the extension loads that user with
//! the credential scope they used (session or API key scopes), checks they still reach the server and still hold
//! `control.stop` (`market::engine::wings::server_for_user`, the same re-check the install engine does), and
//! records `last_error` instead of stopping when they don't. A server that doesn't answer pings is never stopped.

use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::json;
use shared::{State, database::Database};
use sqlx::Row;
use std::time::Duration;

use super::notify::{self, New};
use crate::{
    market::engine::{
        store as engine_store,
        wings::{self, Scope},
    },
    mcstatus,
};

pub const MIN_MINUTES: i64 = 5;
pub const MAX_MINUTES: i64 = 1440;
/// After a stop, wait this long before another (someone may start it again to do maintenance alone).
pub const COOLDOWN_SECS: i64 = 600;
const PING_TIMEOUT: Duration = Duration::from_secs(3);

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Seen {
    /// Wings says offline (or stopping).
    Offline,
    /// Running or starting, but the game didn't answer the ping.
    NotAnswering,
    Players(i64),
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Step {
    /// Clear the empty timer.
    Reset,
    /// Nobody on: start the timer now.
    StartCounting,
    /// Keep the timer as it is.
    Hold,
    /// Empty long enough: stop the server.
    Stop,
}

/// What to do this minute.
pub fn decide(seen: Seen, empty_since: Option<i64>, last_stop: Option<i64>, now: i64, minutes: i64) -> Step {
    match seen {
        Seen::Offline => Step::Reset,
        Seen::NotAnswering => Step::Hold,
        Seen::Players(n) if n > 0 => Step::Reset,
        Seen::Players(_) => match empty_since {
            None => Step::StartCounting,
            Some(_) if last_stop.is_some_and(|t| now - t < COOLDOWN_SECS) => Step::Hold,
            Some(t) if now - t >= minutes * 60 => Step::Stop,
            Some(_) => Step::Hold,
        },
    }
}

pub fn valid_minutes(m: i64) -> Result<i32, String> {
    if (MIN_MINUTES..=MAX_MINUTES).contains(&m) {
        Ok(m as i32)
    } else {
        Err(format!("minutes must be between {MIN_MINUTES} and {MAX_MINUTES}"))
    }
}

#[derive(Serialize)]
pub struct Setting {
    /// null = off.
    pub stop_when_empty_minutes: Option<i32>,
    pub set_by: Option<uuid::Uuid>,
    pub empty_since: Option<String>,
    pub last_stop_at: Option<String>,
    pub last_error: Option<String>,
}

fn rfc(t: Option<DateTime<Utc>>) -> Option<String> {
    t.map(|t| t.to_rfc3339_opts(chrono::SecondsFormat::Secs, true))
}

pub async fn get(db: &Database, server: uuid::Uuid) -> Result<Setting, sqlx::Error> {
    let row = sqlx::query("SELECT stop_when_empty_minutes, set_by, empty_since, last_stop_at, last_error FROM h0_automation WHERE server_uuid = $1")
        .bind(server)
        .fetch_optional(db.read())
        .await?;
    Ok(match row {
        None => Setting { stop_when_empty_minutes: None, set_by: None, empty_since: None, last_stop_at: None, last_error: None },
        Some(r) => Setting {
            stop_when_empty_minutes: r.try_get("stop_when_empty_minutes")?,
            set_by: r.try_get("set_by")?,
            empty_since: rfc(r.try_get("empty_since")?),
            last_stop_at: rfc(r.try_get("last_stop_at")?),
            last_error: r.try_get("last_error")?,
        },
    })
}

/// Switches it on (or changes the minutes) as `user` with `scope`; `None` switches it off.
pub async fn set(db: &Database, server: uuid::Uuid, minutes: Option<i32>, user: uuid::Uuid, scope: &Scope) -> Result<(), sqlx::Error> {
    match minutes {
        None => {
            sqlx::query("DELETE FROM h0_automation WHERE server_uuid = $1").bind(server).execute(db.write()).await?;
        }
        Some(m) => {
            sqlx::query(
                "INSERT INTO h0_automation (server_uuid, stop_when_empty_minutes, set_by, scope) VALUES ($1, $2, $3, $4) \
                 ON CONFLICT (server_uuid) DO UPDATE SET stop_when_empty_minutes = EXCLUDED.stop_when_empty_minutes, \
                 set_by = EXCLUDED.set_by, scope = EXCLUDED.scope, last_error = NULL, updated_at = now()",
            )
            .bind(server)
            .bind(m)
            .bind(user)
            .bind(serde_json::to_value(scope).unwrap_or_default())
            .execute(db.write())
            .await?;
        }
    }
    Ok(())
}

struct Row_ {
    server: uuid::Uuid,
    minutes: i64,
    set_by: uuid::Uuid,
    scope: Scope,
    empty_since: Option<DateTime<Utc>>,
    last_stop: Option<DateTime<Utc>>,
}

async fn rows(db: &Database) -> Result<Vec<Row_>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT a.server_uuid, a.stop_when_empty_minutes, a.set_by, a.scope, a.empty_since, a.last_stop_at \
         FROM h0_automation a JOIN servers s ON s.uuid = a.server_uuid \
         WHERE a.stop_when_empty_minutes IS NOT NULL AND NOT s.suspended AND s.status IS NULL LIMIT 2000",
    )
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(Row_ {
                server: r.try_get("server_uuid")?,
                minutes: r.try_get::<i32, _>("stop_when_empty_minutes")? as i64,
                set_by: r.try_get("set_by")?,
                scope: serde_json::from_value(r.try_get("scope")?).unwrap_or_default(),
                empty_since: r.try_get("empty_since")?,
                last_stop: r.try_get("last_stop_at")?,
            })
        })
        .collect()
}

async fn set_timer(db: &Database, server: uuid::Uuid, since: Option<DateTime<Utc>>) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_automation SET empty_since = $2 WHERE server_uuid = $1").bind(server).bind(since).execute(db.write()).await?;
    Ok(())
}

async fn set_error(db: &Database, server: uuid::Uuid, error: Option<&str>) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_automation SET last_error = $2 WHERE server_uuid = $1").bind(server).bind(error).execute(db.write()).await?;
    Ok(())
}

/// Online players by the status cache (≤ 10 s old) or a fresh ping.
pub async fn look(state: &State, server: &shared::models::server::Server, client: &wings_api::client::WingsClient) -> anyhow::Result<Seen> {
    let s = client.get_servers_server(server.uuid).await?;
    if matches!(s.state, wings_api::ServerState::Offline | wings_api::ServerState::Stopping) {
        return Ok(Seen::Offline);
    }
    let cached: Option<mcstatus::StatusResponse> = state.cache.get(&mcstatus::cache_key(server.uuid)).await.ok().flatten();
    let status = match cached {
        Some(c) => c,
        None => {
            let Some(alloc) = server.allocation.as_ref() else { return Ok(Seen::NotAnswering) };
            let host = alloc.allocation.ip_alias.clone().map(|h| h.to_string()).unwrap_or_else(|| alloc.allocation.ip.ip().to_string());
            mcstatus::ping(client, server.uuid, &host, alloc.allocation.port as u16, PING_TIMEOUT).await
        }
    };
    Ok(match (status.reachable, status.players_online) {
        (true, Some(n)) => Seen::Players(n),
        _ => Seen::NotAnswering,
    })
}

async fn stop(state: &State, r: &Row_) -> anyhow::Result<()> {
    let Some((server, pm)) = wings::server_for_user(state, r.set_by, r.server, &r.scope).await? else {
        set_error(&state.database, r.server, Some("The person who switched this on no longer has access to the server.")).await?;
        return Ok(());
    };
    if pm.has_server_permission("control.stop").is_err() {
        set_error(&state.database, r.server, Some("The person who switched this on may no longer stop the server.")).await?;
        return Ok(());
    }
    if server.unavailable_reason().is_some() {
        return Ok(());
    }
    let client = wings::client_for(state, &server).await?;
    client
        .post_servers_server_power(
            server.uuid,
            &wings_api::servers_server_power::post::RequestBody { action: wings_api::ServerPowerAction::Stop, wait_seconds: None },
        )
        .await?;
    sqlx::query("UPDATE h0_automation SET empty_since = NULL, last_stop_at = now(), last_error = NULL WHERE server_uuid = $1")
        .bind(r.server)
        .execute(state.database.write())
        .await?;
    engine_store::activity(state, server.uuid, r.set_by, "server:power.action", json!({"action": "stop", "h0rizon": "stop-when-empty", "minutes": r.minutes})).await;
    let now = Utc::now();
    notify::to_server(
        &state.database,
        server.uuid,
        "control.start",
        New {
            server: Some(server.uuid),
            kind: "automation",
            title: format!("{} stopped: nobody played for {} minutes", server.name, r.minutes),
            body: "Stop when empty is on in Settings › Automation. Start it again any time.".into(),
            link: Some(notify::server_link(server.uuid, "")),
            dedupe: format!("automation:{}:{}", server.uuid, now.timestamp()),
        },
    )
    .await?;
    tracing::info!(server = %server.uuid, "h0rizon: stopped an empty server");
    Ok(())
}

/// One round over every server with the setting on.
pub async fn tick(state: &State) -> anyhow::Result<()> {
    let now = Utc::now();
    for r in rows(&state.database).await? {
        let Ok(Some(server)) = <shared::models::server::Server as shared::models::ByUuid>::by_uuid_optional(&state.database, r.server).await else { continue };
        let Ok(client) = wings::client_for(state, &server).await else { continue };
        let seen = match look(state, &server, &client).await {
            Ok(s) => s,
            Err(e) => {
                tracing::debug!(server = %r.server, "h0rizon: automation check failed: {e:#}");
                continue;
            }
        };
        let step = decide(seen, r.empty_since.map(|t| t.timestamp()), r.last_stop.map(|t| t.timestamp()), now.timestamp(), r.minutes);
        let res = match step {
            Step::Reset if r.empty_since.is_some() => set_timer(&state.database, r.server, None).await.map_err(anyhow::Error::from),
            Step::StartCounting => set_timer(&state.database, r.server, Some(now)).await.map_err(anyhow::Error::from),
            Step::Stop => stop(state, &r).await,
            _ => Ok(()),
        };
        if let Err(e) = res {
            tracing::warn!(server = %r.server, "h0rizon: stop when empty failed: {e:#}");
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_800_000_000;

    #[test]
    fn counts_empty_minutes_then_stops() {
        assert_eq!(decide(Seen::Players(0), None, None, NOW, 30), Step::StartCounting);
        assert_eq!(decide(Seen::Players(0), Some(NOW - 29 * 60), None, NOW, 30), Step::Hold);
        assert_eq!(decide(Seen::Players(0), Some(NOW - 30 * 60), None, NOW, 30), Step::Stop);
    }

    #[test]
    fn a_player_or_a_stop_resets_the_timer() {
        assert_eq!(decide(Seen::Players(1), Some(NOW - 3600), None, NOW, 30), Step::Reset);
        assert_eq!(decide(Seen::Offline, Some(NOW - 3600), None, NOW, 30), Step::Reset);
    }

    #[test]
    fn never_stops_on_unknown_or_right_after_a_stop() {
        assert_eq!(decide(Seen::NotAnswering, Some(NOW - 3600), None, NOW, 30), Step::Hold);
        assert_eq!(decide(Seen::Players(0), Some(NOW - 3600), Some(NOW - 60), NOW, 5), Step::Hold);
        assert_eq!(decide(Seen::Players(0), Some(NOW - 3600), Some(NOW - COOLDOWN_SECS), NOW, 5), Step::Stop);
    }

    #[test]
    fn minutes_range() {
        assert!(valid_minutes(4).is_err());
        assert_eq!(valid_minutes(5), Ok(5));
        assert_eq!(valid_minutes(1440), Ok(1440));
        assert!(valid_minutes(1441).is_err());
    }
}
