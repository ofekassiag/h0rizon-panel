//! The `h0preset/1` manifest (MARKETPLACE_PLAN.md §8.1), validated strictly server-side: unknown fields are refused,
//! ≤ 256 KiB, software from the egg's list, components only from known providers and categories, allowlisted
//! `server.properties` keys (never ports, RCON, query or management keys), text config files only (relative paths,
//! no `..`, no `.h0/`, no worlds, no binaries or scripts, ≤ 64 KiB each, whitelisted write modes) and no secrets.
//! Binary files (custom jars, uploaded worlds) are deferred (D-M6): every file carries its text `content`.

use std::{
    collections::{BTreeMap, BTreeSet},
    sync::LazyLock,
};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::market::{
    Category, Provider,
    curation::valid_version_id,
    engine::{paths, plan},
    safe_https, valid_game_version, valid_project_id,
};

pub const SCHEMA: &str = "h0preset/1";
pub const GAME: &str = "minecraft-java";
pub const MAX_BYTES: usize = 256 * 1024;
pub const MAX_FILE: usize = 64 * 1024;
pub const MAX_FILES: usize = 50;
pub const MAX_COMPONENTS: usize = 100;
pub const MAX_PROPERTIES: usize = 60;
pub const MAX_VALUE: usize = 256;
/// What the multi-instance egg installs (ADR 0007): Paper, Purpur, Vanilla, Fabric.
pub const SOFTWARE: &[&str] = &["paper", "purpur", "vanilla", "fabric"];
/// Named, vetted JVM flag profiles (§8.1 `startup`). The engine doesn't apply them yet (no startup edits): the
/// plan says so.
pub const JVM_PROFILES: &[&str] = &["default", "aikar"];
pub const COMPONENT_CATEGORIES: &[Category] = &[Category::Plugin, Category::Mod, Category::Datapack, Category::Resourcepack];

/// `server.properties` keys a preset may set. Ports and their switches (`server-port`, `query.port`, `enable-query`,
/// `rcon.*`, `enable-rcon`, `management-server-*`) belong to the server's allocations and are never allowed, nor are
/// settings that weaken access control (`online-mode`, `white-list`, `enforce-whitelist`, `op-permission-level`,
/// `accepts-transfers`), the world selection (`level-name`) or the resource pack (that comes from a component).
pub const PROPERTY_KEYS: &[&str] = &[
    "allow-flight",
    "allow-nether",
    "broadcast-console-to-ops",
    "difficulty",
    "enable-command-block",
    "enable-status",
    "entity-broadcast-range-percentage",
    "force-gamemode",
    "function-permission-level",
    "gamemode",
    "generate-structures",
    "generator-settings",
    "hardcore",
    "hide-online-players",
    "initial-disabled-packs",
    "initial-enabled-packs",
    "level-seed",
    "level-type",
    "log-ips",
    "max-chained-neighbor-updates",
    "max-players",
    "max-tick-time",
    "max-world-size",
    "motd",
    "network-compression-threshold",
    "pause-when-empty-seconds",
    "player-idle-timeout",
    "prevent-proxy-connections",
    "pvp",
    "rate-limit",
    "region-file-compression",
    "simulation-distance",
    "spawn-animals",
    "spawn-monsters",
    "spawn-npcs",
    "spawn-protection",
    "sync-chunk-writes",
    "use-native-transport",
    "view-distance",
];

/// Text config extensions a preset may ship.
pub const FILE_EXTENSIONS: &[&str] = &["yml", "yaml", "json", "json5", "toml", "properties", "conf", "cfg", "ini", "txt", "hocon", "lang"];
/// File names a preset never writes (player and access data, the EULA, our own markers, `server.properties`, which
/// goes through `properties`).
pub const REFUSED_NAMES: &[&str] = &[
    "server.properties",
    "ops.json",
    "whitelist.json",
    "banned-players.json",
    "banned-ips.json",
    "usercache.json",
    "eula.txt",
    "permissions.json",
];
/// Top-level folders a preset never writes into.
pub const REFUSED_DIRS: &[&str] = &["logs", "crash-reports", "cache", "libraries", "versions", "instances", "backups", "debug"];

