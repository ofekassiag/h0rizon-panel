//! ATLauncher modpacks: static JSON on ATLauncher's CDN, no key. Modpack category only.
//!
//! Facts [Verified 2026-11-26 with curl, trimmed responses in `fixtures/atl_*.json`; behaviour read from
//! github.com/ATLauncher/ATLauncher at 08b01f26 (`data/json/Mod.java`, `ModType.java`, `workers/InstanceInstaller.java`,
//! `constants/Constants.java`)]:
//! - Pack list `{BASE}/launcher/json/packsnew.json` (≈511 KB, 193 packs): `[{id,name,type:"public"|"private",
//!   createServer,position,featured,description,websiteURL,supportURL,discordInviteURL,versions[{version,minecraft,
//!   isRecommended,canUpdate,hasLoader}]}]`, newest version first. No counts or dates. A pack's safeName is its name
//!   without `[^A-Za-z0-9]`; every pack URL uses it (unique across the list).
//! - Version `{BASE}/packs/<safeName>/versions/<version>/Configs.json`: `{version,minecraft,noConfigs,loader{type:
//!   "forge"|"neoforge"|"fabric",metadata},configs{filesize,sha1},mods[{name,url,file,download:"server"|"direct"|
//!   "browser",md5,filesize,type,path,client,server,optional,serverSeparate,serverUrl,serverFile,serverMD5,serverType,
//!   serverDownload}]}`. Packs from before ATLauncher had loaders carry the Forge jar as a mod of `type: "forge"`.
//!   `download: "server"` is `{BASE}/<url>`; `direct` is the url as is and never has a `filesize`; `browser` needs a
//!   person. The launcher swaps `&amp;` for `&` and spaces for `%20` in urls.
//! - The configs are `{BASE}/packs/<safeName>/versions/<version>/Configs.zip` (size + sha1 from `configs`), unpacked
//!   into the instance root; skipped when `noConfigs` is set.
//! - Server installs take mods with `server: true`; with `serverUrl` set the `server*` fields replace the client
//!   ones. Install folders by type: `Mod.install()` (see [`install_dir`]).
//! - `type: "extract"` mods are archives: the launcher unzips one into a temp folder and copies its `extractFolder`
//!   (`"/"` = everything) into `extractTo` (`root`, `mods`, `coremods`), overwriting. Mods install before the
//!   Configs.zip is unpacked, so the configs win [Verified 2026-11-27: ATLauncher master `data/json/Mod.java`
//!   801-823, `ExtractToType.java`, `workers/InstanceInstaller.java` 2360-2385]. Only `extractFolder: "/"` is
//!   installed here (138 of 141 extract mods seen); others block by name.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{
    Category, Hashes, Provider, SearchPage, Version, VersionFile, cap_str,
    detail::{Links, ListingDetail},
    engine::pack::{PackFile, PackOverrides, PackSource, host_ok, vet_files_with},
    safe_filename, safe_https,
};

pub const BASE: &str = "https://download.nodecdn.net/containers/atl";
/// How many of a pack's newest versions get their Configs.json read for the loader (the rest list without one).
pub const CONFIG_VERSIONS: usize = 5;

pub fn list_url() -> String {
    format!("{BASE}/launcher/json/packsnew.json")
}

pub fn configs_url(safe: &str, version: &str) -> String {
    format!("{BASE}/packs/{safe}/versions/{version}/Configs.json")
}

pub fn configs_zip_url(safe: &str, version: &str) -> String {
    format!("{BASE}/packs/{safe}/versions/{version}/Configs.zip")
}

pub fn logo_url(safe: &str) -> String {
    format!("{BASE}/launcher/images/{}.png", safe.to_ascii_lowercase())
}

pub fn page_url(safe: &str) -> String {
    format!("https://atlauncher.com/pack/{safe}")
}

pub fn safe_name(name: &str) -> String {
    name.chars().filter(char::is_ascii_alphanumeric).collect()
}

/// A version string that is safe as one URL path segment.
pub fn valid_version(v: &str) -> bool {
    super::curation::valid_version_id(v) && v != "." && v != ".."
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct PackVersion {
    pub version: String,
    pub minecraft: String,
}

/// One listed pack (public, can make a server, at least one version).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Pack {
    pub id: i64,
    pub name: String,
    pub safe_name: String,
    pub description: String,
    pub position: i64,
    pub website: Option<String>,
    pub support: Option<String>,
    pub discord: Option<String>,
    /// Newest first, as listed.
    pub versions: Vec<PackVersion>,
}

fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or("").to_string()
}

