//! Fleet status for Admin › All servers (extension 1.4): one call answers player counts, the game version and
//! whether a server icon is known, for every server that can answer a ping. Each server has its own fleet cache
//! entry (`mcstatus::fleet_key`, 120 s) — the player-history status key lives only 10 s and isn't written when
//! history is off, so it can't serve a page. Entries younger than `FRESH_SECS` are reused; older ones are pinged
//! again, but only when the node reports the server running or starting. The favicon (`mcstatus::icon_key`,
//! 24 h) is kept apart from any status struct, so the per-server status route and its response don't change.

use chrono::Utc;
use serde::{Deserialize, Serialize};
use shared::{
    State,
    models::{ByUuid, node::Node},
};
use std::{
    collections::{HashMap, HashSet},
    sync::{Arc, LazyLock, Mutex},
    time::Duration,
};
use tokio::sync::Semaphore;
use utoipa::ToSchema;

use crate::mcstatus::{self, StatusResponse};

pub const FLEET_TTL_SECS: u64 = 120;
pub const ICON_TTL_SECS: u64 = 86_400;
const FRESH_SECS: i64 = 60;
const CONCURRENCY: usize = 8;
const PING_TIMEOUT: Duration = Duration::from_secs(3);
const NODE_TIMEOUT: Duration = Duration::from_secs(2);
/// The whole batch of pings stops waiting here; late pings still finish in the background and fill the cache.
const BATCH_DEADLINE: Duration = Duration::from_secs(4);

/// One limit for the whole panel, not per request: pings past the batch deadline keep running, and several pages
/// polling at once must not stack more than `CONCURRENCY` of them.
static PERMITS: LazyLock<Arc<Semaphore>> = LazyLock::new(|| Arc::new(Semaphore::new(CONCURRENCY)));
/// Servers whose ping is running now; another request skips them and shows the last known entry.
static IN_FLIGHT: LazyLock<Mutex<HashSet<uuid::Uuid>>> = LazyLock::new(|| Mutex::new(HashSet::new()));

/// Held while a server is being pinged; dropping it frees the server for the next request.
struct Claim(uuid::Uuid);

impl Drop for Claim {
    fn drop(&mut self) {
        if let Ok(mut s) = IN_FLIGHT.lock() {
            s.remove(&self.0);
        }
    }
}

/// The server's claim, or `None` when another request is already pinging it.
fn claim(server: uuid::Uuid) -> Option<Claim> {
    let mut s = IN_FLIGHT.lock().ok()?;
    // not `then_some(Claim(..))`: that builds the Claim even when the insert fails, and its drop would re-lock
    // IN_FLIGHT while `s` holds it (a deadlock) and release the other request's claim
    if s.insert(server) { Some(Claim(server)) } else { None }
}

#[derive(Serialize, Deserialize, Clone)]
pub struct FleetEntry {
    pub status: StatusResponse,
    pub checked_at: i64,
}

#[derive(ToSchema, Serialize)]
pub struct FleetServer {
    pub uuid: uuid::Uuid,
    pub reachable: bool,
    pub players_online: Option<i64>,
    pub players_max: Option<i64>,
    pub version: Option<String>,
    pub has_icon: bool,
    /// Unix seconds of the last ping.
    pub checked_at: i64,
}

async fn has_icon(state: &State, server: uuid::Uuid) -> bool {
    matches!(state.cache.get::<Vec<u8>>(&mcstatus::icon_key(server)).await, Ok(Some(_)))
}

