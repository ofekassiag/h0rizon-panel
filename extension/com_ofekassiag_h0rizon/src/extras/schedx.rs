//! Schedule extras (v1.2), all without changing core:
//! - **Repeats: Once** (`h0_schedule_once`): after the schedule's first recorded run (`schedruns::produce`) the
//!   extension deletes it the way core's client delete route does (`ServerSchedule::delete` then
//!   `Server::batch_sync`, logging `server:schedule.delete` [Verified: backend/src/routes/api/client/servers/
//!   _server_/schedules/_schedule_/mod.rs @ release-1.2.9]), **as the user who set it**: their access and
//!   `schedules.delete` are re-checked first (the same re-check stop-when-empty uses); a failed check is kept as
//!   `last_error` and the schedule stays.
//! - **Only if fewer than N players** (`h0_schedule_player_conditions`): Wings' schedule conditions have no player
//!   count, but they have `file_exists` [Verified: wings-api ScheduleCondition::FileExists]. Once a minute the
//!   extension keeps `.h0/players-below-<N>` present while fewer than N players are online (a stopped server has
//!   0) and removes it otherwise; the schedule's own condition (`{"type": "file_exists", "file":
//!   ".h0/players-below-<N>"}`, set by the SPA through core's schedule API) makes Wings skip the run. A server that
//!   is running but doesn't answer the ping leaves the marker as it was. The count is up to a minute old.

use serde_json::json;
use shared::{
    State,
    database::Database,
    models::{DeletableModel, server_schedule::ServerSchedule},
};
use sqlx::Row;
use std::io::Cursor;
use wings_api::client::{ApiHttpError, AsyncRequestReader};

use super::{
    automation::{self, Seen},
    schedruns::NewRun,
};
use crate::market::engine::{
    store as engine_store,
    wings::{self, Scope},
};

pub const MAX_PLAYERS: i64 = 1000;

/* ---------------- run once ---------------- */

pub async fn is_once(db: &Database, schedule: uuid::Uuid) -> Result<Option<Option<String>>, sqlx::Error> {
    let r = sqlx::query("SELECT last_error FROM h0_schedule_once WHERE schedule_uuid = $1").bind(schedule).fetch_optional(db.read()).await?;
    r.map(|r| r.try_get("last_error")).transpose()
}

pub async fn set_once(db: &Database, server: uuid::Uuid, schedule: uuid::Uuid, user: uuid::Uuid, scope: &Scope) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_schedule_once (schedule_uuid, server_uuid, set_by, scope) VALUES ($1, $2, $3, $4) \
         ON CONFLICT (schedule_uuid) DO UPDATE SET set_by = EXCLUDED.set_by, scope = EXCLUDED.scope, armed_at = now(), last_error = NULL",
    )
    .bind(schedule)
    .bind(server)
    .bind(user)
    .bind(serde_json::to_value(scope).unwrap_or_default())
    .execute(db.write())
    .await?;
    Ok(())
}

pub async fn clear_once(db: &Database, schedule: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_schedule_once WHERE schedule_uuid = $1").bind(schedule).execute(db.write()).await?;
    Ok(())
}

async fn once_error(db: &Database, schedule: uuid::Uuid, e: &str) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_schedule_once SET last_error = $2 WHERE schedule_uuid = $1").bind(schedule).bind(e).execute(db.write()).await?;
    Ok(())
}

/// Deletes a run-once schedule after a run recorded since it was armed.
pub async fn after_run(state: &State, run: &NewRun) -> anyhow::Result<()> {
    let db = &state.database;
    let Some(r) = sqlx::query("SELECT set_by, scope, armed_at FROM h0_schedule_once WHERE schedule_uuid = $1").bind(run.schedule).fetch_optional(db.read()).await? else {
        return Ok(());
    };
    let armed: chrono::DateTime<chrono::Utc> = r.try_get("armed_at")?;
    if run.at < armed - chrono::Duration::seconds(60) {
        return Ok(());
    }
    let user: uuid::Uuid = r.try_get("set_by")?;
    let scope: Scope = serde_json::from_value(r.try_get("scope")?).unwrap_or_default();
    let Some((server, pm)) = wings::server_for_user(state, user, run.server, &scope).await? else {
        once_error(db, run.schedule, "The person who set Repeats: Once no longer has access to the server.").await?;
        return Ok(());
    };
    if pm.has_server_permission("schedules.delete").is_err() {
        once_error(db, run.schedule, "The person who set Repeats: Once may no longer delete schedules.").await?;
        return Ok(());
    }
    let Some(schedule) = ServerSchedule::by_server_uuid_uuid(db, server.uuid, run.schedule).await? else {
        clear_once(db, run.schedule).await?;
        return Ok(());
    };
    let name = schedule.name.to_string();
    schedule.delete(state, ()).await?;
    clear_once(db, run.schedule).await?;
    let server_uuid = server.uuid;
    server.batch_sync(state).await;
    engine_store::activity(state, server_uuid, user, "server:schedule.delete", json!({"uuid": run.schedule, "name": name, "h0rizon": "run-once"})).await;
    Ok(())
}

/* ---------------- only if fewer than N players ---------------- */

pub fn marker(n: i64) -> String {
    format!(".h0/players-below-{n}")
}

/// Whether the marker for "fewer than `n`" should exist; None = unknown (leave it).
pub fn want_marker(seen: &Seen, n: i64) -> Option<bool> {
    match seen {
        Seen::Offline => Some(true),
        Seen::Players(p) => Some(*p < n),
        Seen::NotAnswering => None,
    }
}

pub fn valid_max(n: i64) -> Result<i64, String> {
    if (1..=MAX_PLAYERS).contains(&n) { Ok(n) } else { Err(format!("players must be 1 to {MAX_PLAYERS}")) }
}

