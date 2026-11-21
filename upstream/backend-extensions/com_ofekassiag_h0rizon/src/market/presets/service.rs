//! Route-level work for presets: JSON shapes of docs/marketplace-api-presets-community.md (`PresetCard`,
//! `PresetDetail`), input checks, and the server-side flows (plan, capture, applied) that gather facts through the
//! v0.7 engine (target, Wings files, content manifest, resolver, archive inspection) and hand them to the pure
//! builders.

use std::collections::{BTreeMap, HashMap};

use axum::http::StatusCode;
use serde::Deserialize;
use serde_json::{Value, json};
use shared::{
    State,
    models::{server::Server, user::PermissionManager},
    response::ApiResponse,
};
use utoipa::ToSchema;

use crate::market::{
    self, Category, Provider, curation,
    engine::{
        archive, catalog,
        compat::Profile,
        manifest::Manifest,
        paths,
        plan::{self, Facts, Plan, PlanPreset, WorldArchive},
        resolve,
        service::{self as es, Ctx, bad, err},
        store as engine_store,
        target::{self, Target},
        wings,
    },
};

use super::{
    access::{self, Viewer},
    applied::{self, Applied},
    build::{self, Mode, NewInstance},
    capture,
    health,
    manifest::{self as pm, PresetManifest},
    merge,
    store::{self, PresetRow, VersionRow},
};

pub const MAX_NAME: usize = 64;
pub const MAX_SUMMARY: usize = 200;
pub const MAX_BODY: usize = 20_000;
pub const MAX_CHANGELOG: usize = 5_000;
pub const MAX_TAGS: usize = 10;
pub const MAX_GALLERY: usize = 10;
pub const PAGE: i64 = 20;
pub const MAX_PAGE: i64 = 50;

pub fn viewer(pm: &PermissionManager, user: uuid::Uuid) -> Viewer {
    Viewer { uuid: user, moderator: pm.has_admin_permission("settings.read").is_ok() }
}

/* ---------------- input checks ---------------- */

/// One line of text, trimmed, `min..=max` characters, no control characters.
pub fn line(s: &str, min: usize, max: usize, what: &str) -> Result<String, String> {
    let t = s.trim();
    let n = t.chars().count();
    if n < min || n > max || t.chars().any(char::is_control) {
        return Err(format!("{what} must be {min}–{max} characters on one line"));
    }
    Ok(t.to_string())
}

/// Multi-line plain text (markdown for the body): tabs and line breaks allowed, other control characters refused.
pub fn text(s: &str, max: usize, what: &str) -> Result<String, String> {
    if s.chars().count() > max || s.chars().any(|c| c.is_control() && c != '\n' && c != '\r' && c != '\t') {
        return Err(format!("{what} must be at most {max} characters of text"));
    }
    Ok(s.replace("\r\n", "\n").trim_end().to_string())
}

pub fn tags(t: &[String]) -> Result<Vec<String>, String> {
    if t.len() > MAX_TAGS {
        return Err(format!("at most {MAX_TAGS} tags"));
    }
    let mut out: Vec<String> = vec![];
    for x in t {
        let x = x.trim().to_ascii_lowercase();
        if x.is_empty() || x.len() > 24 || !x.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
            return Err("tags are 1–24 letters, digits or -".into());
        }
        if !out.contains(&x) {
            out.push(x);
        }
    }
    Ok(out)
}

pub fn visibility(v: &str) -> Result<String, String> {
    if access::VISIBILITIES.contains(&v) { Ok(v.into()) } else { Err("visibility must be private, unlisted or public".into()) }
}

pub fn https_url(u: &str) -> Result<String, String> {
    match market::safe_https(Some(u)) {
        Some(x) if x.len() <= 512 => Ok(x),
        _ => Err("images must be https URLs (at most 512 characters)".into()),
    }
}

#[derive(Clone, Debug, Deserialize, ToSchema)]
pub struct GalleryIn {
    pub url: String,
    pub title: Option<String>,
}

