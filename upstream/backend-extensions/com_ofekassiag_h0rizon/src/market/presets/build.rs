//! Preset plans (MARKETPLACE_PLAN.md §8.3 create, §8.4 replace, §8.5 update): a preset application is one more
//! plan kind for the v0.7 engine, made of its whitelisted ops and run by the same runner (durable jobs,
//! Idempotency-Key, confirmation, rollback). Pure: the caller gathers the facts (target, files, content manifest,
//! the previous application, resolved components, the inspected world archive).
//!
//! - **create** (`preset_create`): `instance_create` (ADR 0007, non-truncating reinstall, never activated), then
//!   every write lands in `instances/<new>/` (`fresh` writes, the runner asserts the root per op).
//! - **replace** (`preset_apply`): the instance must run the preset's software on a version it supports; a snapshot
//!   of every path the plan replaces or removes (plus `.h0/content.json` and `.h0/preset.json`, so there is always a
//!   restore point) comes first; a world is only touched when the preset ships one in `replace` mode **and** the user
//!   ticked it (core backup + typed name).
//! - **update** (`preset_apply`): 3-way: files the user didn't touch are updated, edited ones kept unless the user
//!   takes the preset's version (`optional: ["file:<path>"]`), components bumped only when still compatible and not
//!   changed by the user.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;
use utoipa::ToSchema;

use crate::market::{
    curation::FlagMatch,
    engine::{
        compat::{Fix, software_name},
        manifest::Manifest,
        plan::{self, Facts, IncompatibleOut, Op, Plan, PlanPreset, WorldArchive, block, warn},
        resolve::{Request, Resolution},
    },
    Category, Provider,
};

use super::{
    applied::{self, Applied, AppliedComponent, AppliedFile},
    manifest::{Component, PresetManifest},
    merge::{self, Decision},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Create,
    Replace,
    Update,
}

impl Mode {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "create" => Some(Self::Create),
            "replace" => Some(Self::Replace),
            "update" => Some(Self::Update),
            _ => None,
        }
    }

    pub fn id(self) -> &'static str {
        match self {
            Self::Create => "create",
            Self::Replace => "replace",
            Self::Update => "update",
        }
    }

    pub fn kind(self) -> &'static str {
        if self == Self::Create { "preset_create" } else { "preset_apply" }
    }
}

