//! Login page "· 3 nodes online" (v1.2): a public route that returns only a count. Each node's Wings is asked for
//! `GET /api/system` (3 s timeout, all nodes at once); the count is cached for 60 s, so a burst of sign-in pages
//! costs one round. No names, addresses or totals are returned.

use shared::State;
use sqlx::Row;
use std::time::Duration;

pub const CACHE_SECS: u64 = 60;
const TIMEOUT: Duration = Duration::from_secs(3);
const MAX_NODES: i64 = 200;

async fn count(state: &State) -> anyhow::Result<i64> {
    let ids: Vec<uuid::Uuid> = sqlx::query("SELECT uuid FROM nodes LIMIT $1")
        .bind(MAX_NODES)
        .fetch_all(state.database.read())
        .await?
        .iter()
        .map(|r| r.try_get("uuid"))
        .collect::<Result<_, _>>()?;
    let mut set = tokio::task::JoinSet::new();
    for id in ids {
        let state = state.clone();
        set.spawn(async move {
            let Ok(Some(node)) = <shared::models::node::Node as shared::models::ByUuid>::by_uuid_optional(&state.database, id).await else { return false };
            let Ok(client) = node.api_client(&state.database).await else { return false };
            matches!(tokio::time::timeout(TIMEOUT, client.get_system()).await, Ok(Ok(_)))
        });
    }
    let mut n = 0;
    while let Some(r) = set.join_next().await {
        if r.unwrap_or(false) {
            n += 1;
        }
    }
    Ok(n)
}

pub async fn online(state: &State) -> anyhow::Result<i64> {
    let st = state.clone();
    Ok(state.cache.cached("h0rizon/nodes-online", CACHE_SECS, || async move { count(&st).await }).await?)
}
