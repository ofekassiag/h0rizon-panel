//! Schedule run history (design system Schedules: last 5 runs, "Ran 24 times"). Core keeps only `last_run` and
//! `last_failure` per schedule; Wings reports each run and core sets `last_run` (and `last_failure` to the same time
//! when it failed) [Verified: backend/src/routes/api/remote/schedule.rs @ release-1.2.9]. Once a minute the extras
//! task copies every new `last_run` into `h0_schedule_runs`, so runs closer together than a minute are missed (said
//! in the response as `resolution_secs`). 90 days, at most 100 runs per schedule.
//!
//! v1.2: each run also keeps the players online then (the nearest `h0_player_samples` bucket within 10 minutes;
//! null when player history is off) and, for a failed run, the step errors Wings reports for the schedule's latest
//! run ("View log"). Who hears about a run follows each user's "Tell me" mode (`h0_schedule_notify`: `failure`
//! (default), `always`, `never`), and run-once schedules are deleted after their first run (`extras::schedx`).

use chrono::{DateTime, Utc};
use serde::Serialize;
use shared::database::Database;
use sqlx::Row;
use std::collections::{BTreeMap, HashMap};

use super::notify::{self, New};

pub const KEEP_DAYS: i32 = 90;
pub const KEEP_PER_SCHEDULE: i64 = 100;
pub const SHOW: usize = 10;
pub const MODES: &[&str] = &["failure", "always", "never"];

/// Whether a `last_run` was a failure: core writes the same time into both columns on a failed run.
pub fn failed(last_run: DateTime<Utc>, last_failure: Option<DateTime<Utc>>) -> bool {
    last_failure.is_some_and(|f| (f - last_run).num_milliseconds().abs() < 1000)
}

/// One newly recorded run.
#[derive(Clone, Debug)]
pub struct NewRun {
    pub server: uuid::Uuid,
    pub schedule: uuid::Uuid,
    pub name: String,
    pub at: DateTime<Utc>,
    pub failed: bool,
    pub players: Option<i32>,
}

/// Copies new runs in (with the players online then); returns every new run.
pub async fn record(db: &Database) -> anyhow::Result<Vec<NewRun>> {
    let rows = sqlx::query(
        "INSERT INTO h0_schedule_runs (schedule_uuid, server_uuid, ran_at, failed, players) \
         SELECT s.uuid, s.server_uuid, s.last_run AT TIME ZONE 'UTC', \
         coalesce(abs(extract(epoch FROM (s.last_failure - s.last_run))) < 1, false), \
         (SELECT p.players FROM h0_player_samples p WHERE p.server_uuid = s.server_uuid \
            AND p.bucket BETWEEN s.last_run - interval '10 minutes' AND s.last_run + interval '5 minutes' \
            ORDER BY abs(extract(epoch FROM (p.bucket - s.last_run))) LIMIT 1) \
         FROM server_schedules s WHERE s.last_run IS NOT NULL AND s.last_run > now() AT TIME ZONE 'UTC' - interval '1 day' \
         ON CONFLICT DO NOTHING RETURNING schedule_uuid, server_uuid, ran_at, failed, players",
    )
    .fetch_all(db.write())
    .await?;
    let mut out = Vec::new();
    for r in &rows {
        let schedule: uuid::Uuid = r.try_get("schedule_uuid")?;
        let name: Option<String> = sqlx::query("SELECT name FROM server_schedules WHERE uuid = $1")
            .bind(schedule)
            .fetch_optional(db.read())
            .await?
            .map(|x| x.try_get("name"))
            .transpose()?;
        out.push(NewRun {
            server: r.try_get("server_uuid")?,
            schedule,
            name: name.unwrap_or_default(),
            at: r.try_get("ran_at")?,
            failed: r.try_get("failed")?,
            players: r.try_get("players")?,
        });
    }
    Ok(out)
}

/// `[{step, message}]`, at most 20 steps, messages clipped to 500 characters.
pub fn errors_json(errors: impl Iterator<Item = (String, String)>) -> serde_json::Value {
    serde_json::Value::Array(errors.take(20).map(|(step, m)| serde_json::json!({"step": step, "message": m.chars().take(500).collect::<String>()})).collect())
}

/// Stores the step errors Wings holds for the schedule's latest run on the run (`GET /api/servers/{server}/
/// schedules/{schedule}` returns `status.errors`, step uuid → message [Verified: wings-api ScheduleStatus]).
pub async fn store_errors(state: &shared::State, run: &NewRun) -> anyhow::Result<()> {
    let Some(server) = <shared::models::server::Server as shared::models::ByUuid>::by_uuid_optional(&state.database, run.server).await? else { return Ok(()) };
    let client = crate::market::engine::wings::client_for(state, &server).await?;
    let status = client.get_servers_server_schedules_schedule(run.server, run.schedule).await?;
    let errors = errors_json(status.status.errors.iter().map(|(k, v)| (k.to_string(), v.to_string())));
    sqlx::query("UPDATE h0_schedule_runs SET errors = $3 WHERE schedule_uuid = $1 AND ran_at = $2")
        .bind(run.schedule)
        .bind(run.at)
        .bind(errors)
        .execute(state.database.write())
        .await?;
    Ok(())
}