#[derive(Clone, Debug)]
pub struct NewInstance {
    pub slug: String,
    pub name: String,
    pub version: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct CompAction {
    pub component: Component,
    /// `add` | `update` | `keep` | `remove`.
    pub action: &'static str,
    /// Installed version id now, when installed.
    pub from: Option<String>,
    pub reason: Option<String>,
    /// Installed path, when installed.
    pub path: Option<String>,
}

/* ---------------- diff shapes (docs/marketplace-api-presets-community.md PresetDiff) ---------------- */

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct SoftwareDiff {
    pub from: Option<String>,
    pub to: String,
    pub compatible: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct ComponentDiff {
    pub id: String,
    pub title: String,
    pub category: String,
    pub action: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    pub required: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct FileDiff {
    pub path: String,
    /// `add` | `replace` | `merge`.
    pub action: String,
    pub user_edited: bool,
    /// Extra (additive): the file is left as it is (an edit the update keeps).
    pub kept: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct PropertyDiff {
    pub key: String,
    pub from: Option<String>,
    pub to: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct WorldDiff {
    /// `keep` | `add` | `replace`.
    pub action: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
pub struct PresetDiff {
    pub software: SoftwareDiff,
    pub components: Vec<ComponentDiff>,
    pub files: Vec<FileDiff>,
    pub properties: Vec<PropertyDiff>,
    pub world: WorldDiff,
    pub kept: Vec<String>,
}

/* ---------------- components ---------------- */

pub fn selected(m: &PresetManifest, optional: &[String]) -> Vec<Component> {
    m.components.iter().filter(|c| c.required || optional.contains(&c.id)).cloned().collect()
}

/// What happens to each component (before resolving): add, update, keep, or (update mode) remove.
pub fn component_actions(mode: Mode, m: &PresetManifest, optional: &[String], applied: Option<&Applied>, content: &Manifest) -> Vec<CompAction> {
    let mut out = vec![];
    let installed = |provider: &str, project: &str| content.items.iter().find(|i| i.provider == provider && i.project_id == project);
    for c in selected(m, optional) {
        let old = applied.and_then(|a| a.components.iter().find(|o| o.provider == c.provider && o.project == c.project));
        let (action, from, reason, path) = match (mode, installed(&c.provider, &c.project)) {
            (Mode::Create, _) => ("add", None, None, None),
            (Mode::Update, None) if old.is_some() => ("keep", None, Some("you removed it".to_string()), None),
            (_, None) => ("add", None, None, None),
            (_, Some(i)) if i.version_id == c.version => ("keep", Some(i.version_id.clone()), None, Some(i.path.clone())),
            (Mode::Update, Some(i)) if old.is_some_and(|o| o.version != i.version_id) => {
                ("keep", Some(i.version_id.clone()), Some("you changed its version".to_string()), Some(i.path.clone()))
            }
            (_, Some(i)) => ("update", Some(i.version_id.clone()), None, Some(i.path.clone())),
        };
        out.push(CompAction { component: c, action, from, reason, path });
    }
    if mode == Mode::Update
        && let Some(a) = applied
    {
        for o in &a.components {
            if out.iter().any(|x| x.component.provider == o.provider && x.component.project == o.project) {
                continue;
            }
            let comp = Component {
                id: o.id.clone(),
                category: o.category.clone(),
                provider: o.provider.clone(),
                project: o.project.clone(),
                version: o.version.clone(),
                required: true,
                title: None,
                icon_url: None,
            };
            match installed(&o.provider, &o.project) {
                // still exactly what the preset installed: it goes with the preset
                Some(i) if i.version_id == o.version => {
                    out.push(CompAction { component: comp, action: "remove", from: Some(i.version_id.clone()), reason: Some("no longer in the preset".into()), path: Some(i.path.clone()) })
                }
                Some(i) => out.push(CompAction {
                    component: comp,
                    action: "keep",
                    from: Some(i.version_id.clone()),
                    reason: Some("no longer in the preset, but you changed it".into()),
                    path: Some(i.path.clone()),
                }),
                None => {}
            }
        }
    }
    out
}

/// Resolver requests (pinned versions) for the components to add or update.
pub fn requests(actions: &[CompAction]) -> Vec<Request> {
    actions
        .iter()
        .filter(|a| a.action == "add" || a.action == "update")
        .filter_map(|a| {
            Some(Request {
                category: Category::parse(&a.component.category)?,
                provider: Provider::parse(&a.component.provider)?,
                project_id: a.component.project.clone(),
                version_id: Some(a.component.version.clone()),
            })
        })
        .collect()
}

/* ---------------- the builder ---------------- */

pub struct Input<'a> {
    pub mode: Mode,
    pub preset: PlanPreset,
    pub manifest: &'a PresetManifest,
    pub optional: &'a [String],
    pub replace_world: bool,
    pub test_boot: bool,
    pub actions: &'a [CompAction],
    pub res: &'a Resolution,
    pub world: Option<&'a WorldArchive<'a>>,
    /// Preset file path → its current text (None = missing).
    pub current: &'a BTreeMap<String, Option<String>>,
    pub applied: Option<&'a Applied>,
    pub new_instance: Option<&'a NewInstance>,
    /// The server's memory limit (MiB, 0 = unlimited).
    pub memory_limit_mb: i64,
    /// The target's server.properties now.
    pub props_text: Option<&'a str>,
}

fn write_action(mode: &str) -> &'static str {
    if mode == "replace" { "replace" } else { "merge" }
}

/// Build the plan (`plan` = a fresh `new_plan` with the target, kind = [`Mode::kind`]) and its diff.
pub fn build(mut plan: Plan, input: &Input, facts: &Facts, flags: &[FlagMatch]) -> (Plan, PresetDiff) {
    let m = input.manifest;
    let mode = input.mode;
    let fresh = mode == Mode::Create;
    plan.preset = Some(input.preset.clone());

    /* software, Java, memory */
    let versions = m.versions();
    let to_version = match (mode, input.new_instance) {
        (Mode::Create, Some(ni)) => ni.version.clone(),
        _ => plan.target.profile.version.clone().filter(|v| versions.contains(v)).unwrap_or_else(|| m.software.version.clone()),
    };
    let to = format!("{} {to_version}", software_name(Some(&m.software.id)));
    let mut sw = SoftwareDiff { from: None, to, compatible: true, reason: None };
    match (mode, input.new_instance) {
        (Mode::Create, Some(ni)) => {
            if !versions.contains(&ni.version) {
                sw.compatible = false;
                sw.reason = Some(format!("This preset runs on Minecraft {}.", versions.join(", ")));
            }
        }
        (Mode::Create, None) => {
            sw.compatible = false;
            sw.reason = Some("A new instance needs a name and a folder.".into());
        }
        _ => {
            let p = plan.target.profile.clone();
            sw.from = Some(format!("{} {}", software_name(p.software.as_deref()), p.version.clone().unwrap_or_else(|| "(version unknown)".into())));
            if p.software.as_deref() != Some(m.software.id.as_str()) {
                sw.compatible = false;
                sw.reason = Some(format!(
                    "This preset needs {}, this target runs {}. Create a new instance instead.",
                    software_name(Some(&m.software.id)),
                    software_name(p.software.as_deref())
                ));
                let fix = Fix::NewInstance { label: format!("Create a new {} instance from this preset", software_name(Some(&m.software.id))), software: m.software.id.clone(), version: Some(m.software.version.clone()) };
                plan.incompatible.push(IncompatibleOut {
                    project_id: input.preset.slug.clone(),
                    reasons: vec![sw.reason.clone().unwrap_or_default()],
                    fixes: serde_json::to_value(&fix).into_iter().collect(),
                });
            } else if let Some(v) = &p.version {
                if !versions.contains(v) {
                    sw.compatible = false;
                    sw.reason = Some(format!(
                        "This preset runs on Minecraft {}, this target runs {v}. Create a new instance instead, or change the instance's version first.",
                        versions.join(", ")
                    ));
                }
            } else {
                warn(&mut plan, "version_unknown", "The target's Minecraft version is unknown, so it couldn't be checked against the preset.");
            }
            if let (Some(min), Some(j)) = (m.java.as_ref().and_then(|j| j.min), p.java)
                && j < min
            {
                block(&mut plan, format!("This preset needs Java {min}, this instance uses Java {j}."));
            }
        }
    }
    if let Some(r) = &sw.reason
        && !sw.compatible
    {
        block(&mut plan, r.clone());
    }
    let (min, rec) = m.memory();
    if input.memory_limit_mb > 0 {
        if let Some(min) = min
            && min > input.memory_limit_mb
        {
            block(&mut plan, format!("This preset needs at least {min} MiB of memory; the server has {} MiB.", input.memory_limit_mb));
        } else if let Some(rec) = rec
            && rec > input.memory_limit_mb
        {
            warn(&mut plan, "memory_low", format!("The preset recommends {rec} MiB of memory; the server has {} MiB.", input.memory_limit_mb));
        }
    }
    if let Some(p) = m.startup.as_ref().and_then(|s| s.jvm_flags_profile.as_deref()) {
        warn(&mut plan, "jvm_profile", format!("The preset suggests the {p} JVM flags; the panel doesn't change startup flags, set them under Startup if you want them."));
    }
    if input.test_boot {
        warn(&mut plan, "test_boot_unavailable", "Test boot isn't available on this panel yet: the plan applies directly. Use Roll back if the server doesn't start.");
    }

    /* components */
    // update mode: a component that is no longer compatible keeps its current version instead of blocking
    let mut res = input.res.clone();
    let mut conflicts: BTreeMap<String, String> = BTreeMap::new();
    if mode == Mode::Update {
        res.incompatible.retain(|i| {
            let updating = input.actions.iter().any(|a| a.action == "update" && a.component.project == i.project_id);
            if updating {
                conflicts.insert(i.project_id.clone(), i.reasons.join(" "));
            }
            !updating
        });
    } else {
        for i in &res.incompatible {
            conflicts.insert(i.project_id.clone(), i.reasons.join(" "));
        }
    }
    let mut comp_ops = plan::files_ops(&mut plan, &res, facts);
    let (mut rec_add, mut rec_remove) = match comp_ops.pop() {
        Some(Op::Record { add, remove, .. }) => (add, remove),
        Some(other) => {
            comp_ops.push(other);
            (vec![], vec![])
        }
        None => (vec![], vec![]),
    };
    for a in rec_add.iter_mut() {
        a.origin = "preset".into();
    }
    let mut snapshot: Vec<String> = vec![];
    let mut remove_ops = vec![];
    for a in input.actions.iter().filter(|a| a.action == "remove") {
        if let Some(p) = &a.path
            && facts.existing.contains_key(p)
        {
            snapshot.push(p.clone());
            remove_ops.push(Op::Remove { path: p.clone(), reason: "no longer in the preset".into() });
            rec_remove.push(p.clone());
        }
    }

    /* world */
    let mut need_backup = None;
    let mut world_ops: Vec<Op> = vec![];
    let mut cleanup: Vec<Op> = vec![];
    let mut world = WorldDiff { action: "keep".into(), name: None };
    let want_world = match (&m.world, mode) {
        (Some(_), Mode::Create) => Some(false),
        (Some(w), _) if w.mode == "replace" && input.replace_world => Some(true),
        (Some(w), _) if w.mode == "replace" => {
            warn(&mut plan, "world_not_replaced", "The preset ships a world; your world stays unless you tick \"Replace the world\".");
            None
        }
        _ => None,
    };
    if let Some(replace) = want_world {
        match input.world {
            Some(w) => {
                let level = plan.target.profile.level_name.clone();
                let name = if replace { None } else { Some(level.as_str()) };
                if let Some((ops, nb)) = plan::world_ops(&mut plan, w, replace, name, facts) {
                    need_backup = nb;
                    for op in ops {
                        match op {
                            Op::Record { add, .. } => rec_add.extend(add.into_iter().map(|mut a| {
                                a.origin = "preset".into();
                                a
                            })),
                            Op::Cleanup { .. } => cleanup.push(op),
                            other => world_ops.push(other),
                        }
                    }
                    world = WorldDiff { action: if replace { "replace".into() } else { "add".into() }, name: Some(level) };
                }
            }
            None => block(&mut plan, "The preset's world couldn't be checked."),
        }
    }

    /* files (3-way) */
    let mut writes = vec![];
    let mut files_diff = vec![];
    let mut record_files: BTreeMap<String, AppliedFile> = BTreeMap::new();
    let mut edited_kept = 0;
    for f in &m.files {
        let content = f.content.clone().unwrap_or_default();
        let new_sha = merge::sha256_hex(&content);
        let base = input.applied.and_then(|a| a.files.get(&f.path));
        let cur_text = input.current.get(&f.path).cloned().flatten();
        let cur_sha = cur_text.as_deref().map(merge::sha256_hex);
        let take_theirs = mode != Mode::Update || input.optional.iter().any(|o| o.strip_prefix("file:") == Some(f.path.as_str()));
        let decision = if fresh { Decision::Add } else { merge::three_way(base, cur_sha.as_deref(), &new_sha, take_theirs) };
        let rec = AppliedFile { written: String::new(), content: new_sha.clone(), mode: f.mode.clone() };
        match decision {
            Decision::Add => {
                writes.push(Op::WriteText { path: f.path.clone(), mode: f.mode.clone(), content, expect: None, fresh });
                record_files.insert(f.path.clone(), rec);
                files_diff.push(FileDiff { path: f.path.clone(), action: "add".into(), user_edited: false, kept: false, reason: None });
            }
            Decision::Write { edited } => {
                snapshot.push(f.path.clone());
                writes.push(Op::WriteText { path: f.path.clone(), mode: f.mode.clone(), content, expect: cur_sha.clone(), fresh: false });
                record_files.insert(f.path.clone(), rec);
                files_diff.push(FileDiff { path: f.path.clone(), action: write_action(&f.mode).into(), user_edited: edited, kept: false, reason: None });
            }
            Decision::Keep { reason } => {
                edited_kept += 1;
                if let Some(b) = base {
                    record_files.insert(f.path.clone(), b.clone());
                }
                files_diff.push(FileDiff { path: f.path.clone(), action: write_action(&f.mode).into(), user_edited: true, kept: true, reason: Some(reason) });
            }
            Decision::Unchanged => {
                if let Some(b) = base {
                    record_files.insert(f.path.clone(), b.clone());
                }
            }
        }
    }

    /* properties */
    let mut props_diff = vec![];
    let mut set: BTreeMap<String, String> = BTreeMap::new();
    for (k, v) in &m.properties {
        let from = input.props_text.and_then(|t| plan::properties_get(t, k));
        if from.as_deref() != Some(v.as_str()) {
            props_diff.push(PropertyDiff { key: k.clone(), from, to: v.clone() });
            set.insert(k.clone(), v.clone());
        }
    }
    let mut prop_ops = vec![];
    if !set.is_empty() {
        if fresh {
            let content: String = set.iter().map(|(k, v)| format!("{k}={v}\n")).collect();
            prop_ops.push(Op::WriteText { path: "server.properties".into(), mode: "merge-properties".into(), content, expect: None, fresh: true });
        } else {
            snapshot.push("server.properties".into());
            prop_ops.push(Op::PropertiesSet { path: "server.properties".into(), set });
        }
    }

    /* the record of what this target now carries */
    let mut components = vec![];
    for a in input.actions {
        if a.action == "remove" || conflicts.contains_key(&a.component.project) && a.action == "update" {
            if a.action == "update"
                && let Some(old) = input.applied.and_then(|x| x.components.iter().find(|o| o.project == a.component.project))
            {
                components.push(old.clone());
            }
            continue;
        }
        let c = &a.component;
        if a.action == "keep" && a.reason.is_some() {
            // a user change: remember what the preset had, so the next update sees the change too
            if let Some(old) = input.applied.and_then(|x| x.components.iter().find(|o| o.provider == c.provider && o.project == c.project)) {
                components.push(old.clone());
            }
            continue;
        }
        let path = rec_add.iter().find(|i| i.provider == c.provider && i.project_id == c.project).map(|i| i.path.clone()).or(a.path.clone());
        components.push(AppliedComponent { id: c.id.clone(), category: c.category.clone(), provider: c.provider.clone(), project: c.project.clone(), version: c.version.clone(), path });
    }
    let record = Applied {
        schema: applied::SCHEMA.into(),
        preset_id: input.preset.id,
        preset_slug: input.preset.slug.clone(),
        preset_name: input.preset.name.clone(),
        version_id: input.preset.version_id,
        version: input.preset.version.clone(),
        applied_at: String::new(),
        job_id: None,
        files: record_files,
        components,
        properties: m.properties.clone(),
    };

    /* assemble */
    let mut ops = vec![];
    if let (Mode::Create, Some(ni)) = (mode, input.new_instance) {
        ops.push(Op::InstanceCreate { slug: ni.slug.clone(), name: ni.name.clone(), software: m.software.id.clone(), version: ni.version.clone() });
    } else {
        // replace and update always carry a restore point (§8.4)
        snapshot.push(crate::market::engine::paths::MANIFEST.into());
        snapshot.push(crate::market::engine::paths::APPLIED.into());
        let mut seen = BTreeSet::new();
        snapshot.retain(|p| seen.insert(p.clone()));
        ops.push(Op::Snapshot { paths: snapshot });
    }
    ops.extend(comp_ops);
    ops.extend(remove_ops);
    ops.extend(world_ops);
    ops.extend(writes);
    ops.extend(prop_ops);
    ops.push(Op::Record { add: rec_add, remove: rec_remove, modpack: None });
    ops.push(Op::PresetRecord { applied: record });
    ops.extend(cleanup);
    plan.ops = ops;

    /* diff: components */
    let title_of = |c: &Component| c.title.clone().unwrap_or_else(|| c.project.clone());
    let mut comps = vec![];
    for a in input.actions {
        let c = &a.component;
        let (action, reason) = match conflicts.get(&c.project) {
            Some(r) => ("conflict", Some(if mode == Mode::Update { format!("{r} It stays at its current version.") } else { r.clone() })),
            None => (a.action, a.reason.clone()),
        };
        comps.push(ComponentDiff {
            id: c.id.clone(),
            title: title_of(c),
            category: c.category.clone(),
            action: action.into(),
            from: a.from.clone(),
            to: (a.action != "remove").then(|| c.version.clone()),
            required: c.required,
            reason,
        });
    }
    for (p, by) in &input.res.optional {
        warn(&mut plan, "optional_dependency", format!("{p} is an optional dependency of {by}; it isn't installed."));
    }

    /* diff: kept */
    let mut kept = vec![];
    if fresh {
        kept.push("Your other instances, including the active one, are not touched.".to_string());
        kept.push("The new instance is not switched to: you choose when.".to_string());
    } else {
        if world.action != "replace" {
            kept.push(format!("{}/ (your world)", plan.target.profile.level_name));
        }
        kept.push("player data (ops, whitelist, bans, player files)".into());
        let preset_projects: BTreeSet<(&str, &str)> = input.actions.iter().map(|a| (a.component.provider.as_str(), a.component.project.as_str())).collect();
        let others = facts.manifest.items.iter().filter(|i| !preset_projects.contains(&(i.provider.as_str(), i.project_id.as_str())) && i.category != "world").count();
        if others > 0 {
            kept.push(format!("{others} other installed item{}", if others == 1 { "" } else { "s" }));
        }
        kept.push("plugins, mods and config files the preset doesn't include".into());
        if edited_kept > 0 {
            kept.push(format!("your edits to {edited_kept} file{}", if edited_kept == 1 { "" } else { "s" }));
        }
        if let Some(a) = input.applied {
            let dropped = a.files.keys().filter(|p| !m.files.iter().any(|f| &f.path == *p)).count();
            if dropped > 0 {
                kept.push(format!("{dropped} file{} the previous version wrote", if dropped == 1 { "" } else { "s" }));
            }
        }
    }

    plan::flags_for(&mut plan, flags);
    let plan = plan::finalize(plan, facts, need_backup.as_deref());
    let diff = PresetDiff { software: sw, components: comps, files: files_diff, properties: props_diff, world, kept };
    (plan, diff)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::market::engine::{
        compat::tests::profile,
        manifest,
        paths,
        plan::{FileFact, PlanTarget, new_plan, verify},
        resolve::Node,
        runner::{self, JobState, Outcome, RestoreState, tests::{Fake, MemStore, sha512, version_with, visible}},
    };

    fn preset_manifest() -> PresetManifest {
        super::super::manifest::parse(&serde_json::json!({
            "schema": "h0preset/1", "name": "Survival+", "version": "1.0.0",
            "software": {"id": "paper", "version": "1.21.4"},
            "resources": {"memory_mb": {"min": 1024, "recommended": 4096}},
            "properties": {"difficulty": "hard"},
            "components": [
                {"id": "a", "category": "plugin", "provider": "modrinth", "project": "a", "version": "a1", "required": true},
                {"id": "b", "category": "plugin", "provider": "modrinth", "project": "b", "version": "b1", "required": false}
            ],
            "files": [
                {"path": "plugins/A/config.yml", "mode": "replace", "content": "greeting: hello\n"},
                {"path": "bukkit.yml", "mode": "merge-yaml", "content": "settings:\n  allow-end: false\n"}
            ],
            "world": {"provider": "curseforge", "project": "123", "version": "456", "mode": "replace"}
        }))
        .unwrap()
    }

    fn pref(mode: Mode, version: &str) -> PlanPreset {
        PlanPreset { id: uuid::Uuid::from_u128(5), slug: "survival-plus".into(), name: "Survival+".into(), version_id: uuid::Uuid::from_u128(6), version: version.into(), mode: mode.id().into() }
    }

    fn target(slug: &str, software: &str) -> PlanTarget {
        PlanTarget { instance: Some(slug.into()), root: paths::target_root(Some(slug)).unwrap(), name: "Survival".into(), profile: profile(software, "1.21.4") }
    }

    fn res_for(fake: &mut Fake, comps: &[(&str, &str)]) -> Resolution {
        let nodes = comps
            .iter()
            .map(|(p, v)| {
                let ver = version_with(v, v.as_bytes());
                fake.urls.insert(ver.files[0].url.clone(), v.as_bytes().to_vec());
                Node { category: Category::Plugin, provider: Provider::Modrinth, project_id: (*p).into(), version: ver, required_by: vec![], root: true }
            })
            .collect();
        Resolution { nodes, ..Default::default() }
    }

    fn job(plan: Plan) -> JobState {
        JobState { id: uuid::Uuid::from_u128(9), plan, journal: vec![], step: 0, bytes_done: 0, current: None, restore: RestoreState::default(), user: uuid::Uuid::nil() }
    }

    fn input<'a>(
        mode: Mode,
        m: &'a PresetManifest,
        actions: &'a [CompAction],
        res: &'a Resolution,
        current: &'a BTreeMap<String, Option<String>>,
        applied: Option<&'a Applied>,
        ni: Option<&'a NewInstance>,
        props: Option<&'a str>,
    ) -> Input<'a> {
        Input {
            mode,
            preset: pref(mode, &m.version),
            manifest: m,
            optional: &[],
            replace_world: false,
            test_boot: false,
            actions,
            res,
            world: None,
            current,
            applied,
            new_instance: ni,
            memory_limit_mb: 0,
            props_text: props,
        }
    }

    #[tokio::test]
    async fn create_from_preset_never_writes_outside_new_instance() {
        let mut m = preset_manifest();
        m.world = None;
        let mut fake = Fake::default();
        fake.files.lock().unwrap().insert("/instances/survival/plugins/x.jar".into(), b"keep".to_vec());
        fake.files.lock().unwrap().insert("/.h0/active".into(), b"survival\n".to_vec());
        let res = res_for(&mut fake, &[("a", "a1")]);
        let actions = component_actions(Mode::Create, &m, &[], None, &Manifest::default());
        assert_eq!(actions.iter().map(|a| a.action).collect::<Vec<_>>(), vec!["add"]);
        let ni = NewInstance { slug: "fresh".into(), name: "Fresh".into(), version: "1.21.4".into() };
        let mut t = target("fresh", "paper");
        t.name = "Fresh".into();
        let current = BTreeMap::new();
        let inp = input(Mode::Create, &m, &actions, &res, &current, None, Some(&ni), None);
        let (p, diff) = build(new_plan(Mode::Create.kind(), uuid::Uuid::nil(), uuid::Uuid::nil(), t, "now"), &inp, &Facts::default(), &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        assert!(verify(&p));
        assert!(matches!(&p.ops[0], Op::InstanceCreate { slug, .. } if slug == "fresh"));
        assert!(!p.ops.iter().any(Op::destructive), "create is never destructive");
        assert_eq!(diff.files.iter().map(|f| f.action.as_str()).collect::<Vec<_>>(), vec!["add", "add"]);
        assert_eq!(diff.properties[0].key, "difficulty");
        let before = fake.tree();
        let mut st = job(p.clone());
        assert_eq!(runner::run(&fake, &MemStore::default(), &mut st).await, Outcome::Succeeded);
        let t = fake.tree();
        for w in fake.writes.lock().unwrap().iter() {
            assert!(paths::under_root(w, "/instances/fresh") || w == "/.h0/install", "wrote outside the new instance: {w}");
        }
        for (k, v) in &before {
            assert_eq!(t.get(k), Some(v), "{k} changed");
        }
        assert_eq!(t.get("/instances/fresh/plugins/A/config.yml").unwrap(), b"greeting: hello\n");
        assert!(String::from_utf8_lossy(t.get("/instances/fresh/server.properties").unwrap()).contains("difficulty=hard"));
        assert!(t.contains_key("/instances/fresh/plugins/a1.jar"));
        let rec = Applied::parse(&String::from_utf8_lossy(t.get("/instances/fresh/.h0/preset.json").unwrap())).unwrap();
        assert_eq!(rec.files["plugins/A/config.yml"].written, merge::sha256_hex("greeting: hello\n"));
        assert_eq!(rec.components[0].path.as_deref(), Some("plugins/a1.jar"));
        assert_eq!(*fake.preset_rows.lock().unwrap(), Some("1.0.0".to_string()));
        assert_eq!(t.get("/.h0/active").unwrap(), b"survival\n", "never activated");
        // rolling the job back drops the new instance, nothing else
        runner::rollback_finished(&fake, &st).await.unwrap();
        assert_eq!(fake.tree(), before);
    }

    #[test]
    fn create_checks_version_and_memory() {
        let mut m = preset_manifest();
        m.world = None;
        let res = Resolution::default();
        let current = BTreeMap::new();
        let ni = NewInstance { slug: "fresh".into(), name: "Fresh".into(), version: "1.20.1".into() };
        let inp = input(Mode::Create, &m, &[], &res, &current, None, Some(&ni), None);
        let (p, d) = build(new_plan("preset_create", uuid::Uuid::nil(), uuid::Uuid::nil(), target("fresh", "paper"), "now"), &inp, &Facts::default(), &[]);
        assert!(p.blocked.is_some());
        assert!(!d.software.compatible);
        let ni = NewInstance { slug: "fresh".into(), name: "Fresh".into(), version: "1.21.4".into() };
        let mut inp = input(Mode::Create, &m, &[], &res, &current, None, Some(&ni), None);
        inp.memory_limit_mb = 512;
        let (p, _) = build(new_plan("preset_create", uuid::Uuid::nil(), uuid::Uuid::nil(), target("fresh", "paper"), "now"), &inp, &Facts::default(), &[]);
        assert!(p.blocked.as_ref().is_some_and(|b| b.reason.contains("memory")));
        inp.memory_limit_mb = 2048;
        let (p, _) = build(new_plan("preset_create", uuid::Uuid::nil(), uuid::Uuid::nil(), target("fresh", "paper"), "now"), &inp, &Facts::default(), &[]);
        assert!(p.blocked.is_none());
        assert!(p.warnings.iter().any(|w| w.code == "memory_low"));
    }

    /// An instance that runs Paper 1.21.4 with an unrelated plugin, a world and an old config.
    fn replace_scenario() -> (Fake, Facts, BTreeMap<String, Option<String>>) {
        let fake = Fake::default();
        let root = "/instances/survival";
        let put = |p: &str, v: &[u8]| {
            fake.files.lock().unwrap().insert(format!("{root}/{p}"), v.to_vec());
        };
        put("plugins/other.jar", b"other");
        put("plugins/A/config.yml", b"greeting: old\n");
        put("bukkit.yml", b"settings:\n  allow-end: true\n  keep: 1\n");
        put("server.properties", b"motd=Mine\ndifficulty=easy\n");
        put("world/level.dat", b"lvl");
        put("ops.json", b"[]");
        fake.files.lock().unwrap().insert("/instances/creative/plugins/c.jar".into(), b"c".to_vec());
        let mut facts = Facts::default();
        for p in ["plugins/other.jar", "plugins/A/config.yml", "bukkit.yml", "server.properties"] {
            let v = fake.files.lock().unwrap().get(&format!("{root}/{p}")).cloned().unwrap();
            facts.existing.insert(p.into(), FileFact { size: v.len() as u64, dir: false, sha1: None, sha512: Some(sha512(&v)), md5: None });
        }
        facts.existing.insert("world".into(), FileFact { size: 3, dir: true, sha1: None, sha512: None, md5: None });
        let mut current = BTreeMap::new();
        current.insert("plugins/A/config.yml".to_string(), Some("greeting: old\n".to_string()));
        current.insert("bukkit.yml".to_string(), Some("settings:\n  allow-end: true\n  keep: 1\n".to_string()));
        (fake, facts, current)
    }

    #[tokio::test]
    async fn replace_keeps_unlisted_files_and_world_untouched_unless_ticked() {
        let m = preset_manifest();
        let (mut fake, facts, current) = replace_scenario();
        let res = res_for(&mut fake, &[("a", "a1")]);
        let actions = component_actions(Mode::Replace, &m, &[], None, &facts.manifest);
        let props = "motd=Mine\ndifficulty=easy\n";
        let inp = input(Mode::Replace, &m, &actions, &res, &current, None, None, Some(props));
        let (p, diff) = build(new_plan("preset_apply", uuid::Uuid::nil(), uuid::Uuid::nil(), target("survival", "paper"), "now"), &inp, &facts, &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        assert!(matches!(&p.ops[0], Op::Snapshot { paths } if paths.contains(&"plugins/A/config.yml".to_string()) && paths.contains(&"server.properties".to_string())));
        assert_ne!(p.restore_point.kind, "none");
        assert_eq!(diff.world.action, "keep");
        assert!(p.warnings.iter().any(|w| w.code == "world_not_replaced"));
        assert!(diff.kept.iter().any(|k| k.starts_with("world/")));
        assert_eq!(diff.files.iter().map(|f| (f.action.as_str(), f.user_edited)).collect::<Vec<_>>(), vec![("replace", false), ("merge", false)]);
        assert_eq!(diff.properties, vec![PropertyDiff { key: "difficulty".into(), from: Some("easy".into()), to: "hard".into() }]);
        let before = fake.tree();
        let mut st = job(p);
        assert_eq!(runner::run(&fake, &MemStore::default(), &mut st).await, Outcome::Succeeded);
        let t = fake.tree();
        let root = "/instances/survival";
        assert_eq!(t.get(&format!("{root}/plugins/A/config.yml")).unwrap(), b"greeting: hello\n");
        let bukkit = String::from_utf8_lossy(t.get(&format!("{root}/bukkit.yml")).unwrap()).into_owned();
        assert!(bukkit.contains("allow-end: false") && bukkit.contains("keep: 1"), "{bukkit}");
        assert_eq!(t.get(&format!("{root}/server.properties")).unwrap(), b"motd=Mine\ndifficulty=hard\n");
        // replace_keeps_unlisted_files + world_untouched_unless_ticked
        for keep in ["plugins/other.jar", "world/level.dat", "ops.json"] {
            assert_eq!(t.get(&format!("{root}/{keep}")), before.get(&format!("{root}/{keep}")), "{keep}");
        }
        assert_eq!(t.get("/instances/creative/plugins/c.jar").unwrap(), b"c");
        for w in fake.writes.lock().unwrap().iter() {
            assert!(paths::under_root(w, root), "wrote outside the target: {w}");
        }
        // one-click rollback restores everything the user sees
        runner::rollback_finished(&fake, &st).await.unwrap();
        assert_eq!(visible(&fake.tree()), visible(&before));
    }

    #[tokio::test]
    async fn replace_requires_confirmation_and_restore_point() {
        let m = preset_manifest();
        let (mut fake, facts, current) = replace_scenario();
        let res = res_for(&mut fake, &[("a", "a1")]);
        let actions = component_actions(Mode::Replace, &m, &[], None, &facts.manifest);
        let inp = input(Mode::Replace, &m, &actions, &res, &current, None, None, Some("difficulty=easy\n"));
        let (p, _) = build(new_plan("preset_apply", uuid::Uuid::nil(), uuid::Uuid::nil(), target("survival", "paper"), "now"), &inp, &facts, &[]);
        // the job route's confirmation gate
        use crate::market::engine::service::{Confirm, confirm_gate};
        let none = Confirm { typed: None, accept_destructive: false };
        assert!(confirm_gate(&p, &none, false, false).is_err());
        let no_name = Confirm { typed: None, accept_destructive: true };
        assert!(confirm_gate(&p, &no_name, false, false).unwrap_err().contains("type the name"));
        let ok = Confirm { typed: Some(" Survival ".into()), accept_destructive: true };
        assert!(confirm_gate(&p, &ok, false, false).is_ok());
        assert!(confirm_gate(&p, &ok, true, false).is_err(), "running server");
        assert!(confirm_gate(&p, &ok, true, true).is_ok(), "apply at next restart");
        // without its restore point nothing destructive runs
        let before = visible(&fake.tree());
        let mut bad = p.clone();
        bad.ops.retain(|o| !matches!(o, Op::Snapshot { .. }));
        let mut st = job(plan::seal(bad));
        let out = runner::run(&fake, &MemStore::default(), &mut st).await;
        assert!(matches!(&out, Outcome::Failed { error } if error.contains("restore point")), "{out:?}");
        assert_eq!(visible(&fake.tree()), before);
        // a file changed after the review is never overwritten (stale diff)
        fake.files.lock().unwrap().insert("/instances/survival/plugins/A/config.yml".into(), b"greeting: edited later\n".to_vec());
        let before = visible(&fake.tree());
        let mut st = job(p);
        let out = runner::run(&fake, &MemStore::default(), &mut st).await;
        assert!(matches!(&out, Outcome::Failed { error } if error.contains("changed since")), "{out:?}");
        assert_eq!(visible(&fake.tree()), before);
    }

    #[test]
    fn replace_refuses_other_software_with_a_fix() {
        let m = preset_manifest();
        let res = Resolution::default();
        let current = BTreeMap::new();
        let inp = input(Mode::Replace, &m, &[], &res, &current, None, None, None);
        let (p, d) = build(new_plan("preset_apply", uuid::Uuid::nil(), uuid::Uuid::nil(), target("survival", "fabric"), "now"), &inp, &Facts::default(), &[]);
        assert!(p.blocked.is_some());
        assert!(!d.software.compatible);
        assert_eq!(p.incompatible[0].fixes[0]["kind"], "new-instance");
        let mut t = target("survival", "paper");
        t.profile.version = Some("1.20.1".into());
        let (p, _) = build(new_plan("preset_apply", uuid::Uuid::nil(), uuid::Uuid::nil(), t, "now"), &inp, &Facts::default(), &[]);
        assert!(p.blocked.as_ref().is_some_and(|b| b.reason.contains("1.20.1")));
    }

    #[tokio::test]
    async fn update_keeps_user_edited_files() {
        // v1 was applied; the user edited config.yml; v2 changes both files and bumps plugin a
        let (mut fake, mut facts, mut current) = replace_scenario();
        let root = "/instances/survival";
        let mut v1 = preset_manifest();
        v1.files[0].content = Some("greeting: v1\n".into());
        v1.files[1].mode = "replace".into();
        v1.files[1].content = Some("settings:\n  allow-end: true\n  keep: 1\n".into());
        // on disk: config.yml edited by the user, bukkit.yml as v1 wrote it, plugin a1 installed by the preset
        fake.files.lock().unwrap().insert(format!("{root}/plugins/A/config.yml"), b"greeting: mine\n".to_vec());
        fake.files.lock().unwrap().insert(format!("{root}/plugins/a1.jar"), b"a1".to_vec());
        current.insert("plugins/A/config.yml".into(), Some("greeting: mine\n".into()));
        facts.existing.insert("plugins/a1.jar".into(), FileFact { size: 2, dir: false, sha1: None, sha512: Some(sha512(b"a1")), md5: None });
        facts.manifest.items.push(manifest::Item {
            category: "plugin".into(),
            provider: "modrinth".into(),
            project_id: "a".into(),
            version_id: "a1".into(),
            version_number: "a1".into(),
            path: "plugins/a1.jar".into(),
            sha512: Some(sha512(b"a1")),
            sha1: None,
            size: 2,
            origin: "preset".into(),
            pinned: false,
            installed_at: String::new(),
            job_id: None,
            required_by: vec![],
        });
        fake.files.lock().unwrap().insert(format!("{root}/.h0/content.json"), facts.manifest.to_text().into_bytes());
        let mut applied = Applied {
            schema: applied::SCHEMA.into(),
            preset_id: uuid::Uuid::from_u128(5),
            preset_slug: "survival-plus".into(),
            preset_name: "Survival+".into(),
            version_id: uuid::Uuid::from_u128(4),
            version: "1.0.0".into(),
            applied_at: String::new(),
            job_id: None,
            files: BTreeMap::new(),
            components: vec![AppliedComponent { id: "a".into(), category: "plugin".into(), provider: "modrinth".into(), project: "a".into(), version: "a1".into(), path: Some("plugins/a1.jar".into()) }],
            properties: BTreeMap::new(),
        };
        for f in &v1.files {
            let c = f.content.clone().unwrap();
            applied.files.insert(f.path.clone(), AppliedFile { written: merge::sha256_hex(&c), content: merge::sha256_hex(&c), mode: f.mode.clone() });
        }
        fake.files.lock().unwrap().insert(format!("{root}/.h0/preset.json"), applied.to_text().into_bytes());
        let mut v2 = preset_manifest();
        v2.version = "2.0.0".into();
        v2.components[0].version = "a2".into();
        v2.files[0].content = Some("greeting: v2\n".into());
        v2.files[1].mode = "replace".into();
        v2.files[1].content = Some("settings:\n  allow-end: false\n".into());
        let actions = component_actions(Mode::Update, &v2, &[], Some(&applied), &facts.manifest);
        assert_eq!(actions[0].action, "update");
        let res = res_for(&mut fake, &[("a", "a2")]);
        let inp = input(Mode::Update, &v2, &actions, &res, &current, Some(&applied), None, Some("difficulty=hard\n"));
        let (p, diff) = build(new_plan("preset_apply", uuid::Uuid::nil(), uuid::Uuid::nil(), target("survival", "paper"), "now"), &inp, &facts, &[]);
        assert!(p.blocked.is_none(), "{:?}", p.blocked);
        let cfg = diff.files.iter().find(|f| f.path == "plugins/A/config.yml").unwrap();
        assert!(cfg.kept && cfg.user_edited);
        let bk = diff.files.iter().find(|f| f.path == "bukkit.yml").unwrap();
        assert!(!bk.kept && !bk.user_edited);
        assert!(diff.properties.is_empty(), "difficulty is already hard");
        let mut st = job(p);
        assert_eq!(runner::run(&fake, &MemStore::default(), &mut st).await, Outcome::Succeeded);
        let t = fake.tree();
        assert_eq!(t.get(&format!("{root}/plugins/A/config.yml")).unwrap(), b"greeting: mine\n", "the user's edit stays");
        assert_eq!(t.get(&format!("{root}/bukkit.yml")).unwrap(), b"settings:\n  allow-end: false\n");
        assert!(t.contains_key(&format!("{root}/plugins/a2.jar")) && !t.contains_key(&format!("{root}/plugins/a1.jar")));
        let rec = Applied::parse(&String::from_utf8_lossy(t.get(&format!("{root}/.h0/preset.json")).unwrap())).unwrap();
        assert_eq!(rec.version, "2.0.0");
        // the kept file keeps v1's record, so the edit is still seen as an edit next time
        assert_eq!(rec.files["plugins/A/config.yml"], applied.files["plugins/A/config.yml"]);
        // "take theirs" overwrites the edit
        let opt = vec!["file:plugins/A/config.yml".to_string()];
        let mut inp = input(Mode::Update, &v2, &actions, &res, &current, Some(&applied), None, None);
        inp.optional = &opt;
        let (_, diff) = build(new_plan("preset_apply", uuid::Uuid::nil(), uuid::Uuid::nil(), target("survival", "paper"), "now"), &inp, &facts, &[]);
        let cfg = diff.files.iter().find(|f| f.path == "plugins/A/config.yml").unwrap();
        assert!(!cfg.kept && cfg.user_edited);
    }

    #[test]
    fn component_actions_three_way() {
        let mut m = preset_manifest();
        let mut content = Manifest::default();
        let item = |p: &str, v: &str| manifest::Item {
            category: "plugin".into(),
            provider: "modrinth".into(),
            project_id: p.into(),
            version_id: v.into(),
            version_number: v.into(),
            path: format!("plugins/{p}.jar"),
            sha512: None,
            sha1: Some("x".into()),
            size: 1,
            origin: "preset".into(),
            pinned: false,
            installed_at: String::new(),
            job_id: None,
            required_by: vec![],
        };
        content.items = vec![item("a", "a0"), item("gone", "g1"), item("mine", "m2")];
        let comp = |p: &str, v: &str| AppliedComponent { id: p.into(), category: "plugin".into(), provider: "modrinth".into(), project: p.into(), version: v.into(), path: None };
        let applied = Applied {
            schema: applied::SCHEMA.into(),
            preset_id: uuid::Uuid::nil(),
            preset_slug: "s".into(),
            preset_name: "S".into(),
            version_id: uuid::Uuid::nil(),
            version: "1".into(),
            applied_at: String::new(),
            job_id: None,
            files: BTreeMap::new(),
            components: vec![comp("a", "a9"), comp("gone", "g1"), comp("mine", "m1")],
            properties: BTreeMap::new(),
        };
        m.components[1].required = true;
        let acts = component_actions(Mode::Update, &m, &[], Some(&applied), &content);
        let by = |p: &str| acts.iter().find(|a| a.component.project == p).map(|a| (a.action, a.reason.clone()));
        // a: the user moved it from a9 to a0 → kept; b: new → add; gone: still the preset's version → removed;
        // mine: the user changed it → kept
        assert_eq!(by("a"), Some(("keep", Some("you changed its version".into()))));
        assert_eq!(by("b").unwrap().0, "add");
        assert_eq!(by("gone").unwrap().0, "remove");
        assert_eq!(by("mine").unwrap().0, "keep");
        assert_eq!(requests(&acts).len(), 1);
        // replace mode updates a different installed version
        let acts = component_actions(Mode::Replace, &m, &[], None, &content);
        assert_eq!(acts.iter().find(|a| a.component.project == "a").unwrap().action, "update");
        // optional components only when picked
        let m = preset_manifest();
        assert_eq!(component_actions(Mode::Create, &m, &[], None, &Manifest::default()).len(), 1);
        assert_eq!(component_actions(Mode::Create, &m, &["b".into()], None, &Manifest::default()).len(), 2);
    }
}