fn b(v: &Value, k: &str, default: bool) -> bool {
    v.get(k).and_then(Value::as_bool).unwrap_or(default)
}

fn opt(v: &Value, k: &str) -> Option<String> {
    v.get(k).and_then(Value::as_str).map(String::from).filter(|x| !x.is_empty())
}

/// `packsnew.json` → the packs a server can be made from (`type: "public"`, `createServer: true`, a version),
/// sorted by ATLauncher's `position`.
pub fn parse_list(body: &[u8]) -> anyhow::Result<Vec<Pack>> {
    let v: Value = serde_json::from_slice(body)?;
    let Some(list) = v.as_array() else { anyhow::bail!("ATLauncher pack list is not a list") };
    let mut out: Vec<Pack> = list
        .iter()
        .filter(|p| p.get("type").and_then(Value::as_str) == Some("public") && b(p, "createServer", false))
        .filter_map(|p| {
            let name = cap_str(s(p, "name"), 200);
            let safe = safe_name(&name);
            if !super::valid_project_id(Provider::Atlauncher, &safe) {
                return None;
            }
            let versions: Vec<PackVersion> = p
                .get("versions")
                .and_then(Value::as_array)
                .into_iter()
                .flatten()
                .map(|x| PackVersion { version: s(x, "version"), minecraft: s(x, "minecraft") })
                .filter(|x| valid_version(&x.version))
                .collect();
            if versions.is_empty() {
                return None;
            }
            Some(Pack {
                id: p.get("id").and_then(Value::as_i64).unwrap_or(0),
                name,
                safe_name: safe,
                description: cap_str(s(p, "description"), 4000),
                position: p.get("position").and_then(Value::as_i64).unwrap_or(i64::MAX),
                website: safe_https(p.get("websiteURL").and_then(Value::as_str)),
                support: safe_https(p.get("supportURL").and_then(Value::as_str)),
                discord: safe_https(p.get("discordInviteURL").and_then(Value::as_str)),
                versions,
            })
        })
        .collect();
    out.sort_by_key(|p| p.position);
    Ok(out)
}

impl Pack {
    fn game_versions(&self) -> Vec<String> {
        let mut out: Vec<String> = vec![];
        for v in &self.versions {
            if super::valid_game_version(&v.minecraft) && !out.contains(&v.minecraft) {
                out.push(v.minecraft.clone());
            }
        }
        out
    }

    pub fn detail(&self) -> ListingDetail {
        let mut d = ListingDetail {
            provider: Provider::Atlauncher.id().into(),
            project_id: self.safe_name.clone(),
            slug: self.safe_name.clone(),
            title: self.name.clone(),
            description: cap_str(self.description.clone(), 1000),
            body: String::new(),
            body_format: "text".into(),
            body_truncated: false,
            icon_url: safe_https(Some(&logo_url(&self.safe_name))),
            gallery: vec![],
            authors: vec![],
            license: None,
            links: Links { page: safe_https(Some(&page_url(&self.safe_name))), issues: self.support.clone(), discord: self.discord.clone(), ..Default::default() },
            categories: vec![],
            game_versions: self.game_versions(),
            loaders: vec![],
            downloads: 0,
            followers: None,
            client_side: None,
            server_side: None,
            published: None,
            updated: None,
            category: Category::Modpack.id().into(),
        };
        d.set_body(self.description.clone(), "text");
        d
    }
}

/// Name search (case-insensitive, also against the safeName) over the cached list, optionally for one Minecraft
/// version, one page.
pub fn search_page(list: &[Pack], q: &str, game_version: Option<&str>, offset: u32, limit: u32) -> SearchPage {
    let q = q.trim().to_lowercase();
    let qs = safe_name(&q);
    let found: Vec<&Pack> = list
        .iter()
        .filter(|p| q.is_empty() || p.name.to_lowercase().contains(&q) || (!qs.is_empty() && p.safe_name.to_lowercase().contains(&qs)))
        .filter(|p| game_version.is_none_or(|g| p.versions.iter().any(|v| v.minecraft == g)))
        .collect();
    let hits = found.iter().skip(offset as usize).take(limit as usize).map(|p| p.detail().to_hit()).collect();
    SearchPage { hits, total_hits: found.len() as i64, offset }
}

/// The configs archive of a version.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ConfigsZip {
    pub filesize: i64,
    pub sha1: String,
}

