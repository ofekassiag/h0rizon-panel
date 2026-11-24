//! Player history (ADR 0008, migration `20261113000000_h0_playerhistory`): a background task pings every running
//! server once a minute and stores the peak player count per 5-minute bucket in `h0_player_samples`
//! (counts only, no names). `routes::server` serves it back. Gaps mean offline or unknown.
//!
//! The task never panics: a panic would end it until the next panel restart (Calagopus 1.2.9
//! `background_tasks.rs`). Every failure becomes an `Err` (logged by core) and the loop simply runs again.

use chrono::{DateTime, NaiveDateTime, Utc};
use shared::{
    State,
    models::{ByUuid, node::Node},
};
use sqlx::Row;
use std::{
    collections::HashMap,
    sync::{
        Arc,
        atomic::{AtomicI64, Ordering},
    },
    time::{Duration, Instant},
};
use tokio::{sync::Semaphore, task::JoinSet};

use crate::mcstatus::{self, StatusResponse};

pub const BUCKET_SECS: i64 = 300;
pub const RETENTION_DAYS: i64 = 30;
pub const MAX_RANGE_SECS: i64 = 7 * 24 * 3600;
pub const MAX_POINTS: i64 = 200;
const INTERVAL: Duration = Duration::from_secs(60);
const PING_TIMEOUT: Duration = Duration::from_secs(3);
const CONCURRENCY: usize = 8;
const MAX_TARGETS: i64 = 5000;
const PRUNE_EVERY_SECS: i64 = 3600;
/// The console status route's cache TTL; the task refreshes the same key.
const STATUS_CACHE_TTL_SECS: u64 = 10;

static LAST_PRUNE: AtomicI64 = AtomicI64::new(0);

/// Start (unix seconds) of the 5-minute bucket containing `ts`.
pub fn bucket_start(ts: i64) -> i64 {
    ts.div_euclid(BUCKET_SECS) * BUCKET_SECS
}

pub fn naive(ts: i64) -> Option<NaiveDateTime> {
    DateTime::<Utc>::from_timestamp(ts, 0).map(|d| d.naive_utc())
}

/// What to record from a ping: `(players, max_players)`. A stopped, slow or odd server records nothing.
pub fn sample_from(r: &StatusResponse) -> Option<(i32, i32)> {
    if !r.reachable {
        return None;
    }
    let online = r.players_online?.clamp(0, 1_000_000) as i32;
    let max = r.players_max.unwrap_or(0).clamp(0, 1_000_000) as i32;
    Some((online, max.max(online)))
}

/// Oldest bucket start (unix seconds) to keep.
pub fn retention_cutoff(now: i64) -> i64 {
    now - RETENTION_DAYS * 24 * 3600
}

/// Width in seconds of one output point: a multiple of the bucket size wide enough for `points` points.
pub fn point_width(range_secs: i64, points: i64) -> i64 {
    let points = points.clamp(1, MAX_POINTS);
    let raw = (range_secs + points - 1) / points;
    ((raw + BUCKET_SECS - 1) / BUCKET_SECS).max(1) * BUCKET_SECS
}

/// Merge `(bucket start, players, max)` rows (ascending) into `width`-second points, keeping the peak.
pub fn downsample(rows: &[(i64, i32, i32)], width: i64) -> Vec<(i64, i32, i32)> {
    let mut out: Vec<(i64, i32, i32)> = Vec::new();
    for &(ts, players, max) in rows {
        let start = ts.div_euclid(width) * width;
        match out.last_mut() {
            Some(last) if last.0 == start => {
                last.1 = last.1.max(players);
                last.2 = last.2.max(max);
            }
            _ => out.push((start, players, max)),
        }
    }
    out
}

pub async fn enabled(db: &shared::database::Database) -> Result<bool, sqlx::Error> {
    let row = sqlx::query("SELECT player_history_enabled FROM h0_settings WHERE id").fetch_one(db.read()).await?;
    row.try_get("player_history_enabled")
}

pub async fn set_enabled(db: &shared::database::Database, value: bool) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_settings SET player_history_enabled = $1, updated = now() WHERE id")
        .bind(value)
        .execute(db.write())
        .await?;
    Ok(())
}

