//! Route-level work for the engine: look up the target, gather the facts a plan needs (stat, fingerprints,
//! manifest, backup slots, power state), call the pure builders, cache plans for 10 minutes keyed by sha, and the
//! installed/reconcile views. Every Wings call goes through the server's node client with the caller's subuser
//! ignore list.

use std::collections::{BTreeMap, BTreeSet, HashMap};

use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use shared::{
    State,
    models::{server::Server, server_backup::ServerBackup},
    response::ApiResponse,
};
use utoipa::ToSchema;
use wings_api::client::WingsClient;

use crate::market::{self, Category, Provider, curation};

use super::{
    archive, catalog,
    compat::{self, Profile},
    manifest::{self, Manifest},
    pack, paths,
    plan::{self, Facts, FileFact, Plan, PlanTarget},
    resolve, store,
    target::{self, Target},
    wings,
};

pub const MAX_ITEMS: usize = 20;
pub const MAX_PATHS: usize = 200;

pub fn err(status: StatusCode, msg: impl Into<String>) -> ApiResponse {
    ApiResponse::error(msg.into()).with_status(status)
}

pub fn bad(msg: impl Into<String>) -> ApiResponse {
    err(StatusCode::BAD_REQUEST, msg)
}

pub struct Ctx {
    pub state: State,
    pub server: Server,
    pub user: uuid::Uuid,
    pub client: WingsClient,
    pub target: Target,
    pub profile: Profile,
}

impl Ctx {
    pub fn slug(&self) -> String {
        self.target.instance.clone().unwrap_or_default()
    }

    pub fn classic(&self) -> bool {
        self.target.instance.is_none()
    }

    pub fn abs(&self, rel: &str) -> String {
        paths::join(&self.target.root, rel)
    }

    pub fn plan_target(&self) -> PlanTarget {
        PlanTarget {
            instance: self.target.instance.clone(),
            root: self.target.root.clone(),
            name: self.target.name.clone(),
            profile: self.profile.clone(),
        }
    }

    pub fn new_plan(&self, kind: &str) -> Plan {
        let now = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        plan::new_plan(kind, self.server.uuid, self.user, self.plan_target(), &now)
    }
}

pub async fn ctx(state: &State, server: &Server, user: uuid::Uuid, instance: Option<&str>) -> Result<Ctx, ApiResponse> {
    let instance = instance.map(str::trim).filter(|s| !s.is_empty());
    if instance.is_some_and(|s| !paths::valid_slug(s)) {
        return Err(bad("invalid instance"));
    }
    let client = wings::client_for(state, server).await.map_err(|e| err(StatusCode::BAD_GATEWAY, format!("the node could not be reached: {e}")))?;
    let (t, profile, _) = target::resolve(&client, server, instance).await.map_err(|e| err(StatusCode::NOT_FOUND, e))?;
    Ok(Ctx { state: state.clone(), server: server.clone(), user, client, target: t, profile })
}

pub async fn read_manifest(c: &Ctx) -> Result<Manifest, ApiResponse> {
    let text = wings::read_text(&c.client, c.server.uuid, &c.abs(paths::MANIFEST), manifest::MAX_BYTES as u64)
        .await
        .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("could not read the content manifest: {e}")))?;
    Manifest::parse(text.as_deref()).map_err(|e| err(StatusCode::CONFLICT, e))
}

/// Stat (and optionally fingerprint) paths relative to the target root.
pub async fn existing(c: &Ctx, rels: &[String], fingerprint: bool) -> Result<BTreeMap<String, FileFact>, ApiResponse> {
    let uniq: Vec<String> = rels.iter().cloned().collect::<BTreeSet<_>>().into_iter().collect();
    let entries = wings::stat_many(&c.client, c.server.uuid, &c.target.root, &uniq)
        .await
        .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("could not check the files: {e}")))?;
    let mut out = BTreeMap::new();
    for e in entries {
        out.insert(e.name.to_string(), FileFact { size: e.size, dir: e.directory, sha1: None, sha512: None, md5: None });
    }
    if fingerprint {
        let files: Vec<String> = out.iter().filter(|(_, f)| !f.dir).map(|(p, _)| c.abs(p)).collect();
        if !files.is_empty() {
            let s1 = wings::fingerprints(&c.client, c.server.uuid, &files, market::HashAlgo::Sha1).await.map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?;
            let s5 = wings::fingerprints(&c.client, c.server.uuid, &files, market::HashAlgo::Sha512).await.map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?;
            for (p, f) in out.iter_mut() {
                let a = c.abs(p);
                f.sha1 = s1.get(&a).cloned();
                f.sha512 = s5.get(&a).cloned();
            }
        }
    }
    Ok(out)
}