/// One entry of `mods` (the fields the install uses).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Mod {
    pub name: String,
    pub url: String,
    pub file: String,
    pub download: String,
    pub md5: Option<String>,
    pub filesize: Option<i64>,
    pub kind: String,
    pub path: Option<String>,
    pub server: bool,
    pub optional: bool,
    pub server_url: Option<String>,
    pub server_file: Option<String>,
    pub server_md5: Option<String>,
    pub server_type: Option<String>,
    pub server_download: Option<String>,
    /// `extract` mods: `root` | `mods` | `coremods`.
    pub extract_to: Option<String>,
    /// `extract` mods: the folder inside the archive to copy (`/` = all of it).
    pub extract_folder: Option<String>,
}

/// A version's Configs.json.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Configs {
    pub version: String,
    pub minecraft: String,
    /// `loader.type`, lowercase.
    pub loader: Option<String>,
    pub no_configs: bool,
    pub configs: Option<ConfigsZip>,
    pub mods: Vec<Mod>,
}

pub fn parse_configs(body: &[u8]) -> anyhow::Result<Configs> {
    let v: Value = serde_json::from_slice(body)?;
    if !v.is_object() {
        anyhow::bail!("ATLauncher Configs.json is not an object");
    }
    let mods = v.get("mods").and_then(Value::as_array).cloned().unwrap_or_default();
    if mods.len() > super::engine::archive::MAX_ENTRIES {
        anyhow::bail!("ATLauncher pack has too many mods");
    }
    Ok(Configs {
        version: s(&v, "version"),
        minecraft: s(&v, "minecraft"),
        loader: v.get("loader").and_then(|l| l.get("type")).and_then(Value::as_str).map(str::to_ascii_lowercase).filter(|l| !l.is_empty()),
        no_configs: b(&v, "noConfigs", false),
        configs: v.get("configs").and_then(|c| {
            Some(ConfigsZip { filesize: c.get("filesize")?.as_i64()?, sha1: c.get("sha1")?.as_str()?.to_ascii_lowercase() })
        }),
        mods: mods
            .iter()
            .map(|m| Mod {
                name: cap_str(s(m, "name"), 200),
                url: s(m, "url"),
                file: s(m, "file"),
                download: s(m, "download"),
                md5: opt(m, "md5"),
                filesize: m.get("filesize").and_then(Value::as_i64),
                kind: s(m, "type"),
                path: opt(m, "path"),
                server: b(m, "server", true),
                optional: b(m, "optional", false),
                server_url: if b(m, "serverSeparate", false) { opt(m, "serverUrl") } else { None },
                server_file: opt(m, "serverFile"),
                server_md5: opt(m, "serverMD5"),
                server_type: opt(m, "serverType"),
                server_download: opt(m, "serverDownload"),
                extract_to: opt(m, "extractTo"),
                extract_folder: opt(m, "extractFolder"),
            })
            .collect(),
    })
}

impl Configs {
    /// The pack's loader: `loader.type`, else `forge` when the Forge jar ships as a mod (old packs), else `vanilla`.
    pub fn loader_id(&self) -> String {
        match &self.loader {
            Some(l) => l.clone(),
            None if self.mods.iter().any(|m| m.server && m.kind == "forge") => "forge".into(),
            None => "vanilla".into(),
        }
    }
}

/// Versions from the list, newest first, at most [`super::MAX_VERSIONS`]. `configs` holds the Configs.json read
/// for the newest few (version → configs): those carry their loader, the rest list none. No files: the mods are
/// read at install time.
pub fn versions(p: &Pack, configs: &HashMap<String, Configs>) -> Vec<Version> {
    p.versions
        .iter()
        .take(super::MAX_VERSIONS)
        .map(|v| {
            let c = configs.get(&v.version);
            let mc = c.map(|c| c.minecraft.clone()).filter(|m| !m.is_empty()).unwrap_or_else(|| v.minecraft.clone());
            Version {
                id: v.version.clone(),
                name: format!("{} {}", p.name, v.version),
                version_number: v.version.clone(),
                version_type: "release".into(),
                game_versions: Some(mc).filter(|m| super::valid_game_version(m)).into_iter().collect(),
                loaders: c.map(|c| vec![c.loader_id()]).unwrap_or_default(),
                date_published: None,
                files: vec![],
                dependencies: vec![],
                unavailable: None,
                changelog: None,
                downloads: None,
            }
        })
        .collect()
}

/// The version's Configs.zip (unpacked into the root), None when it has none. `version` is the listed version (what
/// the launcher puts in the path).
pub fn configs_archive(safe: &str, version: &str, c: &Configs) -> Option<VersionFile> {
    let z = c.configs.as_ref().filter(|z| !c.no_configs && z.filesize > 0)?;
    Some(VersionFile {
        url: configs_zip_url(safe, version),
        filename: "Configs.zip".into(),
        size: z.filesize,
        primary: true,
        hashes: Hashes { sha1: Some(z.sha1.clone()), ..Default::default() },
    })
}