pub fn failure_message(server: uuid::Uuid, schedule: uuid::Uuid, name: &str, at: DateTime<Utc>) -> New {
    New {
        server: Some(server),
        kind: "schedule_failed",
        title: format!("Schedule “{name}” failed"),
        body: "One of its steps didn't finish. Open Schedules to see which.".into(),
        link: Some(notify::server_link(server, "schedules")),
        dedupe: format!("schedule:{schedule}:{}", at.timestamp()),
    }
}

pub fn ran_message(server: uuid::Uuid, schedule: uuid::Uuid, name: &str, at: DateTime<Utc>, players: Option<i32>) -> New {
    New {
        server: Some(server),
        kind: "schedule_ran",
        title: format!("Schedule “{name}” ran"),
        body: match players {
            Some(1) => "Every step finished. 1 player was online.".into(),
            Some(n) => format!("Every step finished. {n} players were online."),
            None => "Every step finished.".into(),
        },
        link: Some(notify::server_link(server, "schedules")),
        dedupe: format!("schedule:{schedule}:{}", at.timestamp()),
    }
}

/// Whether a user with this "Tell me" mode hears about the run (no row = `failure`).
pub fn tell(mode: Option<&str>, failed: bool) -> bool {
    match mode.unwrap_or("failure") {
        "always" => true,
        "never" => false,
        _ => failed,
    }
}

pub async fn modes(db: &Database, schedule: uuid::Uuid) -> Result<HashMap<uuid::Uuid, String>, sqlx::Error> {
    let rows = sqlx::query("SELECT user_uuid, mode FROM h0_schedule_notify WHERE schedule_uuid = $1").bind(schedule).fetch_all(db.read()).await?;
    rows.iter().map(|r| Ok((r.try_get("user_uuid")?, r.try_get("mode")?))).collect()
}

pub async fn set_mode(db: &Database, server: uuid::Uuid, schedule: uuid::Uuid, user: uuid::Uuid, mode: &str) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_schedule_notify (schedule_uuid, user_uuid, server_uuid, mode) VALUES ($1, $2, $3, $4) \
         ON CONFLICT (schedule_uuid, user_uuid) DO UPDATE SET mode = EXCLUDED.mode, updated_at = now()",
    )
    .bind(schedule)
    .bind(user)
    .bind(server)
    .bind(mode)
    .execute(db.write())
    .await?;
    Ok(())
}

/// The caller's "Tell me" mode per schedule of the server (schedules without a row are `failure`).
pub async fn my_modes(db: &Database, server: uuid::Uuid, user: uuid::Uuid) -> Result<BTreeMap<uuid::Uuid, String>, sqlx::Error> {
    let rows = sqlx::query("SELECT schedule_uuid, mode FROM h0_schedule_notify WHERE server_uuid = $1 AND user_uuid = $2").bind(server).bind(user).fetch_all(db.read()).await?;
    rows.iter().map(|r| Ok((r.try_get("schedule_uuid")?, r.try_get("mode")?))).collect()
}

pub async fn produce(state: &shared::State) -> anyhow::Result<()> {
    let db = &state.database;
    for run in record(db).await? {
        if run.failed
            && let Err(e) = store_errors(state, &run).await
        {
            tracing::debug!(schedule = %run.schedule, "h0rizon: reading the schedule's step errors failed: {e:#}");
        }
        if let Err(e) = tell_run(db, &run).await {
            tracing::warn!(schedule = %run.schedule, "h0rizon: schedule run notification failed: {e:#}");
        }
        if let Err(e) = super::schedx::after_run(state, &run).await {
            tracing::warn!(schedule = %run.schedule, "h0rizon: run-once cleanup failed: {e:#}");
        }
    }
    Ok(())
}

async fn tell_run(db: &Database, run: &NewRun) -> anyhow::Result<()> {
    let modes = modes(db, run.schedule).await?;
    let users: Vec<uuid::Uuid> = notify::recipients(db, run.server, "schedules.read")
        .await?
        .into_iter()
        .filter(|u| tell(modes.get(u).map(String::as_str), run.failed))
        .collect();
    let n = if run.failed { failure_message(run.server, run.schedule, &run.name, run.at) } else { ran_message(run.server, run.schedule, &run.name, run.at, run.players) };
    notify::push(db, &users, n).await?;
    Ok(())
}