/// Stored buckets in `[start, end)` as `(bucket start unix secs, players, max_players)`, ascending.
pub async fn load(
    db: &shared::database::Database,
    server: uuid::Uuid,
    start: i64,
    end: i64,
) -> Result<Vec<(i64, i32, i32)>, sqlx::Error> {
    let (Some(start), Some(end)) = (naive(start), naive(end)) else {
        return Ok(Vec::new());
    };
    let rows = sqlx::query(
        "SELECT extract(epoch FROM bucket)::bigint AS ts, players, max_players FROM h0_player_samples \
         WHERE server_uuid = $1 AND bucket >= $2 AND bucket < $3 ORDER BY bucket",
    )
    .bind(server)
    .bind(start)
    .bind(end)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| Ok((r.try_get("ts")?, r.try_get("players")?, r.try_get("max_players")?)))
        .collect()
}

pub async fn record(
    db: &shared::database::Database,
    server: uuid::Uuid,
    bucket: i64,
    players: i32,
    max_players: i32,
) -> Result<(), anyhow::Error> {
    let bucket = naive(bucket).ok_or_else(|| anyhow::anyhow!("bucket out of range"))?;
    sqlx::query(
        "INSERT INTO h0_player_samples (server_uuid, bucket, players, max_players) VALUES ($1, $2, $3, $4) \
         ON CONFLICT (server_uuid, bucket) DO UPDATE SET \
         players = GREATEST(h0_player_samples.players, EXCLUDED.players), max_players = EXCLUDED.max_players",
    )
    .bind(server)
    .bind(bucket)
    .bind(players)
    .bind(max_players)
    .execute(db.write())
    .await?;
    Ok(())
}

pub async fn prune(db: &shared::database::Database, now: i64) -> Result<u64, anyhow::Error> {
    let cutoff = naive(retention_cutoff(now)).ok_or_else(|| anyhow::anyhow!("cutoff out of range"))?;
    Ok(sqlx::query("DELETE FROM h0_player_samples WHERE bucket < $1").bind(cutoff).execute(db.write()).await?.rows_affected())
}

pub(crate) struct Target {
    pub(crate) server: uuid::Uuid,
    pub(crate) node: uuid::Uuid,
    pub(crate) host: String,
    pub(crate) port: u16,
}

/// Servers that can answer a ping: not suspended, not installing/restoring, not moving, with a primary allocation.
pub(crate) async fn targets(db: &shared::database::Database) -> Result<Vec<Target>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT s.uuid, s.node_uuid, COALESCE(na.ip_alias, host(na.ip)) AS host, na.port \
         FROM servers s \
         JOIN server_allocations sa ON sa.uuid = s.allocation_uuid \
         JOIN node_allocations na ON na.uuid = sa.allocation_uuid \
         WHERE NOT s.suspended AND s.status IS NULL AND s.destination_node_uuid IS NULL \
         LIMIT $1",
    )
    .bind(MAX_TARGETS)
    .fetch_all(db.read())
    .await?;
    let mut out = Vec::with_capacity(rows.len());
    for r in &rows {
        let port: i32 = r.try_get("port")?;
        let Ok(port) = u16::try_from(port) else { continue };
        out.push(Target { server: r.try_get("uuid")?, node: r.try_get("node_uuid")?, host: r.try_get("host")?, port });
    }
    Ok(out)
}

fn now_secs() -> i64 {
    Utc::now().timestamp()
}