pub fn gallery(g: &[GalleryIn]) -> Result<Value, String> {
    if g.len() > MAX_GALLERY {
        return Err(format!("at most {MAX_GALLERY} images"));
    }
    let mut out = vec![];
    for x in g {
        let title = match x.title.as_deref().map(str::trim).filter(|t| !t.is_empty()) {
            Some(t) => Some(line(t, 1, 100, "an image title")?),
            None => None,
        };
        out.push(json!({ "url": https_url(&x.url)?, "title": title }));
    }
    Ok(Value::Array(out))
}

/// Parse + validate a manifest for a preset of `kind`, with its version string matching the preset version.
pub fn manifest_for(v: &Value, kind: &str, version: &str) -> Result<PresetManifest, Vec<String>> {
    let mut m = pm::parse(v)?;
    if kind == "bundle" {
        pm::validate_bundle(&m).map_err(|e| vec![e])?;
    }
    if !pm::valid_preset_version(version) {
        return Err(vec!["the version must be like 1.2.0 (letters, digits, . - + _, at most 32)".into()]);
    }
    // the version string of the preset wins over the manifest's
    m.version = version.into();
    Ok(m)
}

pub fn unprocessable(errors: Vec<String>) -> ApiResponse {
    let errors = if errors.is_empty() { vec!["invalid".to_string()] } else { errors };
    ApiResponse::errors(errors).with_status(StatusCode::UNPROCESSABLE_ENTITY)
}

/* ---------------- JSON shapes ---------------- */

/// The version this viewer gets: the newest visible one.
pub fn effective<'a>(p: &PresetRow, versions: &'a [VersionRow], v: &Viewer) -> Option<&'a VersionRow> {
    let g = p.gate();
    versions.iter().filter(|x| g.version_visible(v, &x.status)).max_by_key(|x| x.created_at)
}

fn software_of(manifest: &Value) -> (String, String) {
    let s = manifest.get("software");
    let id = s.and_then(|s| s.get("id")).and_then(Value::as_str).unwrap_or("").to_string();
    let ver = s.and_then(|s| s.get("version")).and_then(Value::as_str).unwrap_or("").to_string();
    (id, ver)
}

/// `PresetCard` (+ `status`, `visibility`).
pub fn card(p: &PresetRow, v: Option<&VersionRow>, stats: Option<&health::Stats>) -> Value {
    let (software, version) = v.map(|v| software_of(&v.manifest)).unwrap_or_default();
    let rating = stats.and_then(|s| s.rating);
    json!({
        "id": p.id,
        "slug": p.slug,
        "name": p.name,
        "summary": p.summary,
        "tags": p.tags,
        "kind": p.kind,
        "software": software,
        "version": version,
        "publisher": { "uuid": p.publisher_uuid, "name": p.publisher_name, "verified": p.publisher_verified },
        "official": p.official,
        "downloads": p.downloads,
        "rating": { "avg": rating.map(|r| (r.0 * 100.0).round() / 100.0), "count": rating.map_or(0, |r| r.1) },
        "health": stats.and_then(health::score),
        "verified_build": v.is_some_and(|v| v.verified_build),
        "cover_url": p.cover_url,
        "updated_at": p.updated_at.to_rfc3339(),
        "status": p.status,
        "visibility": p.visibility,
    })
}

/// `PresetDetail`.
pub fn detail(p: &PresetRow, versions: &[VersionRow], viewer: &Viewer, stats: Option<&health::Stats>, estimate: Option<health::Estimate>, based_on: Option<&PresetRow>) -> Value {
    let g = p.gate();
    let eff = effective(p, versions, viewer);
    let mut c = card(p, eff, stats);
    c["body"] = json!(p.body);
    c["gallery"] = if p.gallery.is_array() { p.gallery.clone() } else { json!([]) };
    c["current_version"] = json!(eff.map(|v| v.version.clone()).unwrap_or_default());
    c["versions"] = json!(
        versions
            .iter()
            .filter(|x| g.version_visible(viewer, &x.status))
            .map(|x| json!({"id": x.id, "version": x.version, "changelog": x.changelog, "created_at": x.created_at.to_rfc3339(), "status": x.status, "verified_build": x.verified_build}))
            .collect::<Vec<_>>()
    );
    c["manifest"] = eff.map(|v| v.manifest.clone()).unwrap_or(Value::Null);
    c["based_on"] = match based_on.filter(|b| b.gate().can_view(viewer)) {
        Some(b) => json!({"slug": b.slug, "name": b.name}),
        None => Value::Null,
    };
    c["estimate"] = json!(estimate);
    c["mine"] = json!(g.mine(viewer));
    c["reject_reason"] = json!(if g.mine(viewer) || viewer.moderator { p.reject_reason.clone() } else { None });
    c
}