pub async fn prune(db: &Database) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_schedule_runs WHERE ran_at < now() - make_interval(days => $1)").bind(KEEP_DAYS).execute(db.write()).await?;
    sqlx::query(
        "DELETE FROM h0_schedule_runs r USING (SELECT schedule_uuid, ran_at, row_number() OVER (PARTITION BY schedule_uuid ORDER BY ran_at DESC) AS rn \
         FROM h0_schedule_runs) x WHERE r.schedule_uuid = x.schedule_uuid AND r.ran_at = x.ran_at AND x.rn > $1",
    )
    .bind(KEEP_PER_SCHEDULE)
    .execute(db.write())
    .await?;
    // schedules deleted in core (no foreign key to server_schedules)
    for sql in [
        "DELETE FROM h0_schedule_notify n WHERE NOT EXISTS (SELECT 1 FROM server_schedules s WHERE s.uuid = n.schedule_uuid)",
        "DELETE FROM h0_schedule_once n WHERE NOT EXISTS (SELECT 1 FROM server_schedules s WHERE s.uuid = n.schedule_uuid)",
        "DELETE FROM h0_schedule_player_conditions n WHERE NOT EXISTS (SELECT 1 FROM server_schedules s WHERE s.uuid = n.schedule_uuid)",
    ] {
        sqlx::query(sql).execute(db.write()).await?;
    }
    Ok(())
}

#[derive(Serialize)]
pub struct Run {
    pub at: String,
    pub ok: bool,
    /// Players online at the run (player history), when known.
    pub players: Option<i32>,
    /// Failed runs: `[{step, message}]` from Wings ("View log"); null when none were read.
    pub errors: Option<serde_json::Value>,
}

#[derive(Serialize)]
pub struct Summary {
    /// Newest first, at most 10.
    pub runs: Vec<Run>,
    /// Runs recorded in the last 90 days.
    pub total: i64,
    pub failed: i64,
}

/// Per schedule of the server: its latest runs and counts.
pub async fn for_server(db: &Database, server: uuid::Uuid) -> Result<BTreeMap<uuid::Uuid, Summary>, sqlx::Error> {
    let rows = sqlx::query("SELECT schedule_uuid, ran_at, failed, players, errors FROM h0_schedule_runs WHERE server_uuid = $1 ORDER BY ran_at DESC LIMIT 5000")
        .bind(server)
        .fetch_all(db.read())
        .await?;
    let mut out: BTreeMap<uuid::Uuid, Summary> = BTreeMap::new();
    for r in &rows {
        let id: uuid::Uuid = r.try_get("schedule_uuid")?;
        let at: DateTime<Utc> = r.try_get("ran_at")?;
        let bad: bool = r.try_get("failed")?;
        let s = out.entry(id).or_insert(Summary { runs: Vec::new(), total: 0, failed: 0 });
        s.total += 1;
        if bad {
            s.failed += 1;
        }
        if s.runs.len() < SHOW {
            s.runs.push(Run { at: at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true), ok: !bad, players: r.try_get("players")?, errors: r.try_get("errors")? });
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_run_failed_when_core_wrote_the_same_time_twice() {
        let t = DateTime::<Utc>::from_timestamp(1_800_000_000, 0).unwrap();
        assert!(failed(t, Some(t)));
        assert!(!failed(t, None));
        assert!(!failed(t, Some(t - chrono::Duration::hours(2))));
    }

    #[test]
    fn failure_text() {
        let t = DateTime::<Utc>::from_timestamp(1_800_000_000, 0).unwrap();
        let n = failure_message(uuid::Uuid::nil(), uuid::Uuid::nil(), "Nightly restart", t);
        assert_eq!(n.title, "Schedule “Nightly restart” failed");
        assert!(n.link.unwrap().ends_with("/schedules"));
    }

    #[test]
    fn tell_me_modes() {
        assert!(tell(None, true));
        assert!(!tell(None, false));
        assert!(tell(Some("always"), false));
        assert!(!tell(Some("never"), true));
        assert!(tell(Some("failure"), true));
    }

    #[test]
    fn ran_text_and_errors() {
        let t = DateTime::<Utc>::from_timestamp(1_800_000_000, 0).unwrap();
        let n = ran_message(uuid::Uuid::nil(), uuid::Uuid::nil(), "Backup", t, Some(3));
        assert_eq!(n.kind, "schedule_ran");
        assert!(n.body.contains("3 players"));
        assert!(ran_message(uuid::Uuid::nil(), uuid::Uuid::nil(), "B", t, Some(1)).body.contains("1 player was"));
        let e = errors_json(vec![("a".to_string(), "x".repeat(900))].into_iter());
        assert_eq!(e[0]["message"].as_str().unwrap().len(), 500);
    }
}