/// Where a mod of this type goes on a server, as `Mod.install()` does it: Some(folder) (`""` = the root), None =
/// skipped (the loader's own jar: the instance already runs the loader), Err = a type this panel can't install
/// (`jar` mods, `extract`/`decomp` archives, ...).
pub fn install_dir(kind: &str, minecraft: &str, path: Option<&str>) -> Result<Option<String>, ()> {
    Ok(Some(match kind {
        "mods" => path.map(|p| p.trim_matches('/').to_string()).unwrap_or_else(|| "mods".into()),
        "resourcepack" => "resourcepacks".into(),
        "texturepack" => "texturepacks".into(),
        "datapack" => "datapacks".into(),
        "shaderpack" => "shaderpacks".into(),
        "plugins" => "plugins".into(),
        "coremods" => "coremods".into(),
        "ic2lib" => "mods/ic2".into(),
        "denlib" => "mods/denlib".into(),
        "flan" => "Flan".into(),
        "dependency" | "depandency" => format!("mods/{minecraft}"),
        "forge" | "mcpc" => return Ok(None),
        _ => return Err(()),
    }))
}

fn fix_url(u: &str) -> String {
    u.replace("&amp;", "&").replace(' ', "%20")
}

fn host_of(u: &str) -> String {
    reqwest::Url::parse(u).ok().and_then(|u| u.host_str().map(String::from)).unwrap_or_else(|| "an unknown host".into())
}

fn verb(names: &[String], one: &'static str, many: &'static str) -> &'static str {
    if names.len() == 1 { one } else { many }
}

fn list(names: &[String]) -> String {
    let mut n: Vec<&str> = names.iter().map(String::as_str).take(5).collect();
    if names.len() > 5 {
        n.push("…");
    }
    n.join(", ")
}

/// An `extract` mod: an archive the plan downloads, checks and unpacks into `into` (`""` = the root).
#[derive(Debug, Clone, PartialEq)]
pub struct Extract {
    pub name: String,
    pub file: VersionFile,
    pub into: String,
}

/// Where an `extract` mod unpacks to, None when this panel can't do it the launcher's way.
fn extract_into(m: &Mod) -> Option<String> {
    let whole = matches!(m.extract_folder.as_deref().map(str::trim), None | Some("" | "/"));
    if !whole {
        return None;
    }
    match m.extract_to.as_deref().unwrap_or("root") {
        "root" => Some(String::new()),
        "mods" => Some("mods".into()),
        "coremods" => Some("coremods".into()),
        _ => None,
    }
}

/// What a version's server mods come to: plain files, `extract` archives and the reasons the pack can't install.
struct Resolved {
    files: Vec<PackFile>,
    extracts: Vec<Extract>,
    problems: Vec<String>,
}