/// Whether a core backup can be made now (§8.4): the server needs a backup slot and a backup configuration.
pub async fn backup_possible(c: &Ctx) -> Result<(), String> {
    if c.server.backup_limit <= 0 {
        return Err("this server has no backup slots (ask an administrator to allow backups)".into());
    }
    if c.server.backup_configuration(&c.state.database).await.is_none() {
        return Err("no backup configuration is set up for this server".into());
    }
    if let Ok(n) = ServerBackup::count_by_server_uuid(&c.state.database, c.server.uuid).await
        && n >= c.server.backup_limit as i64
    {
        // the runner rotates out an expendable backup like the client route does, or fails before any change
        tracing::debug!("h0rizon: backup limit reached for {}, eviction will be tried", c.server.uuid);
    }
    Ok(())
}

pub async fn facts(c: &Ctx, rels: &[String], fingerprint: bool) -> Result<Facts, ApiResponse> {
    let manifest = read_manifest(c).await?;
    let mut all: Vec<String> = rels.to_vec();
    all.extend(manifest.items.iter().map(|i| i.path.clone()));
    all.push("server.properties".into());
    let existing = existing(c, &all, fingerprint).await?;
    let running = wings::is_running(&c.client, c.server.uuid).await.unwrap_or(true);
    Ok(Facts {
        existing,
        manifest,
        backup: backup_possible(c).await,
        backup_ignored: target::backup_ignores(&c.client, &c.server, &c.target).await,
        running,
    })
}

/* ---------------- job confirmation ---------------- */

/// `confirm` of `POST jobs`.
#[derive(Clone, Debug, ToSchema, Deserialize, Default)]
pub struct Confirm {
    /// The target's name: required for plans that replace a world, and for preset plans that replace or remove
    /// anything (§8.4 "explicit confirmation").
    pub typed: Option<String>,
    #[serde(default)]
    pub accept_destructive: bool,
}

/// The rules a plan must pass before it becomes a job (MARKETPLACE_PLAN.md §8.4 step 5): not blocked; destructive
/// plans need `accept_destructive`; world replaces and destructive preset plans need the typed target name; ops that
/// need the server offline (destructive ones, `instance_create`) need it stopped or "apply at next restart".
pub fn confirm_gate(p: &Plan, confirm: &Confirm, running: bool, on_restart: bool) -> Result<(), String> {
    if let Some(b) = &p.blocked {
        return Err(format!("this plan can't run: {}", b.reason));
    }
    let destructive = p.summary.replaces > 0 || p.summary.removes > 0 || p.ops.iter().any(plan::Op::destructive);
    if destructive && !confirm.accept_destructive {
        return Err("this plan replaces or removes files: confirm with accept_destructive".into());
    }
    let stash = p.ops.iter().any(|o| matches!(o, plan::Op::Stash { .. }));
    let preset_replace = p.preset.is_some() && destructive;
    if (stash || preset_replace) && confirm.typed.as_deref().map(str::trim) != Some(p.target.name.trim()) {
        let what = if stash { "to replace the world" } else { "to apply the preset" };
        return Err(format!("type the name \"{}\" {what}", p.target.name));
    }
    let offline = p.ops.iter().any(plan::Op::needs_offline);
    if offline && running && !on_restart {
        return Err("the server is running: stop it first, or choose \"Apply at next restart\"".into());
    }
    Ok(())
}

/* ---------------- plan cache ---------------- */

fn plan_key(sha: &str) -> String {
    format!("h0rizon::market::plan::{sha}")
}

pub async fn cache_plan(state: &State, p: &Plan) {
    // stored as JSON text: the cache serializes with msgpack, which can't round-trip the tagged op enum
    match serde_json::to_string(p) {
        Ok(text) => {
            if let Err(e) = state.cache.set(&plan_key(&p.sha256), plan::PLAN_TTL_SECS, &text).await {
                tracing::warn!("h0rizon: caching a plan failed: {e:#}");
            }
        }
        Err(e) => tracing::warn!("h0rizon: serializing a plan failed: {e:#}"),
    }
}

/// A plan built in the last 10 minutes for this user + server, unchanged (sha re-checked).
pub async fn load_plan(state: &State, sha: &str, user: uuid::Uuid, server: uuid::Uuid) -> Option<Plan> {
    if sha.len() != 64 || !sha.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let text: String = state.cache.get(&plan_key(sha)).await.ok()??;
    let p: Plan = serde_json::from_str(&text).ok()?;
    (p.user == user && p.server == server && p.sha256 == sha && plan::verify(&p)).then_some(p)
}

/* ---------------- install plans ---------------- */