/// Every pingable server's fleet row, pinging the stale running ones (at most `CONCURRENCY` at a time).
pub async fn status(state: &State) -> Result<Vec<FleetServer>, anyhow::Error> {
    let now = Utc::now().timestamp();
    let targets = crate::playerhistory::targets(&state.database).await?;

    // node → (client, uuid → is running or starting); a node that doesn't answer in NODE_TIMEOUT gets pinged anyway.
    // Nodes are asked at the same time so one stalled node can't hold up the rest.
    let mut ids: Vec<uuid::Uuid> = targets.iter().map(|t| t.node).collect();
    ids.sort();
    ids.dedup();
    let asked = futures_util::future::join_all(ids.into_iter().map(|id| async move {
        let client = match Node::by_uuid_optional_cached(&state.database, id).await {
            Ok(Some(node)) => node.api_client(&state.database).await.ok().map(Arc::new),
            _ => None,
        };
        let live = match &client {
            Some(c) => match tokio::time::timeout(NODE_TIMEOUT, c.get_servers_utilization()).await {
                Ok(Ok(m)) => Some(
                    m.into_iter()
                        .map(|(id, r)| {
                            let on = matches!(
                                r.state,
                                wings_api::ServerState::Running | wings_api::ServerState::Starting
                            );
                            (id, on)
                        })
                        .collect::<HashMap<_, _>>(),
                ),
                _ => None,
            },
            None => None,
        };
        (id, (client, live))
    }))
    .await;
    let nodes: HashMap<uuid::Uuid, (Option<Arc<wings_api::client::WingsClient>>, Option<HashMap<uuid::Uuid, bool>>)> =
        asked.into_iter().collect();

    let mut pending: Vec<(uuid::Uuid, Option<FleetEntry>)> = Vec::new();
    let mut handles = Vec::new();
    let mut out = Vec::with_capacity(targets.len());
    for t in targets {
        let cached = state.cache.get::<FleetEntry>(&mcstatus::fleet_key(t.server)).await.ok().flatten();
        if let Some(e) = &cached
            && now - e.checked_at < FRESH_SECS
        {
            out.push(row(state, t.server, e).await);
            continue;
        }
        let (client, live) = nodes.get(&t.node).cloned().unwrap_or((None, None));
        let running = live.as_ref().map(|m| m.get(&t.server).copied().unwrap_or(false));
        let Some(client) = client.filter(|_| running != Some(false)) else {
            // stopped (or its node is gone): no ping, nothing to cache
            let e = FleetEntry { status: StatusResponse::unreachable("not running"), checked_at: now };
            out.push(row(state, t.server, &e).await);
            continue;
        };
        let Some(held) = claim(t.server) else {
            // another request is pinging it right now: the last known entry, or "not answered yet"
            let e = cached.unwrap_or(FleetEntry {
                status: StatusResponse::unreachable("no answer yet"),
                checked_at: now,
            });
            out.push(row(state, t.server, &e).await);
            continue;
        };
        pending.push((t.server, cached));
        let state = state.clone();
        handles.push(tokio::spawn(async move {
            let _held = held;
            let _permit = PERMITS.clone().acquire_owned().await.ok()?;
            let (status, icon) = mcstatus::ping_with_icon(&client, t.server, &t.host, t.port, PING_TIMEOUT).await;
            if let Some(icon) = icon
                && let Err(err) = state.cache.set(&mcstatus::icon_key(t.server), ICON_TTL_SECS, &icon).await
            {
                tracing::debug!("h0rizon: icon cache write failed: {err:#}");
            }
            let e = FleetEntry { status, checked_at: Utc::now().timestamp() };
            if let Err(err) = state.cache.set(&mcstatus::fleet_key(t.server), FLEET_TTL_SECS, &e).await {
                tracing::debug!("h0rizon: fleet cache write failed: {err:#}");
            }
            Some(row(&state, t.server, &e).await)
        }));
    }
    // tokio::spawn'd tasks keep running when their handle is dropped, so a ping past the deadline still lands in the cache
    let deadline = tokio::time::Instant::now() + BATCH_DEADLINE;
    for (handle, (server, cached)) in handles.into_iter().zip(pending) {
        match tokio::time::timeout_at(deadline, handle).await {
            Ok(Ok(Some(r))) => out.push(r),
            Ok(_) => {}
            // too slow this time: the last known entry, or "not answered yet"
            Err(_) => {
                let e = cached.unwrap_or(FleetEntry {
                    status: StatusResponse::unreachable("no answer yet"),
                    checked_at: now,
                });
                out.push(row(state, server, &e).await);
            }
        }
    }
    Ok(out)
}

async fn row(state: &State, server: uuid::Uuid, e: &FleetEntry) -> FleetServer {
    FleetServer {
        uuid: server,
        reachable: e.status.reachable,
        players_online: e.status.players_online,
        players_max: e.status.players_max,
        version: e.status.version.clone(),
        has_icon: has_icon(state, server).await,
        checked_at: e.checked_at,
    }
}

/// The last favicon seen for this server, if any.
pub async fn icon(state: &State, server: uuid::Uuid) -> Result<Option<Vec<u8>>, anyhow::Error> {
    state.cache.get::<Vec<u8>>(&mcstatus::icon_key(server)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_server_is_pinged_by_one_request_at_a_time() {
        let id = uuid::Uuid::new_v4();
        let first = claim(id).expect("free at first");
        assert!(claim(id).is_none(), "a second request must skip a server whose ping is running");
        assert!(claim(uuid::Uuid::new_v4()).is_some(), "other servers stay free");
        drop(first);
        assert!(claim(id).is_some(), "free again once the ping finishes");
    }
}