fn resolve(c: &Configs) -> Resolved {
    let hosts = Provider::Atlauncher.download_hosts();
    let mut problems = vec![];
    let (mut browser, mut unsupported, mut elsewhere, mut unhashed) = (vec![], vec![], vec![], vec![]);
    let mut raw: Vec<PackFile> = vec![];
    let mut extracts: Vec<Extract> = vec![];
    for m in c.mods.iter().filter(|m| m.server && !m.optional) {
        // a separate server file replaces the client fields (ATLauncher: `isServer && serverUrl != null`)
        let separate = m.server_url.is_some();
        let (url, file, md5, kind, download) = match &m.server_url {
            Some(u) => (
                u.clone(),
                m.server_file.clone().unwrap_or_else(|| m.file.clone()),
                m.server_md5.clone(),
                m.server_type.clone().unwrap_or_else(|| m.kind.clone()),
                m.server_download.clone().unwrap_or_else(|| m.download.clone()),
            ),
            None => (m.url.clone(), m.file.clone(), m.md5.clone(), m.kind.clone(), m.download.clone()),
        };
        // Some(folder) = a plain file into that folder, None = an archive to unpack
        let dir = if kind == "extract" {
            match extract_into(m) {
                Some(_) => None,
                None => {
                    unsupported.push(format!("{} ({kind})", m.name));
                    continue;
                }
            }
        } else {
            match install_dir(&kind, &c.minecraft, m.path.as_deref()) {
                Ok(Some(d)) => Some(d),
                Ok(None) => continue,
                Err(()) => {
                    unsupported.push(format!("{} ({kind})", m.name));
                    continue;
                }
            }
        };
        let url = match download.as_str() {
            "server" => format!("{BASE}/{}", fix_url(url.trim_start_matches('/'))),
            "direct" => fix_url(&url),
            "browser" => {
                browser.push(m.name.clone());
                continue;
            }
            other => {
                problems.push(format!("{} uses the download type {other:?}, which this panel doesn't know.", m.name));
                continue;
            }
        };
        let Some(url) = reqwest::Url::parse(&url).ok().map(|u| u.to_string()) else {
            elsewhere.push(format!("{} (an invalid address)", m.name));
            continue;
        };
        if !host_ok(&url, hosts) {
            elsewhere.push(format!("{} ({})", m.name, host_of(&url)));
            continue;
        }
        if !safe_filename(&file) {
            problems.push(format!("{} has an unsafe file name.", m.name));
            continue;
        }
        if md5.is_none() {
            unhashed.push(m.name.clone());
            continue;
        }
        // `direct` downloads and separate server files come without a size: the md5 alone checks them
        let size = if separate || download != "server" { 0 } else { m.filesize.unwrap_or(0).max(0) };
        let hashes = Hashes { md5, ..Default::default() };
        let Some(dir) = dir else {
            let into = extract_into(m).unwrap_or_default();
            // the same archive listed twice is unpacked once
            if !extracts.iter().any(|e| e.file.url == url && e.file.hashes == hashes && e.into == into) {
                extracts.push(Extract { name: m.name.clone(), file: VersionFile { url, filename: file, size, primary: false, hashes }, into });
            }
            continue;
        };
        let f = PackFile { path: if dir.is_empty() { file } else { format!("{dir}/{file}") }, url, hashes, size, origin: None };
        // some packs list the same mod twice [Verified 2026-11-26 in 6 of 132 packs]: one copy is enough; the same
        // path with another file still fails as a duplicate
        if raw.iter().any(|r| r.path == f.path && r.url == f.url && r.hashes == f.hashes) {
            continue;
        }
        raw.push(f);
    }
    if !browser.is_empty() {
        problems.push(format!(
            "{} must be downloaded by hand from a website (ATLauncher asks a person to do it), so the pack can't be installed here.",
            list(&browser)
        ));
    }
    if !unsupported.is_empty() {
        problems.push(format!("{} {} an ATLauncher install type this panel can't do yet, so the pack can't be installed here.", list(&unsupported), verb(&unsupported, "uses", "use")));
    }
    if !unhashed.is_empty() {
        problems.push(format!("{} {} without a checksum, so their downloads can't be checked and the pack can't be installed here.", list(&unhashed), verb(&unhashed, "comes", "come")));
    }
    if !elsewhere.is_empty() {
        problems.push(format!("{} {} from outside ATLauncher's allowed hosts, so the pack can't be installed here.", list(&elsewhere), verb(&elsewhere, "downloads", "download")));
    }
    let files = if problems.is_empty() {
        vet_files_with(raw, hosts, true).unwrap_or_else(|e| {
            problems.push(e.to_string());
            vec![]
        })
    } else {
        vec![]
    };
    Resolved { files, extracts: if problems.is_empty() { extracts } else { vec![] }, problems }
}

/// The `extract` archives a version unpacks, in the pack's order; empty when the pack can't be installed anyway.
pub fn extracts(c: &Configs) -> Vec<Extract> {
    resolve(c).extracts
}