pub async fn condition(db: &Database, schedule: uuid::Uuid) -> Result<Option<(i64, Option<bool>)>, sqlx::Error> {
    let r = sqlx::query("SELECT max_players, marker_present FROM h0_schedule_player_conditions WHERE schedule_uuid = $1").bind(schedule).fetch_optional(db.read()).await?;
    r.map(|r| Ok((r.try_get::<i32, _>("max_players")? as i64, r.try_get("marker_present")?))).transpose()
}

pub async fn set_condition(db: &Database, server: uuid::Uuid, schedule: uuid::Uuid, n: i64, user: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_schedule_player_conditions (schedule_uuid, server_uuid, max_players, set_by) VALUES ($1, $2, $3, $4) \
         ON CONFLICT (schedule_uuid) DO UPDATE SET max_players = EXCLUDED.max_players, set_by = EXCLUDED.set_by, marker_present = NULL",
    )
    .bind(schedule)
    .bind(server)
    .bind(n as i32)
    .bind(user)
    .execute(db.write())
    .await?;
    Ok(())
}

/// Removes the condition; returns the N whose marker no other schedule of the server still uses.
pub async fn clear_condition(db: &Database, schedule: uuid::Uuid) -> Result<Option<(uuid::Uuid, i64)>, sqlx::Error> {
    let r = sqlx::query("DELETE FROM h0_schedule_player_conditions WHERE schedule_uuid = $1 RETURNING server_uuid, max_players")
        .bind(schedule)
        .fetch_optional(db.write())
        .await?;
    let Some(r) = r else { return Ok(None) };
    let (server, n): (uuid::Uuid, i32) = (r.try_get("server_uuid")?, r.try_get("max_players")?);
    let still = sqlx::query("SELECT 1 FROM h0_schedule_player_conditions WHERE server_uuid = $1 AND max_players = $2").bind(server).bind(n).fetch_optional(db.read()).await?;
    Ok(still.is_none().then_some((server, n as i64)))
}

pub async fn write_marker(client: &wings_api::client::WingsClient, server: uuid::Uuid, n: i64, present: bool) -> anyhow::Result<()> {
    let path = marker(n);
    if present {
        let q = wings_api::servers_server_files_write::post::Query { file: Some(format!("/{path}").into()), ..Default::default() };
        let body = AsyncRequestReader::new(Cursor::new(format!("Kept by H0rizon: fewer than {n} players are online.\n").into_bytes()));
        client.post_servers_server_files_write(server, body, &q).await?;
    } else {
        let name = path.trim_start_matches(".h0/").to_string();
        let body = wings_api::servers_server_files_delete::post::RequestBody { root: "/.h0".into(), files: vec![name.into()] };
        match client.post_servers_server_files_delete(server, &body).await {
            Ok(_) => {}
            Err(ApiHttpError::Http(s, _)) if s == reqwest::StatusCode::NOT_FOUND => {}
            Err(e) => return Err(e.into()),
        }
    }
    Ok(())
}

/// One round over every server with a player condition.
pub async fn tick(state: &State) -> anyhow::Result<()> {
    let db = &state.database;
    // per (server, N): the marker state every schedule agrees on, or NULL when one is unknown or they differ
    let rows = sqlx::query(
        "SELECT server_uuid, max_players, CASE WHEN count(*) FILTER (WHERE marker_present IS NULL) > 0 THEN NULL \
         WHEN bool_and(marker_present) = bool_or(marker_present) THEN bool_and(marker_present) END AS known \
         FROM h0_schedule_player_conditions GROUP BY server_uuid, max_players ORDER BY server_uuid LIMIT 2000",
    )
    .fetch_all(db.read())
    .await?;
    let mut by_server: std::collections::BTreeMap<uuid::Uuid, Vec<(i64, Option<bool>)>> = Default::default();
    for r in &rows {
        let known: Option<bool> = r.try_get("known")?;
        by_server.entry(r.try_get("server_uuid")?).or_default().push((r.try_get::<i32, _>("max_players")? as i64, known));
    }
    for (id, ns) in by_server {
        let Ok(Some(server)) = <shared::models::server::Server as shared::models::ByUuid>::by_uuid_optional(db, id).await else { continue };
        if server.unavailable_reason().is_some() {
            continue;
        }
        let Ok(client) = wings::client_for(state, &server).await else { continue };
        let seen = match automation::look(state, &server, &client).await {
            Ok(s) => s,
            Err(e) => {
                tracing::debug!(server = %id, "h0rizon: player condition check failed: {e:#}");
                continue;
            }
        };
        for (n, known) in ns {
            let Some(want) = want_marker(&seen, n) else { continue };
            if known == Some(want) {
                continue;
            }
            match write_marker(&client, id, n, want).await {
                Ok(()) => {
                    sqlx::query("UPDATE h0_schedule_player_conditions SET marker_present = $3 WHERE server_uuid = $1 AND max_players = $2")
                        .bind(id)
                        .bind(n as i32)
                        .bind(want)
                        .execute(db.write())
                        .await?;
                }
                Err(e) => tracing::debug!(server = %id, "h0rizon: player marker failed: {e:#}"),
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn markers_follow_the_player_count() {
        assert_eq!(marker(5), ".h0/players-below-5");
        assert_eq!(want_marker(&Seen::Players(2), 5), Some(true));
        assert_eq!(want_marker(&Seen::Players(5), 5), Some(false));
        assert_eq!(want_marker(&Seen::Offline, 1), Some(true));
        assert_eq!(want_marker(&Seen::NotAnswering, 5), None);
        assert!(valid_max(0).is_err());
        assert_eq!(valid_max(20), Ok(20));
        assert!(valid_max(1001).is_err());
    }
}