pub async fn detail_for(state: &State, p: &PresetRow, viewer: &Viewer) -> Result<Value, ApiResponse> {
    let versions = store::versions(&state.database, p.id).await?;
    let stats = store::stats(&state.database, std::slice::from_ref(p)).await?;
    let est = health::estimate(&store::estimate_samples(&state.database, p.id).await?);
    let based = match p.based_on {
        Some(b) => store::preset_by_id(&state.database, b).await?,
        None => None,
    };
    Ok(detail(p, &versions, viewer, stats.get(&p.id), est, based.as_ref()))
}

/// Cards for a list (one query for versions, one batch for stats).
pub async fn cards(state: &State, rows: &[PresetRow], viewer: &Viewer) -> Result<Vec<Value>, ApiResponse> {
    let ids: Vec<uuid::Uuid> = rows.iter().map(|r| r.id).collect();
    let versions = store::versions_for(&state.database, &ids).await?;
    let stats = store::stats(&state.database, rows).await?;
    Ok(rows
        .iter()
        .map(|p| {
            let vs = versions.get(&p.id).map(Vec::as_slice).unwrap_or(&[]);
            card(p, effective(p, vs, viewer), stats.get(&p.id))
        })
        .collect())
}

/// A free slug for a name (`name`, `name-2`, … `name-99`, then a random suffix).
pub async fn free_slug(state: &State, name: &str) -> Result<String, ApiResponse> {
    let base = access::slugify(name);
    let base = if base.is_empty() { "preset".to_string() } else { base };
    if !store::slug_taken(&state.database, &base).await? {
        return Ok(base);
    }
    for n in 2..100 {
        let s = format!("{base}-{n}");
        if !store::slug_taken(&state.database, &s).await? {
            return Ok(s);
        }
    }
    Ok(format!("{base}-{}", &uuid::Uuid::new_v4().simple().to_string()[..8]))
}

/// A preset the viewer may see, by uuid or slug (404 otherwise, so private presets don't leak).
pub async fn visible(state: &State, r: &str, v: &Viewer) -> Result<PresetRow, ApiResponse> {
    match store::preset_by_ref(&state.database, r).await? {
        Some(p) if p.gate().can_view(v) => Ok(p),
        _ => Err(err(StatusCode::NOT_FOUND, "preset not found")),
    }
}

/// A preset the viewer owns and may edit.
pub async fn editable(state: &State, r: &str, v: &Viewer) -> Result<PresetRow, ApiResponse> {
    let p = visible(state, r, v).await?;
    if !p.gate().can_edit(v) {
        return Err(err(StatusCode::FORBIDDEN, "only the owner can change this preset"));
    }
    Ok(p)
}

/// The version to apply: `version` (visible to the viewer) or the effective one, with its manifest.
pub async fn version_for(state: &State, p: &PresetRow, v: &Viewer, version: Option<&str>) -> Result<(VersionRow, PresetManifest), ApiResponse> {
    let versions = store::versions(&state.database, p.id).await?;
    let g = p.gate();
    let row = match version.map(str::trim).filter(|s| !s.is_empty()) {
        Some(want) => versions.iter().find(|x| x.version == want && g.version_visible(v, &x.status)).cloned(),
        None => effective(p, &versions, v).cloned(),
    }
    .ok_or_else(|| err(StatusCode::NOT_FOUND, "version not found"))?;
    let m = pm::parse(&row.manifest).map_err(|e| err(StatusCode::CONFLICT, format!("the stored manifest no longer validates: {}", e.join("; "))))?;
    Ok((row, m))
}