#[derive(Clone, Debug, Deserialize, ToSchema)]
pub struct ReqItem {
    pub category: String,
    pub provider: String,
    pub project_id: String,
    pub version_id: Option<String>,
}

#[derive(Clone, Debug, Deserialize, ToSchema, Default)]
pub struct ReqOptions {
    #[serde(default)]
    pub include_optional: Vec<String>,
    #[serde(default)]
    pub replace_world: bool,
    pub world_name: Option<String>,
}

pub async fn cf_key(state: &State) -> Option<String> {
    market::curseforge_key(&state.database).await.ok().flatten()
}

async fn flags_for(state: &State, items: &[plan::PlanItem]) -> Vec<curation::FlagMatch> {
    let q: Vec<curation::FlagQuery> = items
        .iter()
        .map(|i| curation::FlagQuery { provider: i.provider.clone(), project_id: i.project_id.clone(), version_id: Some(i.version_id.clone()) })
        .collect();
    curation::check_flags(&state.database, &q).await.unwrap_or_default()
}

fn parse_items(items: &[ReqItem]) -> Result<Vec<(Category, Provider, String, Option<String>)>, ApiResponse> {
    if items.is_empty() || items.len() > MAX_ITEMS {
        return Err(bad(format!("give 1 to {MAX_ITEMS} items")));
    }
    let mut out = vec![];
    for i in items {
        let c = Category::parse(&i.category).ok_or_else(|| bad("unknown category"))?;
        let p = Provider::parse(&i.provider).ok_or_else(|| bad("unknown provider"))?;
        if c == Category::Preset || !c.supported_by(p) {
            return Err(bad(format!("{} has no {} items the engine can install", p.name(), c.id())));
        }
        if !market::valid_project_id(p, &i.project_id) {
            return Err(bad("invalid project id"));
        }
        if i.version_id.as_deref().is_some_and(|v| !curation::valid_version_id(v)) {
            return Err(bad("invalid version id"));
        }
        out.push((c, p, i.project_id.clone(), i.version_id.clone().filter(|v| !v.is_empty())));
    }
    Ok(out)
}

pub async fn plan_install(c: &Ctx, items: &[ReqItem], options: &ReqOptions) -> Result<Plan, ApiResponse> {
    let parsed = parse_items(items)?;
    let key = cf_key(&c.state).await;
    if parsed.iter().any(|(_, p, _, _)| *p == Provider::CurseForge) && key.is_none() {
        return Err(err(StatusCode::CONFLICT, "CurseForge is not set up on this panel"));
    }
    let archive_kind = parsed.iter().find(|(cat, ..)| matches!(cat, Category::World | Category::Modpack)).map(|(c, ..)| *c);
    if let Some(kind) = archive_kind {
        if parsed.len() != 1 {
            return Err(bad("worlds and modpacks are installed one at a time"));
        }
        let (_, p, project, version) = parsed[0].clone();
        return plan_archive(c, kind, p, key, &project, version.as_deref(), options).await;
    }

    let manifest = read_manifest(c).await?;
    let installed: Vec<(Provider, String)> =
        manifest.items.iter().filter_map(|i| Provider::parse(&i.provider).map(|p| (p, i.project_id.clone()))).collect();
    let source = catalog::CatalogSource { state: c.state.clone(), cf_key: key, profile: c.profile.clone() };
    let reqs: Vec<resolve::Request> =
        parsed.iter().map(|(cat, p, id, v)| resolve::Request { category: *cat, provider: *p, project_id: id.clone(), version_id: v.clone() }).collect();
    let res = resolve::resolve(&source, &reqs, &c.profile, &c.target.name, &installed, &options.include_optional, manifest.beta(), resolve::DEADLINE)
        .await
        .map_err(|e| match e {
            resolve::ResolveError::Provider(_) => err(StatusCode::BAD_GATEWAY, e.to_string()),
            _ => err(StatusCode::UNPROCESSABLE_ENTITY, e.to_string()),
        })?;

    // the files the plan could touch: each new file's path and the old files of the same projects
    let level = c.profile.level_name.clone();
    let mut rels = vec![];
    for n in &res.nodes {
        if let (Some(dir), Some(f)) = (plan::content_dir(n.category, &level), n.version.files.iter().find(|f| f.primary).or(n.version.files.first())) {
            rels.push(format!("{dir}/{}", f.filename));
        }
    }
    let f = facts(c, &rels, true).await?;
    let draft = c.new_plan(if parsed.iter().all(|(_, _, id, _)| manifest.items.iter().any(|i| i.project_id == *id)) { "update" } else { "install" });
    // flags need the plan items: resolve them first from the nodes
    let preview: Vec<plan::PlanItem> = res
        .nodes
        .iter()
        .map(|n| plan::PlanItem {
            category: n.category.id().into(),
            provider: n.provider.id().into(),
            project_id: n.project_id.clone(),
            version_id: n.version.id.clone(),
            version_number: n.version.version_number.clone(),
            title: None,
            required_by: vec![],
        })
        .collect();
    let flags = flags_for(&c.state, &preview).await;
    Ok(plan::build_files(draft, &res, &f, &flags))
}

