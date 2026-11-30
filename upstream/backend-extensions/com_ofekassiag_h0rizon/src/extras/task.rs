//! Background task `h0_extras`: once a minute it runs stop-when-empty, the notification producers and the schedule
//! run recorder; every 5 minutes it refreshes health scores; every 6 hours it checks builds; every 30 minutes it
//! spawns a round of watched add-on checks (`market::social`, never two at once); hourly it prunes.
//! Like `h0_player_history` it never panics (a panic would end the task until the panel restarts) and every
//! failure is logged and retried on the next round.

use chrono::Utc;
use shared::State;
use sqlx::Row;
use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicI64, Ordering},
    },
    time::{Duration, Instant},
};
use tokio::{sync::Semaphore, task::JoinSet};

use super::{automation, bans, builds, filechanges, follow, health, notify, schedruns, schedx, setupwatch};

const INTERVAL: Duration = Duration::from_secs(60);
const HEALTH_EVERY_SECS: i64 = 300;
const UPDATES_EVERY_SECS: i64 = 600;
const BUILDS_EVERY_SECS: i64 = builds::REFRESH_SECS;
const PRUNE_EVERY_SECS: i64 = 3600;
const WATCHES_EVERY_SECS: i64 = crate::market::social::WATCH_ROUND_SECS;
const HEALTH_CONCURRENCY: usize = 4;
const HEALTH_MAX_SERVERS: i64 = 1000;

static LAST_HEALTH: AtomicI64 = AtomicI64::new(0);
static LAST_UPDATES: AtomicI64 = AtomicI64::new(0);
static LAST_BUILDS: AtomicI64 = AtomicI64::new(0);
static LAST_PRUNE: AtomicI64 = AtomicI64::new(0);
static LAST_WATCHES: AtomicI64 = AtomicI64::new(0);
static WATCHES_RUNNING: AtomicBool = AtomicBool::new(false);

/// True (and the clock moves on) when `every` seconds passed since the last time.
fn due(last: &AtomicI64, every: i64, now: i64) -> bool {
    let prev = last.load(Ordering::Relaxed);
    if now - prev >= every {
        last.store(now, Ordering::Relaxed);
        true
    } else {
        false
    }
}

fn log(what: &str, r: anyhow::Result<()>) {
    if let Err(e) = r {
        tracing::warn!("h0rizon: {what} failed: {e:#}");
    }
}

async fn refresh_health(state: &State) -> anyhow::Result<()> {
    let ids: Vec<uuid::Uuid> = sqlx::query("SELECT uuid FROM servers WHERE NOT suspended AND status IS NULL AND destination_node_uuid IS NULL LIMIT $1")
        .bind(HEALTH_MAX_SERVERS)
        .fetch_all(state.database.read())
        .await?
        .iter()
        .map(|r| r.try_get("uuid"))
        .collect::<Result<_, _>>()?;
    let permits = Arc::new(Semaphore::new(HEALTH_CONCURRENCY));
    let mut set = JoinSet::new();
    for id in ids {
        let state = state.clone();
        let permits = permits.clone();
        set.spawn(async move {
            let Ok(_p) = permits.acquire_owned().await else { return };
            let Ok(Some(server)) = <shared::models::server::Server as shared::models::ByUuid>::by_uuid_optional(&state.database, id).await else { return };
            match health::current(&state, &server).await {
                Err(e) => tracing::debug!(server = %id, "h0rizon: health failed: {e:#}"),
                Ok(h) => {
                    let day = chrono::Utc::now().format("%Y-%m-%d").to_string();
                    let top = h.factors.first().map(|f| f.title.as_str());
                    if let Some(n) = notify::health_poor_message(id, &server.name, h.score, top, &day) {
                        if let Err(e) = notify::to_server(&state.database, id, "control.read-console", n).await {
                            tracing::debug!(server = %id, "h0rizon: health notification failed: {e:#}");
                        }
                    }
                }
            }
        });
    }
    while set.join_next().await.is_some() {}
    Ok(())
}

async fn tick(state: &State) {
    let now = Utc::now().timestamp();
    let db = &state.database;
    log("stop when empty", automation::tick(state).await);
    log("crash notifications", notify::produce_crashes(db).await);
    log("memory watches", crate::watches::produce_memory(state).await);
    log("backup notifications", notify::produce_backups(db).await);
    log("schedule runs", schedruns::produce(state).await);
    log("follow notifications", follow::produce(db).await);
    log("setup notifications", setupwatch::produce(db).await);
    log("schedule player conditions", schedx::tick(state).await);
    log("timed bans", bans::tick(state).await);
    log("file change counts", filechanges::produce(state).await);
    if due(&LAST_UPDATES, UPDATES_EVERY_SECS, now) {
        log("update notifications", notify::produce_updates(db).await);
    }
    if due(&LAST_HEALTH, HEALTH_EVERY_SECS, now) {
        log("health scores", refresh_health(state).await);
    }
    // off the tick: a round makes provider calls, so it runs on its own task, one round at a time
    if due(&LAST_WATCHES, WATCHES_EVERY_SECS, now) && !WATCHES_RUNNING.swap(true, Ordering::AcqRel) {
        let state = state.clone();
        tokio::spawn(async move {
            // cleared on drop, so even a panicking round frees the next one
            struct Running;
            impl Drop for Running {
                fn drop(&mut self) {
                    WATCHES_RUNNING.store(false, Ordering::Release);
                }
            }
            let _running = Running;
            log("watched add-on versions", crate::market::social::produce_watches(&state).await);
        });
    }
    if due(&LAST_BUILDS, BUILDS_EVERY_SECS, now) {
        log("build checks", builds::produce(state).await);
    }
    if due(&LAST_PRUNE, PRUNE_EVERY_SECS, now) {
        log("pruning notifications", notify::prune(db).await.map_err(Into::into));
        log("pruning schedule runs", schedruns::prune(db).await.map_err(Into::into));
        log("pruning health samples", health::prune(db).await.map(|_| ()).map_err(Into::into));
        log("pruning timed bans", bans::prune(db).await.map_err(Into::into));
        log("pruning file changes", filechanges::prune(db).await.map_err(Into::into));
    }
}

/// Loop body for `BackgroundTaskBuilder::add_task` (core calls it again after every return).
pub async fn run(state: State) -> Result<(), anyhow::Error> {
    let started = Instant::now();
    tick(&state).await;
    tokio::time::sleep(INTERVAL.saturating_sub(started.elapsed()).max(Duration::from_secs(5))).await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn due_fires_once_per_period() {
        let a = AtomicI64::new(0);
        assert!(due(&a, 300, 1000));
        assert!(!due(&a, 300, 1299));
        assert!(due(&a, 300, 1300));
    }
}