/* ---------------- server-side flows ---------------- */

#[derive(Clone, Debug, Deserialize, ToSchema)]
pub struct NewInstanceReq {
    pub name: String,
    pub slug: String,
    pub version: Option<String>,
}

#[derive(Clone, Debug, Deserialize, ToSchema)]
pub struct PlanReq {
    /// Preset slug (or id).
    pub preset: String,
    pub version: Option<String>,
    /// `create` | `replace` | `update`.
    pub mode: String,
    pub target: Option<String>,
    pub new_instance: Option<NewInstanceReq>,
    /// Optional component ids to include; `file:<path>` = take the preset's version of a file you edited (update).
    #[serde(default)]
    pub optional: Vec<String>,
    #[serde(default)]
    pub replace_world: bool,
    #[serde(default)]
    pub test_boot: bool,
}

async fn read_applied(c: &Ctx) -> Result<Option<Applied>, ApiResponse> {
    let text = wings::read_text(&c.client, c.server.uuid, &c.abs(paths::APPLIED), applied::MAX_BYTES as u64)
        .await
        .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("could not read the preset record: {e}")))?;
    match text {
        Some(t) => Applied::parse(&t).map(Some).map_err(|e| err(StatusCode::CONFLICT, e)),
        None => Ok(None),
    }
}

async fn read_files(c: &Ctx, rels: &[String]) -> Result<BTreeMap<String, Option<String>>, ApiResponse> {
    let mut out = BTreeMap::new();
    for r in rels {
        let t = wings::read_text(&c.client, c.server.uuid, &c.abs(r), crate::market::engine::runner::MAX_TEXT)
            .await
            .map_err(|e| err(StatusCode::UNPROCESSABLE_ENTITY, format!("{r} can't be read: {e}")))?;
        out.insert(r.clone(), t);
    }
    Ok(out)
}