fn yes() -> bool {
    true
}

fn game() -> String {
    GAME.into()
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Software {
    pub id: String,
    pub version: String,
    #[serde(default = "yes")]
    pub required: bool,
    /// Other Minecraft versions the preset works on (a new instance may pick one).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub versions: Option<Vec<String>>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct Java {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct MinRec {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recommended: Option<i64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct Resources {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub memory_mb: Option<MinRec>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub disk_mb: Option<MinRec>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct Startup {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub jvm_flags_profile: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Component {
    /// Stable within the manifest (optional components are picked by id).
    pub id: String,
    pub category: String,
    pub provider: String,
    pub project: String,
    pub version: String,
    #[serde(default = "yes")]
    pub required: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub icon_url: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PresetFile {
    pub path: String,
    pub mode: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sha256: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct World {
    pub provider: String,
    pub project: String,
    pub version: String,
    /// `new-only` | `replace`.
    pub mode: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PresetManifest {
    pub schema: String,
    pub name: String,
    pub version: String,
    #[serde(default = "game")]
    pub game: String,
    pub software: Software,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub java: Option<Java>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resources: Option<Resources>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub startup: Option<Startup>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub properties: BTreeMap<String, String>,
    #[serde(default)]
    pub components: Vec<Component>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<PresetFile>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world: Option<World>,
    /// Egg variables: none exist (ADR 0007), so only an empty object is accepted.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub env: Option<serde_json::Map<String, serde_json::Value>>,
}

impl PresetManifest {
    /// Minecraft versions the preset runs on (its own first).
    pub fn versions(&self) -> Vec<String> {
        let mut v = vec![self.software.version.clone()];
        for x in self.software.versions.iter().flatten() {
            if !v.contains(x) {
                v.push(x.clone());
            }
        }
        v
    }

    pub fn memory(&self) -> (Option<i64>, Option<i64>) {
        let m = self.resources.as_ref().and_then(|r| r.memory_mb.as_ref());
        (m.and_then(|m| m.min), m.and_then(|m| m.recommended))
    }

    pub fn to_value(&self) -> serde_json::Value {
        serde_json::to_value(self).unwrap_or(serde_json::Value::Null)
    }

    /// sha256 of the canonical JSON (sorted keys).
    pub fn sha256(&self) -> String {
        let text = serde_json::to_string(&plan::sort_value(&self.to_value())).unwrap_or_default();
        hex::encode(Sha256::digest(text.as_bytes()))
    }
}

/* ---------------- secrets ---------------- */

/// Server-side mirror of the SPA's `SECRET_RE` (frontend/src/lib/marketPresets.ts) plus private keys, webhook URLs
/// and credentials inside URLs.
static SECRET_RE: LazyLock<regex::Regex> = LazyLock::new(|| {
    regex::Regex::new(r##"(?i)(pass(word)?|secret|token|api[-_]?key|private[-_]?key|webhook)\s*[:=]\s*['"]?[^\s'"#]{6,}"##).expect("valid regex")
});
static SECRET_EXTRA: LazyLock<regex::Regex> = LazyLock::new(|| {
    regex::Regex::new(r##"(?i)(-----BEGIN [A-Z ]*PRIVATE KEY-----|discord(app)?\.com/api/webhooks/|[a-z][a-z0-9+.-]*://[^/\s:@]+:[^/\s@]{3,}@)"##).expect("valid regex")
});

/// Lines (1-based) that look like they hold a secret, with a hint.
pub fn find_secrets(text: &str) -> Vec<(usize, &'static str)> {
    let mut out = vec![];
    for (i, line) in text.lines().enumerate() {
        if SECRET_RE.is_match(line) {
            out.push((i + 1, "looks like a password, token or key"));
        } else if SECRET_EXTRA.is_match(line) {
            out.push((i + 1, "looks like a private key, webhook URL or a password inside a URL"));
        }
    }
    out
}

/// Blank every secret-looking value: `key: ""` (`key=` in `.properties`), PEM lines and credentials in URLs removed.
/// Returns the redacted text and the lines that were changed.
pub fn redact(path: &str, text: &str) -> (String, Vec<(usize, &'static str)>) {
    let props = path.ends_with(".properties");
    let mut hits = vec![];
    let mut out: Vec<String> = vec![];
    for (i, line) in text.lines().enumerate() {
        if let Some(m) = SECRET_RE.find(line) {
            // keep `key` + separator, drop the value
            let s = m.as_str();
            let sep = s.find([':', '=']).map_or(s.len(), |p| p + 1);
            let blank = if props { "" } else { " \"\"" };
            out.push(format!("{}{}{blank}", &line[..m.start()], s[..sep].trim_end()));
            hits.push((i + 1, "value removed: it looks like a password, token or key"));
        } else if SECRET_EXTRA.is_match(line) {
            out.push(String::new());
            hits.push((i + 1, "line removed: it looks like a private key, webhook URL or a password inside a URL"));
        } else {
            out.push(line.to_string());
        }
    }
    let mut s = out.join("\n");
    if text.ends_with('\n') {
        s.push('\n');
    }
    (s, hits)
}

/* ---------------- validation ---------------- */

fn ext(path: &str) -> String {
    path.rsplit('/').next().and_then(|n| n.rsplit_once('.')).map(|(_, e)| e.to_ascii_lowercase()).unwrap_or_default()
}

/// A preset file path: relative, normalized, no `..`, no `.h0` segment, a text config extension, not a refused name
/// or folder, not inside a world (`world*/`). Returns the normalized path.
pub fn check_file_path(p: &str) -> Result<String, String> {
    let n = paths::guard(p, true, None).map_err(|e| format!("{p:?}: {e}"))?;
    if n != p {
        return Err(format!("{p:?} must be written as {n:?}"));
    }
    let segs: Vec<&str> = n.split('/').collect();
    if segs.iter().any(|s| s.eq_ignore_ascii_case(".h0") || s.starts_with('.')) {
        return Err(format!("{p:?}: hidden and .h0 folders are not allowed"));
    }
    let first = segs[0].to_ascii_lowercase();
    if segs.len() > 1 && (first.starts_with("world") || REFUSED_DIRS.contains(&first.as_str())) {
        return Err(format!("{p:?}: presets don't write into worlds, logs or server folders"));
    }
    let name = segs.last().copied().unwrap_or("").to_ascii_lowercase();
    if REFUSED_NAMES.contains(&name.as_str()) {
        return Err(format!("{p:?}: this file can't be part of a preset"));
    }
    if !FILE_EXTENSIONS.contains(&ext(&n).as_str()) {
        return Err(format!("{p:?}: only text config files ({}) are allowed", FILE_EXTENSIONS.join(", ")));
    }
    Ok(n)
}

pub fn check_property(k: &str, v: &str) -> Result<(), String> {
    if !PROPERTY_KEYS.contains(&k) {
        return Err(format!("the server.properties key {k:?} can't be set by a preset"));
    }
    if v.chars().count() > MAX_VALUE || v.chars().any(char::is_control) {
        return Err(format!("the value of {k} must be one line of at most {MAX_VALUE} characters"));
    }
    Ok(())
}

fn valid_component_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"-_.:".contains(&b))
}

pub fn valid_preset_version(v: &str) -> bool {
    !v.is_empty() && v.len() <= 32 && v.bytes().all(|b| b.is_ascii_alphanumeric() || b".-+_".contains(&b)) && v.as_bytes()[0].is_ascii_alphanumeric()
}

fn plain(s: &str, max: usize) -> bool {
    let n = s.trim().chars().count();
    n >= 1 && n <= max && !s.chars().any(char::is_control)
}

/// Parse and validate a manifest from JSON. Collects up to 25 problems.
pub fn parse(v: &serde_json::Value) -> Result<PresetManifest, Vec<String>> {
    let size = serde_json::to_string(v).map(|s| s.len()).unwrap_or(usize::MAX);
    if size > MAX_BYTES {
        return Err(vec![format!("the manifest is larger than {} KiB", MAX_BYTES / 1024)]);
    }
    let m: PresetManifest = serde_json::from_value(v.clone()).map_err(|e| vec![format!("the manifest is not valid h0preset/1: {e}")])?;
    validate(&m)?;
    Ok(m)
}

pub fn validate(m: &PresetManifest) -> Result<(), Vec<String>> {
    let mut errs: Vec<String> = vec![];
    let mut err = |s: String| {
        if errs.len() < 25 {
            errs.push(s);
        }
    };
    if m.schema != SCHEMA {
        err(format!("unknown schema {:?} (expected {SCHEMA})", m.schema));
    }
    if !plain(&m.name, 64) {
        err("the name must be 1–64 characters of text".into());
    }
    if !valid_preset_version(&m.version) {
        err("the version must be like 1.2.0 (letters, digits, . - + _, at most 32)".into());
    }
    if m.game != GAME {
        err(format!("unknown game {:?}", m.game));
    }
    // software
    let sw = m.software.id.as_str();
    if !SOFTWARE.contains(&sw) {
        err(format!("software {sw:?} can't be installed by this panel (one of {})", SOFTWARE.join(", ")));
    }
    if !valid_game_version(&m.software.version) {
        err("the Minecraft version is not valid".into());
    }
    if let Some(vs) = &m.software.versions {
        if vs.len() > 20 || vs.iter().any(|v| !valid_game_version(v)) {
            err("software.versions: at most 20 valid Minecraft versions".into());
        }
    }
    if let Some(j) = m.java.as_ref().and_then(|j| j.min)
        && !(8..=30).contains(&j)
    {
        err("java.min must be between 8 and 30".into());
    }
    if let Some(r) = &m.resources {
        for (name, mr, max) in [("memory_mb", &r.memory_mb, 1_048_576i64), ("disk_mb", &r.disk_mb, 10_485_760i64)] {
            if let Some(mr) = mr {
                for x in [mr.min, mr.recommended].into_iter().flatten() {
                    if !(0..=max).contains(&x) {
                        err(format!("resources.{name} is out of range"));
                    }
                }
                if let (Some(a), Some(b)) = (mr.min, mr.recommended)
                    && b < a
                {
                    err(format!("resources.{name}.recommended is below the minimum"));
                }
            }
        }
    }
    if let Some(p) = m.startup.as_ref().and_then(|s| s.jvm_flags_profile.as_deref())
        && !JVM_PROFILES.contains(&p)
    {
        err(format!("unknown JVM flags profile {p:?} (one of {})", JVM_PROFILES.join(", ")));
    }
    if m.env.as_ref().is_some_and(|e| !e.is_empty()) {
        err("env must be empty: this panel's egg has no variables".into());
    }
    // properties
    if m.properties.len() > MAX_PROPERTIES {
        err(format!("at most {MAX_PROPERTIES} properties"));
    }
    for (k, v) in &m.properties {
        if let Err(e) = check_property(k, v) {
            err(e);
        }
    }
    // components
    if m.components.len() > MAX_COMPONENTS {
        err(format!("at most {MAX_COMPONENTS} components"));
    }
    let mut ids = BTreeSet::new();
    let mut projects = BTreeSet::new();
    for c in &m.components {
        if !valid_component_id(&c.id) || !ids.insert(c.id.clone()) {
            err(format!("component id {:?} is invalid or used twice", c.id));
        }
        let Some(cat) = Category::parse(&c.category).filter(|x| COMPONENT_CATEGORIES.contains(x)) else {
            err(format!("{}: category {:?} can't be a component (plugin, mod, datapack, resourcepack)", c.id, c.category));
            continue;
        };
        let Some(p) = Provider::parse(&c.provider).filter(|p| cat.supported_by(*p)) else {
            err(format!("{}: provider {:?} has no {} items", c.id, c.provider, cat.id()));
            continue;
        };
        if !valid_project_id(p, &c.project) || !valid_version_id(&c.version) {
            err(format!("{}: invalid project or version id", c.id));
        }
        if !projects.insert((c.provider.clone(), c.project.clone())) {
            err(format!("{}: the same project is listed twice", c.id));
        }
        match (cat, sw) {
            (Category::Plugin, "paper" | "purpur") | (Category::Mod, "fabric") | (Category::Datapack | Category::Resourcepack, _) => {}
            (Category::Plugin, _) => err(format!("{}: plugins need Paper or Purpur", c.id)),
            (Category::Mod, _) => err(format!("{}: mods need Fabric", c.id)),
            _ => {}
        }
        if c.title.as_deref().is_some_and(|t| !plain(t, 128)) {
            err(format!("{}: the title must be at most 128 characters", c.id));
        }
        if c.icon_url.as_deref().is_some_and(|u| safe_https(Some(u)).is_none() || u.len() > 512) {
            err(format!("{}: the icon must be an https URL", c.id));
        }
    }
    // files
    if m.files.len() > MAX_FILES {
        err(format!("at most {MAX_FILES} files"));
    }
    let mut seen = BTreeSet::new();
    for f in &m.files {
        let path = match check_file_path(&f.path) {
            Ok(p) => p,
            Err(e) => {
                err(e);
                continue;
            }
        };
        if !seen.insert(path.to_ascii_lowercase()) {
            err(format!("{path} is listed twice"));
        }
        let e = ext(&path);
        match f.mode.as_str() {
            "replace" => {}
            "merge-yaml" if e == "yml" || e == "yaml" => {}
            "merge-json" if e == "json" => {}
            "merge-yaml" | "merge-json" => err(format!("{path}: {} only works on {} files", f.mode, if f.mode == "merge-yaml" { "YAML" } else { "JSON" })),
            other => err(format!("{path}: unknown mode {other:?} (replace, merge-yaml, merge-json)")),
        }
        let Some(content) = &f.content else {
            err(format!("{path}: the file's text is missing (binary uploads aren't supported yet)"));
            continue;
        };
        if content.len() > MAX_FILE {
            err(format!("{path} is larger than {} KiB", MAX_FILE / 1024));
        }
        if content.contains('\0') {
            err(format!("{path} is not a text file"));
        }
        if let Some(sha) = &f.sha256
            && !sha.eq_ignore_ascii_case(&super::merge::sha256_hex(content))
        {
            err(format!("{path}: sha256 doesn't match the content"));
        }
        let parsed = match f.mode.as_str() {
            "merge-yaml" => super::merge::parse_yaml_object(content).map(|_| ()),
            "merge-json" => super::merge::parse_json_object(content).map(|_| ()),
            _ => Ok(()),
        };
        if let Err(x) = parsed {
            err(format!("{path}: {x}"));
        }
        for (line, _) in find_secrets(content) {
            err(format!("{path} line {line} looks like a password, token or key: remove it before saving"));
        }
    }
    // world
    if let Some(w) = &m.world {
        let ok = Provider::parse(&w.provider).is_some_and(|p| Category::World.supported_by(p) && valid_project_id(p, &w.project)) && valid_version_id(&w.version);
        if !ok {
            err("world: unknown provider or invalid ids (worlds come from CurseForge listings)".into());
        }
        if w.mode != "new-only" && w.mode != "replace" {
            err("world.mode must be new-only or replace".into());
        }
    }
    if errs.is_empty() { Ok(()) } else { Err(errs) }
}

/// A bundle (§13 #4) carries only components.
pub fn validate_bundle(m: &PresetManifest) -> Result<(), String> {
    if !m.files.is_empty() || !m.properties.is_empty() || m.world.is_some() {
        return Err("a bundle carries only components (no files, properties or world)".into());
    }
    if m.components.is_empty() {
        return Err("a bundle needs at least one component".into());
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use serde_json::json;

    pub fn sample() -> serde_json::Value {
        json!({
            "schema": "h0preset/1", "name": "Survival+", "version": "1.0.0", "game": "minecraft-java",
            "software": {"id": "paper", "version": "1.21.4"},
            "java": {"min": 21},
            "resources": {"memory_mb": {"min": 2048, "recommended": 4096}},
            "properties": {"difficulty": "hard", "view-distance": "10"},
            "components": [
                {"id": "ess", "category": "plugin", "provider": "modrinth", "project": "hXiIvTyT", "version": "v1", "required": true, "title": "EssentialsX"},
                {"id": "via", "category": "plugin", "provider": "hangar", "project": "ViaVersion", "version": "5.2.1", "required": false}
            ],
            "files": [
                {"path": "plugins/Essentials/config.yml", "mode": "replace", "content": "a: 1\n"},
                {"path": "bukkit.yml", "mode": "merge-yaml", "content": "settings:\n  allow-end: false\n"}
            ],
            "world": null
        })
    }

    fn with(f: impl FnOnce(&mut serde_json::Value)) -> Result<PresetManifest, Vec<String>> {
        let mut v = sample();
        f(&mut v);
        parse(&v)
    }

    #[test]
    fn accepts_the_sample_and_is_stable() {
        let m = parse(&sample()).unwrap();
        assert_eq!(m.versions(), vec!["1.21.4".to_string()]);
        assert_eq!(m.memory(), (Some(2048), Some(4096)));
        assert_eq!(m.sha256(), parse(&sample()).unwrap().sha256());
        assert_eq!(m.sha256().len(), 64);
    }

    #[test]
    fn refuses_every_rule() {
        let cases: Vec<(&str, Box<dyn FnOnce(&mut serde_json::Value)>)> = vec![
            ("schema", Box::new(|v| v["schema"] = json!("h0preset/2"))),
            ("unknown field", Box::new(|v| v["exec"] = json!("rm -rf /"))),
            ("unknown component field", Box::new(|v| v["components"][0]["url"] = json!("https://evil"))),
            ("software", Box::new(|v| v["software"]["id"] = json!("forge"))),
            ("mc version", Box::new(|v| v["software"]["version"] = json!("1.21;rm"))),
            ("game", Box::new(|v| v["game"] = json!("bedrock"))),
            ("port", Box::new(|v| v["properties"]["server-port"] = json!("25570"))),
            ("rcon", Box::new(|v| v["properties"]["rcon.password"] = json!("hunter22"))),
            ("enable-rcon", Box::new(|v| v["properties"]["enable-rcon"] = json!("true"))),
            ("management", Box::new(|v| v["properties"]["management-server-enabled"] = json!("true"))),
            ("online-mode", Box::new(|v| v["properties"]["online-mode"] = json!("false"))),
            ("value newline", Box::new(|v| v["properties"]["motd"] = json!("a\nb"))),
            ("category", Box::new(|v| v["components"][0]["category"] = json!("modpack"))),
            ("provider", Box::new(|v| v["components"][0]["provider"] = json!("github"))),
            ("mod on paper", Box::new(|v| v["components"][0]["category"] = json!("mod"))),
            ("dup project", Box::new(|v| v["components"][1] = v["components"][0].clone())),
            ("traversal", Box::new(|v| v["files"][0]["path"] = json!("../etc/passwd"))),
            ("absolute", Box::new(|v| v["files"][0]["path"] = json!("/etc/passwd"))),
            ("h0", Box::new(|v| v["files"][0]["path"] = json!(".h0/active"))),
            ("deep h0", Box::new(|v| v["files"][0]["path"] = json!("plugins/.h0/x.yml"))),
            ("jar", Box::new(|v| v["files"][0]["path"] = json!("plugins/evil.jar"))),
            ("sh", Box::new(|v| v["files"][0]["path"] = json!("start.sh"))),
            ("world", Box::new(|v| v["files"][0]["path"] = json!("world/level.yml"))),
            ("ops", Box::new(|v| v["files"][0]["path"] = json!("ops.json"))),
            ("server.properties", Box::new(|v| v["files"][0]["path"] = json!("server.properties"))),
            ("mode", Box::new(|v| v["files"][0]["mode"] = json!("append"))),
            ("merge-json on yml", Box::new(|v| v["files"][0]["mode"] = json!("merge-json"))),
            ("bad yaml", Box::new(|v| v["files"][1]["content"] = json!("- 1\n- 2\n"))),
            ("no content", Box::new(|v| v["files"][0].as_object_mut().unwrap().remove("content").map(|_| ()).unwrap_or(()))),
            ("too big", Box::new(|v| v["files"][0]["content"] = json!("x".repeat(MAX_FILE + 1)))),
            ("sha mismatch", Box::new(|v| v["files"][0]["sha256"] = json!("00"))),
            ("secret", Box::new(|v| v["files"][0]["content"] = json!("database:\n  password: hunter2hunter2\n"))),
            ("webhook", Box::new(|v| v["files"][0]["content"] = json!("url: https://discord.com/api/webhooks/1/abc\n"))),
            ("env", Box::new(|v| v["env"] = json!({"X": "1"}))),
            ("jvm", Box::new(|v| v["startup"] = json!({"jvm_flags_profile": "-XX:+Evil"}))),
            ("memory", Box::new(|v| v["resources"]["memory_mb"]["recommended"] = json!(1))),
            ("world provider", Box::new(|v| v["world"] = json!({"provider": "modrinth", "project": "x", "version": "y", "mode": "new-only"}))),
            ("world mode", Box::new(|v| v["world"] = json!({"provider": "curseforge", "project": "123", "version": "456", "mode": "merge"}))),
        ];
        for (name, f) in cases {
            assert!(with(f).is_err(), "{name} should be refused");
        }
        // size cap
        let mut v = sample();
        v["files"] = json!((0..5).map(|i| json!({"path": format!("plugins/x/{i}.yml"), "mode": "replace", "content": "y".repeat(60_000)})).collect::<Vec<_>>());
        assert!(parse(&v).unwrap_err()[0].contains("KiB"));
    }

    #[test]
    fn bundles_and_versions() {
        let mut v = sample();
        v["software"]["versions"] = json!(["1.21.3", "1.21.4"]);
        let m = parse(&v).unwrap();
        assert_eq!(m.versions(), vec!["1.21.4".to_string(), "1.21.3".to_string()]);
        assert!(validate_bundle(&m).is_err());
        let mut b = m.clone();
        b.files.clear();
        b.properties.clear();
        assert!(validate_bundle(&b).is_ok());
    }

    #[test]
    fn secret_scan_and_redaction() {
        let text = "a: 1\ndatabase:\n  password: 'hunter2hunter2'\ntoken=abcdefgh\nshort: key\nurl: jdbc:mysql://u:secretpw@db/x\n";
        let hits = find_secrets(text);
        assert_eq!(hits.iter().map(|h| h.0).collect::<Vec<_>>(), vec![3, 4, 6]);
        let (out, hits) = redact("plugins/x/config.yml", text);
        assert_eq!(hits.len(), 3);
        assert!(out.contains("  password: \"\"\n"));
        assert!(!out.contains("hunter2"));
        assert!(!out.contains("secretpw"));
        assert!(find_secrets(&out).is_empty(), "{out}");
        let (out, _) = redact("x.properties", "rcon.password=abcdefgh\nmotd=hi\n");
        assert_eq!(out, "rcon.password=\nmotd=hi\n");
        // an "api_key: <6+ chars>" in any casing is found
        assert!(!find_secrets("API-KEY = 0123456789").is_empty());
    }
}