async fn plan_archive(
    c: &Ctx,
    kind: Category,
    p: Provider,
    key: Option<String>,
    project: &str,
    version: Option<&str>,
    options: &ReqOptions,
) -> Result<Plan, ApiResponse> {
    let manifest = read_manifest(c).await?;
    let versions = catalog::versions(&c.state, p, key.clone(), project, kind, &c.profile)
        .await
        .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("{} could not be reached: {e}", p.name())))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "project not found"))?;
    // FTB and ATLauncher list versions without files: the pack's files come from the provider's manifest instead
    let listed = matches!(p, Provider::Ftb | Provider::Atlauncher);
    let chosen = match version {
        Some(id) => versions.iter().find(|v| v.id == id).cloned().ok_or_else(|| err(StatusCode::NOT_FOUND, "version not found"))?,
        None if listed => {
            let r = compat::check_listed(kind, &versions, &c.profile, &c.target.name, manifest.beta());
            r.best.ok_or_else(|| err(StatusCode::UNPROCESSABLE_ENTITY, r.reasons.join(" ")))?
        }
        None => {
            // modpacks pick by loader + game version like everything else; worlds by game version only
            let r = compat::check(kind, &versions, &c.profile, &c.target.name, None, manifest.beta());
            match r.best {
                Some(b) => b,
                None => compat::newest(&versions).into_iter().find(|v| !v.files.is_empty()).ok_or_else(|| err(StatusCode::UNPROCESSABLE_ENTITY, r.reasons.join(" ")))?,
            }
        }
    };
    if listed {
        return plan_listed_pack(c, p, project, &chosen).await;
    }
    let file = chosen.files.iter().find(|f| f.primary).or(chosen.files.first()).cloned().ok_or_else(|| err(StatusCode::UNPROCESSABLE_ENTITY, "this version has no downloadable file"))?;
    // download + inspect the archive (cached by its hash) before anything touches the server
    let tmp = catalog::download_archive(&c.state, p, &file.url, file.size, &file.hashes)
        .await
        .map_err(|e| err(StatusCode::UNPROCESSABLE_ENTITY, format!("the archive could not be checked: {e}")))?;
    // modpacks: Modrinth packs carry modrinth.index.json, CurseForge packs manifest.json
    let index_kind = match (kind, p) {
        (Category::Modpack, Provider::CurseForge) => Some(true),
        (Category::Modpack, _) => Some(false),
        _ => None,
    };
    let inspected = tokio::task::spawn_blocking(move || -> Result<(archive::Report, Option<PackIndex>), String> {
        let (report, mut z) = archive::inspect(std::io::BufReader::new(tmp)).map_err(|e| e.to_string())?;
        let idx = match index_kind {
            None => None,
            Some(false) => Some(PackIndex::Mr(archive::parse_index(&archive::read_index(&mut z).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?)),
            Some(true) => Some(PackIndex::Cf(pack::parse_cf_manifest(&archive::read_entry(&mut z, "manifest.json").map_err(|e| e.to_string())?).map_err(|e| e.to_string())?)),
        };
        Ok((report, idx))
    })
    .await
    .map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
    .map_err(|e| err(StatusCode::UNPROCESSABLE_ENTITY, format!("The archive was refused: {e}")))?;
    let (report, index) = inspected;
    let flags = flags_for(&c.state, &[plan::PlanItem {
        category: kind.id().into(),
        provider: p.id().into(),
        project_id: project.into(),
        version_id: chosen.id.clone(),
        version_number: chosen.version_number.clone(),
        title: None,
        required_by: vec![],
    }])
    .await;
    match (kind, index) {
        (Category::Modpack, Some(idx)) => {
            let source = match idx {
                PackIndex::Mr(idx) => pack::from_mrpack(&idx, report, file),
                PackIndex::Cf(m) => {
                    let key = key.ok_or_else(|| err(StatusCode::UNPROCESSABLE_ENTITY, "CurseForge is not set up on this panel"))?;
                    let mut projects: Vec<i64> = m.files.iter().filter(|f| f.required).map(|f| f.project_id).collect();
                    projects.sort_unstable();
                    projects.dedup();
                    let (files, mods) = catalog::curseforge_pack_files(&c.state, &key, &m.required_file_ids(), &projects)
                        .await
                        .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("CurseForge could not list the pack's files: {e}")))?;
                    pack::from_curseforge(&m, &files, &mods, report, file)
                }
            };
            let mut f = facts(c, &source.paths(), true).await?;
            md5_facts(c, &mut f, &source).await?;
            let m = plan::ModpackSource { version: &chosen, provider: p.id(), project_id: project, pack: &source };
            Ok(plan::build_modpack(c.new_plan("modpack"), &m, &f, &flags))
        }
        _ => {
            let mut rels = vec![c.profile.level_name.clone()];
            if let Some(n) = options.world_name.as_deref().filter(|n| paths::valid_world_name(n)) {
                rels.push(n.to_string());
            }
            let f = facts(c, &rels, false).await?;
            let w = plan::WorldArchive { version: &chosen, provider: p.id(), project_id: project, report: &report };
            Ok(plan::build_world(c.new_plan("world"), &w, options.replace_world, options.world_name.as_deref(), &f, &flags))
        }
    }
}

