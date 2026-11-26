//! Job execution (MARKETPLACE_PLAN.md §7 step 6, "Failure and rollback", "Resume"). Generic over [`Ops`] (the
//! Wings file API + core backups in the panel, an in-memory filesystem in tests) and [`JobStore`] (the
//! `h0_market_jobs` row), so the rollback logic is tested without a panel.
//!
//! Per op: the core permission is re-checked for the job's user, every path is guarded again with the job id and
//! asserted under the target root, the op runs, and its result + undo info goes to the journal before the next op.
//! Consecutive pulls run 3 at a time, each fingerprinted before it counts (a mismatch deletes the file). Any failure
//! undoes the journal in reverse. A job resumed after a restart skips finished ops and re-checks a half-done one.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::market::HashAlgo;

use super::{
    manifest::Manifest,
    paths::{self, MANIFEST},
    plan::{self, Op, Plan},
};

pub const PARALLEL_PULLS: usize = 3;
pub const MAX_TEXT: u64 = 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Stat {
    pub size: u64,
    pub dir: bool,
}

#[async_trait::async_trait]
pub trait Ops: Send + Sync {
    /// The job's user still holds this core server permission (re-checked before every op).
    async fn permission(&self, permission: &str) -> Result<(), String>;
    /// The server is not offline (running, starting or stopping).
    async fn running(&self) -> anyhow::Result<bool>;
    async fn stat(&self, abs: &str) -> anyhow::Result<Option<Stat>>;
    /// Download `url` into folder `dir` as `name` (Wings `files/pull`, foreground).
    async fn pull(&self, url: &str, dir: &str, name: &str) -> anyhow::Result<()>;
    /// Lowercase hex digest with `algo`, None when the file is missing.
    async fn fingerprint(&self, abs: &str, algo: HashAlgo) -> anyhow::Result<Option<String>>;
    /// Permanent delete (missing is fine).
    async fn delete(&self, abs: &str) -> anyhow::Result<()>;
    /// Core trash when the server has one, else permanent delete.
    async fn trash(&self, abs: &str) -> anyhow::Result<()>;
    /// Copy a file or folder, overwriting, creating parents.
    async fn copy(&self, from: &str, to: &str) -> anyhow::Result<()>;
    /// Rename, creating parents; false when nothing was renamed (target exists, source missing).
    async fn rename(&self, from: &str, to: &str) -> anyhow::Result<bool>;
    async fn mkdir(&self, abs: &str) -> anyhow::Result<()>;
    async fn read_text(&self, abs: &str, max: u64) -> anyhow::Result<Option<String>>;
    async fn write_text(&self, abs: &str, text: &str) -> anyhow::Result<()>;
    /// Extract `dir/file` into `dir` (Wings `files/decompress`, foreground).
    async fn decompress(&self, dir: &str, file: &str) -> anyhow::Result<()>;
    /// Start a core backup; returns its uuid.
    async fn backup_start(&self, ignored: &[String]) -> anyhow::Result<uuid::Uuid>;
    /// Wait until the backup finished; Err when it failed.
    async fn backup_wait(&self, backup: uuid::Uuid) -> anyhow::Result<()>;
    /// Rebuild the DB index from a manifest.
    async fn index(&self, manifest: &Manifest) -> anyhow::Result<()>;
    /// v0.8: write `instances/<slug>/.h0/instance.json` (`meta`) and the `/.h0/install` queue marker, then start a
    /// non-truncating reinstall (ADR 0007). Returns once the reinstall was accepted.
    async fn instance_install(&self, slug: &str, meta: &str) -> anyhow::Result<()>;
    /// v0.8: wait until the reinstall of `slug` finished (the installer completed its instance.json); Err when it
    /// failed or took too long.
    async fn instance_wait(&self, slug: &str) -> anyhow::Result<()>;
    /// v0.8: undo of `instance_create`: delete `instances/<slug>` and the queue marker when it still names `slug`.
    async fn instance_drop(&self, slug: &str) -> anyhow::Result<()>;
    /// v0.8: update the `h0_market_preset_applications` row of this target (None = it carries no preset).
    async fn preset_index(&self, applied: Option<&crate::market::presets::applied::Applied>) -> anyhow::Result<()>;
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "undo", rename_all = "snake_case")]
pub enum Undo {
    /// Delete what the op created.
    Delete { path: String },
    /// Copy the snapshot back over the path.
    CopyBack { from: String, to: String },
    /// Rename `from` back to `to`.
    RenameBack { from: String, to: String },
    /// Write the previous text back.
    WriteText { path: String, text: String },
    /// v0.8: drop the instance this job created (`path` = its root).
    InstanceDrop { path: String, slug: String },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Entry {
    pub op: usize,
    pub done: bool,
    #[serde(default)]
    pub undo: Vec<Undo>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Default)]
pub struct RestoreState {
    /// `<root>/.h0/restore/<job>` once a snapshot was taken.
    pub snapshot_dir: Option<String>,
    /// Snapshotted paths (relative) → whether they existed.
    #[serde(default)]
    pub snapshots: BTreeMap<String, bool>,
    pub backup_uuid: Option<uuid::Uuid>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct JobState {
    pub id: uuid::Uuid,
    pub plan: Plan,
    pub journal: Vec<Entry>,
    pub step: usize,
    pub bytes_done: i64,
    pub current: Option<String>,
    pub restore: RestoreState,
    pub user: uuid::Uuid,
}

#[async_trait::async_trait]
pub trait JobStore: Send + Sync {
    async fn save(&self, st: &JobState) -> anyhow::Result<()>;
    async fn cancel_requested(&self) -> bool;
}

#[derive(Clone, Debug, PartialEq)]
pub enum Outcome {
    Succeeded,
    /// Failed and every undo succeeded (state `failed`, files as before).
    Failed { error: String },
    /// Failed and an undo failed too: the restore point is named in the error.
    FailedDirty { error: String, undo_errors: Vec<String> },
    /// Cancelled before anything destructive (adds undone).
    Cancelled,
    /// Cancelled after a destructive op: everything undone.
    RolledBack,
}

struct Run<'a, O: Ops> {
    ops: &'a O,
    root: String,
    classic: bool,
    job: String,
    /// the plan applies a preset (rollback re-indexes `.h0/preset.json` too)
    preset: bool,
}

