//! Background task `h0_market_engine` (primary panel instance only, like `h0_player_history`): claims queued jobs
//! (`FOR UPDATE SKIP LOCKED`, one job per target via the partial unique index), resumes jobs whose heartbeat went
//! stale (panel restart), releases "apply at next restart" jobs once Wings reports the server offline (checked at
//! most every 30 s per job; the engine never stops a server), and cleans restore folders after 14 days.

use std::{
    collections::HashSet,
    sync::{
        Arc, LazyLock, Mutex,
        atomic::{AtomicBool, AtomicI64, Ordering},
    },
    time::Duration,
};

use serde_json::json;
use shared::{
    State,
    models::{ByUuid, server::Server},
};

use super::{
    plan::Plan,
    runner::{self, JobState, JobStore, Outcome},
    store::{self, JobRow},
    wings::{self, Scope, WingsOps},
};

const INTERVAL: Duration = Duration::from_secs(2);
const MAX_PARALLEL: usize = 4;
const HEARTBEAT: Duration = Duration::from_secs(20);
const CLEANUP_EVERY_SECS: i64 = 3600;

static BUSY: LazyLock<Mutex<HashSet<uuid::Uuid>>> = LazyLock::new(|| Mutex::new(HashSet::new()));
static LAST_CLEANUP: AtomicI64 = AtomicI64::new(0);

fn busy() -> Vec<uuid::Uuid> {
    BUSY.lock().map(|b| b.iter().copied().collect()).unwrap_or_default()
}

/// Loop body for `BackgroundTaskBuilder::add_task` (never panics; errors are logged by core).
pub async fn run(state: State) -> Result<(), anyhow::Error> {
    let r = tick(&state).await;
    tokio::time::sleep(INTERVAL).await;
    r
}

async fn tick(state: &State) -> anyhow::Result<()> {
    let now = chrono::Utc::now().timestamp();
    if now - LAST_CLEANUP.load(Ordering::Relaxed) >= CLEANUP_EVERY_SECS {
        LAST_CLEANUP.store(now, Ordering::Relaxed);
        if let Err(e) = cleanup(state).await {
            tracing::warn!("h0rizon: marketplace cleanup failed: {e:#}");
        }
    }

    for job in store::waiting_due(&state.database).await? {
        let scope: Scope = job.scope.clone().and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
        match wings::server_for_user(state, job.user_uuid, job.server_uuid, &scope).await {
            Ok(Some((server, _))) => match wings::client_for(state, &server).await {
                Ok(client) => match wings::is_running(&client, server.uuid).await {
                    Ok(false) => {
                        store::release_waiting(&state.database, job.id).await?;
                        store::event(&state.database, job.user_uuid, Some(job.server_uuid), Some(&job.instance_slug), Some(job.id), "job", json!({"kind": job.kind}), "queued", Some(json!({"reason": "server offline"}))).await;
                    }
                    Ok(true) => {}
                    Err(e) => tracing::debug!("h0rizon: server state check failed: {e:#}"),
                },
                Err(e) => tracing::debug!("h0rizon: wings client failed: {e:#}"),
            },
            Ok(None) => {
                store::set_state(&state.database, job.id, "cancelled", Some(json!({"message": "you no longer have access to this server"}))).await?;
            }
            Err(e) => tracing::debug!("h0rizon: access check failed: {e:#}"),
        }
    }

    while busy().len() < MAX_PARALLEL {
        let Some(job) = store::claim_next(&state.database, &busy()).await? else { break };
        if let Ok(mut b) = BUSY.lock() {
            b.insert(job.id);
        }
        let st = state.clone();
        tokio::spawn(async move {
            let id = job.id;
            let (user, server, slug) = (job.user_uuid, job.server_uuid, job.instance_slug.clone());
            if let Err(e) = execute(&st, job).await {
                tracing::warn!(job = %id, "h0rizon: marketplace job failed: {e:#}");
                let _ = store::set_state(&st.database, id, "failed", Some(json!({"message": e.to_string()}))).await;
                store::event(&st.database, user, Some(server), Some(&slug), Some(id), "job", json!({}), "failed", Some(json!({"message": e.to_string()}))).await;
            }
            if let Ok(mut b) = BUSY.lock() {
                b.remove(&id);
            }
        });
    }
    Ok(())
}

struct DbStore {
    state: State,
    id: uuid::Uuid,
}

#[async_trait::async_trait]
impl JobStore for DbStore {
    async fn save(&self, st: &JobState) -> anyhow::Result<()> {
        store::save_progress(
            &self.state.database,
            self.id,
            st.step as i32,
            &serde_json::to_value(&st.journal)?,
            &serde_json::to_value(&st.restore)?,
            &json!({"bytes_done": st.bytes_done, "current": st.current}),
        )
        .await?;
        Ok(())
    }

    async fn cancel_requested(&self) -> bool {
        store::cancel_requested(&self.state.database, self.id).await
    }
}

fn job_state(job: &JobRow, plan: Plan) -> JobState {
    let progress = job.progress.clone().unwrap_or_default();
    JobState {
        id: job.id,
        plan,
        journal: job.journal(),
        step: job.step.max(0) as usize,
        bytes_done: progress.get("bytes_done").and_then(|v| v.as_i64()).unwrap_or(0),
        current: None,
        restore: job.restore(),
        user: job.user_uuid,
    }
}