/// At most this many ATLauncher `extract` archives per pack (the most seen in one pack is 22 [Verified 2026-11-27,
/// 132 packs]).
const MAX_EXTRACTS: usize = 40;

/// An archive a pack unpacks, downloaded and inspected first like any pack archive; its size becomes the downloaded
/// size (ATLauncher's `direct` archives come without one) so the pull on the server is checked by size too.
async fn inspected(c: &Ctx, p: Provider, mut file: market::VersionFile, into: String, label: &str) -> Result<pack::PackOverrides, ApiResponse> {
    let tmp = catalog::download_archive(&c.state, p, &file.url, file.size, &file.hashes)
        .await
        .map_err(|e| err(StatusCode::UNPROCESSABLE_ENTITY, format!("{label} could not be checked: {e}")))?;
    if let Ok(m) = tmp.metadata() {
        file.size = m.len() as i64;
    }
    let report = tokio::task::spawn_blocking(move || archive::inspect(std::io::BufReader::new(tmp)).map(|(r, _)| r).map_err(|e| e.to_string()))
        .await
        .map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
        .map_err(|e| err(StatusCode::UNPROCESSABLE_ENTITY, format!("{label} was refused: {e}")))?;
    // the whole archive lands in `into`
    Ok(pack::PackOverrides { archive: file, report, prefixes: vec![String::new()], into })
}

/// An FTB or ATLauncher modpack: the version's file list from the provider (FTB's version manifest, ATLauncher's
/// Configs.json), plus ATLauncher's Configs.zip as the overrides archive (downloaded and inspected first, like any
/// pack archive).
async fn plan_listed_pack(c: &Ctx, p: Provider, project: &str, chosen: &market::Version) -> Result<Plan, ApiResponse> {
    let unreachable = |e: anyhow::Error| err(StatusCode::BAD_GATEWAY, format!("{} could not be reached: {e}", p.name()));
    let source = match p {
        Provider::Ftb => {
            let name = catalog::ftb_pack(&c.state, project).await.map_err(unreachable)?.map(|x| x.detail.title).unwrap_or_else(|| chosen.name.clone());
            let m = catalog::ftb_version(&c.state, project, &chosen.id).await.map_err(unreachable)?.ok_or_else(|| err(StatusCode::NOT_FOUND, "version not found"))?;
            market::ftb::to_pack(&name, &m)
        }
        _ => {
            let name = catalog::atl_pack(&c.state, project).await.map_err(unreachable)?.map(|x| x.name).unwrap_or_else(|| chosen.name.clone());
            let cfg = catalog::atl_configs(&c.state, project, &chosen.id).await.map_err(unreachable)?.ok_or_else(|| err(StatusCode::NOT_FOUND, "version not found"))?;
            // the launcher installs the `extract` archives with the mods, then unpacks Configs.zip over them
            let extracts = market::atlauncher::extracts(&cfg);
            if extracts.len() > MAX_EXTRACTS {
                return Err(err(StatusCode::UNPROCESSABLE_ENTITY, format!("The pack unpacks {} archives; at most {MAX_EXTRACTS} are allowed.", extracts.len())));
            }
            let mut archives: Vec<pack::PackOverrides> = vec![];
            for x in extracts {
                let label = x.name.clone();
                archives.push(inspected(c, p, x.file, x.into, &label).await?);
                // the panel downloads them one after another: together they stay under one archive's limit
                let total: i64 = archives.iter().map(|a| a.archive.size).sum();
                if total as u64 > catalog::MAX_ARCHIVE {
                    return Err(err(StatusCode::UNPROCESSABLE_ENTITY, "The pack's archives are larger than 1 GiB together."));
                }
            }
            if let Some(file) = market::atlauncher::configs_archive(project, &chosen.id, &cfg) {
                archives.push(inspected(c, p, file, String::new(), "The pack's configs").await?);
            }
            market::atlauncher::to_pack(&name, &cfg, archives)
        }
    };
    let flags = flags_for(&c.state, &[plan::PlanItem {
        category: Category::Modpack.id().into(),
        provider: p.id().into(),
        project_id: project.into(),
        version_id: chosen.id.clone(),
        version_number: chosen.version_number.clone(),
        title: None,
        required_by: vec![],
    }])
    .await;
    let mut f = facts(c, &source.paths(), true).await?;
    md5_facts(c, &mut f, &source).await?;
    let m = plan::ModpackSource { version: chosen, provider: p.id(), project_id: project, pack: &source };
    Ok(plan::build_modpack(c.new_plan("modpack"), &m, &f, &flags))
}