impl<O: Ops> Run<'_, O> {
    /// Guard a plan path with the job id and return the absolute server path (asserted under the root).
    fn abs(&self, rel: &str) -> Result<String, String> {
        let g = paths::guard(rel, self.classic, Some(&self.job)).map_err(|e| format!("refused path {rel:?}: {e}"))?;
        let a = paths::join(&self.root, &g);
        if !paths::under_root(&a, &self.root) {
            return Err(format!("refused path {rel:?}: it leaves the target"));
        }
        Ok(a)
    }

    fn parent(abs: &str) -> (&str, &str) {
        match abs.rfind('/') {
            Some(0) => ("/", &abs[1..]),
            Some(i) => (&abs[..i], &abs[i + 1..]),
            None => ("/", abs),
        }
    }

    async fn check_perms(&self, op: &Op) -> Result<(), String> {
        for p in op.permissions() {
            self.ops.permission(p).await?;
        }
        Ok(())
    }

    /// One pull + verification. `resumed` = this op was started before a restart (a partial file is ours).
    async fn pull(&self, op: &Op, resumed: bool) -> Result<Vec<Undo>, (String, Vec<Undo>)> {
        let Op::Pull { url, to, size, hash, .. } = op else { return Err(("not a pull".into(), vec![])) };
        let abs = self.abs(to).map_err(|e| (e, vec![]))?;
        // sha512 › sha1 › md5 (ATLauncher and some CurseForge files only give md5)
        let (algo, want) = hash.preferred().map(|(a, h)| (a, h.to_string())).ok_or_else(|| (format!("{to} has no hash"), vec![]))?;
        let e = |m: String| (m, vec![]);
        if self.ops.stat(&abs).await.map_err(|x| e(x.to_string()))?.is_some() {
            if !resumed {
                return Err(e(format!("{to} appeared after the plan was made; nothing was overwritten")));
            }
            if self.ops.fingerprint(&abs, algo).await.map_err(|x| e(x.to_string()))?.as_deref() == Some(want.as_str()) {
                return Ok(vec![Undo::Delete { path: abs }]);
            }
            self.ops.delete(&abs).await.map_err(|x| e(x.to_string()))?;
        }
        let (dir, name) = Self::parent(&abs);
        if let Err(err) = self.ops.pull(url, dir, name).await {
            // a partial file is ours to remove
            let _ = self.ops.delete(&abs).await;
            return Err(e(format!("downloading {to} failed: {err}")));
        }
        let undo = vec![Undo::Delete { path: abs.clone() }];
        let st = self.ops.stat(&abs).await.map_err(|x| (x.to_string(), undo.clone()))?;
        let got = self.ops.fingerprint(&abs, algo).await.map_err(|x| (x.to_string(), undo.clone()))?;
        let size_ok = st.is_some_and(|s| !s.dir && (*size <= 0 || s.size == *size as u64));
        if !size_ok || got.as_deref() != Some(want.as_str()) {
            // unverified download: permanent delete, never kept
            let _ = self.ops.delete(&abs).await;
            return Err((format!("{to} did not match the provider's checksum, so it was deleted"), vec![]));
        }
        Ok(undo)
    }

    async fn exec(&self, i: usize, op: &Op, st: &mut JobState, resumed: bool) -> Result<Vec<Undo>, (String, Vec<Undo>)> {
        let e = |m: String| (m, vec![]);
        match op {
            Op::Pull { .. } => self.pull(op, resumed).await,
            Op::Mkdir { path } => {
                let abs = self.abs(path).map_err(e)?;
                self.ops.mkdir(&abs).await.map_err(|x| e(x.to_string()))?;
                Ok(vec![])
            }
            Op::Backup { ignored_files, .. } => {
                let id = match st.restore.backup_uuid {
                    Some(id) => id,
                    None => self.ops.backup_start(ignored_files).await.map_err(|x| e(format!("the backup could not start: {x}")))?,
                };
                st.restore.backup_uuid = Some(id);
                self.ops.backup_wait(id).await.map_err(|x| e(format!("the backup failed: {x}")))?;
                Ok(vec![])
            }
            Op::Snapshot { paths: rels } => {
                let dir = self.abs(&plan::snapshot_path("x")).map_err(e)?;
                st.restore.snapshot_dir = Some(dir.trim_end_matches("/x").to_string());
                for rel in rels {
                    // the first copy wins: a later snapshot of the same path must not overwrite it
                    if st.restore.snapshots.contains_key(rel) {
                        continue;
                    }
                    let abs = self.abs(rel).map_err(e)?;
                    let to = self.abs(&plan::snapshot_path(rel)).map_err(e)?;
                    match self.ops.stat(&abs).await.map_err(|x| e(x.to_string()))? {
                        Some(_) => {
                            self.ops.copy(&abs, &to).await.map_err(|x| e(format!("saving {rel} to the restore point failed: {x}")))?;
                            st.restore.snapshots.insert(rel.clone(), true);
                        }
                        None => {
                            st.restore.snapshots.insert(rel.clone(), false);
                        }
                    }
                }
                Ok(vec![])
            }
            Op::Remove { path, .. } => {
                let abs = self.abs(path).map_err(e)?;
                // replace_requires_restore_point: never remove what isn't in the snapshot
                match st.restore.snapshots.get(path) {
                    Some(true) => {}
                    Some(false) => return Ok(vec![]),
                    None => return Err(e(format!("{path} has no restore point; nothing was removed"))),
                }
                if self.ops.stat(&abs).await.map_err(|x| e(x.to_string()))?.is_none() {
                    return Ok(vec![]);
                }
                let from = self.abs(&plan::snapshot_path(path)).map_err(e)?;
                self.ops.trash(&abs).await.map_err(|x| e(format!("removing {path} failed: {x}")))?;
                Ok(vec![Undo::CopyBack { from, to: abs }])
            }
            Op::Stash { path, .. } => {
                let abs = self.abs(path).map_err(e)?;
                let to = self.abs(&plan::snapshot_path(path)).map_err(e)?;
                st.restore.snapshot_dir = Some(self.abs(&plan::snapshot_path("x")).map_err(e)?.trim_end_matches("/x").to_string());
                if self.ops.stat(&abs).await.map_err(|x| e(x.to_string()))?.is_none() {
                    if resumed && self.ops.stat(&to).await.map_err(|x| e(x.to_string()))?.is_some() {
                        st.restore.snapshots.insert(path.clone(), true);
                        return Ok(vec![Undo::RenameBack { from: to, to: abs }]);
                    }
                    st.restore.snapshots.insert(path.clone(), false);
                    return Ok(vec![]);
                }
                if !self.ops.rename(&abs, &to).await.map_err(|x| e(x.to_string()))? {
                    return Err(e(format!("setting {path} aside failed")));
                }
                st.restore.snapshots.insert(path.clone(), true);
                Ok(vec![Undo::RenameBack { from: to, to: abs }])
            }
            Op::PropertiesSet { path, set } => {
                let abs = self.abs(path).map_err(e)?;
                if !st.restore.snapshots.contains_key(path) {
                    return Err(e(format!("{path} has no restore point; nothing was changed")));
                }
                if set.values().any(|v| v.contains(['\n', '\r'])) {
                    return Err(e("a property value contains a line break".into()));
                }
                let old = self.ops.read_text(&abs, MAX_TEXT).await.map_err(|x| e(x.to_string()))?;
                let new = plan::properties_merge(old.as_deref().unwrap_or(""), set);
                self.ops.write_text(&abs, &new).await.map_err(|x| e(x.to_string()))?;
                Ok(vec![match old {
                    Some(text) => Undo::WriteText { path: abs, text },
                    None => Undo::Delete { path: abs },
                }])
            }
            Op::Extract { archive, into } => {
                let a = self.abs(archive).map_err(e)?;
                let into = self.abs(into).map_err(e)?;
                let (dir, file) = Self::parent(&a);
                if dir != into {
                    return Err(e("the archive must sit in the folder it unpacks into".into()));
                }
                self.ops.decompress(dir, file).await.map_err(|x| e(format!("unpacking failed: {x}")))?;
                Ok(vec![])
            }
            Op::MoveMany { moves } => {
                let mut undo = vec![];
                for m in moves {
                    let from = self.abs(&m.from).map_err(|x| (x, undo.clone()))?;
                    let to = self.abs(&m.to).map_err(|x| (x, undo.clone()))?;
                    let target = self.ops.stat(&to).await.map_err(|x| (x.to_string(), undo.clone()))?;
                    if target.is_some() {
                        let source = self.ops.stat(&from).await.map_err(|x| (x.to_string(), undo.clone()))?;
                        if resumed && source.is_none() {
                            undo.push(Undo::RenameBack { from: to, to: from });
                            continue;
                        }
                        return Err((format!("{} already exists; nothing was overwritten", m.to), undo));
                    }
                    match self.ops.rename(&from, &to).await {
                        Ok(true) => undo.push(Undo::RenameBack { from: to, to: from }),
                        Ok(false) => return Err((format!("moving {} into place failed", m.to), undo)),
                        Err(x) => return Err((x.to_string(), undo)),
                    }
                }
                Ok(undo)
            }
            Op::Record { add, remove, modpack } => {
                let abs = self.abs(MANIFEST).map_err(e)?;
                let old = self.ops.read_text(&abs, super::manifest::MAX_BYTES as u64).await.map_err(|x| e(x.to_string()))?;
                let mut m = Manifest::parse(old.as_deref()).map_err(e)?;
                let now = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
                let added: Vec<_> = add
                    .iter()
                    .cloned()
                    .map(|mut a| {
                        a.installed_at = now.clone();
                        a.job_id = Some(self.job.clone());
                        a
                    })
                    .collect();
                m.apply(&added, remove);
                if let Some(p) = modpack {
                    let mut p = p.clone();
                    p.installed_at = now.clone();
                    p.job_id = Some(self.job.clone());
                    m.modpack = Some(p);
                }
                let _ = i;
                self.ops.write_text(&abs, &m.to_text()).await.map_err(|x| e(x.to_string()))?;
                let undo = vec![match old {
                    Some(text) => Undo::WriteText { path: abs, text },
                    None => Undo::Delete { path: abs },
                }];
                if let Err(x) = self.ops.index(&m).await {
                    tracing::warn!("h0rizon: content index update failed (rebuilt on the next reconcile): {x:#}");
                }
                Ok(undo)
            }
            Op::Cleanup { path } => {
                let abs = self.abs(path).map_err(e)?;
                let _ = self.ops.delete(&abs).await;
                Ok(vec![])
            }
            Op::InstanceCreate { slug, name, software, version } => {
                // the plan's target is the new instance itself; nothing else is ever written but the queue marker
                if self.classic || paths::target_root(Some(slug)).as_deref() != Some(self.root.as_str()) {
                    return Err(e("the new instance doesn't match the job's target".into()));
                }
                let undo = vec![Undo::InstanceDrop { path: self.root.clone(), slug: slug.clone() }];
                let exists = self.ops.stat(&self.root).await.map_err(|x| e(x.to_string()))?.is_some();
                if exists && !resumed {
                    return Err(e(format!("instances/{slug} already exists; nothing was changed")));
                }
                if !exists {
                    let meta = serde_json::json!({
                        "name": name,
                        "software": software,
                        "version": version,
                        "created": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
                    });
                    let mut text = serde_json::to_string_pretty(&meta).unwrap_or_default();
                    text.push('\n');
                    self.ops.instance_install(slug, &text).await.map_err(|x| (format!("the instance install could not start: {x}"), undo.clone()))?;
                }
                self.ops.instance_wait(slug).await.map_err(|x| (format!("installing the instance failed: {x}"), undo.clone()))?;
                Ok(undo)
            }
            Op::WriteText { path, mode, content, expect, fresh } => {
                let abs = self.abs(path).map_err(e)?;
                if content.len() as u64 > MAX_TEXT {
                    return Err(e(format!("{path} is too large")));
                }
                let old = self.ops.read_text(&abs, MAX_TEXT).await.map_err(|x| e(x.to_string()))?;
                let now = old.as_deref().map(crate::market::presets::merge::sha256_hex);
                // a restart right after the write: the text differs from the plan's but the write was ours
                let rewritten = resumed && !*fresh && now != *expect;
                if *fresh {
                    let created = st.plan.ops.iter().enumerate().any(|(n, o)| matches!(o, Op::InstanceCreate { .. }) && st.journal.iter().any(|j| j.op == n && j.done));
                    if !created {
                        return Err(e(format!("{path}: the instance wasn't created by this job; nothing was written")));
                    }
                } else {
                    if now != *expect && !resumed {
                        return Err(e(match expect {
                            None => format!("{path} appeared after the plan was made; nothing was overwritten"),
                            Some(_) => format!("{path} changed since you reviewed the plan; nothing was overwritten"),
                        }));
                    }
                    // replace_requires_restore_point: an existing file is only changed when the snapshot holds it
                    if expect.is_some() && st.restore.snapshots.get(path.as_str()) != Some(&true) {
                        return Err(e(format!("{path} has no restore point; nothing was changed")));
                    }
                }
                let new = crate::market::presets::merge::apply(mode, old.as_deref(), content).map_err(|x| e(format!("{path}: {x}")))?;
                self.ops.write_text(&abs, &new).await.map_err(|x| e(x.to_string()))?;
                let undo = if rewritten {
                    match expect {
                        None => Undo::Delete { path: abs },
                        Some(_) => Undo::CopyBack { from: self.abs(&plan::snapshot_path(path)).map_err(e)?, to: abs },
                    }
                } else {
                    match old {
                        Some(text) => Undo::WriteText { path: abs, text },
                        None => Undo::Delete { path: abs },
                    }
                };
                Ok(vec![undo])
            }
            Op::PresetRecord { applied } => {
                let abs = self.abs(paths::APPLIED).map_err(e)?;
                let old = self.ops.read_text(&abs, crate::market::presets::applied::MAX_BYTES as u64).await.map_err(|x| e(x.to_string()))?;
                let mut a = applied.clone();
                a.applied_at = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
                a.job_id = Some(self.job.clone());
                // the sha of what is on disk now = what the preset wrote (user edits show up as a different sha later)
                for (rel, f) in a.files.iter_mut() {
                    if !f.written.is_empty() {
                        continue;
                    }
                    let p = self.abs(rel).map_err(e)?;
                    let text = self.ops.read_text(&p, MAX_TEXT).await.map_err(|x| e(x.to_string()))?;
                    f.written = text.as_deref().map(crate::market::presets::merge::sha256_hex).unwrap_or_default();
                }
                self.ops.write_text(&abs, &a.to_text()).await.map_err(|x| e(x.to_string()))?;
                let undo = vec![match old {
                    Some(text) => Undo::WriteText { path: abs, text },
                    None => Undo::Delete { path: abs },
                }];
                if let Err(x) = self.ops.preset_index(Some(&a)).await {
                    tracing::warn!("h0rizon: preset index update failed: {x:#}");
                }
                Ok(undo)
            }
        }
    }

    async fn undo_one(&self, u: &Undo) -> Result<(), String> {
        let check = |p: &str| if paths::under_root(p, &self.root) { Ok(()) } else { Err(format!("refused undo outside the target: {p}")) };
        match u {
            Undo::Delete { path } => {
                check(path)?;
                self.ops.delete(path).await.map_err(|e| e.to_string())
            }
            Undo::CopyBack { from, to } => {
                check(from)?;
                check(to)?;
                self.ops.copy(from, to).await.map_err(|e| format!("restoring {to}: {e}"))
            }
            Undo::RenameBack { from, to } => {
                check(from)?;
                check(to)?;
                if self.ops.stat(to).await.map_err(|e| e.to_string())?.is_some() {
                    self.ops.delete(to).await.map_err(|e| e.to_string())?;
                }
                match self.ops.rename(from, to).await {
                    Ok(true) => Ok(()),
                    Ok(false) => Err(format!("moving {from} back failed")),
                    Err(e) => Err(e.to_string()),
                }
            }
            Undo::WriteText { path, text } => {
                check(path)?;
                self.ops.write_text(path, text).await.map_err(|e| e.to_string())
            }
            Undo::InstanceDrop { path, slug } => {
                if *path != self.root || paths::target_root(Some(slug)).as_deref() != Some(path.as_str()) {
                    return Err(format!("refused to drop {path}: not the job's new instance"));
                }
                self.ops.instance_drop(slug).await.map_err(|e| format!("removing the new instance: {e}"))
            }
        }
    }

    /// Undo the journal in reverse. Returns the undo errors (empty = clean).
    async fn rollback(&self, journal: &[Entry]) -> Vec<String> {
        let mut errors = vec![];
        for entry in journal.iter().rev() {
            for u in entry.undo.iter().rev() {
                if let Err(e) = self.undo_one(u).await {
                    errors.push(e);
                }
            }
        }
        if let Ok(staging) = self.abs(&format!("{}/{}", paths::STAGING_DIR, paths::JOB)) {
            let _ = self.ops.delete(&staging).await;
        }
        // rebuild the index from whatever manifest is on disk now
        if let Ok(abs) = self.abs(MANIFEST)
            && let Ok(text) = self.ops.read_text(&abs, super::manifest::MAX_BYTES as u64).await
            && let Ok(m) = Manifest::parse(text.as_deref())
        {
            let _ = self.ops.index(&m).await;
        }
        if self.preset
            && let Ok(abs) = self.abs(paths::APPLIED)
        {
            let applied = match self.ops.read_text(&abs, crate::market::presets::applied::MAX_BYTES as u64).await {
                Ok(text) => text.as_deref().and_then(|t| crate::market::presets::applied::Applied::parse(t).ok()),
                Err(_) => None,
            };
            let _ = self.ops.preset_index(applied.as_ref()).await;
        }
        errors
    }
}

