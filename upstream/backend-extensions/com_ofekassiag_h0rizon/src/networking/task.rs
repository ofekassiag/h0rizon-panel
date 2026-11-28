//! The `h0_networking` background task: a firewall sync every 10 minutes, or soon after a change (`WAKE`).
//! It does nothing (no OCI call) while the firewall setting is `none`. Events older than 90 days are pruned.

use shared::State;
use std::{
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};

const INTERVAL: Duration = Duration::from_secs(600);
/// Several quick changes (a pool and then an exception) become one sync.
const SETTLE: Duration = Duration::from_secs(3);
static STARTED: AtomicBool = AtomicBool::new(false);

pub async fn run(state: State) -> Result<(), anyhow::Error> {
    if STARTED.swap(true, Ordering::SeqCst) {
        tokio::select! {
            _ = super::WAKE.notified() => tokio::time::sleep(SETTLE).await,
            _ = tokio::time::sleep(INTERVAL) => {}
        }
    } else {
        // first run after boot: let the panel settle
        tokio::time::sleep(Duration::from_secs(30)).await;
    }
    if let Err(e) = super::sync(&state.database).await {
        tracing::warn!("h0rizon networking sync: {e}");
    }
    if let Err(e) = sqlx::query("DELETE FROM h0_network_events WHERE created < now() - interval '90 days'")
        .execute(state.database.write())
        .await
    {
        tracing::warn!("h0rizon networking: couldn't prune events: {e}");
    }
    Ok(())
}