/// The index a modpack archive carries.
enum PackIndex {
    Mr(archive::MrIndex),
    Cf(pack::CfManifest),
}

/// Pack files whose provider gives only an md5 are compared with an md5 fingerprint of what's on disk (one Wings
/// call, only when such files already exist).
async fn md5_facts(c: &Ctx, f: &mut Facts, source: &pack::PackSource) -> Result<(), ApiResponse> {
    let rels: Vec<&str> = source
        .files
        .iter()
        .filter(|pf| pf.hashes.sha512.is_none() && pf.hashes.sha1.is_none() && pf.hashes.md5.is_some())
        .filter(|pf| f.existing.get(&pf.path).is_some_and(|e| !e.dir))
        .map(|pf| pf.path.as_str())
        .collect();
    if rels.is_empty() {
        return Ok(());
    }
    let abs: Vec<String> = rels.iter().map(|r| c.abs(r)).collect();
    let got = wings::fingerprints(&c.client, c.server.uuid, &abs, market::HashAlgo::Md5).await.map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?;
    for r in rels {
        if let Some(e) = f.existing.get_mut(r) {
            e.md5 = got.get(&c.abs(r)).cloned();
        }
    }
    Ok(())
}

pub async fn plan_remove(c: &Ctx, req_paths: &[String]) -> Result<Plan, ApiResponse> {
    if req_paths.is_empty() || req_paths.len() > MAX_PATHS {
        return Err(bad(format!("give 1 to {MAX_PATHS} paths")));
    }
    let f = facts(c, req_paths, false).await?;
    Ok(plan::build_remove(c.new_plan("remove"), req_paths, &f))
}

/// Update the given installed paths (empty = every item with an update), honoring pins and the channel.
pub async fn plan_update(c: &Ctx, req_paths: &[String]) -> Result<Plan, ApiResponse> {
    let manifest = read_manifest(c).await?;
    let key = cf_key(&c.state).await;
    let (latest, updates) = super::updates::check(&c.state, key, &c.profile, &manifest)
        .await
        .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("could not check for updates: {e}")))?;
    let wanted: Vec<&super::updates::Update> = updates.iter().filter(|u| req_paths.is_empty() || req_paths.contains(&u.path)).collect();
    let mut draft = c.new_plan("update");
    for p in req_paths {
        if let Some(i) = manifest.items.iter().find(|i| &i.path == p) {
            if i.pinned {
                draft.warnings.push(plan::Warning { code: "pinned".into(), text: format!("{p} is pinned and stays at {}.", i.version_number) });
            } else if !wanted.iter().any(|u| &u.path == p) {
                draft.warnings.push(plan::Warning { code: "up_to_date".into(), text: format!("{p} is up to date.") });
            }
        } else {
            return Err(bad(format!("{p} isn't installed through the marketplace")));
        }
    }
    let mut nodes = vec![];
    for u in &wanted {
        let Some(i) = manifest.items.iter().find(|i| i.path == u.path) else { continue };
        let (Some(cat), Some(p), Some(v)) = (Category::parse(&i.category), Provider::parse(&i.provider), latest.get(&u.path)) else { continue };
        nodes.push(resolve::Node { category: cat, provider: p, project_id: i.project_id.clone(), version: v.clone(), required_by: i.required_by.clone(), root: true });
    }
    let level = c.profile.level_name.clone();
    let rels: Vec<String> = nodes
        .iter()
        .filter_map(|n| Some(format!("{}/{}", plan::content_dir(n.category, &level)?, n.version.files.iter().find(|f| f.primary).or(n.version.files.first())?.filename)))
        .collect();
    let f = facts(c, &rels, true).await?;
    let res = resolve::Resolution { nodes, ..Default::default() };
    let preview: Vec<plan::PlanItem> = res
        .nodes
        .iter()
        .map(|n| plan::PlanItem {
            category: n.category.id().into(),
            provider: n.provider.id().into(),
            project_id: n.project_id.clone(),
            version_id: n.version.id.clone(),
            version_number: n.version.version_number.clone(),
            title: None,
            required_by: vec![],
        })
        .collect();
    let flags = flags_for(&c.state, &preview).await;
    Ok(plan::build_files(draft, &res, &f, &flags))
}