async fn finish(state: &State, job: &JobRow, new_state: &str, error: Option<serde_json::Value>) -> anyhow::Result<()> {
    store::set_state(&state.database, job.id, new_state, error.clone()).await?;
    let subject = json!({"kind": job.kind, "items": job.plan.get("items").cloned().unwrap_or(json!([]))});
    let action = if job.kind == "rollback" { "rollback" } else { job.kind.as_str() };
    store::event(&state.database, job.user_uuid, Some(job.server_uuid), Some(&job.instance_slug), Some(job.id), action, subject, new_state, error.clone()).await;
    store::activity(
        state,
        job.server_uuid,
        job.user_uuid,
        "h0rizon:market.job",
        json!({"job": job.id, "kind": job.kind, "instance": job.instance_slug, "state": new_state, "error": error}),
    )
    .await;
    Ok(())
}

async fn execute(state: &State, job: JobRow) -> anyhow::Result<()> {
    let scope: Scope = job.scope.clone().and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
    let Some(ops) = WingsOps::new(state, job.server_uuid, job.user_uuid, scope, job.instance_slug.clone()).await? else {
        return finish(state, &job, "failed", Some(json!({"message": "you no longer have access to this server"}))).await;
    };

    // heartbeat while ops take long (big downloads, backups): a stale heartbeat means "resume me"
    let done = Arc::new(AtomicBool::new(false));
    {
        let (st, id, done) = (state.clone(), job.id, done.clone());
        tokio::spawn(async move {
            while !done.load(Ordering::Relaxed) {
                tokio::time::sleep(HEARTBEAT).await;
                let _ = store::heartbeat(&st.database, id).await;
            }
        });
    }
    let result = execute_inner(state, &job, &ops).await;
    done.store(true, Ordering::Relaxed);
    result
}

async fn execute_inner(state: &State, job: &JobRow, ops: &WingsOps) -> anyhow::Result<()> {
    if job.kind == "rollback" {
        store::set_state(&state.database, job.id, "rolling_back", None).await?;
        let Some(original) = job.rollback_of else { return finish(state, job, "failed", Some(json!({"message": "nothing to roll back"}))).await };
        let Some(orig) = store::job_by_id(&state.database, original).await? else {
            return finish(state, job, "failed", Some(json!({"message": "the job to roll back is gone"}))).await;
        };
        let Some(plan) = orig.plan() else { return finish(state, job, "failed", Some(json!({"message": "the job's plan is unreadable"}))).await };
        // the same permissions the original ops needed
        for op in &plan.ops {
            for p in op.permissions() {
                if let Err(e) = runner::Ops::permission(ops, p).await {
                    return finish(state, job, "failed", Some(json!({"message": e}))).await;
                }
            }
        }
        let st = job_state(&orig, plan);
        return match runner::rollback_finished(ops, &st).await {
            Ok(()) => {
                store::mark_original_rolled_back(&state.database, orig.id).await?;
                finish(state, job, "succeeded", None).await
            }
            Err(e) => finish(state, job, "failed", Some(json!({"message": e}))).await,
        };
    }

    let Some(plan) = job.plan() else { return finish(state, job, "failed", Some(json!({"message": "the job's plan is unreadable"}))).await };
    if job.journal().is_empty() && job.step == 0 {
        store::event(&state.database, job.user_uuid, Some(job.server_uuid), Some(&job.instance_slug), Some(job.id), "job", json!({"kind": job.kind}), "running", None).await;
    }
    let mut st = job_state(job, plan);
    let db_store = DbStore { state: state.clone(), id: job.id };
    match runner::run(ops, &db_store, &mut st).await {
        Outcome::Succeeded => finish(state, job, "succeeded", None).await,
        Outcome::Cancelled => finish(state, job, "cancelled", None).await,
        Outcome::RolledBack => finish(state, job, "rolled_back", None).await,
        Outcome::Failed { error } => finish(state, job, "failed", Some(json!({"message": error, "rolled_back": true}))).await,
        Outcome::FailedDirty { error, undo_errors } => {
            finish(state, job, "failed", Some(json!({"message": error, "rolled_back": false, "undo_errors": undo_errors}))).await
        }
    }
}

/// Delete restore folders older than 14 days and apply retention.
async fn cleanup(state: &State) -> anyhow::Result<()> {
    for (id, server_uuid, _user, dir) in store::expired_restores(&state.database).await? {
        if let Some(dir) = dir.filter(|d| d.contains("/.h0/restore/") && !d.contains(".."))
            && let Some(server) = Server::by_uuid_optional(&state.database, server_uuid).await?
            && let Ok(client) = wings::client_for(state, &server).await
        {
            let (root, name) = dir.rsplit_once('/').unwrap_or(("/", &dir));
            let body = wings_api::servers_server_files_delete::post::RequestBody { root: root.into(), files: vec![name.into()] };
            if let Err(e) = client.post_servers_server_files_delete(server.uuid, &body).await {
                tracing::debug!("h0rizon: deleting an old restore point failed: {:?}", e);
                continue;
            }
        }
        store::mark_restore_cleaned(&state.database, id).await?;
    }
    store::prune(&state.database).await?;
    Ok(())
}