/// The pack a version's Configs.json describes, for a server: mods with `server: true` that aren't optional, from
/// ATLauncher's CDN (`server`) or their own host (`direct`, allowed hosts only), checked by md5. `browser`
/// downloads and types this panel can't install block the plan by name. `archives` are the version's [`extracts`]
/// (downloaded and inspected, in order) then its Configs.zip, which wins as in the launcher.
pub fn to_pack(pack_name: &str, c: &Configs, archives: Vec<PackOverrides>) -> PackSource {
    let r = resolve(c);
    let minecraft = Some(c.minecraft.clone()).filter(|m| super::valid_game_version(m));
    PackSource { name: pack_name.to_string(), loader: c.loader_id(), minecraft, files: r.files, archives, problems: r.problems }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIST: &[u8] = include_bytes!("fixtures/atl_packs.json");
    const DIGITAL: &[u8] = include_bytes!("fixtures/atl_configs_digitalreality.json");
    const PIXELMON: &[u8] = include_bytes!("fixtures/atl_configs_pixelmon.json");
    const MOONQUEST: &[u8] = include_bytes!("fixtures/atl_configs_moonquest.json");
    const BROWSER: &[u8] = include_bytes!("fixtures/atl_configs_browser.json");

    fn ids(page: &SearchPage) -> Vec<&str> {
        page.hits.iter().map(|h| h.project_id.as_str()).collect()
    }

    #[test]
    fn atl_list_keeps_public_server_packs_and_searches_by_name() {
        let list = parse_list(LIST).unwrap();
        // the private pack, the one without createServer and the one without versions are gone; by position
        assert_eq!(list.iter().map(|p| p.safe_name.as_str()).collect::<Vec<_>>(), vec!["PixelmonMod", "MoonQuest", "DonutCraft", "DigitalReality"]);
        let all = search_page(&list, "", None, 0, 20);
        assert_eq!(all.total_hits, 4);
        assert_eq!(ids(&search_page(&list, "pixel", None, 0, 20)), vec!["PixelmonMod"]);
        assert_eq!(ids(&search_page(&list, "DIGITAL real", None, 0, 20)), vec!["DigitalReality"]);
        assert_eq!(ids(&search_page(&list, "digitalreality", None, 0, 20)), vec!["DigitalReality"]);
        assert_eq!(ids(&search_page(&list, "", Some("1.21.1"), 0, 20)), vec!["PixelmonMod", "DigitalReality"]);
        let p2 = search_page(&list, "", None, 2, 1);
        assert_eq!((ids(&p2), p2.total_hits, p2.offset), (vec!["DonutCraft"], 4, 2));
        assert!(search_page(&list, "nothing like this", None, 0, 20).hits.is_empty());
        let h = &search_page(&list, "pixel", None, 0, 20).hits[0];
        assert_eq!((h.provider.as_str(), h.title.as_str(), h.category.as_str()), ("atlauncher", "Pixelmon Mod", "modpack"));
        assert_eq!(h.icon_url.as_deref(), Some("https://download.nodecdn.net/containers/atl/launcher/images/pixelmonmod.png"));
        assert_eq!(h.page_url.as_deref(), Some("https://atlauncher.com/pack/PixelmonMod"));
        assert_eq!(h.versions, vec!["1.21.1"]);
        let d = list.iter().find(|p| p.safe_name == "PixelmonMod").unwrap().detail();
        assert_eq!(d.links.discord.as_deref(), Some("https://www.discord.gg/pixelmon"));
        assert_eq!(d.links.issues.as_deref(), Some("https://www.pixelmonmod.com/tracker.php"));
        assert_eq!(d.body_format, "text");
        assert!(super::super::valid_project_id(Provider::Atlauncher, "DigitalReality"));
        assert!(!super::super::valid_project_id(Provider::Atlauncher, "Digital Reality"));
    }

    /// Cached as MessagePack arrays (`shared/src/cache.rs` `rmp_serde::to_vec`): every field must come back.
    #[test]
    fn atl_cached_shapes_survive_messagepack() {
        let list = parse_list(LIST).unwrap();
        assert_eq!(rmp_serde::from_slice::<Vec<Pack>>(&rmp_serde::to_vec(&list).unwrap()).unwrap(), list);
        for body in [DIGITAL, PIXELMON, MOONQUEST, BROWSER] {
            let c = parse_configs(body).unwrap();
            assert_eq!(rmp_serde::from_slice::<Configs>(&rmp_serde::to_vec(&c).unwrap()).unwrap(), c);
        }
    }

    #[test]
    fn atl_versions_take_the_loader_from_configs() {
        let digital = parse_configs(DIGITAL).unwrap();
        assert_eq!((digital.loader_id().as_str(), digital.minecraft.as_str()), ("neoforge", "1.21.1"));
        // old packs: the Forge jar ships as a mod
        assert_eq!(parse_configs(MOONQUEST).unwrap().loader_id(), "forge");
        assert_eq!(parse_configs(BROWSER).unwrap().loader_id(), "forge");
        let list = parse_list(LIST).unwrap();
        let p = list.iter().find(|p| p.safe_name == "DigitalReality").unwrap();
        let vs = versions(p, &HashMap::from([("5.0.1".to_string(), digital)]));
        assert_eq!(vs.iter().map(|v| v.id.as_str()).collect::<Vec<_>>(), vec!["5.0.1", "4.0.6", "4.0.5"]);
        assert_eq!((vs[0].loaders.clone(), vs[0].game_versions.clone()), (vec!["neoforge".to_string()], vec!["1.21.1".to_string()]));
        assert_eq!(vs[0].name, "Digital Reality 5.0.1");
        assert!(vs[0].files.is_empty());
        // without its Configs.json a version lists no loader
        assert!(vs[1].loaders.is_empty());
        assert_eq!(vs[1].game_versions, vec!["1.12.2"]);
        assert_eq!(configs_url("DigitalReality", "5.0.1"), "https://download.nodecdn.net/containers/atl/packs/DigitalReality/versions/5.0.1/Configs.json");
    }

    #[test]
    fn atl_server_downloads_become_a_pack_with_the_configs_zip() {
        let c = parse_configs(DIGITAL).unwrap();
        let z = configs_archive("DigitalReality", "5.0.1", &c).unwrap();
        assert_eq!(z.url, "https://download.nodecdn.net/containers/atl/packs/DigitalReality/versions/5.0.1/Configs.zip");
        assert_eq!((z.size, z.hashes.sha1.as_deref()), (21307122, Some("e639cc4137ab215ef21688487570f6613445dbb3")));
        let p = to_pack("Digital Reality", &c, vec![]);
        assert!(p.problems.is_empty(), "{:?}", p.problems);
        assert_eq!((p.loader.as_str(), p.minecraft.as_deref()), ("neoforge", Some("1.21.1")));
        assert_eq!(p.files.len(), 2);
        let f = &p.files[0];
        assert_eq!(f.path, "mods/Oh-The-Biomes-Weve-Gone-NeoForge-2.2.5.jar");
        assert_eq!(f.url, "https://download.nodecdn.net/containers/atl/packs/DigitalReality/files/1.21.1/Oh-The-Biomes-Weve-Gone-NeoForge-2.2.5.jar");
        assert_eq!((f.size, f.hashes.md5.as_deref(), f.hashes.sha1.as_deref()), (36665369, Some("c7ac8523e2296ae09dfa12f8fcef4352"), None));
        // noConfigs: no archive
        assert!(configs_archive("DigitalReality", "5.0.1", &Configs { no_configs: true, ..c }).is_none());
    }

    #[test]
    fn atl_direct_downloads_client_only_mods_and_the_loader_jar() {
        // Pixelmon: the universal jar and the soundtrack are client only, the server jar is `direct` without a size
        let p = to_pack("Pixelmon Mod", &parse_configs(PIXELMON).unwrap(), vec![]);
        assert!(p.problems.is_empty(), "{:?}", p.problems);
        let server = p.files.iter().find(|f| f.path == "mods/Pixelmon-1.21.1-9.4.3-server.jar").unwrap();
        assert_eq!(server.url, "https://download.nodecdn.net/containers/reforged/server/release/9.4.3/Pixelmon-1.21.1-9.4.3-server.jar");
        assert_eq!((server.size, server.hashes.md5.as_deref()), (0, Some("7930c055284002e50fec5234d25d3823")));
        assert_eq!(p.files.len(), 1);
        // MoonQuest: the Forge jar is skipped, a dependency goes to mods/<mc>, optional and client-only mods are
        // skipped, a space in a url is escaped, and the `extract` archive becomes an archive to unpack into the root
        let mut c = parse_configs(MOONQUEST).unwrap();
        let p = to_pack("MoonQuest", &c, vec![]);
        assert!(p.problems.is_empty(), "{:?}", p.problems);
        let paths: Vec<&str> = p.files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, vec!["mods/CodeChickenCore 0.9.0.9.jar", "mods/1.6.4/CodeChickenLib-universal-1.6.4-1.0.0.62.jar"]);
        assert_eq!(p.files[0].url, "https://download.nodecdn.net/containers/atl/packs/MoonQuest/files/CodeChickenCore%200.9.0.9.jar");
        let ex = extracts(&c);
        assert_eq!(ex.len(), 1);
        assert_eq!((ex[0].name.as_str(), ex[0].into.as_str()), ("OptifineOptions", ""));
        assert_eq!(ex[0].file.url, "https://download.nodecdn.net/containers/atl/packs/MoonQuest/files/optionsoptifine.zip");
        assert_eq!((ex[0].file.size, ex[0].file.hashes.md5.as_deref()), (666, Some("79a617dcc7c55634e9587b2f9440d719")));
        // extractTo picks the folder; a sub-folder or an unknown target blocks by name (the launcher's own rules)
        let i = c.mods.iter().position(|m| m.kind == "extract").unwrap();
        c.mods[i].extract_to = Some("mods".into());
        assert_eq!(extracts(&c)[0].into, "mods");
        c.mods[i].extract_to = Some("coremods".into());
        assert_eq!(extracts(&c)[0].into, "coremods");
        c.mods[i].extract_to = Some("jarmods".into());
        let p = to_pack("MoonQuest", &c, vec![]);
        assert!(p.problems[0].starts_with("OptifineOptions (extract) uses an ATLauncher install type"), "{:?}", p.problems);
        assert!(extracts(&c).is_empty() && p.files.is_empty());
        c.mods[i].extract_to = Some("root".into());
        c.mods[i].extract_folder = Some("mods%s%".into());
        assert!(!to_pack("MoonQuest", &c, vec![]).problems.is_empty());
        // the same archive listed twice unpacks once
        c.mods[i].extract_folder = Some("/".into());
        let again = c.mods[i].clone();
        c.mods.push(again);
        assert_eq!(extracts(&c).len(), 1);
        assert_eq!(p.loader, "forge");
    }

    #[test]
    fn atl_browser_downloads_other_hosts_and_server_files() {
        let mut c = parse_configs(BROWSER).unwrap();
        let p = to_pack("Maverick's Tech Overload", &c, vec![]);
        assert_eq!(p.problems.len(), 1, "{:?}", p.problems);
        assert!(p.problems[0].starts_with("Optifine must be downloaded by hand"), "{}", p.problems[0]);
        // a direct download on a host that isn't allowed
        let mut m = c.mods[1].clone();
        m.download = "direct".into();
        m.url = "https://github.com/a/b/releases/download/1/x.jar".into();
        c.mods[1] = m.clone();
        let p = to_pack("x", &c, vec![]);
        assert!(p.problems[0].contains("Optifine (github.com)"), "{:?}", p.problems);
        // a separate server file: its url, file name, md5 and type replace the client ones
        let j = serde_json::json!({"version": "1", "minecraft": "1.12.2", "mods": [{
            "name": "Thing", "url": "packs/X/files/thing-client.jar", "file": "thing-client.jar", "download": "server",
            "md5": "a".repeat(32), "filesize": 10, "type": "mods", "server": true, "serverSeparate": true,
            "serverUrl": "packs/X/files/thing-server.zip", "serverFile": "thing-server.zip", "serverMD5": "b".repeat(32),
            "serverType": "resourcepack", "serverDownload": "server"
        }]});
        let p = to_pack("x", &parse_configs(&serde_json::to_vec(&j).unwrap()).unwrap(), vec![]);
        assert!(p.problems.is_empty(), "{:?}", p.problems);
        let f = &p.files[0];
        assert_eq!((f.path.as_str(), f.url.as_str()), ("resourcepacks/thing-server.zip", "https://download.nodecdn.net/containers/atl/packs/X/files/thing-server.zip"));
        assert_eq!((f.hashes.md5.clone(), f.size), (Some("b".repeat(32)), 0));
        // a type this panel doesn't install, and an unsafe file name
        let mut j2 = j.clone();
        j2["mods"][0]["serverSeparate"] = serde_json::json!(false);
        j2["mods"][0]["type"] = serde_json::json!("jar");
        let p = to_pack("x", &parse_configs(&serde_json::to_vec(&j2).unwrap()).unwrap(), vec![]);
        assert!(p.problems[0].starts_with("Thing (jar)"), "{:?}", p.problems);
        j2["mods"][0]["type"] = serde_json::json!("mods");
        j2["mods"][0]["file"] = serde_json::json!("../evil.jar");
        assert!(!to_pack("x", &parse_configs(&serde_json::to_vec(&j2).unwrap()).unwrap(), vec![]).problems.is_empty());
        // the same mod listed twice is installed once; the same path with another file blocks
        j2["mods"][0]["file"] = serde_json::json!("ok.jar");
        let mut twice = j2.clone();
        twice["mods"] = serde_json::json!([j2["mods"][0].clone(), j2["mods"][0].clone()]);
        let p = to_pack("x", &parse_configs(&serde_json::to_vec(&twice).unwrap()).unwrap(), vec![]);
        assert!(p.problems.is_empty(), "{:?}", p.problems);
        assert_eq!(p.files.len(), 1);
        twice["mods"][1]["md5"] = serde_json::json!("c".repeat(32));
        assert!(!to_pack("x", &parse_configs(&serde_json::to_vec(&twice).unwrap()).unwrap(), vec![]).problems.is_empty());
        // no md5 at all: blocks by name
        j2["mods"][0]["md5"] = Value::Null;
        let p = to_pack("x", &parse_configs(&serde_json::to_vec(&j2).unwrap()).unwrap(), vec![]);
        assert!(p.problems[0].starts_with("Thing comes without a checksum"), "{:?}", p.problems);
    }
}