fn restore_hint(st: &JobState) -> String {
    let mut parts = vec![];
    if let Some(d) = &st.restore.snapshot_dir {
        parts.push(format!("snapshot {d}"));
    }
    if let Some(b) = st.restore.backup_uuid {
        parts.push(format!("backup {b}"));
    }
    if parts.is_empty() { "no restore point".into() } else { parts.join(", ") }
}

/// Run (or resume) a job's plan. `st.journal` holds what earlier attempts did.
pub async fn run<O: Ops, S: JobStore>(ops: &O, store: &S, st: &mut JobState) -> Outcome {
    let root = st.plan.target.root.clone();
    let r = Run { ops, root, classic: st.plan.target.instance.is_none(), job: st.id.to_string(), preset: st.plan.preset.is_some() };
    if !plan::verify(&st.plan) {
        return Outcome::Failed { error: "the plan was changed after it was confirmed".into() };
    }
    let total = st.plan.ops.len();
    let mut i = 0;
    let mut destructive_done = st.journal.iter().any(|e| e.done && st.plan.ops.get(e.op).is_some_and(Op::destructive));

    let fail = |error: String, st: &JobState, errors: Vec<String>| {
        if errors.is_empty() {
            Outcome::Failed { error }
        } else {
            Outcome::FailedDirty { error: format!("{error}; rolling back also failed, restore point: {}", restore_hint(st)), undo_errors: errors }
        }
    };

    while i < total {
        if st.journal.iter().any(|e| e.op == i && e.done) {
            i += 1;
            continue;
        }
        if store.cancel_requested().await {
            let errors = r.rollback(&st.journal).await;
            st.journal.clear();
            let _ = store.save(st).await;
            if !errors.is_empty() {
                return fail("cancelled".into(), st, errors);
            }
            return if destructive_done { Outcome::RolledBack } else { Outcome::Cancelled };
        }

        // consecutive pulls run together (≤ 3)
        let mut group = vec![i];
        if matches!(st.plan.ops[i], Op::Pull { .. }) {
            while group.len() < PARALLEL_PULLS
                && let Some(next) = group.last().map(|l| l + 1)
                && next < total
                && matches!(st.plan.ops[next], Op::Pull { .. })
                && !st.journal.iter().any(|e| e.op == next && e.done)
            {
                group.push(next);
            }
        }

        // a resumed instance install: let the reinstall finish before checking (the server is unavailable meanwhile)
        if let Op::InstanceCreate { slug, .. } = &st.plan.ops[i]
            && st.journal.iter().any(|e| e.op == i && !e.done)
        {
            let _ = ops.instance_wait(slug).await;
        }
        let mut error = None;
        for &g in &group {
            let op = &st.plan.ops[g];
            if let Err(e) = r.check_perms(op).await {
                error = Some(e);
                break;
            }
            for p in op.paths() {
                if let Err(e) = r.abs(p) {
                    error = Some(e);
                    break;
                }
            }
            if op.needs_offline() {
                match ops.running().await {
                    Ok(false) => {}
                    Ok(true) => error = Some("the server is running; stop it first or use \"Apply at next restart\"".into()),
                    Err(e) => error = Some(format!("could not check whether the server is running: {e}")),
                }
            }
        }
        if let Some(e) = error {
            let errors = r.rollback(&st.journal).await;
            let _ = store.save(st).await;
            return fail(e, st, errors);
        }

        // journal "started" so a restart knows a half-done op is ours
        let resumed: Vec<bool> = group.iter().map(|g| st.journal.iter().any(|e| e.op == *g && !e.done)).collect();
        for &g in &group {
            if !st.journal.iter().any(|e| e.op == g) {
                st.journal.push(Entry { op: g, done: false, undo: vec![] });
            }
        }
        st.current = Some(st.plan.ops[i].label());
        let _ = store.save(st).await;

        let results: Vec<Result<Vec<Undo>, (String, Vec<Undo>)>> = if group.len() > 1 {
            let futs = group.iter().zip(&resumed).map(|(g, res)| r.pull(&st.plan.ops[*g], *res));
            futures_util::future::join_all(futs).await
        } else {
            let op = st.plan.ops[i].clone();
            vec![r.exec(i, &op, st, resumed[0]).await]
        };

        let mut failed = None;
        for (g, res) in group.iter().zip(results) {
            let entry = st.journal.iter_mut().find(|e| e.op == *g).expect("journal entry was pushed above");
            match res {
                Ok(undo) => {
                    entry.done = true;
                    entry.undo = undo;
                    if let Op::Pull { size, .. } = &st.plan.ops[*g] {
                        st.bytes_done += size;
                    }
                    if st.plan.ops[*g].destructive() {
                        destructive_done = true;
                    }
                }
                Err((msg, partial)) => {
                    entry.undo = partial;
                    failed.get_or_insert(msg);
                }
            }
        }
        st.step = st.journal.iter().filter(|e| e.done).count();
        let _ = store.save(st).await;
        if let Some(msg) = failed {
            let errors = r.rollback(&st.journal).await;
            let _ = store.save(st).await;
            return fail(msg, st, errors);
        }
        i = group.last().map_or(i, |l| l + 1);
    }
    st.current = None;
    let _ = store.save(st).await;
    Outcome::Succeeded
}

