//! Schedule run history (design system Schedules: last 5 runs, "Ran 24 times"). Core keeps only `last_run` and
//! `last_failure` per schedule; Wings reports each run and core sets `last_run` (and `last_failure` to the same time
//! when it failed) [Verified: backend/src/routes/api/remote/schedule.rs @ release-1.2.9]. Once a minute the extras
//! task copies every new `last_run` into `h0_schedule_runs`, so runs closer together than a minute are missed (said
//! in the response as `resolution_secs`). 90 days, at most 100 runs per schedule.

use chrono::{DateTime, Utc};
use serde::Serialize;
use shared::database::Database;
use sqlx::Row;
use std::collections::BTreeMap;

use super::notify::{self, New};

pub const KEEP_DAYS: i32 = 90;
pub const KEEP_PER_SCHEDULE: i64 = 100;
pub const SHOW: usize = 10;

/// Whether a `last_run` was a failure: core writes the same time into both columns on a failed run.
pub fn failed(last_run: DateTime<Utc>, last_failure: Option<DateTime<Utc>>) -> bool {
    last_failure.is_some_and(|f| (f - last_run).num_milliseconds().abs() < 1000)
}

/// Copies new runs in; returns the failed ones `(server, schedule, name, at)` so the caller can notify.
pub async fn record(db: &Database) -> anyhow::Result<Vec<(uuid::Uuid, uuid::Uuid, String, DateTime<Utc>)>> {
    let rows = sqlx::query(
        "INSERT INTO h0_schedule_runs (schedule_uuid, server_uuid, ran_at, failed) \
         SELECT s.uuid, s.server_uuid, s.last_run AT TIME ZONE 'UTC', \
         coalesce(abs(extract(epoch FROM (s.last_failure - s.last_run))) < 1, false) \
         FROM server_schedules s WHERE s.last_run IS NOT NULL AND s.last_run > now() AT TIME ZONE 'UTC' - interval '1 day' \
         ON CONFLICT DO NOTHING RETURNING schedule_uuid, server_uuid, ran_at, failed",
    )
    .fetch_all(db.write())
    .await?;
    let mut out = Vec::new();
    for r in &rows {
        if r.try_get::<bool, _>("failed")? {
            let schedule: uuid::Uuid = r.try_get("schedule_uuid")?;
            let name: Option<String> = sqlx::query("SELECT name FROM server_schedules WHERE uuid = $1")
                .bind(schedule)
                .fetch_optional(db.read())
                .await?
                .map(|x| x.try_get("name"))
                .transpose()?;
            out.push((r.try_get("server_uuid")?, schedule, name.unwrap_or_default(), r.try_get("ran_at")?));
        }
    }
    Ok(out)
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

pub async fn produce(db: &Database) -> anyhow::Result<()> {
    for (server, schedule, name, at) in record(db).await? {
        notify::to_server(db, server, "schedules.read", failure_message(server, schedule, &name, at)).await?;
    }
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
    Ok(())
}

#[derive(Serialize)]
pub struct Run {
    pub at: String,
    pub ok: bool,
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
    let rows = sqlx::query("SELECT schedule_uuid, ran_at, failed FROM h0_schedule_runs WHERE server_uuid = $1 ORDER BY ran_at DESC LIMIT 5000")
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
            s.runs.push(Run { at: at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true), ok: !bad });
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
}
