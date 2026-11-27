//! Install plans (MARKETPLACE_PLAN.md §5 "The plan object", §7 strategies, §8.4 restore points). A plan is built
//! server-side from catalog data only (never from client URLs or paths), shown to the user, and bound to its
//! `sha256` (canonical JSON). The runner executes exactly these ops.
//!
//! Whitelisted ops: `backup`, `mkdir`, `pull`, `snapshot`, `remove`, `stash`, `properties_set`, `extract`,
//! `move_many`, `record`, `cleanup`; v0.8 (presets) adds `instance_create`, `write_text` and `preset_record`.
//! No exec op exists. Paths are relative to the target root and may contain the
//! `{job}` placeholder only under `.h0/restore/` and `.h0/staging/`.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use utoipa::ToSchema;

use crate::market::{Category, Hashes, Version, curation::FlagMatch};

use super::{
    archive::{self, Report},
    pack::PackSource,
    compat::{Fix, Profile, software_name},
    manifest::{self, Manifest},
    paths::{self, JOB},
    resolve::Resolution,
};

/// A snapshot bigger than this needs a core backup instead (§8.4).
pub const SNAPSHOT_LIMIT: u64 = 2 * 1024 * 1024 * 1024;
pub const PLAN_TTL_SECS: u64 = 600;
pub const MAX_OPS: usize = 25_000;
/// Moves per `move_many` op (one Wings rename call each).
pub const MOVE_CHUNK: usize = 500;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct ItemRef {
    pub category: String,
    pub provider: String,
    pub project_id: String,
    pub version_id: String,
    pub version_number: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
pub struct MovePair {
    pub from: String,
    pub to: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum Op {
    /// Core backup of the target (instance-only on multi-instance servers).
    Backup { ignored_files: Vec<String>, reason: String },
    Mkdir { path: String },
    /// Wings downloads `url` to `to`; then size + hash are checked (a mismatch deletes the file and fails the job).
    Pull { url: String, to: String, size: i64, hash: Hashes, item: Option<ItemRef> },
    /// Copy each existing path into `.h0/restore/{job}/<path>` (missing paths are remembered as missing).
    Snapshot { paths: Vec<String> },
    /// Move to the core trash (permanent delete when the server has no trash; the snapshot holds a copy).
    Remove { path: String, reason: String },
    /// Rename a path into `.h0/restore/{job}/<path>` (used for whole worlds, too big to copy).
    Stash { path: String, reason: String },
    /// Merge keys into a `.properties` file; unknown keys and comments are kept.
    PropertiesSet { path: String, set: BTreeMap<String, String> },
    /// Wings `files/decompress` of a staged archive into a fresh staging folder (archive inspected first).
    Extract { archive: String, into: String },
    /// Renames within the root; targets never exist (existing ones were snapshotted and removed before).
    MoveMany { moves: Vec<MovePair> },
    /// Write the manifest (`.h0/content.json`) and the DB index.
    Record { add: Vec<manifest::Item>, remove: Vec<String>, modpack: Option<manifest::Modpack> },
    /// Permanently delete a staging folder.
    Cleanup { path: String },
    /// v0.8: create the target instance (ADR 0007): `instances/<slug>/.h0/instance.json`, the `/.h0/install` queue
    /// marker and a non-truncating reinstall (`truncate_directory: false`), then wait until the installer finished.
    /// Never activates the instance. The target root of the plan is `/instances/<slug>`.
    InstanceCreate { slug: String, name: String, software: String, version: String },
    /// v0.8: write a validated text file from a preset. `mode` = `replace` | `merge-yaml` | `merge-json` |
    /// `merge-properties`. `expect` = sha256 of the file as the plan saw it (None = it must not exist), so a file
    /// changed since the review is never overwritten; `fresh` = inside an instance this job created.
    WriteText {
        path: String,
        mode: String,
        content: String,
        expect: Option<String>,
        #[serde(default)]
        fresh: bool,
    },
    /// v0.8: write `.h0/preset.json` (which preset version the target carries, with the sha256 of every file the
    /// preset wrote, to detect user edits on update) and the `h0_market_preset_applications` index row.
    PresetRecord { applied: crate::market::presets::applied::Applied },
}

impl Op {
    /// Ops that change or remove something that existed before the job (cancel stops being a plain cancel here).
    pub fn destructive(&self) -> bool {
        match self {
            Op::Remove { .. } | Op::Stash { .. } | Op::PropertiesSet { .. } => true,
            Op::WriteText { expect, fresh, .. } => expect.is_some() && !fresh,
            _ => false,
        }
    }

    /// Ops that can't run while the server is up: destructive ones and the instance install (a reinstall stops a
    /// running server and kills it after 30 s, ADR 0007).
    pub fn needs_offline(&self) -> bool {
        self.destructive() || matches!(self, Op::InstanceCreate { .. })
    }

    /// The core permission the equivalent client route checks (backend/src/routes/api/client/servers/_server_/
    /// files/*.rs and backups/mod.rs @ release-1.2.9).
    pub fn permissions(&self) -> &'static [&'static str] {
        match self {
            Op::Backup { .. } => &["backups.create"],
            Op::Mkdir { .. } | Op::Pull { .. } | Op::Snapshot { .. } | Op::Record { .. } => &["files.create"],
            Op::Remove { .. } | Op::Cleanup { .. } => &["files.delete"],
            Op::Stash { .. } | Op::MoveMany { .. } => &["files.update", "files.create"],
            Op::PropertiesSet { .. } => &["files.create"],
            Op::Extract { .. } => &["files.archive"],
            // the SPA's instance install: files/write (files.create) + settings/install (settings.install)
            Op::InstanceCreate { .. } => &["files.create", "settings.install"],
            Op::WriteText { .. } | Op::PresetRecord { .. } => &["files.create"],
        }
    }

    pub fn label(&self) -> String {
        match self {
            Op::Backup { .. } => "Backing up".into(),
            Op::Mkdir { path } => format!("Creating {path}"),
            Op::Pull { to, .. } => format!("Downloading {to}"),
            Op::Snapshot { .. } => "Saving a restore point".into(),
            Op::Remove { path, .. } => format!("Removing {path}"),
            Op::Stash { path, .. } => format!("Setting {path} aside"),
            Op::PropertiesSet { path, .. } => format!("Updating {path}"),
            Op::Extract { .. } => "Unpacking".into(),
            Op::MoveMany { moves } => format!("Moving {} files into place", moves.len()),
            Op::Record { .. } => "Recording what was installed".into(),
            Op::Cleanup { .. } => "Cleaning up".into(),
            Op::InstanceCreate { name, .. } => format!("Creating the instance {name}"),
            Op::WriteText { path, .. } => format!("Writing {path}"),
            Op::PresetRecord { .. } => "Recording the preset".into(),
        }
    }

    /// Every path this op touches (relative, may hold `{job}`), for the guard.
    pub fn paths(&self) -> Vec<&str> {
        match self {
            Op::Backup { .. } | Op::Record { .. } | Op::InstanceCreate { .. } | Op::PresetRecord { .. } => vec![],
            Op::WriteText { path, .. } => vec![path],
            Op::Mkdir { path } | Op::Remove { path, .. } | Op::Stash { path, .. } | Op::Cleanup { path } => vec![path],
            Op::Pull { to, .. } => vec![to],
            Op::Snapshot { paths } => paths.iter().map(String::as_str).collect(),
            Op::PropertiesSet { path, .. } => vec![path],
            Op::Extract { archive, into } => vec![archive, into],
            Op::MoveMany { moves } => moves.iter().flat_map(|m| [m.from.as_str(), m.to.as_str()]).collect(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct PlanTarget {
    pub instance: Option<String>,
    pub root: String,
    /// Instance name (or server name for a classic server), for messages and the typed confirmation.
    pub name: String,
    pub profile: Profile,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema, Default)]
pub struct Summary {
    pub download_bytes: i64,
    pub adds: i64,
    pub replaces: i64,
    pub removes: i64,
    pub needs_restart: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct RestorePoint {
    /// `snapshot` | `backup` | `both` | `none`.
    pub kind: String,
    pub paths: Vec<String>,
    pub reason: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct PlanItem {
    pub category: String,
    pub provider: String,
    pub project_id: String,
    pub version_id: String,
    pub version_number: String,
    pub title: Option<String>,
    pub required_by: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Warning {
    pub code: String,
    pub text: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct ConflictOut {
    pub text: String,
    pub items: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Blocked {
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct OptionalDep {
    pub project_id: String,
    pub required_by: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct IncompatibleOut {
    pub project_id: String,
    pub reasons: Vec<String>,
    pub fixes: Vec<serde_json::Value>,
}

/// v0.8: the preset a `preset_create` / `preset_apply` plan applies.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct PlanPreset {
    pub id: uuid::Uuid,
    pub slug: String,
    pub name: String,
    pub version_id: uuid::Uuid,
    pub version: String,
    /// `create` | `replace` | `update`.
    pub mode: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Plan {
    pub sha256: String,
    /// `install` | `update` | `remove` | `modpack` | `world`.
    pub kind: String,
    pub server: uuid::Uuid,
    pub user: uuid::Uuid,
    pub created_at: String,
    pub target: PlanTarget,
    pub summary: Summary,
    pub restore_point: RestorePoint,
    pub ops: Vec<Op>,
    pub items: Vec<PlanItem>,
    pub warnings: Vec<Warning>,
    pub conflicts: Vec<ConflictOut>,
    pub blocked: Option<Blocked>,
    /// Optional dependencies offered (pass their ids in `options.include_optional`).
    #[serde(default)]
    pub optional: Vec<OptionalDep>,
    /// Requested items that can't go on this target, with fix-it options (§13 #5).
    #[serde(default)]
    pub incompatible: Vec<IncompatibleOut>,
    /// v0.8 preset plans only (skipped when empty, so v0.7 plans keep their sha).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<PlanPreset>,
}

/// Files and state the route looked up before building (all paths relative to the target root).
#[derive(Clone, Debug)]
pub struct Facts {
    /// Existing paths that matter for this plan: size, directory flag, and fingerprints when computed.
    pub existing: BTreeMap<String, FileFact>,
    pub manifest: Manifest,
    /// `Ok` when a core backup can be made; `Err(reason)` otherwise (no slot, no backup configuration).
    pub backup: Result<(), String>,
    /// `ignored_files` for an instance-only core backup (empty on a classic server).
    pub backup_ignored: Vec<String>,
    /// The server is running now (adds still apply; everything else needs a stop or "apply at next restart").
    pub running: bool,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct FileFact {
    pub size: u64,
    pub dir: bool,
    pub sha1: Option<String>,
    pub sha512: Option<String>,
    /// Only fingerprinted for files whose provider gives nothing better than md5.
    pub md5: Option<String>,
}

impl FileFact {
    /// The strongest digest both sides know decides: sha512 › sha1 › md5.
    fn same(&self, h: &Hashes) -> bool {
        match (&self.sha512, &h.sha512, &self.sha1, &h.sha1, &self.md5, &h.md5) {
            (Some(a), Some(b), ..) => a == b,
            (_, _, Some(a), Some(b), ..) => a == b,
            (.., Some(a), Some(b)) => a == b,
            _ => false,
        }
    }
}

impl Default for Facts {
    fn default() -> Self {
        Self { existing: BTreeMap::new(), manifest: Manifest::default(), backup: Ok(()), backup_ignored: vec![], running: false }
    }
}

/* ---------------- canonical JSON + sha ---------------- */

pub fn sort_value(v: &serde_json::Value) -> serde_json::Value {
    match v {
        serde_json::Value::Object(m) => {
            let sorted: BTreeMap<&String, serde_json::Value> = m.iter().map(|(k, v)| (k, sort_value(v))).collect();
            let mut out = serde_json::Map::new();
            for (k, v) in sorted {
                out.insert(k.clone(), v);
            }
            serde_json::Value::Object(out)
        }
        serde_json::Value::Array(a) => serde_json::Value::Array(a.iter().map(sort_value).collect()),
        other => other.clone(),
    }
}

/// Canonical JSON (object keys sorted, no whitespace) of the plan with `sha256` blanked.
pub fn canonical(plan: &Plan) -> String {
    let mut p = plan.clone();
    p.sha256 = String::new();
    let v = serde_json::to_value(&p).unwrap_or(serde_json::Value::Null);
    serde_json::to_string(&sort_value(&v)).unwrap_or_default()
}

pub fn compute_sha(plan: &Plan) -> String {
    hex::encode(Sha256::digest(canonical(plan).as_bytes()))
}

pub fn seal(mut plan: Plan) -> Plan {
    plan.sha256 = compute_sha(&plan);
    plan
}

/// The plan still is exactly what was sealed (refuses a tampered or changed plan).
pub fn verify(plan: &Plan) -> bool {
    !plan.sha256.is_empty() && compute_sha(plan) == plan.sha256
}

/* ---------------- helpers ---------------- */

pub fn new_plan(kind: &str, server: uuid::Uuid, user: uuid::Uuid, target: PlanTarget, now: &str) -> Plan {
    Plan {
        sha256: String::new(),
        kind: kind.into(),
        server,
        user,
        created_at: now.into(),
        target,
        summary: Summary::default(),
        restore_point: RestorePoint { kind: "none".into(), paths: vec![], reason: None },
        ops: vec![],
        items: vec![],
        warnings: vec![],
        conflicts: vec![],
        blocked: None,
        optional: vec![],
        incompatible: vec![],
        preset: None,
    }
}

pub(crate) fn warn(plan: &mut Plan, code: &str, text: impl Into<String>) {
    plan.warnings.push(Warning { code: code.into(), text: text.into() });
}

pub(crate) fn block(plan: &mut Plan, reason: impl Into<String>) {
    if plan.blocked.is_none() {
        plan.blocked = Some(Blocked { reason: reason.into() });
    }
}

/// Where a category's files go: `plugins`, `mods`, `<level-name>/datapacks`.
pub fn content_dir(category: Category, level_name: &str) -> Option<String> {
    match category {
        Category::Plugin => Some("plugins".into()),
        Category::Mod => Some("mods".into()),
        Category::Datapack => Some(format!("{level_name}/datapacks")),
        _ => None,
    }
}

/// `level-name` from server.properties text, validated (a relative path that passes the guard), default `world`.
pub fn level_name(properties: Option<&str>) -> String {
    let raw = properties.and_then(|t| properties_get(t, "level-name")).unwrap_or_default();
    match paths::guard(&raw, true, None) {
        Ok(p) if !p.contains(JOB) && p.split('/').count() <= 3 => p,
        _ => "world".into(),
    }
}

/// Value of `key` in a `.properties` text (first uncommented `key=value` or `key:value`), unescaped.
pub fn properties_get(text: &str, key: &str) -> Option<String> {
    for line in text.lines() {
        let l = line.trim_start();
        if l.starts_with('#') || l.starts_with('!') {
            continue;
        }
        if let Some((k, v)) = split_property(l)
            && k == key
        {
            return Some(unescape(v.trim_start()));
        }
    }
    None
}

fn split_property(l: &str) -> Option<(&str, &str)> {
    let i = l.find(['=', ':'])?;
    Some((l[..i].trim_end(), &l[i + 1..]))
}

fn unescape(v: &str) -> String {
    let mut out = String::new();
    let mut esc = false;
    for c in v.chars() {
        if esc {
            out.push(c);
            esc = false;
        } else if c == '\\' {
            esc = true;
        } else {
            out.push(c);
        }
    }
    out
}

fn escape(v: &str) -> String {
    let mut out = String::new();
    for c in v.chars() {
        if matches!(c, '\\' | ':' | '=') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

/// Merge `set` into a `.properties` text: existing keys are replaced in place, missing ones appended, every other
/// line kept as is. Values with line breaks are refused by the plan builder before this runs.
pub fn properties_merge(text: &str, set: &BTreeMap<String, String>) -> String {
    let mut done: BTreeSet<&str> = BTreeSet::new();
    let mut out: Vec<String> = vec![];
    for line in text.lines() {
        let l = line.trim_start();
        if !l.starts_with('#')
            && !l.starts_with('!')
            && let Some((k, _)) = split_property(l)
            && let Some(v) = set.get(k)
            && !done.contains(k)
        {
            out.push(format!("{k}={}", escape(v)));
            done.insert(k);
            continue;
        }
        out.push(line.to_string());
    }
    for (k, v) in set {
        if !done.contains(k.as_str()) {
            out.push(format!("{k}={}", escape(v)));
        }
    }
    let mut s = out.join("\n");
    s.push('\n');
    s
}

fn primary_file(v: &Version) -> Option<&crate::market::VersionFile> {
    v.files.iter().find(|f| f.primary).or_else(|| v.files.first())
}

fn item_ref(category: Category, provider: &str, project: &str, v: &Version) -> ItemRef {
    ItemRef {
        category: category.id().into(),
        provider: provider.into(),
        project_id: project.into(),
        version_id: v.id.clone(),
        version_number: v.version_number.clone(),
    }
}

pub(crate) fn manifest_item(r: &ItemRef, path: &str, h: &Hashes, size: i64, origin: &str, required_by: Vec<String>) -> manifest::Item {
    manifest::Item {
        category: r.category.clone(),
        provider: r.provider.clone(),
        project_id: r.project_id.clone(),
        version_id: r.version_id.clone(),
        version_number: r.version_number.clone(),
        path: path.into(),
        sha512: h.sha512.clone(),
        sha1: h.sha1.clone(),
        size,
        origin: origin.into(),
        pinned: false,
        installed_at: String::new(),
        job_id: None,
        required_by,
    }
}

pub(crate) fn flags_for(plan: &mut Plan, flags: &[FlagMatch]) {
    for f in flags {
        let item = plan
            .items
            .iter()
            .find(|i| i.provider == f.provider && i.project_id == f.project_id && f.version_id.as_ref().is_none_or(|v| *v == i.version_id));
        let Some(item) = item else { continue };
        let name = item.title.clone().unwrap_or_else(|| item.project_id.clone());
        match f.level.as_str() {
            "malicious" => {
                let reason = format!("{name} is flagged as malicious by an administrator: {}", f.note);
                block(plan, reason);
            }
            level => warn(plan, level, format!("{name} is flagged as {level}: {}", f.note)),
        }
    }
}

fn restore_dir(rel: &str) -> String {
    format!("{}/{JOB}/{rel}", paths::RESTORE_DIR)
}

pub fn staging(rel: &str) -> String {
    format!("{}/{JOB}/{rel}", paths::STAGING_DIR)
}

/// The snapshot path a target path is copied/stashed to.
pub fn snapshot_path(rel: &str) -> String {
    restore_dir(rel)
}

/// Finish a plan: guard every path, fill the summary and the restore point (snapshot, backup or both, §8.4), add the
/// backup op when needed or block when it can't be made, and seal it.
pub fn finalize(mut plan: Plan, facts: &Facts, need_backup: Option<&str>) -> Plan {
    let classic = plan.target.instance.is_none();
    if plan.ops.len() > MAX_OPS {
        block(&mut plan, "This would take too many steps; install fewer items at once.");
    }
    for op in &plan.ops {
        for p in op.paths() {
            if let Err(e) = paths::guard(p, classic, None) {
                let reason = format!("Unsafe path {p:?}: {e}.");
                plan.blocked = Some(Blocked { reason });
                break;
            }
        }
    }

    let mut s = Summary::default();
    let mut snap_paths: Vec<String> = vec![];
    let mut snap_bytes: u64 = 0;
    let mut removed: BTreeSet<String> = BTreeSet::new();
    let mut added: BTreeSet<String> = BTreeSet::new();
    for op in &plan.ops {
        match op {
            Op::Pull { to, size, .. } => {
                if !to.starts_with(".h0/") {
                    added.insert(to.clone());
                }
                s.download_bytes += size;
            }
            Op::MoveMany { moves } => added.extend(moves.iter().map(|m| m.to.clone())),
            Op::Snapshot { paths } => {
                for p in paths {
                    snap_paths.push(p.clone());
                    snap_bytes += facts.existing.get(p).map_or(0, |f| f.size);
                }
            }
            Op::Remove { path, .. } | Op::Stash { path, .. } => {
                removed.insert(path.clone());
            }
            Op::PropertiesSet { path, .. } => {
                s.replaces += 1;
                snap_paths.push(path.clone());
            }
            Op::WriteText { path, expect, fresh, .. } => {
                if expect.is_some() && !fresh {
                    s.replaces += 1;
                } else {
                    added.insert(path.clone());
                }
            }
            _ => {}
        }
    }
    s.replaces += removed.intersection(&added).count() as i64;
    s.removes = removed.difference(&added).count() as i64;
    s.adds = added.difference(&removed).count() as i64;
    s.needs_restart = s.adds + s.replaces + s.removes > 0;
    plan.summary = s;

    let mut reason = need_backup.map(str::to_string);
    if reason.is_none() && snap_bytes > SNAPSHOT_LIMIT {
        reason = Some("The files this replaces are larger than 2 GiB, so a backup is made instead of a copy.".into());
    }
    let has_snapshot = !snap_paths.is_empty() || plan.ops.iter().any(|o| matches!(o, Op::Stash { .. }));
    let mut kind = if has_snapshot { "snapshot" } else { "none" };
    if let Some(r) = &reason {
        match &facts.backup {
            Ok(()) => {
                plan.ops.insert(0, Op::Backup { ignored_files: facts.backup_ignored.clone(), reason: r.clone() });
                kind = if has_snapshot && snap_bytes <= SNAPSHOT_LIMIT { "both" } else { "backup" };
                if snap_bytes > SNAPSHOT_LIMIT {
                    // the backup replaces the copy: drop the snapshot ops
                    plan.ops.retain(|o| !matches!(o, Op::Snapshot { .. }));
                }
            }
            Err(why) => block(&mut plan, format!("{r} A backup can't be made: {why}")),
        }
    }
    for op in plan.ops.iter().filter(|o| matches!(o, Op::Stash { .. })) {
        if let Op::Stash { path, .. } = op {
            snap_paths.push(path.clone());
        }
    }
    let mut seen = BTreeSet::new();
    snap_paths.retain(|p| seen.insert(p.clone()));
    plan.restore_point = RestorePoint { kind: kind.into(), paths: snap_paths, reason };
    if plan.summary.needs_restart {
        let text = if facts.running {
            "The server is running: restart it to apply the changes."
        } else {
            "The changes apply the next time the server starts."
        };
        warn(&mut plan, "needs_restart", text);
    }
    if facts.running && plan.ops.iter().any(|o| matches!(o, Op::InstanceCreate { .. })) {
        warn(
            &mut plan,
            "server_running",
            "Installing the new instance's server software reinstalls the server, which stops it: stop it first.",
        );
    } else if facts.running && plan.ops.iter().any(Op::destructive) {
        warn(
            &mut plan,
            "server_running",
            "This replaces or removes files, which can't happen while the server runs: stop it first, or choose \"Apply at next restart\".",
        );
    }
    if !plan.conflicts.is_empty() && plan.blocked.is_none() {
        block(&mut plan, "Resolve the conflicts first.");
    }
    if plan.ops.iter().all(|o| matches!(o, Op::Record { .. } | Op::Backup { .. })) && plan.blocked.is_none() && plan.preset.is_none() {
        let nothing = plan.ops.iter().all(|o| match o {
            Op::Record { add, remove, .. } => add.is_empty() && remove.is_empty(),
            _ => true,
        });
        if nothing {
            block(&mut plan, "There is nothing to do: everything is already installed.");
        }
    }
    seal(plan)
}

/* ---------------- strategies ---------------- */

/// `jar_into_dir` (plugins, mods), `file_into_world` (data packs) and `properties_set` (resource packs) for the
/// resolved nodes. Also used for updates (the old file of the same project is replaced).
pub fn build_files(mut plan: Plan, res: &Resolution, facts: &Facts, flags: &[FlagMatch]) -> Plan {
    plan.ops = files_ops(&mut plan, res, facts);
    flags_for(&mut plan, flags);
    finalize(plan, facts, None)
}

/// The ops of [`build_files`] (ending with its `record`), adding items, warnings, conflicts and blocks to `plan`.
/// Presets reuse it for their components.
pub fn files_ops(plan: &mut Plan, res: &Resolution, facts: &Facts) -> Vec<Op> {
    let mut plan = plan;
    for i in &res.incompatible {
        plan.incompatible.push(IncompatibleOut {
            project_id: i.project_id.clone(),
            reasons: i.reasons.clone(),
            fixes: i.fixes.iter().filter_map(|f| serde_json::to_value(f).ok()).collect(),
        });
    }
    if !res.incompatible.is_empty() {
        let text = res.incompatible.iter().flat_map(|i| i.reasons.clone()).collect::<Vec<_>>().join(" ");
        block(&mut plan, text);
    }
    for c in &res.conflicts {
        plan.conflicts.push(ConflictOut { text: c.text.clone(), items: c.items.clone() });
    }
    for (code, text) in &res.warnings {
        warn(&mut plan, code, text.clone());
    }
    for (p, by) in &res.optional {
        plan.optional.push(OptionalDep { project_id: p.clone(), required_by: by.clone() });
    }
    if !res.kept.is_empty() {
        warn(&mut plan, "dependency_installed", format!("Already installed and kept: {}.", res.kept.join(", ")));
    }

    let level = plan.target.profile.level_name.clone();
    let mut before: Vec<Op> = vec![]; // snapshot + removes needed before a pull (same file name)
    let mut pulls: Vec<Op> = vec![];
    let mut after_remove: Vec<String> = vec![]; // old versions replaced by an update
    let mut props: BTreeMap<String, String> = BTreeMap::new();
    let mut add: Vec<manifest::Item> = vec![];
    let mut snapshot: Vec<String> = vec![];

    for n in &res.nodes {
        let provider = n.provider.id();
        let r = item_ref(n.category, provider, &n.project_id, &n.version);
        plan.items.push(PlanItem {
            category: r.category.clone(),
            provider: r.provider.clone(),
            project_id: r.project_id.clone(),
            version_id: r.version_id.clone(),
            version_number: r.version_number.clone(),
            title: Some(n.version.name.clone()).filter(|t| !t.is_empty()),
            required_by: n.required_by.clone(),
        });
        let Some(file) = primary_file(&n.version) else {
            block(&mut plan, format!("{} has no installable file.", n.version.name));
            continue;
        };
        // earlier entries of the same project (update) go after the new file is verified
        let old: Vec<&manifest::Item> = facts
            .manifest
            .items
            .iter()
            .filter(|i| i.provider == provider && i.project_id == n.project_id && i.category == r.category)
            .collect();

        if n.category == Category::Resourcepack {
            let Some(sha1) = file.hashes.sha1.clone() else {
                block(&mut plan, format!("{} has no SHA-1, which Minecraft needs for a server resource pack.", n.version.name));
                continue;
            };
            if file.url.contains(['\n', '\r']) {
                block(&mut plan, "The resource pack URL is not valid.");
                continue;
            }
            props.insert("resource-pack".into(), file.url.clone());
            props.insert("resource-pack-sha1".into(), sha1);
            add.push(manifest_item(&r, "server.properties", &file.hashes, file.size, "marketplace", n.required_by.clone()));
            warn(&mut plan, "resource_pack", "Players download the pack from the provider when they join; nothing is stored on the server.");
            continue;
        }
        let Some(dir) = content_dir(n.category, &level) else {
            block(&mut plan, format!("{} items can't be installed this way.", n.category.id()));
            continue;
        };
        let to = format!("{dir}/{}", file.filename);
        if let Some(existing) = facts.existing.get(&to) {
            if existing.dir {
                block(&mut plan, format!("{to} is a folder; move it away first."));
                continue;
            }
            if existing.same(&file.hashes) {
                warn(&mut plan, "already_installed", format!("{to} is already this exact file."));
                if !facts.manifest.items.iter().any(|i| i.path == to && i.version_id == r.version_id) {
                    add.push(manifest_item(&r, &to, &file.hashes, file.size, "marketplace", n.required_by.clone()));
                }
                continue;
            }
            // same file name, different content: keep a copy and remove it before the download
            snapshot.push(to.clone());
            before.push(Op::Remove { path: to.clone(), reason: "replaced by the new download".into() });
        }
        for o in old {
            if o.path != to && facts.existing.contains_key(&o.path) && !after_remove.contains(&o.path) {
                after_remove.push(o.path.clone());
            }
        }
        pulls.push(Op::Pull { url: file.url.clone(), to: to.clone(), size: file.size, hash: file.hashes.clone(), item: Some(r.clone()) });
        add.push(manifest_item(&r, &to, &file.hashes, file.size, "marketplace", n.required_by.clone()));
    }

    snapshot.extend(after_remove.iter().cloned());
    if !props.is_empty() {
        snapshot.push("server.properties".into());
    }
    let mut ops = vec![];
    if !before.is_empty() || (!snapshot.is_empty() && pulls.is_empty()) {
        // destructive work comes first only when a file name is reused
        ops.push(Op::Snapshot { paths: snapshot.clone() });
        ops.append(&mut before);
        ops.append(&mut pulls);
    } else {
        ops.append(&mut pulls);
        if !snapshot.is_empty() {
            ops.push(Op::Snapshot { paths: snapshot.clone() });
        }
    }
    for p in &after_remove {
        ops.push(Op::Remove { path: p.clone(), reason: "replaced by the update".into() });
    }
    if !props.is_empty() {
        ops.push(Op::PropertiesSet { path: "server.properties".into(), set: props });
    }
    ops.push(Op::Record { add, remove: after_remove, modpack: None });
    ops
}

/// Remove installed content: snapshot, trash, manifest update. `server.properties` (a resource pack) clears the
/// pack keys instead.
pub fn build_remove(mut plan: Plan, req_paths: &[String], facts: &Facts) -> Plan {
    let mut snapshot = vec![];
    let mut ops = vec![];
    let mut removed = vec![];
    let level = plan.target.profile.level_name.clone();
    let dirs: Vec<String> = [Category::Plugin, Category::Mod, Category::Datapack].iter().filter_map(|c| content_dir(*c, &level)).collect();
    for p in req_paths {
        let Ok(p) = paths::guard(p, plan.target.instance.is_none(), None) else {
            block(&mut plan, format!("{p:?} is not a path that can be removed."));
            continue;
        };
        let in_manifest = facts.manifest.items.iter().any(|i| i.path == p);
        let in_dir = dirs.iter().any(|d| p.strip_prefix(&format!("{d}/")).is_some_and(|rest| !rest.contains('/')));
        if p == "server.properties" {
            if in_manifest {
                snapshot.push(p.clone());
                let set = BTreeMap::from([("resource-pack".to_string(), String::new()), ("resource-pack-sha1".to_string(), String::new())]);
                ops.push(Op::PropertiesSet { path: p.clone(), set });
                removed.push(p.clone());
            }
            continue;
        }
        if !in_manifest && !in_dir {
            block(&mut plan, format!("{p} isn't installed content (only files in plugins/, mods/ or the world's datapacks/ can be removed here)."));
            continue;
        }
        match facts.existing.get(&p) {
            Some(f) if !f.dir => {
                snapshot.push(p.clone());
                ops.push(Op::Remove { path: p.clone(), reason: "removed by you".into() });
                removed.push(p.clone());
            }
            Some(_) => block(&mut plan, format!("{p} is a folder.")),
            None if in_manifest => {
                warn(&mut plan, "already_gone", format!("{p} is already gone; it is dropped from the list."));
                removed.push(p.clone());
            }
            None => block(&mut plan, format!("{p} doesn't exist.")),
        }
        if let Some(i) = facts.manifest.items.iter().find(|i| i.path == p) {
            plan.items.push(PlanItem {
                category: i.category.clone(),
                provider: i.provider.clone(),
                project_id: i.project_id.clone(),
                version_id: i.version_id.clone(),
                version_number: i.version_number.clone(),
                title: None,
                required_by: i.required_by.clone(),
            });
            // something else still needs it
            let needed_by: Vec<&str> = facts
                .manifest
                .items
                .iter()
                .filter(|o| o.required_by.contains(&i.project_id) && !req_paths.contains(&o.path))
                .map(|o| o.project_id.as_str())
                .collect();
            if !needed_by.is_empty() {
                warn(&mut plan, "still_required", format!("{} is needed by {}.", i.project_id, needed_by.join(", ")));
            }
        }
    }
    let mut all = vec![];
    if !snapshot.is_empty() {
        all.push(Op::Snapshot { paths: snapshot });
    }
    all.append(&mut ops);
    all.push(Op::Record { add: vec![], remove: removed, modpack: None });
    plan.ops = all;
    finalize(plan, facts, None)
}

/// What the world strategy needs from the inspected archive.
pub struct WorldArchive<'a> {
    pub version: &'a Version,
    pub provider: &'a str,
    pub project_id: &'a str,
    pub report: &'a Report,
}

/// `archive_to_world`: pull to staging, unpack there, move the folder holding `level.dat` to `<name>/` (default:
/// a new folder) or, with `replace_world`, stash the current world and move the new one into its place. Replacing
/// needs a core backup (§8.4).
pub fn build_world(mut plan: Plan, w: &WorldArchive, replace_world: bool, world_name: Option<&str>, facts: &Facts, flags: &[FlagMatch]) -> Plan {
    match world_ops(&mut plan, w, replace_world, world_name, facts) {
        Some((ops, need_backup)) => {
            plan.ops = ops;
            flags_for(&mut plan, flags);
            finalize(plan, facts, need_backup.as_deref())
        }
        None => finalize(plan, facts, None),
    }
}

/// The ops of [`build_world`] and whether they need a core backup first; None when the plan got blocked. Presets
/// reuse it for their world.
pub fn world_ops(plan: &mut Plan, w: &WorldArchive, replace_world: bool, world_name: Option<&str>, facts: &Facts) -> Option<(Vec<Op>, Option<String>)> {
    let r = item_ref(Category::World, w.provider, w.project_id, w.version);
    plan.items.push(PlanItem {
        category: r.category.clone(),
        provider: r.provider.clone(),
        project_id: r.project_id.clone(),
        version_id: r.version_id.clone(),
        version_number: r.version_number.clone(),
        title: Some(w.version.name.clone()),
        required_by: vec![],
    });
    let Some(file) = primary_file(w.version) else {
        block(plan, "This world has no downloadable file.");
        return None;
    };
    let inner = match archive::find_level_dat(w.report) {
        Ok(d) => d,
        Err(e) => {
            block(plan, e);
            return None;
        }
    };
    let level = plan.target.profile.level_name.clone();
    let dest = if replace_world {
        level.clone()
    } else {
        match world_name {
            Some(n) if paths::valid_world_name(n) => n.to_string(),
            Some(_) => {
                block(plan, "The world folder name may only use letters, digits, spaces, _ - and . (at most 64).");
                return None;
            }
            None => file.filename.trim_end_matches(".zip").chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-')).take(48).collect(),
        }
    };
    let dest = if dest.is_empty() { "imported-world".to_string() } else { dest };
    if !replace_world && facts.existing.contains_key(&dest) {
        block(plan, format!("A folder called {dest} already exists; pick another name."));
        return None;
    }
    // Wings extracts an archive into the folder it sits in, so the archive is pulled into its own unpack folder
    let unpack = staging("world");
    let archive_path = staging("world/world.zip");
    let from = if inner.is_empty() { unpack.clone() } else { format!("{unpack}/{inner}") };
    let mut ops = vec![
        Op::Mkdir { path: staging("") .trim_end_matches('/').to_string() },
        Op::Pull { url: file.url.clone(), to: archive_path.clone(), size: file.size, hash: file.hashes.clone(), item: None },
        Op::Extract { archive: archive_path.clone(), into: unpack.clone() },
    ];
    let mut need_backup = None;
    if replace_world {
        need_backup = Some("Replacing the world needs a backup first.".to_string());
        if facts.existing.contains_key(&dest) {
            ops.push(Op::Stash { path: dest.clone(), reason: "replaced by the imported world".into() });
        }
        warn(plan, "replace_world", format!("The current world ({dest}) is set aside in the restore point and replaced."));
    } else if dest != level {
        warn(
            plan,
            "world_added",
            format!("The world is added as {dest}/. Set level-name={dest} in server.properties to play it."),
        );
    }
    ops.push(Op::MoveMany { moves: vec![MovePair { from, to: dest.clone() }] });
    ops.push(Op::Record {
        add: vec![manifest_item(&r, &dest, &file.hashes, w.report.uncompressed as i64, "marketplace", vec![])],
        remove: vec![],
        modpack: None,
    });
    ops.push(Op::Cleanup { path: staging("").trim_end_matches('/').to_string() });
    Some((ops, need_backup))
}

pub struct ModpackSource<'a> {
    pub version: &'a Version,
    pub provider: &'a str,
    pub project_id: &'a str,
    pub pack: &'a PackSource,
}

/// Loaders whose packs install onto a target that already runs any software (the pack's files are all it needs).
const PACK_LOADERS: &[&str] = &["fabric", "quilt"];
/// Loaders whose packs install only onto a target already running that loader (the Create wizard installs the
/// loader into the new instance first; this panel can't switch a target to Forge on its own).
const PACK_LOADERS_IN_PLACE: &[&str] = &["forge", "neoforge"];

/// Any modpack, whatever its provider ([`PackSource`]): needs the pack's loader and Minecraft version on the target
/// (Fabric and Quilt packs get a "new instance" fix, Forge and NeoForge packs need a target that already runs the
/// loader). Pulls every server file (vetted by the pack reader), unpacks the pack archive in staging and moves its
/// override folders into the root; anything it replaces is snapshotted first.
pub fn build_modpack(mut plan: Plan, m: &ModpackSource, facts: &Facts, flags: &[FlagMatch]) -> Plan {
    let r = item_ref(Category::Modpack, m.provider, m.project_id, m.version);
    plan.items.push(PlanItem {
        category: r.category.clone(),
        provider: r.provider.clone(),
        project_id: r.project_id.clone(),
        version_id: r.version_id.clone(),
        version_number: r.version_number.clone(),
        title: Some(m.pack.name.clone()),
        required_by: vec![],
    });
    let (loader, mc) = (m.pack.loader.clone(), m.pack.minecraft.clone());
    let sw = plan.target.profile.software.clone();
    let mut fix = vec![];
    let in_place = PACK_LOADERS_IN_PLACE.contains(&loader.as_str()) && sw.as_deref() == Some(loader.as_str());
    if !PACK_LOADERS.contains(&loader.as_str()) && !in_place {
        block(&mut plan, format!("This pack needs {}, which this panel can't install yet.", software_name(Some(&loader))));
    } else if sw.as_deref() != Some(loader.as_str()) {
        let reason = format!("The pack needs {}, this target runs {}.", software_name(Some(&loader)), software_name(sw.as_deref()));
        if loader == "fabric" {
            fix.push(Fix::NewInstance { label: format!("Create a Fabric {} instance for it", mc.clone().unwrap_or_default()), software: "fabric".into(), version: mc.clone() });
        }
        plan.incompatible.push(IncompatibleOut {
            project_id: m.project_id.into(),
            reasons: vec![reason.clone()],
            fixes: fix.iter().filter_map(|f| serde_json::to_value(f).ok()).collect(),
        });
        block(&mut plan, reason);
    } else if mc.is_some() && plan.target.profile.version.is_some() && mc != plan.target.profile.version {
        let reason = format!(
            "The pack is for Minecraft {}, this target runs {}.",
            mc.clone().unwrap_or_default(),
            plan.target.profile.version.clone().unwrap_or_default()
        );
        plan.incompatible.push(IncompatibleOut {
            project_id: m.project_id.into(),
            reasons: vec![reason.clone()],
            fixes: vec![serde_json::json!({"kind": "new-instance", "label": format!("Create a {} {} instance for it", software_name(Some(&loader)), mc.clone().unwrap_or_default()), "software": loader.clone(), "version": mc})],
        });
        block(&mut plan, reason);
    }
    for p in &m.pack.problems {
        block(&mut plan, p.clone());
    }
    let files = &m.pack.files;
    let mut pre = vec![Op::Mkdir { path: staging("").trim_end_matches('/').to_string() }];
    // each archive unpacks into its own staging folder (the first keeps `pack/`, as before several archives)
    let unpack_dir = |i: usize| if i == 0 { staging("pack") } else { staging(&format!("pack{i}")) };
    for (i, a) in m.pack.archives.iter().enumerate() {
        let unpack = unpack_dir(i);
        let archive_path = format!("{unpack}/pack.zip");
        pre.push(Op::Pull { url: a.archive.url.clone(), to: archive_path.clone(), size: a.archive.size, hash: a.archive.hashes.clone(), item: None });
        pre.push(Op::Extract { archive: archive_path, into: unpack });
    }
    let mut snapshot = vec![];
    let mut removes = vec![];
    let mut pulls = vec![];
    let mut add = vec![];
    for f in files {
        if let Some(e) = facts.existing.get(&f.path) {
            if !e.dir && e.same(&f.hashes) {
                continue;
            }
            snapshot.push(f.path.clone());
            removes.push(Op::Remove { path: f.path.clone(), reason: "replaced by the modpack".into() });
        }
        let name = f.path.rsplit('/').next().unwrap_or(&f.path).to_string();
        let category = if f.path.starts_with("mods/") { "mod" } else { "file" };
        let ir = match &f.origin {
            Some(o) => ItemRef { category: category.into(), provider: o.provider.clone(), project_id: o.project_id.clone(), version_id: o.version_id.clone(), version_number: name },
            None => ItemRef { category: category.into(), provider: "external".into(), project_id: String::new(), version_id: String::new(), version_number: name },
        };
        add.push(manifest_item(&ir, &f.path, &f.hashes, f.size, "modpack", vec![m.project_id.to_string()]));
        pulls.push(Op::Pull { url: f.url.clone(), to: f.path.clone(), size: f.size, hash: f.hashes.clone(), item: Some(ir) });
    }
    let pulled: BTreeSet<&str> = files.iter().map(|f| f.path.as_str()).collect();
    let mut moves = vec![];
    // an entry named like the archive itself would be unpacked over it
    if m.pack.archives.iter().any(|a| a.report.entries.iter().any(|e| e.path == "pack.zip")) {
        block(&mut plan, "The pack's archive holds a file named pack.zip, which this panel can't unpack.");
    }
    // every archive is checked on its own when inspected; together they stay under the same limit
    let unpacked: u64 = m.pack.archives.iter().map(|a| a.report.uncompressed).sum();
    if unpacked > archive::MAX_UNCOMPRESSED {
        block(&mut plan, format!("The pack's archives unpack to {} GiB; at most {} GiB are allowed.", unpacked.div_ceil(1 << 30), archive::MAX_UNCOMPRESSED >> 30));
    }
    // target path → (path in staging, size); a later archive wins on the same path
    let mut merged: BTreeMap<String, (String, u64)> = BTreeMap::new();
    for (i, a) in m.pack.archives.iter().enumerate() {
        let sizes: BTreeMap<&str, u64> = a.report.entries.iter().map(|e| (e.path.as_str(), e.size)).collect();
        for (from, to) in a.moves() {
            let size = sizes.get(from.as_str()).copied().unwrap_or(0);
            merged.insert(to, (format!("{}/{from}", unpack_dir(i)), size));
        }
    }
    let mut placed: BTreeSet<String> = BTreeSet::new();
    for (to, (from, size)) in merged {
        let Ok(to) = paths::guard(&to, plan.target.instance.is_none(), None) else {
            block(&mut plan, format!("The pack would write {to:?}, which is not allowed."));
            continue;
        };
        if pulled.contains(to.as_str()) {
            continue; // the download wins
        }
        if let Some(e) = facts.existing.get(&to) {
            if e.dir {
                block(&mut plan, format!("The pack replaces the folder {to} with a file."));
                continue;
            }
            snapshot.push(to.clone());
            removes.push(Op::Remove { path: to.clone(), reason: "replaced by the modpack's overrides".into() });
        }
        // mods an archive places (ATLauncher `extract` into mods/ or coremods/, jars in overrides) are recorded so the
        // next version's update removes the ones it no longer ships; configs stay unrecorded (the owner edits them)
        if to.starts_with("mods/") || to.starts_with("coremods/") {
            let name = to.rsplit('/').next().unwrap_or(&to).to_string();
            let ir = ItemRef { category: "mod".into(), provider: "external".into(), project_id: String::new(), version_id: String::new(), version_number: name };
            add.push(manifest_item(&ir, &to, &Hashes::default(), size as i64, "modpack", vec![m.project_id.to_string()]));
        }
        placed.insert(to.clone());
        moves.push(MovePair { from, to });
    }
    let mut ops = vec![];
    ops.append(&mut pre);
    ops.append(&mut pulls);
    if !snapshot.is_empty() {
        ops.push(Op::Snapshot { paths: snapshot });
    }
    ops.append(&mut removes);
    for chunk in moves.chunks(MOVE_CHUNK) {
        ops.push(Op::MoveMany { moves: chunk.to_vec() });
    }
    // the previous pack's files that this version no longer ships are removed too
    let mut stale = vec![];
    if facts.manifest.modpack.as_ref().is_some_and(|p| p.project_id == m.project_id) {
        // a file this version places from an archive is not stale, even when it used to be a download
        for i in facts.manifest.items.iter().filter(|i| i.origin == "modpack" && !pulled.contains(i.path.as_str()) && !placed.contains(&i.path)) {
            if facts.existing.contains_key(&i.path) {
                stale.push(i.path.clone());
            }
        }
    }
    if !stale.is_empty() {
        ops.push(Op::Snapshot { paths: stale.clone() });
        for p in &stale {
            ops.push(Op::Remove { path: p.clone(), reason: "no longer in the modpack".into() });
        }
    }
    ops.push(Op::Record {
        add,
        remove: stale,
        modpack: Some(manifest::Modpack {
            provider: m.provider.into(),
            project_id: m.project_id.into(),
            version_id: m.version.id.clone(),
            version_number: m.version.version_number.clone(),
            installed_at: String::new(),
            job_id: None,
        }),
    });
    ops.push(Op::Cleanup { path: staging("").trim_end_matches('/').to_string() });
    if !files.is_empty() {
        warn(&mut plan, "modpack_files", format!("{} files are downloaded from the pack's allowed hosts and checked by hash.", files.len()));
    }
    plan.ops = ops;
    flags_for(&mut plan, flags);
    finalize(plan, facts, None)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::market::{
        Provider,
        engine::{
            archive::tests::{build, index_json},
            pack,
            compat::tests::{profile, ver},
            resolve::{Node, Resolution},
        },
    };

    pub fn target(instance: Option<&str>, software: &str) -> PlanTarget {
        PlanTarget {
            instance: instance.map(str::to_string),
            root: paths::target_root(instance).unwrap(),
            name: "Survival".into(),
            profile: profile(software, "1.21.4"),
        }
    }

    pub fn plan_for(kind: &str, t: PlanTarget) -> Plan {
        new_plan(kind, uuid::Uuid::nil(), uuid::Uuid::nil(), t, "2026-11-13T00:00:00Z")
    }

    fn node(project: &str, category: Category, v: Version) -> Node {
        Node { category, provider: Provider::Modrinth, project_id: project.into(), version: v, required_by: vec![], root: true }
    }

    fn res(nodes: Vec<Node>) -> Resolution {
        Resolution { nodes, ..Default::default() }
    }

    fn fact(size: u64, sha1: &str) -> FileFact {
        FileFact { size, dir: false, sha1: Some(sha1.into()), sha512: None, md5: None }
    }

    pub fn facts() -> Facts {
        Facts { backup: Ok(()), ..Default::default() }
    }

    #[test]
    fn plugin_install_is_adds_only() {
        let p = build_files(plan_for("install", target(Some("survival"), "paper")), &res(vec![node("a", Category::Plugin, ver("a1", &["paper"], &["1.21.4"], "release", "x"))]), &facts(), &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        assert_eq!(p.summary.adds, 1);
        assert_eq!(p.summary.replaces + p.summary.removes, 0);
        assert_eq!(p.restore_point.kind, "none");
        assert!(matches!(&p.ops[0], Op::Pull { to, .. } if to == "plugins/a1.jar"));
        assert!(matches!(p.ops.last(), Some(Op::Record { add, .. }) if add.len() == 1));
        assert!(verify(&p));
    }

    #[test]
    fn update_replaces_old_file_after_download() {
        let mut f = facts();
        f.existing.insert("plugins/a-old.jar".into(), fact(10, "c"));
        f.manifest.items.push(manifest::Item {
            category: "plugin".into(),
            provider: "modrinth".into(),
            project_id: "a".into(),
            version_id: "old".into(),
            version_number: "0".into(),
            path: "plugins/a-old.jar".into(),
            sha512: None,
            sha1: Some("c".into()),
            size: 10,
            origin: "marketplace".into(),
            pinned: false,
            installed_at: String::new(),
            job_id: None,
            required_by: vec![],
        });
        let p = build_files(plan_for("update", target(None, "paper")), &res(vec![node("a", Category::Plugin, ver("a2", &["paper"], &["1.21.4"], "release", "x"))]), &f, &[]);
        let kinds: Vec<&str> = p.ops.iter().map(|o| match o { Op::Pull { .. } => "pull", Op::Snapshot { .. } => "snapshot", Op::Remove { .. } => "remove", Op::Record { .. } => "record", _ => "other" }).collect();
        assert_eq!(kinds, vec!["pull", "snapshot", "remove", "record"]);
        assert_eq!(p.summary.adds, 1);
        assert_eq!(p.summary.removes, 1);
        assert_eq!(p.restore_point.kind, "snapshot");
        assert_eq!(p.restore_point.paths, vec!["plugins/a-old.jar".to_string()]);
    }

    #[test]
    fn same_name_different_file_is_replaced_first_and_same_file_is_skipped() {
        let mut f = facts();
        f.existing.insert("plugins/a1.jar".into(), fact(10, "c"));
        let v = ver("a1", &["paper"], &["1.21.4"], "release", "x");
        let p = build_files(plan_for("install", target(None, "paper")), &res(vec![node("a", Category::Plugin, v.clone())]), &f, &[]);
        assert!(matches!(&p.ops[0], Op::Snapshot { .. }));
        assert!(matches!(&p.ops[1], Op::Remove { .. }));
        assert_eq!(p.summary.replaces, 1);
        let mut f = facts();
        f.existing.insert("plugins/a1.jar".into(), fact(10, &"b".repeat(40)));
        let p = build_files(plan_for("install", target(None, "paper")), &res(vec![node("a", Category::Plugin, v)]), &f, &[]);
        assert!(p.warnings.iter().any(|w| w.code == "already_installed"));
        assert!(!p.ops.iter().any(|o| matches!(o, Op::Pull { .. })));
    }

    #[test]
    fn datapack_goes_into_level_datapacks_and_resourcepack_sets_properties() {
        let mut t = target(None, "paper");
        t.profile.level_name = "lobby".into();
        let p = build_files(plan_for("install", t.clone()), &res(vec![node("d", Category::Datapack, ver("d1", &["datapack"], &["1.21.4"], "release", "x"))]), &facts(), &[]);
        assert!(matches!(&p.ops[0], Op::Pull { to, .. } if to == "lobby/datapacks/d1.jar"));
        let p = build_files(plan_for("install", t), &res(vec![node("r", Category::Resourcepack, ver("r1", &["minecraft"], &["1.21.4"], "release", "x"))]), &facts(), &[]);
        assert!(matches!(&p.ops[0], Op::Snapshot { paths } if paths == &vec!["server.properties".to_string()]));
        assert!(matches!(&p.ops[1], Op::PropertiesSet { set, .. } if set.contains_key("resource-pack-sha1")));
        assert_eq!(p.summary.download_bytes, 0);
        assert_eq!(p.summary.replaces, 1);
    }

    #[test]
    fn malicious_flag_blocks_and_vulnerable_warns() {
        let r = res(vec![node("a", Category::Plugin, ver("a1", &["paper"], &["1.21.4"], "release", "x"))]);
        let flag = |level: &str| FlagMatch { provider: "modrinth".into(), project_id: "a".into(), version_id: None, level: level.into(), note: "n".into() };
        let p = build_files(plan_for("install", target(None, "paper")), &r, &facts(), &[flag("malicious")]);
        assert!(p.blocked.is_some());
        let p = build_files(plan_for("install", target(None, "paper")), &r, &facts(), &[flag("vulnerable")]);
        assert!(p.blocked.is_none());
        assert!(p.warnings.iter().any(|w| w.code == "vulnerable"));
    }

    #[test]
    fn remove_plan_snapshots_and_refuses_other_paths() {
        let mut f = facts();
        f.existing.insert("plugins/x.jar".into(), fact(5, "a"));
        let p = build_remove(plan_for("remove", target(None, "paper")), &["plugins/x.jar".into()], &f);
        assert!(p.blocked.is_none());
        assert!(matches!(&p.ops[0], Op::Snapshot { .. }));
        assert_eq!(p.summary.removes, 1);
        for bad in ["server.jar", "../x", "instances/a/plugins/x.jar", ".h0/active", "plugins/sub/x.jar"] {
            let p = build_remove(plan_for("remove", target(None, "paper")), &[bad.into()], &f);
            assert!(p.blocked.is_some(), "{bad}");
        }
    }

    fn world_report() -> Report {
        let bytes = build(&[("Pack/MyMap/level.dat", b"x"), ("Pack/MyMap/region/r.mca", b"y")]);
        archive::inspect(std::io::Cursor::new(bytes)).unwrap().0
    }

    #[test]
    fn world_new_folder_and_replace_needs_backup() {
        let v = ver("w1", &["minecraft"], &["1.21.4"], "release", "x");
        let rep = world_report();
        let w = WorldArchive { version: &v, provider: "curseforge", project_id: "1", report: &rep };
        let p = build_world(plan_for("world", target(Some("sv"), "paper")), &w, false, Some("Adventure"), &facts(), &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        assert!(p.ops.iter().any(|o| matches!(o, Op::MoveMany { moves } if moves[0].to == "Adventure" && moves[0].from == ".h0/staging/{job}/world/Pack/MyMap")));
        assert_eq!(p.restore_point.kind, "none");
        assert!(!p.ops.iter().any(Op::destructive));
        // replace: backup first, then stash the current world
        let mut f = facts();
        f.existing.insert("world".into(), FileFact { size: 100, dir: true, sha1: None, sha512: None, md5: None });
        let p = build_world(plan_for("world", target(Some("sv"), "paper")), &w, true, None, &f, &[]);
        assert!(matches!(&p.ops[0], Op::Backup { .. }));
        assert!(p.ops.iter().any(|o| matches!(o, Op::Stash { path, .. } if path == "world")));
        assert_eq!(p.restore_point.kind, "both");
        // no backup possible → blocked
        f.backup = Err("this server has no backup slots".into());
        let p = build_world(plan_for("world", target(Some("sv"), "paper")), &w, true, None, &f, &[]);
        assert!(p.blocked.is_some());
        // existing folder name
        let mut f = facts();
        f.existing.insert("Adventure".into(), FileFact { size: 1, dir: true, sha1: None, sha512: None, md5: None });
        assert!(build_world(plan_for("world", target(None, "paper")), &w, false, Some("Adventure"), &f, &[]).blocked.is_some());
        assert!(build_world(plan_for("world", target(None, "paper")), &w, false, Some("../x"), &facts(), &[]).blocked.is_some());
    }

    #[test]
    fn modpack_needs_matching_loader_and_moves_overrides() {
        let cdn = "https://cdn.modrinth.com/data/AANobbMI/versions/abc123/sodium.jar";
        let idx_bytes = index_json(
            serde_json::json!([{"path": "mods/sodium.jar", "hashes": {"sha1": "a".repeat(40), "sha512": "b".repeat(128)}, "env": {"server": "required"}, "downloads": [cdn], "fileSize": 10}]),
            serde_json::json!({"minecraft": "1.21.4", "fabric-loader": "0.16"}),
        );
        let zip = build(&[("modrinth.index.json", &idx_bytes), ("overrides/config/a.toml", b"a"), ("server-overrides/server.properties", b"motd=x")]);
        let (rep, mut z) = archive::inspect(std::io::Cursor::new(zip)).unwrap();
        let idx = archive::parse_index(&archive::read_index(&mut z).unwrap()).unwrap();
        let mut v = ver("mp1", &["fabric"], &["1.21.4"], "release", "x");
        v.files[0].filename = "pack.mrpack".into();
        let pack = pack::from_mrpack(&idx, rep, v.files[0].clone());
        let m = ModpackSource { version: &v, provider: "modrinth", project_id: "mp", pack: &pack };
        let mut f = facts();
        f.existing.insert("server.properties".into(), fact(10, "z"));
        let p = build_modpack(plan_for("modpack", target(Some("sv"), "fabric")), &m, &f, &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        assert!(p.ops.iter().any(|o| matches!(o, Op::Pull { to, .. } if to == "mods/sodium.jar")));
        assert!(p.ops.iter().any(|o| matches!(o, Op::Remove { path, .. } if path == "server.properties")));
        assert!(p.ops.iter().any(|o| matches!(o, Op::MoveMany { moves } if moves.len() == 2)));
        assert!(matches!(p.ops.last(), Some(Op::Cleanup { .. })));
        assert_eq!(p.summary.replaces, 1);
        // a paper target is refused with a Fabric instance fix
        let p = build_modpack(plan_for("modpack", target(Some("sv"), "paper")), &m, &f, &[]);
        assert!(p.blocked.is_some());
        assert_eq!(p.incompatible[0].fixes[0]["software"], "fabric");
        // a different Minecraft version is refused
        let mut t = target(Some("sv"), "fabric");
        t.profile.version = Some("1.20.1".into());
        assert!(build_modpack(plan_for("modpack", t), &m, &f, &[]).blocked.is_some());
    }

    /// The mrpack plan is exactly the one before the PackSource refactor: archive pull + extract, the Modrinth
    /// file with its manifest item, the overrides, the provider-neutral warning.
    #[test]
    fn mrpack_plan_shape_is_unchanged() {
        let cdn = "https://cdn.modrinth.com/data/AANobbMI/versions/abc123/sodium.jar";
        let idx_bytes = index_json(
            serde_json::json!([{"path": "mods/sodium.jar", "hashes": {"sha1": "a".repeat(40), "sha512": "b".repeat(128)}, "env": {"server": "required"}, "downloads": [cdn], "fileSize": 10}]),
            serde_json::json!({"minecraft": "1.21.4", "fabric-loader": "0.16"}),
        );
        let zip = build(&[("modrinth.index.json", &idx_bytes), ("overrides/config/a.toml", b"a")]);
        let (rep, mut z) = archive::inspect(std::io::Cursor::new(zip)).unwrap();
        let idx = archive::parse_index(&archive::read_index(&mut z).unwrap()).unwrap();
        let mut v = ver("mp1", &["fabric"], &["1.21.4"], "release", "x");
        v.files[0].filename = "pack.mrpack".into();
        let pack = pack::from_mrpack(&idx, rep, v.files[0].clone());
        let p = build_modpack(plan_for("modpack", target(Some("sv"), "fabric")), &ModpackSource { version: &v, provider: "modrinth", project_id: "mp", pack: &pack }, &facts(), &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        let kinds: Vec<&str> = p
            .ops
            .iter()
            .map(|o| match o {
                Op::Mkdir { .. } => "mkdir",
                Op::Pull { .. } => "pull",
                Op::Extract { .. } => "extract",
                Op::MoveMany { .. } => "move",
                Op::Record { .. } => "record",
                Op::Cleanup { .. } => "cleanup",
                _ => "other",
            })
            .collect();
        assert_eq!(kinds, vec!["mkdir", "pull", "extract", "pull", "move", "record", "cleanup"]);
        assert!(matches!(&p.ops[1], Op::Pull { url, to, .. } if *url == v.files[0].url && to.ends_with("pack/pack.zip")));
        let Op::Pull { hash, item: Some(ir), .. } = &p.ops[3] else { panic!() };
        assert_eq!((hash.sha1.clone(), hash.sha512.clone(), hash.md5.clone()), (Some("a".repeat(40)), Some("b".repeat(128)), None));
        assert_eq!((ir.provider.as_str(), ir.project_id.as_str(), ir.version_id.as_str(), ir.category.as_str()), ("modrinth", "AANobbMI", "abc123", "mod"));
        assert!(matches!(&p.ops[4], Op::MoveMany { moves } if moves.len() == 1 && moves[0].to == "config/a.toml"));
        assert_eq!(p.warnings.iter().find(|w| w.code == "modpack_files").unwrap().text, "1 files are downloaded from the pack's allowed hosts and checked by hash.");
        assert_eq!(p.items[0].title.as_deref(), Some("Pack"));
    }

    fn forge_pack(loader: &str) -> PackSource {
        PackSource {
            name: "Forge Pack".into(),
            loader: loader.into(),
            minecraft: Some("1.21.4".into()),
            files: vec![pack::PackFile {
                path: "mods/create.jar".into(),
                url: "https://edge.forgecdn.net/files/1/1/create.jar".into(),
                hashes: Hashes { sha1: Some("a".repeat(40)), md5: Some("b".repeat(32)), ..Default::default() },
                size: 10,
                origin: Some(pack::PackOrigin { provider: "curseforge".into(), project_id: "100".into(), version_id: "1001".into() }),
            }],
            archives: vec![],
            problems: vec![],
        }
    }

    #[test]
    fn forge_and_neoforge_packs_install_only_on_their_own_loader() {
        let v = ver("mp1", &["forge"], &["1.21.4"], "release", "x");
        for loader in ["forge", "neoforge"] {
            let pack = forge_pack(loader);
            let m = ModpackSource { version: &v, provider: "curseforge", project_id: "mp", pack: &pack };
            let p = build_modpack(plan_for("modpack", target(Some("sv"), loader)), &m, &facts(), &[]);
            assert!(p.blocked.is_none(), "{loader}: {:?}", p.blocked);
            // no archive: nothing is pulled into staging, the mod is
            assert!(!p.ops.iter().any(|o| matches!(o, Op::Extract { .. })));
            assert!(p.ops.iter().any(|o| matches!(o, Op::Pull { to, item: Some(ir), .. } if to == "mods/create.jar" && ir.provider == "curseforge" && ir.version_id == "1001")));
            // a Fabric (or Paper) target keeps the old reason and gets no fix
            for other in ["fabric", "paper"] {
                let p = build_modpack(plan_for("modpack", target(Some("sv"), other)), &m, &facts(), &[]);
                assert!(p.blocked.as_ref().is_some_and(|b| b.reason.contains("which this panel can't install yet")), "{other}: {:?}", p.blocked);
            }
            // the Minecraft version still has to match
            let mut t = target(Some("sv"), loader);
            t.profile.version = Some("1.20.1".into());
            assert!(build_modpack(plan_for("modpack", t), &m, &facts(), &[]).blocked.is_some());
        }
        // a pack problem (e.g. a CurseForge file without a download URL) blocks with its text
        let mut pack = forge_pack("forge");
        pack.problems.push("Create can't be downloaded outside CurseForge.".into());
        let m = ModpackSource { version: &v, provider: "curseforge", project_id: "mp", pack: &pack };
        let p = build_modpack(plan_for("modpack", target(Some("sv"), "forge")), &m, &facts(), &[]);
        assert!(p.blocked.unwrap().reason.starts_with("Create can't"));
    }

    #[test]
    fn md5_only_existing_file_counts_as_the_same() {
        let h = Hashes { md5: Some("b".repeat(32)), ..Default::default() };
        let same = FileFact { size: 10, dir: false, sha1: None, sha512: None, md5: Some("b".repeat(32)) };
        assert!(same.same(&h));
        assert!(!FileFact { md5: Some("c".repeat(32)), ..same.clone() }.same(&h));
        // a stronger digest on both sides wins over md5
        let both = Hashes { sha1: Some("a".repeat(40)), md5: Some("b".repeat(32)), ..Default::default() };
        assert!(!FileFact { sha1: Some("z".repeat(40)), ..same.clone() }.same(&both));
        // the pack file already on disk is skipped
        let v = ver("mp1", &["forge"], &["1.21.4"], "release", "x");
        let mut pack = forge_pack("forge");
        pack.files[0].hashes = h;
        let m = ModpackSource { version: &v, provider: "curseforge", project_id: "mp", pack: &pack };
        let mut f = facts();
        f.existing.insert("mods/create.jar".into(), same);
        let p = build_modpack(plan_for("modpack", target(Some("sv"), "forge")), &m, &f, &[]);
        assert!(!p.ops.iter().any(|o| matches!(o, Op::Pull { .. })));
    }

    #[test]
    fn sha_is_stable_and_detects_changes() {
        let r = res(vec![node("a", Category::Plugin, ver("a1", &["paper"], &["1.21.4"], "release", "x"))]);
        let a = build_files(plan_for("install", target(None, "paper")), &r, &facts(), &[]);
        let b = build_files(plan_for("install", target(None, "paper")), &r, &facts(), &[]);
        assert_eq!(a.sha256, b.sha256);
        assert_eq!(a.sha256.len(), 64);
        let mut c = a.clone();
        if let Some(Op::Pull { url, .. }) = c.ops.first_mut() {
            *url = "https://cdn.modrinth.com/evil.jar".into();
        }
        assert!(!verify(&c));
        let back: Plan = serde_json::from_str(&serde_json::to_string(&a).unwrap()).unwrap();
        assert!(verify(&back));
    }

    #[test]
    fn properties_merge_keeps_other_lines() {
        let text = "#comment\nmotd=Hi\nresource-pack=\nlevel-name=lobby\n";
        let set = BTreeMap::from([("resource-pack".to_string(), "https://cdn.modrinth.com/a.zip".to_string()), ("resource-pack-sha1".to_string(), "ab".to_string())]);
        let out = properties_merge(text, &set);
        assert!(out.contains("#comment\nmotd=Hi\nresource-pack=https\\://cdn.modrinth.com/a.zip\n"));
        assert!(out.ends_with("resource-pack-sha1=ab\n"));
        assert_eq!(properties_get(&out, "resource-pack").unwrap(), "https://cdn.modrinth.com/a.zip");
        assert_eq!(level_name(Some(text)), "lobby");
        assert_eq!(level_name(Some("level-name=../../etc\n")), "world");
        assert_eq!(level_name(None), "world");
    }

    #[test]
    fn ftb_and_atlauncher_packs_plan_their_files() {
        use crate::market::{atlauncher, ftb};
        // FTB: every file is a download (no archive), empty files included
        let m = ftb::parse_version(include_bytes!("../fixtures/ftb_version.json")).unwrap();
        let pack = ftb::to_pack("FTB StoneBlock 3", &m);
        let v = ver("100638", &["forge"], &["1.18.2"], "release", "x");
        let mut t = target(Some("sv"), "forge");
        t.profile.version = Some("1.18.2".into());
        let src = ModpackSource { version: &v, provider: "ftb", project_id: "100", pack: &pack };
        let p = build_modpack(plan_for("modpack", t), &src, &facts(), &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        assert!(!p.ops.iter().any(|o| matches!(o, Op::Extract { .. })));
        let pulls: Vec<(&str, i64)> = p.ops.iter().filter_map(|o| if let Op::Pull { to, size, .. } = o { Some((to.as_str(), *size)) } else { None }).collect();
        assert_eq!(pulls.len(), 5);
        assert!(pulls.contains(&("config/ironfurnaces.toml", 0)));
        assert_eq!((p.items[0].provider.as_str(), p.items[0].title.as_deref()), ("ftb", Some("FTB StoneBlock 3")));
        // ATLauncher: the mods are downloads, Configs.zip is pulled, unpacked and moved into the root
        let c = atlauncher::parse_configs(include_bytes!("../fixtures/atl_configs_digitalreality.json")).unwrap();
        let report = archive::Report { entries: vec![archive::Entry { path: "config/a.toml".into(), size: 1, dir: false }], uncompressed: 1 };
        let ov = pack::PackOverrides { archive: atlauncher::configs_archive("DigitalReality", "5.0.1", &c).unwrap(), report, prefixes: vec![String::new()], into: String::new() };
        let pack = atlauncher::to_pack("Digital Reality", &c, vec![ov]);
        let v = ver("5.0.1", &["neoforge"], &["1.21.1"], "release", "x");
        let mut t = target(Some("sv"), "neoforge");
        t.profile.version = Some("1.21.1".into());
        let src = ModpackSource { version: &v, provider: "atlauncher", project_id: "DigitalReality", pack: &pack };
        let p = build_modpack(plan_for("modpack", t), &src, &facts(), &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        assert!(p.ops.iter().any(|o| matches!(o, Op::Pull { url, .. } if url.ends_with("/packs/DigitalReality/versions/5.0.1/Configs.zip"))));
        assert!(p.ops.iter().any(|o| matches!(o, Op::Extract { .. })));
        assert!(p.ops.iter().any(|o| matches!(o, Op::MoveMany { moves } if moves.iter().any(|m| m.to == "config/a.toml"))));
        assert!(p.ops.iter().any(|o| matches!(o, Op::Pull { to, hash, .. } if to == "mods/WitherSkeletonTweaks-1.21.1-10.0.2.jar" && hash.md5.is_some())));
    }

    /// ATLauncher `extract` archives: each is pulled and unpacked into its own staging folder, lands in its own
    /// target folder, and the Configs.zip (last) wins a path both write, as in the launcher.
    #[test]
    fn modpack_unpacks_several_archives_and_the_last_wins() {
        let entry = |p: &str| archive::Entry { path: p.into(), size: 1, dir: false };
        let file = |url: &str| crate::market::VersionFile { url: url.into(), filename: "x.zip".into(), size: 10, primary: false, hashes: Hashes { md5: Some("a".repeat(32)), ..Default::default() } };
        let scripts = pack::PackOverrides {
            archive: file("https://download.nodecdn.net/containers/atl/packs/X/files/scripts.zip"),
            report: archive::Report { entries: vec![entry("scripts/a.zs"), entry("config/shared.cfg")], uncompressed: 2 },
            prefixes: vec![String::new()],
            into: String::new(),
        };
        let coremod = pack::PackOverrides {
            archive: file("https://download.nodecdn.net/containers/atl/packs/X/files/core.zip"),
            report: archive::Report { entries: vec![entry("FastCraft.jar")], uncompressed: 1 },
            prefixes: vec![String::new()],
            into: "coremods".into(),
        };
        let configs = pack::PackOverrides {
            archive: file("https://download.nodecdn.net/containers/atl/packs/X/versions/1/Configs.zip"),
            report: archive::Report { entries: vec![entry("config/shared.cfg")], uncompressed: 1 },
            prefixes: vec![String::new()],
            into: String::new(),
        };
        let pack = pack::PackSource { name: "X".into(), loader: "forge".into(), minecraft: Some("1.7.10".into()), files: vec![], archives: vec![scripts, coremod, configs], problems: vec![] };
        assert_eq!(pack.paths(), vec!["config/shared.cfg", "scripts/a.zs", "coremods/FastCraft.jar", "config/shared.cfg"]);
        let v = ver("1", &["forge"], &["1.7.10"], "release", "x");
        let mut t = target(Some("sv"), "forge");
        t.profile.version = Some("1.7.10".into());
        let src = ModpackSource { version: &v, provider: "atlauncher", project_id: "X", pack: &pack };
        let p = build_modpack(plan_for("modpack", t), &src, &facts(), &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        let extracts: Vec<(&str, &str)> = p.ops.iter().filter_map(|o| if let Op::Extract { archive, into } = o { Some((archive.as_str(), into.as_str())) } else { None }).collect();
        assert_eq!(extracts, vec![(staging("pack/pack.zip").as_str(), staging("pack").as_str()), (staging("pack1/pack.zip").as_str(), staging("pack1").as_str()), (staging("pack2/pack.zip").as_str(), staging("pack2").as_str())].iter().map(|(a, b)| (*a, *b)).collect::<Vec<_>>());
        let moves: Vec<(String, String)> = p.ops.iter().filter_map(|o| if let Op::MoveMany { moves } = o { Some(moves.clone()) } else { None }).flatten().map(|m| (m.from, m.to)).collect();
        assert_eq!(moves, vec![
            (staging("pack2/config/shared.cfg"), "config/shared.cfg".to_string()),
            (staging("pack1/FastCraft.jar"), "coremods/FastCraft.jar".to_string()),
            (staging("pack/scripts/a.zs"), "scripts/a.zs".to_string()),
        ]);        // the jar an archive put in coremods/ is recorded (so an update can remove it); the configs and scripts aren't
        let added: Vec<&str> = p.ops.iter().filter_map(|o| if let Op::Record { add, .. } = o { Some(add.iter().map(|i| i.path.as_str()).collect::<Vec<_>>()) } else { None }).flatten().collect();
        assert_eq!(added, vec!["coremods/FastCraft.jar"]);

        // an update: the old version's archive jar is gone (removed), a former download now placed by an archive stays
        let mut f = facts();
        f.manifest.modpack = Some(manifest::Modpack { provider: "atlauncher".into(), project_id: "X".into(), version_id: "0".into(), version_number: "0".into(), installed_at: String::new(), job_id: None });
        let ir = ItemRef { category: "mod".into(), provider: "external".into(), project_id: String::new(), version_id: String::new(), version_number: "x".into() };
        for path in ["coremods/Old.jar", "coremods/FastCraft.jar"] {
            f.manifest.items.push(manifest_item(&ir, path, &Hashes::default(), 1, "modpack", vec!["X".into()]));
            f.existing.insert(path.into(), FileFact { size: 1, dir: false, sha1: None, sha512: None, md5: None });
        }
        let v = ver("2", &["forge"], &["1.7.10"], "release", "x");
        let mut t = target(Some("sv"), "forge");
        t.profile.version = Some("1.7.10".into());
        let src = ModpackSource { version: &v, provider: "atlauncher", project_id: "X", pack: &pack };
        let p = build_modpack(plan_for("modpack", t), &src, &f, &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        let removed: Vec<&str> = p.ops.iter().filter_map(|o| if let Op::Remove { path, reason } = o { (reason == "no longer in the modpack").then_some(path.as_str()) } else { None }).collect();
        assert_eq!(removed, vec!["coremods/Old.jar"]);

        // an archive holding its own file name, and archives too big together, block
        let mut evil = pack.clone();
        evil.archives[1].report.entries.push(archive::Entry { path: "pack.zip".into(), size: 1, dir: false });
        let v = ver("1", &["forge"], &["1.7.10"], "release", "x");
        let mut t = target(Some("sv"), "forge");
        t.profile.version = Some("1.7.10".into());
        let p = build_modpack(plan_for("modpack", t.clone()), &ModpackSource { version: &v, provider: "atlauncher", project_id: "X", pack: &evil }, &facts(), &[]);
        assert!(p.blocked.as_ref().is_some_and(|b| b.reason.contains("pack.zip")), "{:?}", p.blocked);
        let mut big = pack.clone();
        for a in &mut big.archives {
            a.report.uncompressed = archive::MAX_UNCOMPRESSED / 2;
        }
        let p = build_modpack(plan_for("modpack", t), &ModpackSource { version: &v, provider: "atlauncher", project_id: "X", pack: &big }, &facts(), &[]);
        assert!(p.blocked.as_ref().is_some_and(|b| b.reason.contains("at most 4 GiB")), "{:?}", p.blocked);
    }
}