/// Undo a finished job (the "Roll back" button, within 14 days): its journal in reverse.
pub async fn rollback_finished<O: Ops>(ops: &O, original: &JobState) -> Result<(), String> {
    let r = Run {
        ops,
        root: original.plan.target.root.clone(),
        classic: original.plan.target.instance.is_none(),
        job: original.id.to_string(),
        preset: original.plan.preset.is_some(),
    };
    let errors = r.rollback(&original.journal).await;
    if errors.is_empty() { Ok(()) } else { Err(format!("{}; restore point: {}", errors.join("; "), restore_hint(original))) }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::market::{
        Category, Hashes, Provider,
        engine::{
            compat::tests::ver,
            plan::{self, Facts, FileFact, tests as pt},
            resolve::{Node, Resolution},
        },
    };
    use sha2::{Digest, Sha512};
    use std::sync::{
        Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    };

    #[derive(Default)]
    pub struct Fake {
        pub files: Mutex<BTreeMap<String, Vec<u8>>>,
        pub dirs: Mutex<std::collections::BTreeSet<String>>,
        pub urls: BTreeMap<String, Vec<u8>>,
        /// fail the n-th mutating call (1-based), 0 = never
        pub fail_at: AtomicUsize,
        pub calls: AtomicUsize,
        pub writes: Mutex<Vec<String>>,
        pub denied: Mutex<Vec<String>>,
        pub running: AtomicBool,
        /// last `preset_index` call (the applied version)
        pub preset_rows: Mutex<Option<String>>,
        /// every fingerprint algorithm asked for, in order
        pub algos: Mutex<Vec<HashAlgo>>,
    }

    pub fn sha512(b: &[u8]) -> String {
        hex::encode(Sha512::digest(b))
    }

    pub fn md5hex(b: &[u8]) -> String {
        format!("{:x}", md5::compute(b))
    }

    impl Fake {
        pub fn tick(&self, path: &str) -> anyhow::Result<()> {
            self.writes.lock().unwrap().push(path.to_string());
            let n = self.calls.fetch_add(1, Ordering::SeqCst) + 1;
            if self.fail_at.load(Ordering::SeqCst) == n {
                anyhow::bail!("injected failure at call {n}");
            }
            Ok(())
        }
        pub fn tree(&self) -> BTreeMap<String, Vec<u8>> {
            self.files.lock().unwrap().clone()
        }
        fn exists(&self, p: &str) -> bool {
            self.files.lock().unwrap().contains_key(p) || self.dirs.lock().unwrap().contains(p) || self.files.lock().unwrap().keys().any(|k| k.starts_with(&format!("{p}/")))
        }
        fn move_prefix(&self, from: &str, to: &str, copy: bool) {
            let mut f = self.files.lock().unwrap();
            let keys: Vec<String> = f.keys().filter(|k| *k == from || k.starts_with(&format!("{from}/"))).cloned().collect();
            for k in keys {
                let v = if copy { f.get(&k).cloned().unwrap() } else { f.remove(&k).unwrap() };
                f.insert(format!("{to}{}", &k[from.len()..]), v);
            }
        }
    }

    #[async_trait::async_trait]
    impl Ops for Fake {
        async fn permission(&self, p: &str) -> Result<(), String> {
            if self.denied.lock().unwrap().iter().any(|d| d == p) { Err(format!("missing {p}")) } else { Ok(()) }
        }
        async fn running(&self) -> anyhow::Result<bool> {
            Ok(self.running.load(Ordering::SeqCst))
        }
        async fn stat(&self, abs: &str) -> anyhow::Result<Option<Stat>> {
            if let Some(v) = self.files.lock().unwrap().get(abs) {
                return Ok(Some(Stat { size: v.len() as u64, dir: false }));
            }
            Ok(self.exists(abs).then_some(Stat { size: 0, dir: true }))
        }
        async fn pull(&self, url: &str, dir: &str, name: &str) -> anyhow::Result<()> {
            let to = format!("{dir}/{name}");
            self.tick(&to)?;
            let data = self.urls.get(url).cloned().ok_or_else(|| anyhow::anyhow!("404"))?;
            self.files.lock().unwrap().insert(to, data);
            Ok(())
        }
        async fn fingerprint(&self, abs: &str, algo: HashAlgo) -> anyhow::Result<Option<String>> {
            self.algos.lock().unwrap().push(algo);
            Ok(self.files.lock().unwrap().get(abs).map(|b| match algo {
                HashAlgo::Sha512 => sha512(b),
                HashAlgo::Sha1 => hex::encode(<sha1::Sha1 as Digest>::digest(b)),
                HashAlgo::Md5 => md5hex(b),
            }))
        }
        async fn delete(&self, abs: &str) -> anyhow::Result<()> {
            self.writes.lock().unwrap().push(abs.to_string());
            self.files.lock().unwrap().retain(|k, _| k != abs && !k.starts_with(&format!("{abs}/")));
            self.dirs.lock().unwrap().retain(|k| k != abs && !k.starts_with(&format!("{abs}/")));
            Ok(())
        }
        async fn trash(&self, abs: &str) -> anyhow::Result<()> {
            self.tick(abs)?;
            self.delete(abs).await
        }
        async fn copy(&self, from: &str, to: &str) -> anyhow::Result<()> {
            self.tick(to)?;
            self.move_prefix(from, to, true);
            Ok(())
        }
        async fn rename(&self, from: &str, to: &str) -> anyhow::Result<bool> {
            self.tick(to)?;
            if self.exists(to) || !self.exists(from) {
                return Ok(false);
            }
            self.move_prefix(from, to, false);
            Ok(true)
        }
        async fn mkdir(&self, abs: &str) -> anyhow::Result<()> {
            self.tick(abs)?;
            self.dirs.lock().unwrap().insert(abs.to_string());
            Ok(())
        }
        async fn read_text(&self, abs: &str, _max: u64) -> anyhow::Result<Option<String>> {
            Ok(self.files.lock().unwrap().get(abs).map(|b| String::from_utf8_lossy(b).into_owned()))
        }
        async fn write_text(&self, abs: &str, text: &str) -> anyhow::Result<()> {
            self.tick(abs)?;
            self.files.lock().unwrap().insert(abs.to_string(), text.as_bytes().to_vec());
            Ok(())
        }
        async fn decompress(&self, dir: &str, _file: &str) -> anyhow::Result<()> {
            self.tick(dir)?;
            Ok(())
        }
        async fn backup_start(&self, _ignored: &[String]) -> anyhow::Result<uuid::Uuid> {
            self.tick("backup")?;
            Ok(uuid::Uuid::nil())
        }
        async fn backup_wait(&self, _b: uuid::Uuid) -> anyhow::Result<()> {
            Ok(())
        }
        async fn index(&self, _m: &Manifest) -> anyhow::Result<()> {
            Ok(())
        }
        async fn instance_install(&self, slug: &str, meta: &str) -> anyhow::Result<()> {
            let root = format!("/instances/{slug}");
            self.tick(&format!("{root}/.h0/instance.json"))?;
            self.files.lock().unwrap().insert(format!("{root}/.h0/instance.json"), meta.as_bytes().to_vec());
            self.tick("/.h0/install")?;
            self.files.lock().unwrap().insert("/.h0/install".into(), format!("{slug}\n").into_bytes());
            // the installer: server jar, completed instance.json, queue marker removed
            self.files.lock().unwrap().insert(format!("{root}/server.jar"), b"jar".to_vec());
            self.files.lock().unwrap().remove("/.h0/install");
            Ok(())
        }
        async fn instance_wait(&self, slug: &str) -> anyhow::Result<()> {
            if self.files.lock().unwrap().contains_key(&format!("/instances/{slug}/server.jar")) { Ok(()) } else { anyhow::bail!("not installed") }
        }
        async fn instance_drop(&self, slug: &str) -> anyhow::Result<()> {
            self.delete(&format!("/instances/{slug}")).await?;
            self.files.lock().unwrap().remove("/.h0/install");
            Ok(())
        }
        async fn preset_index(&self, applied: Option<&crate::market::presets::applied::Applied>) -> anyhow::Result<()> {
            *self.preset_rows.lock().unwrap() = applied.map(|a| a.version.clone());
            Ok(())
        }
    }

    #[derive(Default)]
    pub struct MemStore {
        pub saves: AtomicUsize,
        pub cancel_after_saves: AtomicUsize,
    }

    #[async_trait::async_trait]
    impl JobStore for MemStore {
        async fn save(&self, _st: &JobState) -> anyhow::Result<()> {
            self.saves.fetch_add(1, Ordering::SeqCst);
            Ok(())
        }
        async fn cancel_requested(&self) -> bool {
            let n = self.cancel_after_saves.load(Ordering::SeqCst);
            n != 0 && self.saves.load(Ordering::SeqCst) >= n
        }
    }

    const ROOT: &str = "/instances/sv";

    pub fn version_with(id: &str, content: &[u8]) -> crate::market::Version {
        let mut v = ver(id, &["paper"], &["1.21.4"], "release", "x");
        v.files[0].hashes = Hashes { sha512: Some(sha512(content)), sha256: None, sha1: None, md5: None };
        v.files[0].size = content.len() as i64;
        v
    }

    /// An update of `a` (old file stays until the new one is verified) + a new plugin `b`.
    fn scenario() -> (Fake, JobState) {
        let mut fake = Fake::default();
        let a2 = version_with("a2", b"A2");
        let b1 = version_with("b1", b"B1");
        fake.urls.insert(a2.files[0].url.clone(), b"A2".to_vec());
        fake.urls.insert(b1.files[0].url.clone(), b"B1".to_vec());
        fake.files.lock().unwrap().insert(format!("{ROOT}/plugins/a1.jar"), b"A1".to_vec());
        fake.files.lock().unwrap().insert(format!("{ROOT}/config.yml"), b"keep".to_vec());
        fake.files.lock().unwrap().insert("/instances/other/plugins/x.jar".into(), b"other".to_vec());
        let mut facts = Facts { backup: Ok(()), ..Default::default() };
        facts.existing.insert("plugins/a1.jar".into(), FileFact { size: 2, dir: false, sha1: None, sha512: Some(sha512(b"A1")), md5: None });
        facts.manifest.items.push(crate::market::engine::manifest::Item {
            category: "plugin".into(),
            provider: "modrinth".into(),
            project_id: "a".into(),
            version_id: "a1".into(),
            version_number: "a1".into(),
            path: "plugins/a1.jar".into(),
            sha512: Some(sha512(b"A1")),
            sha1: None,
            size: 2,
            origin: "marketplace".into(),
            pinned: false,
            installed_at: String::new(),
            job_id: None,
            required_by: vec![],
        });
        let manifest_text = facts.manifest.to_text();
        fake.files.lock().unwrap().insert(format!("{ROOT}/.h0/content.json"), manifest_text.into_bytes());
        let node = |p: &str, v| Node { category: Category::Plugin, provider: Provider::Modrinth, project_id: p.into(), version: v, required_by: vec![], root: true };
        let res = Resolution { nodes: vec![node("a", a2), node("b", b1)], ..Default::default() };
        let plan = plan::build_files(pt::plan_for("update", pt::target(Some("sv"), "paper")), &res, &facts, &[]);
        assert!(plan.blocked.is_none(), "{:?}", plan.blocked);
        let st = JobState {
            id: uuid::Uuid::from_u128(7),
            plan,
            journal: vec![],
            step: 0,
            bytes_done: 0,
            current: None,
            restore: RestoreState::default(),
            user: uuid::Uuid::nil(),
        };
        (fake, st)
    }

    /// Files outside the restore/staging folders (what the user sees).
    pub fn visible(t: &BTreeMap<String, Vec<u8>>) -> BTreeMap<String, Vec<u8>> {
        t.iter().filter(|(k, _)| !k.contains("/.h0/restore/") && !k.contains("/.h0/staging/")).map(|(k, v)| (k.clone(), v.clone())).collect()
    }

    #[tokio::test]
    async fn happy_path_and_never_outside_root() {
        let (fake, mut st) = scenario();
        let out = run(&fake, &MemStore::default(), &mut st).await;
        assert_eq!(out, Outcome::Succeeded);
        let t = fake.tree();
        assert_eq!(t.get(&format!("{ROOT}/plugins/a2.jar")).unwrap(), b"A2");
        assert_eq!(t.get(&format!("{ROOT}/plugins/b1.jar")).unwrap(), b"B1");
        assert!(!t.contains_key(&format!("{ROOT}/plugins/a1.jar")));
        assert_eq!(t.get(&format!("{ROOT}/.h0/restore/{}/plugins/a1.jar", st.id)).unwrap(), b"A1");
        let m = Manifest::parse(Some(&String::from_utf8_lossy(t.get(&format!("{ROOT}/.h0/content.json")).unwrap()))).unwrap();
        assert_eq!(m.items.iter().map(|i| i.path.as_str()).collect::<Vec<_>>(), vec!["plugins/a2.jar", "plugins/b1.jar"]);
        assert_eq!(st.step, st.plan.ops.len());
        // create/replace never writes outside the target root
        for w in fake.writes.lock().unwrap().iter() {
            assert!(paths::under_root(w, ROOT), "wrote outside the target: {w}");
        }
        assert_eq!(t.get("/instances/other/plugins/x.jar").unwrap(), b"other");
        // the finished job can be rolled back to exactly the state before
        let (before_fake, _) = scenario();
        rollback_finished(&fake, &st).await.unwrap();
        assert_eq!(visible(&fake.tree()), visible(&before_fake.tree()));
    }

    /// A file with only an md5 (ATLauncher, some CurseForge files) is verified by md5; a mismatch is deleted.
    #[tokio::test]
    async fn md5_only_file_is_verified_by_md5() {
        for (served, ok) in [(&b"M1"[..], true), (&b"EV"[..], false)] {
            let mut fake = Fake::default();
            let mut v = ver("m1", &["paper"], &["1.21.4"], "release", "x");
            v.files[0].hashes = Hashes { md5: Some(md5hex(b"M1")), ..Default::default() };
            v.files[0].size = 2;
            fake.urls.insert(v.files[0].url.clone(), served.to_vec());
            let node = Node { category: Category::Plugin, provider: Provider::Modrinth, project_id: "m".into(), version: v, required_by: vec![], root: true };
            let res = Resolution { nodes: vec![node], ..Default::default() };
            let plan = plan::build_files(pt::plan_for("install", pt::target(Some("sv"), "paper")), &res, &Facts { backup: Ok(()), ..Default::default() }, &[]);
            assert!(plan.blocked.is_none(), "{:?}", plan.blocked);
            let mut st = JobState {
                id: uuid::Uuid::from_u128(9),
                plan,
                journal: vec![],
                step: 0,
                bytes_done: 0,
                current: None,
                restore: RestoreState::default(),
                user: uuid::Uuid::nil(),
            };
            let out = run(&fake, &MemStore::default(), &mut st).await;
            assert!(fake.algos.lock().unwrap().iter().all(|a| *a == HashAlgo::Md5), "{:?}", fake.algos.lock().unwrap());
            let present = fake.tree().contains_key(&format!("{ROOT}/plugins/m1.jar"));
            if ok {
                assert_eq!(out, Outcome::Succeeded);
                assert!(present);
            } else {
                assert!(matches!(out, Outcome::Failed { .. }), "{out:?}");
                assert!(!present);
            }
        }
    }

    #[tokio::test]
    async fn failure_at_each_op_restores_the_exact_prior_state() {
        let (probe, mut st0) = scenario();
        assert_eq!(run(&probe, &MemStore::default(), &mut st0).await, Outcome::Succeeded);
        let calls = probe.calls.load(Ordering::SeqCst);
        assert!(calls >= 5);
        for n in 1..=calls {
            let (fake, mut st) = scenario();
            let before = visible(&fake.tree());
            fake.fail_at.store(n, Ordering::SeqCst);
            let out = run(&fake, &MemStore::default(), &mut st).await;
            assert!(matches!(out, Outcome::Failed { .. }), "call {n}: {out:?}");
            assert_eq!(visible(&fake.tree()), before, "state differs after a failure at call {n}");
        }
    }

    #[tokio::test]
    async fn hash_mismatch_deletes_the_file() {
        let (mut fake, mut st) = scenario();
        let url = match &st.plan.ops[0] {
            Op::Pull { url, .. } => url.clone(),
            _ => unreachable!(),
        };
        fake.urls.insert(url, b"tampered".to_vec());
        let before = visible(&fake.tree());
        let out = run(&fake, &MemStore::default(), &mut st).await;
        assert!(matches!(&out, Outcome::Failed { error } if error.contains("checksum")), "{out:?}");
        assert_eq!(visible(&fake.tree()), before);
    }

    #[tokio::test]
    async fn resume_after_restart_skips_finished_ops() {
        // a panel restart leaves the journal: both pulls done, the snapshot started but not finished
        let (fake, mut st) = scenario();
        let store = MemStore::default();
        let r = Run { ops: &fake, root: ROOT.into(), classic: false, job: st.id.to_string(), preset: false };
        let mut journal = vec![];
        for (i, op) in st.plan.ops.iter().enumerate().take(2) {
            let undo = r.pull(op, false).await.unwrap();
            journal.push(Entry { op: i, done: true, undo });
        }
        // the third op (snapshot) was started but not finished
        journal.push(Entry { op: 2, done: false, undo: vec![] });
        st.journal = journal;
        let calls_before = fake.calls.load(Ordering::SeqCst);
        assert_eq!(run(&fake, &store, &mut st).await, Outcome::Succeeded);
        // no second download happened
        let pulls_after = fake.writes.lock().unwrap().iter().skip(calls_before).filter(|w| w.ends_with("a2.jar") || w.ends_with("b1.jar")).count();
        assert_eq!(pulls_after, 0);
        assert!(fake.tree().contains_key(&format!("{ROOT}/plugins/a2.jar")));
        assert!(!fake.tree().contains_key(&format!("{ROOT}/plugins/a1.jar")));
    }

    #[tokio::test]
    async fn resumed_pull_with_partial_file_is_redone() {
        let (fake, mut st) = scenario();
        let to = match &st.plan.ops[0] {
            Op::Pull { to, .. } => format!("{ROOT}/{to}"),
            _ => unreachable!(),
        };
        fake.files.lock().unwrap().insert(to.clone(), b"part".to_vec());
        st.journal.push(Entry { op: 0, done: false, undo: vec![] });
        assert_eq!(run(&fake, &MemStore::default(), &mut st).await, Outcome::Succeeded);
        assert_ne!(fake.tree().get(&to).unwrap(), b"part");
        // a file that appears without a journal entry is never overwritten
        let (fake, mut st) = scenario();
        fake.files.lock().unwrap().insert(to.clone(), b"user file".to_vec());
        assert!(matches!(run(&fake, &MemStore::default(), &mut st).await, Outcome::Failed { .. }));
        assert_eq!(fake.tree().get(&to).unwrap(), b"user file");
    }

    #[tokio::test]
    async fn cancel_before_destructive_undoes_adds() {
        let (fake, mut st) = scenario();
        let before = visible(&fake.tree());
        let store = MemStore::default();
        store.cancel_after_saves.store(3, Ordering::SeqCst); // after the pull group saved
        let out = run(&fake, &store, &mut st).await;
        assert_eq!(out, Outcome::Cancelled);
        assert_eq!(visible(&fake.tree()), before);
    }

    #[tokio::test]
    async fn permission_loss_and_running_server_stop_the_job() {
        let (fake, mut st) = scenario();
        fake.denied.lock().unwrap().push("files.delete".into());
        let before = visible(&fake.tree());
        let out = run(&fake, &MemStore::default(), &mut st).await;
        assert!(matches!(&out, Outcome::Failed { error } if error.contains("files.delete")), "{out:?}");
        assert_eq!(visible(&fake.tree()), before);
        let (fake, mut st) = scenario();
        fake.running.store(true, Ordering::SeqCst);
        let out = run(&fake, &MemStore::default(), &mut st).await;
        assert!(matches!(&out, Outcome::Failed { error } if error.contains("running")), "{out:?}");
        assert_eq!(visible(&fake.tree()), before);
    }

    #[tokio::test]
    async fn changed_plan_and_missing_restore_point_are_refused() {
        let (fake, mut st) = scenario();
        if let Some(Op::Pull { url, .. }) = st.plan.ops.first_mut() {
            *url = "https://cdn.modrinth.com/other.jar".into();
        }
        assert!(matches!(run(&fake, &MemStore::default(), &mut st).await, Outcome::Failed { error } if error.contains("changed")));
        // replace_requires_restore_point: a remove without its snapshot never runs
        let (fake, mut st) = scenario();
        st.plan.ops.retain(|o| !matches!(o, Op::Snapshot { .. }));
        st.plan = plan::seal(st.plan.clone());
        let before = visible(&fake.tree());
        let out = run(&fake, &MemStore::default(), &mut st).await;
        assert!(matches!(&out, Outcome::Failed { error } if error.contains("restore point")), "{out:?}");
        assert_eq!(visible(&fake.tree()), before);
    }
}