/* ---------------- installed view, reconcile ---------------- */

#[derive(Serialize, ToSchema)]
pub struct Unknown {
    pub path: String,
    pub size: i64,
}

/// Files in the content folders (`plugins/`, `mods/`, `<level>/datapacks/`), as relative paths with size.
pub async fn content_files(c: &Ctx) -> Result<Vec<(String, Category, u64)>, ApiResponse> {
    let level = c.profile.level_name.clone();
    let mut out = vec![];
    for cat in [Category::Plugin, Category::Mod, Category::Datapack] {
        let Some(dir) = plan::content_dir(cat, &level) else { continue };
        let entries = wings::list_dir(&c.client, c.server.uuid, &c.abs(&dir), 1000).await.map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?;
        for e in entries {
            let name = e.name.to_string();
            let lower = name.to_ascii_lowercase();
            let ok = if cat == Category::Datapack { lower.ends_with(".zip") || lower.ends_with(".jar") } else { lower.ends_with(".jar") };
            if e.file && ok && market::safe_filename(&name) {
                out.push((format!("{dir}/{name}"), cat, e.size));
            }
        }
    }
    Ok(out)
}

pub fn item_json(i: &manifest::Item, row: Option<&store::InstallRow>, flag: Option<&curation::FlagMatch>) -> Value {
    let latest_id = row.and_then(|r| r.latest_version_id.clone());
    let update = latest_id.as_ref().is_some_and(|l| *l != i.version_id) && !i.pinned;
    let mut v = serde_json::to_value(i).unwrap_or(json!({}));
    v["title"] = json!(row.and_then(|r| r.title.clone()));
    v["icon_url"] = json!(row.and_then(|r| r.icon_url.clone()));
    v["latest_version_id"] = json!(latest_id);
    v["latest_version_number"] = json!(row.and_then(|r| r.latest_version_number.clone()));
    v["update"] = json!(update);
    // v1.2 "Version mismatch" / "Checked 4 min ago"
    v["compat"] = json!(row.and_then(|r| r.compat.clone()));
    v["compat_reason"] = json!(row.and_then(|r| r.compat_reason.clone()));
    v["checked_at"] = json!(row.and_then(|r| r.checked_at).map(|t| t.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)));
    v["flag"] = match flag {
        Some(f) => json!({"level": f.level, "note": f.note}),
        None => Value::Null,
    };
    v
}

/// Pick the most severe flag for an item.
pub fn worst_flag<'a>(flags: &'a [curation::FlagMatch], provider: &str, project: &str, version: &str) -> Option<&'a curation::FlagMatch> {
    let rank = |l: &str| match l {
        "malicious" => 3,
        "vulnerable" => 2,
        _ => 1,
    };
    flags
        .iter()
        .filter(|f| f.provider == provider && f.project_id == project && f.version_id.as_ref().is_none_or(|v| v == version))
        .max_by_key(|f| rank(&f.level))
}

/// Fill missing titles/icons for Modrinth items (one cached bulk call).
async fn fill_meta(c: &Ctx, rows: &[store::InstallRow]) {
    let ids: Vec<String> = rows
        .iter()
        .filter(|r| r.item.provider == "modrinth" && r.title.is_none() && !r.item.project_id.is_empty())
        .map(|r| r.item.project_id.clone())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    if ids.is_empty() {
        return;
    }
    if let Ok(meta) = catalog::modrinth_meta(&c.state, &ids).await {
        for (id, (title, icon)) in meta {
            let _ = store::set_meta(&c.state.database, "modrinth", &id, Some(&title), icon.as_deref()).await;
        }
    }
}

/// `{channel, items, unknown}` for a target: manifest from disk (re-indexed), cached titles/updates, flags.
pub async fn installed_view(c: &Ctx, manifest: &Manifest, unknown: Vec<Unknown>) -> Result<Value, ApiResponse> {
    store::reindex(&c.state.database, c.server.uuid, &c.slug(), manifest, c.user).await.map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    let rows = store::installs(&c.state.database, c.server.uuid, &c.slug()).await?;
    fill_meta(c, &rows).await;
    let rows = store::installs(&c.state.database, c.server.uuid, &c.slug()).await?;
    let by_path: HashMap<&str, &store::InstallRow> = rows.iter().map(|r| (r.item.path.as_str(), r)).collect();
    let q: Vec<curation::FlagQuery> = manifest
        .items
        .iter()
        .filter(|i| !i.project_id.is_empty())
        .map(|i| curation::FlagQuery { provider: i.provider.clone(), project_id: i.project_id.clone(), version_id: Some(i.version_id.clone()) })
        .collect();
    let flags = curation::check_flags(&c.state.database, &q).await.unwrap_or_default();
    let items: Vec<Value> = manifest
        .items
        .iter()
        .map(|i| item_json(i, by_path.get(i.path.as_str()).copied(), worst_flag(&flags, &i.provider, &i.project_id, &i.version_id)))
        .collect();
    Ok(json!({ "channel": manifest.channel, "items": items, "unknown": unknown, "modpack": manifest.modpack }))
}