/// Download + inspect a world archive (the v0.7 world strategy's checks) for a preset's `world`.
async fn inspect_world(state: &State, profile: &Profile, w: &pm::World) -> Result<(crate::market::Version, archive::Report, Provider), ApiResponse> {
    let p = Provider::parse(&w.provider).ok_or_else(|| bad("unknown world provider"))?;
    let key = es::cf_key(state).await;
    if p == Provider::CurseForge && key.is_none() {
        return Err(err(StatusCode::CONFLICT, "this preset's world comes from CurseForge, which is not set up on this panel"));
    }
    let versions = catalog::versions(state, p, key, &w.project, Category::World, profile)
        .await
        .map_err(|e| err(StatusCode::BAD_GATEWAY, format!("{} could not be reached: {e}", p.name())))?
        .ok_or_else(|| err(StatusCode::NOT_FOUND, "the preset's world is gone from the provider"))?;
    let v = versions.into_iter().find(|v| v.id == w.version).ok_or_else(|| err(StatusCode::NOT_FOUND, "the preset's world version is gone from the provider"))?;
    let file = v.files.iter().find(|f| f.primary).or(v.files.first()).cloned().ok_or_else(|| err(StatusCode::UNPROCESSABLE_ENTITY, "the world has no downloadable file"))?;
    let tmp = catalog::download_archive(state, p, &file.url, file.size, &file.hashes)
        .await
        .map_err(|e| err(StatusCode::UNPROCESSABLE_ENTITY, format!("the world archive could not be checked: {e}")))?;
    let report = tokio::task::spawn_blocking(move || archive::inspect(std::io::BufReader::new(tmp)).map(|(r, _)| r).map_err(|e| e.to_string()))
        .await
        .map_err(|e| err(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?
        .map_err(|e| err(StatusCode::UNPROCESSABLE_ENTITY, format!("The world archive was refused: {e}")))?;
    Ok((v, report, p))
}

/// `POST S/presets/plan`: `{plan, diff}` (the plan is cached for `POST S/jobs` like any other).
pub async fn plan(state: &State, server: &Server, user: uuid::Uuid, pmgr: &PermissionManager, req: &PlanReq) -> Result<(Plan, build::PresetDiff), ApiResponse> {
    let mode = Mode::parse(&req.mode).ok_or_else(|| bad("mode must be create, replace or update"))?;
    if req.optional.len() > 200 {
        return Err(bad("too many optional entries"));
    }
    let v = viewer(pmgr, user);
    let preset = visible(state, req.preset.trim(), &v).await?;
    let (vrow, m) = version_for(state, &preset, &v, req.version.as_deref()).await?;
    let pref = PlanPreset { id: preset.id, slug: preset.slug.clone(), name: preset.name.clone(), version_id: vrow.id, version: vrow.version.clone(), mode: mode.id().into() };

    let (c, ni, applied, facts) = match mode {
        Mode::Create => {
            let ni = req.new_instance.as_ref().ok_or_else(|| bad("a new instance needs new_instance {name, slug}"))?;
            if !target::is_multi(&server.startup) {
                return Err(err(StatusCode::CONFLICT, "this server doesn't use instances: apply the preset with Replace, or switch the server to the H0rizon instances egg"));
            }
            let slug = ni.slug.trim().to_string();
            if !paths::valid_slug(&slug) {
                return Err(bad("the instance folder must be 2–31 lowercase letters, digits or -"));
            }
            let name = line(&ni.name, 1, 64, "the instance name").map_err(bad)?;
            let version = ni.version.clone().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| m.software.version.clone());
            let client = wings::client_for(state, server).await.map_err(|e| err(StatusCode::BAD_GATEWAY, format!("the node could not be reached: {e}")))?;
            let list = target::list(&client, server).await.map_err(|e| err(StatusCode::BAD_GATEWAY, e.to_string()))?;
            if list.iter().any(|t| t.instance.as_deref() == Some(slug.as_str())) || !wings::list_dir(&client, server.uuid, &format!("/instances/{slug}"), 1).await.unwrap_or_default().is_empty() {
                return Err(err(StatusCode::CONFLICT, format!("instances/{slug} already exists; pick another name")));
            }
            let root = paths::target_root(Some(&slug)).ok_or_else(|| bad("invalid instance"))?;
            let t = Target { instance: Some(slug.clone()), name: name.clone(), root, software: Some(m.software.id.clone()), version: Some(version.clone()), active: false, java: None };
            let profile = Profile { game: "minecraft-java".into(), software: Some(m.software.id.clone()), version: Some(version.clone()), java: None, level_name: "world".into() };
            let running = wings::is_running(&client, server.uuid).await.unwrap_or(true);
            let facts = Facts { running, backup: Err("a new instance has nothing to back up".into()), ..Default::default() };
            let c = Ctx { state: state.clone(), server: server.clone(), user, client, target: t, profile };
            (c, Some(NewInstance { slug, name, version }), None, facts)
        }
        Mode::Replace | Mode::Update => {
            let c = es::ctx(state, server, user, req.target.as_deref()).await?;
            let applied = read_applied(&c).await?;
            if mode == Mode::Update && applied.as_ref().is_none_or(|a| a.preset_id != preset.id) {
                return Err(err(StatusCode::CONFLICT, "this target doesn't carry this preset; use replace"));
            }
            (c, None, applied, Facts::default())
        }
    };

    // components: what changes, then resolve the ones to add or update (pinned versions + required dependencies)
    let content = if mode == Mode::Create { Manifest::default() } else { es::read_manifest(&c).await? };
    let actions = build::component_actions(mode, &m, &req.optional, applied.as_ref(), &content);
    let reqs = build::requests(&actions);
    let key = es::cf_key(state).await;
    if reqs.iter().any(|r| r.provider == Provider::CurseForge) && key.is_none() {
        return Err(err(StatusCode::CONFLICT, "this preset uses CurseForge, which is not set up on this panel"));
    }
    let res = if reqs.is_empty() {
        resolve::Resolution::default()
    } else {
        let installed: Vec<(Provider, String)> = content.items.iter().filter_map(|i| Provider::parse(&i.provider).map(|p| (p, i.project_id.clone()))).collect();
        let source = catalog::CatalogSource { state: state.clone(), cf_key: key.clone(), profile: c.profile.clone() };
        resolve::resolve(&source, &reqs, &c.profile, &c.target.name, &installed, &[], content.beta(), resolve::DEADLINE)
            .await
            .map_err(|e| match e {
                resolve::ResolveError::Provider(_) => err(StatusCode::BAD_GATEWAY, e.to_string()),
                _ => err(StatusCode::UNPROCESSABLE_ENTITY, e.to_string()),
            })?
    };

    // facts: files the components would write or remove, the preset's files, server.properties, the world
    let file_paths: Vec<String> = m.files.iter().map(|f| f.path.clone()).collect();
    let (facts, current, props_text) = if mode == Mode::Create {
        (facts, BTreeMap::new(), None)
    } else {
        let level = c.profile.level_name.clone();
        let mut rels: Vec<String> = res
            .nodes
            .iter()
            .filter_map(|n| Some(format!("{}/{}", plan::content_dir(n.category, &level)?, n.version.files.iter().find(|f| f.primary).or(n.version.files.first())?.filename)))
            .collect();
        rels.extend(actions.iter().filter_map(|a| a.path.clone()));
        rels.extend(file_paths.iter().cloned());
        rels.push(level);
        let f = es::facts(&c, &rels, true).await?;
        let current = read_files(&c, &file_paths).await?;
        let props = wings::read_text(&c.client, server.uuid, &c.abs("server.properties"), 1024 * 1024).await.ok().flatten();
        (f, current, props)
    };

    // the world, only when it will be installed
    let wants_world = m.world.as_ref().is_some_and(|w| mode == Mode::Create || (w.mode == "replace" && req.replace_world));
    let world = match (&m.world, wants_world) {
        (Some(w), true) => Some(inspect_world(state, &c.profile, w).await?),
        _ => None,
    };
    let wa = world.as_ref().map(|(v, r, p)| WorldArchive { version: v, provider: p.id(), project_id: m.world.as_ref().map(|w| w.project.as_str()).unwrap_or(""), report: r });

    let preview: Vec<curation::FlagQuery> = res
        .nodes
        .iter()
        .map(|n| curation::FlagQuery { provider: n.provider.id().into(), project_id: n.project_id.clone(), version_id: Some(n.version.id.clone()) })
        .collect();
    let flags = curation::check_flags(&state.database, &preview).await.unwrap_or_default();

    let input = build::Input {
        mode,
        preset: pref,
        manifest: &m,
        optional: &req.optional,
        replace_world: req.replace_world,
        test_boot: req.test_boot,
        actions: &actions,
        res: &res,
        world: wa.as_ref(),
        current: &current,
        applied: applied.as_ref(),
        new_instance: ni.as_ref(),
        memory_limit_mb: server.memory,
        props_text: props_text.as_deref(),
    };
    let draft = c.new_plan(mode.kind());
    Ok(build::build(draft, &input, &facts, &flags))
}

#[derive(Clone, Debug, Deserialize, ToSchema)]
pub struct CaptureReq {
    pub target: Option<String>,
    pub name: String,
    #[serde(default)]
    pub include_files: Vec<String>,
    #[serde(default)]
    pub include_properties: bool,
}

/// `POST S/presets/capture`: `{manifest, secrets, unmatched}`.
pub async fn capture(state: &State, server: &Server, user: uuid::Uuid, req: &CaptureReq) -> Result<Value, ApiResponse> {
    let include = capture::check_include(&req.include_files).map_err(bad)?;
    let c = es::ctx(state, server, user, req.target.as_deref()).await?;
    let software = c.profile.software.clone().filter(|s| pm::SOFTWARE.contains(&s.as_str())).ok_or_else(|| {
        err(StatusCode::UNPROCESSABLE_ENTITY, format!("presets can only be made from {} targets", pm::SOFTWARE.join(", ")))
    })?;
    let version = c.profile.version.clone().ok_or_else(|| err(StatusCode::UNPROCESSABLE_ENTITY, "the Minecraft version of this server is unknown; save a preset from an instance instead"))?;
    // the content manifest plus files matched by hash (read-only: nothing is written here)
    let (content, _, unknown) = es::reconcile(&c).await?;
    let titles: BTreeMap<(String, String), (Option<String>, Option<String>)> = engine_store::installs(&state.database, server.uuid, &c.slug())
        .await?
        .into_iter()
        .map(|r| ((r.item.provider.clone(), r.item.project_id.clone()), (r.title, r.icon_url)))
        .collect();
    let props = if req.include_properties { wings::read_text(&c.client, server.uuid, &c.abs("server.properties"), 1024 * 1024).await.ok().flatten() } else { None };
    let mut files = vec![];
    for p in &include {
        match wings::read_text(&c.client, server.uuid, &c.abs(p), pm::MAX_FILE as u64).await {
            Ok(Some(t)) => files.push((p.clone(), t)),
            Ok(None) => return Err(err(StatusCode::NOT_FOUND, format!("{p} doesn't exist"))),
            Err(e) => return Err(err(StatusCode::UNPROCESSABLE_ENTITY, format!("{p}: {e}"))),
        }
    }
    let out = capture::capture(&capture::Input {
        name: &req.name,
        software: &software,
        version: &version,
        java: c.profile.java,
        content: &content,
        titles: &titles,
        props_text: props.as_deref(),
        include_properties: req.include_properties,
        files: &files,
    })
    .map_err(unprocessable)?;
    Ok(json!({ "manifest": out.manifest, "secrets": out.secrets, "unmatched": unknown, "skipped": out.skipped }))
}

/// `GET S/presets/applied?target`.
pub async fn applied_view(state: &State, server: &Server, user: uuid::Uuid, pmgr: &PermissionManager, target: Option<&str>) -> Result<Value, ApiResponse> {
    let c = es::ctx(state, server, user, target).await?;
    let Some(a) = read_applied(&c).await? else { return Ok(json!({ "applied": null })) };
    let v = viewer(pmgr, user);
    let (latest, update) = match store::preset_by_id(&state.database, a.preset_id).await? {
        Some(p) if p.gate().can_view(&v) => {
            let versions = store::versions(&state.database, p.id).await?;
            let eff = effective(&p, &versions, &v);
            let current_at = versions.iter().find(|x| x.id == a.version_id).map(|x| x.created_at);
            match eff {
                Some(e) => (e.version.clone(), e.id != a.version_id && current_at.is_none_or(|t| e.created_at > t)),
                None => (a.version.clone(), false),
            }
        }
        _ => (a.version.clone(), false),
    };
    let rels: Vec<String> = a.files.keys().cloned().collect();
    let now = read_files(&c, &rels).await?;
    let drift: Vec<Value> = a
        .files
        .iter()
        .map(|(p, f)| {
            let sha = now.get(p).cloned().flatten().map(|t| merge::sha256_hex(&t));
            json!({"path": p, "state": applied::drift_state(f, sha.as_deref())})
        })
        .collect();
    Ok(json!({ "applied": {
        "preset_id": a.preset_id,
        "preset_slug": a.preset_slug,
        "preset_name": a.preset_name,
        "version": a.version,
        "latest_version": latest,
        "update": update,
        "drift": drift,
        "applied_at": a.applied_at,
    }}))
}

/// Remember a crash finding on a target that carries a preset (health score, §13 #11).
pub async fn note_crash(state: &State, server: uuid::Uuid, slug: &str, user: uuid::Uuid) {
    if let Ok(Some(pid)) = store::application(&state.database, server, slug).await {
        engine_store::event(&state.database, user, Some(server), Some(slug), None, "preset_crash", json!({"preset_id": pid}), "found", None).await;
    }
}

/// Usernames for a set of users (review/report authors).
pub async fn names(state: &State, users: &[uuid::Uuid]) -> HashMap<uuid::Uuid, String> {
    store::usernames(&state.database, users).await.unwrap_or_default()
}