/// One round: ping every target (at most `CONCURRENCY` at a time), record counts, refresh the status cache.
async fn tick(state: &State) -> Result<(), anyhow::Error> {
    let now = now_secs();
    if now - LAST_PRUNE.load(Ordering::Relaxed) >= PRUNE_EVERY_SECS {
        LAST_PRUNE.store(now, Ordering::Relaxed);
        match prune(&state.database, now).await {
            Ok(n) if n > 0 => tracing::info!(rows = n, "h0rizon: pruned old player samples"),
            Ok(_) => {}
            Err(err) => tracing::warn!("h0rizon: pruning player samples failed: {err:#}"),
        }
    }
    if !enabled(&state.database).await? {
        return Ok(());
    }

    let mut clients: HashMap<uuid::Uuid, Option<Arc<wings_api::client::WingsClient>>> = HashMap::new();
    let permits = Arc::new(Semaphore::new(CONCURRENCY));
    let mut set = JoinSet::new();
    for t in targets(&state.database).await? {
        if !clients.contains_key(&t.node) {
            let client = match Node::by_uuid_optional_cached(&state.database, t.node).await {
                Ok(Some(node)) => node.api_client(&state.database).await.ok().map(Arc::new),
                _ => None,
            };
            clients.insert(t.node, client);
        }
        let Some(Some(client)) = clients.get(&t.node).cloned() else { continue };
        let state = state.clone();
        let permits = permits.clone();
        set.spawn(async move {
            let Ok(_permit) = permits.acquire_owned().await else { return };
            let (result, icon) = mcstatus::ping_with_icon(&client, t.server, &t.host, t.port, PING_TIMEOUT).await;
            mcstatus::store_icon(&state, t.server, icon).await;
            if let Err(err) = state.cache.set(&mcstatus::cache_key(t.server), STATUS_CACHE_TTL_SECS, &result).await {
                tracing::debug!("h0rizon: status cache write failed: {err:#}");
            }
            if let Some((players, max)) = sample_from(&result)
                && let Err(err) = record(&state.database, t.server, bucket_start(now_secs()), players, max).await
            {
                tracing::warn!(server = %t.server, "h0rizon: recording player count failed: {err:#}");
            }
        });
    }
    while set.join_next().await.is_some() {}
    Ok(())
}

/// Loop body for `BackgroundTaskBuilder::add_task`: core calls it again after every return, so it paces itself.
pub async fn run(state: State) -> Result<(), anyhow::Error> {
    let started = Instant::now();
    let result = tick(&state).await;
    tokio::time::sleep(INTERVAL.saturating_sub(started.elapsed()).max(Duration::from_secs(5))).await;
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn status(reachable: bool, online: Option<i64>, max: Option<i64>) -> StatusResponse {
        let mut r = StatusResponse::unreachable("x");
        r.reachable = reachable;
        r.players_online = online;
        r.players_max = max;
        r
    }

    #[test]
    fn buckets_floor_to_five_minutes() {
        assert_eq!(bucket_start(0), 0);
        assert_eq!(bucket_start(299), 0);
        assert_eq!(bucket_start(300), 300);
        assert_eq!(bucket_start(1_700_000_123), 1_700_000_100);
        assert_eq!(bucket_start(-1), -300);
    }

    #[test]
    fn stopped_server_records_nothing() {
        assert_eq!(sample_from(&status(false, Some(3), Some(20))), None);
        assert_eq!(sample_from(&status(true, None, Some(20))), None);
        assert_eq!(sample_from(&status(true, Some(3), Some(20))), Some((3, 20)));
        assert_eq!(sample_from(&status(true, Some(-4), None)), Some((0, 0)));
        assert_eq!(sample_from(&status(true, Some(5), Some(2))), Some((5, 5)));
    }

    #[test]
    fn retention_is_thirty_days() {
        assert_eq!(retention_cutoff(100 * 86400), 70 * 86400);
    }

    #[test]
    fn widths_are_bucket_multiples() {
        assert_eq!(point_width(3600, 200), 300);
        assert_eq!(point_width(7 * 86400, 200), 3300);
        assert_eq!(point_width(86400, 0), 86400);
        assert_eq!(point_width(86400, 9999) % 300, 0);
    }

    #[test]
    fn downsample_keeps_peaks_and_gaps() {
        let rows = [(0, 2, 20), (300, 5, 20), (600, 1, 20), (3600, 4, 30)];
        assert_eq!(downsample(&rows, 300), rows.to_vec());
        assert_eq!(downsample(&rows, 900), vec![(0, 5, 20), (3600, 4, 30)]);
        assert!(downsample(&[], 300).is_empty());
    }
}