/// Unknown files (in the content folders, not in the manifest).
pub fn unknown_files(manifest: &Manifest, files: &[(String, Category, u64)]) -> Vec<Unknown> {
    files
        .iter()
        .filter(|(p, _, _)| !manifest.items.iter().any(|i| &i.path == p))
        .map(|(p, _, s)| Unknown { path: p.clone(), size: *s as i64 })
        .collect()
}

/// Reconcile (§7 "Source of truth"): drop manifest entries whose file is gone, fingerprint unknown files and adopt
/// the ones Modrinth knows by hash. Returns the new manifest, whether it changed, and what stays unknown.
pub async fn reconcile(c: &Ctx) -> Result<(Manifest, bool, Vec<Unknown>), ApiResponse> {
    let mut m = read_manifest(c).await?;
    let files = content_files(c).await?;
    let mut changed = false;
    // entries whose file is gone (worlds are folders, the resource pack is a server.properties key)
    let check: Vec<String> = m.items.iter().map(|i| i.path.clone()).collect();
    let present = existing(c, &check, false).await?;
    let before = m.items.len();
    let props = wings::read_text(&c.client, c.server.uuid, &c.abs("server.properties"), 1024 * 1024).await.ok().flatten();
    m.items.retain(|i| {
        if i.path == "server.properties" {
            return props.as_deref().and_then(|t| plan::properties_get(t, "resource-pack")).is_some_and(|v| !v.is_empty());
        }
        present.contains_key(&i.path)
    });
    changed |= m.items.len() != before;

    let unknown: Vec<(String, Category, u64)> = files.into_iter().filter(|(p, _, _)| !m.items.iter().any(|i| &i.path == p)).collect();
    let abs: Vec<String> = unknown.iter().map(|(p, _, _)| c.abs(p)).collect();
    let mut still = vec![];
    if !abs.is_empty() {
        let s5 = wings::fingerprints(&c.client, c.server.uuid, &abs, market::HashAlgo::Sha512).await.map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?;
        let s1 = wings::fingerprints(&c.client, c.server.uuid, &abs, market::HashAlgo::Sha1).await.map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?;
        let hashes: Vec<String> = s5.values().cloned().collect();
        let found = catalog::by_hashes(&c.state, &hashes, true).await.map_err(|e| err(StatusCode::BAD_GATEWAY, format!("Modrinth could not be reached: {e}")))?;
        let now = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
        for (p, cat, size) in unknown {
            let a = c.abs(&p);
            let h5 = s5.get(&a).cloned();
            match h5.as_ref().and_then(|h| found.get(h)) {
                Some((project, v)) => {
                    m.items.push(manifest::Item {
                        category: cat.id().into(),
                        provider: "modrinth".into(),
                        project_id: project.clone(),
                        version_id: v.id.clone(),
                        version_number: v.version_number.clone(),
                        path: p.clone(),
                        sha512: h5.clone(),
                        sha1: s1.get(&a).cloned(),
                        size: size as i64,
                        origin: "adopted".into(),
                        pinned: false,
                        installed_at: now.clone(),
                        job_id: None,
                        required_by: vec![],
                    });
                    changed = true;
                }
                None => still.push(Unknown { path: p, size: size as i64 }),
            }
        }
        m.items.sort_by(|a, b| a.path.cmp(&b.path));
    }
    Ok((m, changed, still))
}

pub async fn write_manifest(c: &Ctx, m: &Manifest) -> Result<(), ApiResponse> {
    let q = wings_api::servers_server_files_write::post::Query {
        file: Some(c.abs(paths::MANIFEST).into()),
        user: Some(c.user),
        ignored: c.server.subuser_ignored_files.clone(),
        ..Default::default()
    };
    let body = wings_api::client::AsyncRequestReader::new(std::io::Cursor::new(m.to_text().into_bytes()));
    c.client.post_servers_server_files_write(c.server.uuid, body, &q).await.map_err(|e| err(StatusCode::BAD_GATEWAY, anyhow::Error::from(e).to_string()))?;
    Ok(())
}
