//! FTB (Feed The Beast) modpacks: the public modpacks API, no key. Modpack category only.
//!
//! Facts [Verified 2026-11-26 with curl, trimmed responses in `fixtures/ftb_*.json`]:
//! - `GET {API}/modpack/search/{limit}?term=x` → `{"status","packs":[ids],"curseforge":[ids of CurseForge packs, not
//!   FTB's],"count"}`; an empty term answers 400. `GET {API}/modpack/popular/installs/FTB/{limit}` → `{"packs":[ids]}`
//!   (95 packs at limit 100 and 500: that is the whole public catalog). No offset parameter: pages are cut here.
//! - `GET {API}/modpack/{id}` → `{id,name,slug,synopsis,description (markdown),released,updated (unix seconds),
//!   private,installs,tags[{name}],art[{url,type:"square"|"splash"}],authors[{name,website,type}],
//!   links[{name,link}],versions[{id,name,type,released,private,targets[{name,version,type:"game"|"modloader"|
//!   "runtime"}]}]}`. Versions come oldest first. Unknown pack → 404.
//! - `GET {API}/modpack/{id}/{versionId}` → `{name,targets,files[{path:"./mods/" or "./config" (with or without the
//!   trailing slash),name,url,mirrors[],sha1,hashes{sha1,sha256,sha512},size (0 = an empty file),clientonly,
//!   serveronly,optional,type}]}`. File hosts seen: files.feed-the-beast.com, cdn.feed-the-beast.com,
//!   edge.forgecdn.net. Responses carry `cache-control: max-age=300`.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{
    Category, Provider, Version, cap_str,
    detail::{Author, GalleryItem, Links, ListingDetail},
    engine::pack::{PackFile, PackSource, vet_files_with},
    safe_https,
};

pub const API: &str = "https://api.feed-the-beast.com/v1/modpacks/public";
/// Ids asked for per search; the whole public catalog fits (95 packs on 2026-11-26).
pub const LIST_LIMIT: u32 = 100;

fn enc(s: &str) -> String {
    s.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

pub fn search_url(term: &str) -> String {
    format!("{API}/modpack/search/{LIST_LIMIT}?term={}", enc(term))
}

pub fn popular_url() -> String {
    format!("{API}/modpack/popular/installs/FTB/{LIST_LIMIT}")
}

pub fn pack_url(id: &str) -> String {
    format!("{API}/modpack/{id}")
}

pub fn version_url(id: &str, version: &str) -> String {
    format!("{API}/modpack/{id}/{version}")
}

pub fn page_url(id: &str, slug: &str) -> Option<String> {
    let slug: String = slug.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
    safe_https(Some(&if slug.is_empty() { format!("https://www.feed-the-beast.com/modpacks/{id}") } else { format!("https://www.feed-the-beast.com/modpacks/{id}-{slug}") }))
}

/// FTB pack ids from a search or popular list (`packs`; the `curseforge` list is not FTB's and is ignored).
pub fn parse_ids(body: &[u8]) -> anyhow::Result<Vec<String>> {
    let v: Value = serde_json::from_slice(body)?;
    if v.get("status").and_then(Value::as_str) == Some("error") {
        anyhow::bail!("FTB answered an error");
    }
    Ok(v.get("packs")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_u64).map(|n| n.to_string()).collect())
        .unwrap_or_default())
}

/// A pack's page data and its versions (one cached call serves the detail, the versions and search cards).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Pack {
    pub detail: ListingDetail,
    pub versions: Vec<Version>,
}

fn unix(v: Option<&Value>) -> Option<String> {
    let s = v?.as_i64().filter(|s| *s > 0)?;
    chrono::DateTime::from_timestamp(s, 0).map(|d| d.to_rfc3339_opts(chrono::SecondsFormat::Secs, true))
}

fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(Value::as_str).unwrap_or("").to_string()
}

fn target(targets: Option<&Value>, ty: &str) -> Option<(String, String)> {
    targets?.as_array()?.iter().find(|t| t.get("type").and_then(Value::as_str) == Some(ty)).map(|t| (s(t, "name").to_ascii_lowercase(), s(t, "version")))
}

fn push_unique(list: &mut Vec<String>, v: String) {
    if !v.is_empty() && !list.contains(&v) {
        list.push(v);
    }
}

/// `/modpack/{id}`; None for a private pack. Versions newest first, private ones left out, at most
/// [`super::MAX_VERSIONS`]; each carries the game version and loader from its targets and no files (the files are
/// read at install time from the version manifest).
pub fn parse_pack(body: &[u8]) -> anyhow::Result<Option<Pack>> {
    let v: Value = serde_json::from_slice(body)?;
    let Some(id) = v.get("id").and_then(Value::as_u64) else { anyhow::bail!("FTB pack without an id") };
    if v.get("private").and_then(Value::as_bool).unwrap_or(false) {
        return Ok(None);
    }
    let id = id.to_string();
    let name = cap_str(s(&v, "name"), 200);
    let slug = cap_str(s(&v, "slug"), 200);
    let mut raw: Vec<&Value> = v
        .get("versions")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter(|x| !x.get("private").and_then(Value::as_bool).unwrap_or(false)).collect())
        .unwrap_or_default();
    raw.sort_by_key(|x| std::cmp::Reverse(x.get("released").and_then(Value::as_i64).unwrap_or(0)));
    let mut versions = vec![];
    let (mut game_versions, mut loaders) = (vec![], vec![]);
    for x in raw.into_iter().take(super::MAX_VERSIONS) {
        let Some(vid) = x.get("id").and_then(Value::as_u64) else { continue };
        let game = target(x.get("targets"), "game").map(|t| t.1).filter(|g| super::valid_game_version(g));
        let loader = target(x.get("targets"), "modloader").map(|t| t.0).filter(|l| !l.is_empty());
        if let Some(g) = &game {
            push_unique(&mut game_versions, g.clone());
        }
        if let Some(l) = &loader {
            push_unique(&mut loaders, l.clone());
        }
        let vname = cap_str(s(x, "name"), 100);
        let ty = s(x, "type").to_ascii_lowercase();
        versions.push(Version {
            id: vid.to_string(),
            name: format!("{name} {vname}"),
            version_number: vname,
            version_type: if ["release", "beta", "alpha"].contains(&ty.as_str()) { ty } else { "release".into() },
            game_versions: game.into_iter().collect(),
            loaders: loader.into_iter().collect(),
            date_published: unix(x.get("released")),
            files: vec![],
            dependencies: vec![],
            unavailable: None,
            changelog: None,
            downloads: None,
        });
    }
    let art = |ty: &str| {
        v.get("art").and_then(Value::as_array).and_then(|a| a.iter().find(|x| x.get("type").and_then(Value::as_str) == Some(ty))).and_then(|x| safe_https(x.get("url").and_then(Value::as_str)))
    };
    let mut links = Links { page: page_url(&id, &slug), ..Default::default() };
    for l in v.get("links").and_then(Value::as_array).into_iter().flatten() {
        let (label, url) = (s(l, "name").to_ascii_lowercase(), safe_https(l.get("link").and_then(Value::as_str)));
        let slot = if label.contains("issue") {
            &mut links.issues
        } else if label.contains("wiki") {
            &mut links.wiki
        } else if label.contains("discord") {
            &mut links.discord
        } else if label.contains("source") || label.contains("github") {
            &mut links.source
        } else {
            continue;
        };
        if slot.is_none() {
            *slot = url;
        }
    }
    let mut detail = ListingDetail {
        provider: Provider::Ftb.id().into(),
        project_id: id,
        slug,
        title: name,
        description: cap_str(s(&v, "synopsis"), 1000),
        body: String::new(),
        body_format: "markdown".into(),
        body_truncated: false,
        icon_url: art("square"),
        gallery: art("splash").map(|url| GalleryItem { url, title: None, description: None, featured: true }).into_iter().collect(),
        authors: v
            .get("authors")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .filter(|a| !s(a, "name").is_empty())
            .map(|a| Author {
                id: cap_str(s(a, "name"), 100),
                name: cap_str(s(a, "name"), 100),
                url: safe_https(a.get("website").and_then(Value::as_str)),
                avatar_url: None,
                role: Some(s(a, "type")).filter(|r| !r.is_empty()),
            })
            .collect(),
        license: None,
        links,
        categories: v.get("tags").and_then(Value::as_array).into_iter().flatten().map(|t| cap_str(s(t, "name"), 50)).filter(|t| !t.is_empty()).collect(),
        game_versions,
        loaders,
        downloads: v.get("installs").and_then(Value::as_i64).unwrap_or(0),
        followers: None,
        client_side: None,
        server_side: None,
        published: unix(v.get("released")),
        updated: unix(v.get("updated")),
        category: Category::Modpack.id().into(),
    };
    detail.set_body(s(&v, "description"), "markdown");
    Ok(Some(Pack { detail, versions }))
}

/// One file of a version manifest (only the fields the install uses).
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ManifestFile {
    pub path: String,
    pub name: String,
    pub url: String,
    pub mirrors: Vec<String>,
    pub sha1: Option<String>,
    pub sha512: Option<String>,
    pub size: i64,
    pub clientonly: bool,
}

/// `/modpack/{id}/{versionId}`.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct VersionManifest {
    pub name: String,
    /// The `modloader` target (`forge`, `neoforge`, `fabric`, ...); `vanilla` when there is none.
    pub loader: String,
    pub minecraft: Option<String>,
    pub files: Vec<ManifestFile>,
}

pub fn parse_version(body: &[u8]) -> anyhow::Result<VersionManifest> {
    let v: Value = serde_json::from_slice(body)?;
    let Some(files) = v.get("files").and_then(Value::as_array) else { anyhow::bail!("FTB version manifest without files") };
    if files.len() > super::engine::archive::MAX_ENTRIES {
        anyhow::bail!("FTB version manifest has too many files");
    }
    let files = files
        .iter()
        .map(|f| {
            let hashes = f.get("hashes");
            ManifestFile {
                path: s(f, "path"),
                name: s(f, "name"),
                url: s(f, "url"),
                mirrors: f.get("mirrors").and_then(Value::as_array).map(|a| a.iter().filter_map(Value::as_str).map(String::from).collect()).unwrap_or_default(),
                sha1: f.get("sha1").and_then(Value::as_str).or_else(|| hashes.and_then(|h| h.get("sha1")).and_then(Value::as_str)).map(String::from),
                sha512: hashes.and_then(|h| h.get("sha512")).and_then(Value::as_str).map(String::from),
                size: f.get("size").and_then(Value::as_i64).unwrap_or(-1),
                clientonly: f.get("clientonly").and_then(Value::as_bool).unwrap_or(false),
            }
        })
        .collect();
    Ok(VersionManifest {
        name: s(&v, "name"),
        loader: target(v.get("targets"), "modloader").map(|t| t.0).filter(|l| !l.is_empty()).unwrap_or_else(|| "vanilla".into()),
        minecraft: target(v.get("targets"), "game").map(|t| t.1).filter(|g| super::valid_game_version(g)),
        files,
    })
}

/// `./mods/` + `a.jar` → `mods/a.jar` (`./config` without the slash too); `.` alone is the root.
fn join_path(dir: &str, name: &str) -> String {
    let dir = dir.trim_start_matches("./").trim_matches('/');
    if dir.is_empty() || dir == "." { name.to_string() } else { format!("{dir}/{name}") }
}

/// The pack FTB's version manifest describes: every file that isn't `clientonly`, downloaded from its `url` or else
/// the first mirror on an allowed host, checked by sha512 (sha1 when that is all there is). No archive: FTB packs
/// ship their configs as files too. Empty files (size 0) are allowed.
pub fn to_pack(pack_name: &str, m: &VersionManifest) -> PackSource {
    let hosts = Provider::Ftb.download_hosts();
    let mut problems = vec![];
    let mut raw = vec![];
    for f in m.files.iter().filter(|f| !f.clientonly) {
        let path = join_path(&f.path, &f.name);
        let Some(url) = std::iter::once(&f.url).chain(f.mirrors.iter()).find(|u| super::engine::pack::host_ok(u, hosts)) else {
            problems.push(format!("{path} has no download on FTB's own servers, so the pack can't be installed here."));
            continue;
        };
        raw.push(PackFile {
            path,
            url: url.clone(),
            hashes: super::Hashes { sha512: f.sha512.clone(), sha1: f.sha1.clone(), ..Default::default() },
            size: f.size,
            origin: None,
        });
    }
    let files = if problems.is_empty() {
        vet_files_with(raw, hosts, true).unwrap_or_else(|e| {
            problems.push(e.to_string());
            vec![]
        })
    } else {
        vec![]
    };
    PackSource { name: pack_name.to_string(), loader: m.loader.clone(), minecraft: m.minecraft.clone(), files, archives: vec![], problems }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SEARCH: &[u8] = include_bytes!("fixtures/ftb_search.json");
    const POPULAR: &[u8] = include_bytes!("fixtures/ftb_popular.json");
    const PACK: &[u8] = include_bytes!("fixtures/ftb_pack.json");
    const VERSION: &[u8] = include_bytes!("fixtures/ftb_version.json");

    #[test]
    fn ftb_search_and_popular_ids_parse() {
        assert_eq!(parse_ids(SEARCH).unwrap(), vec!["126", "119", "101", "95", "79"]);
        assert_eq!(parse_ids(POPULAR).unwrap(), vec!["100", "35", "91", "4", "103"]);
        assert!(parse_ids(br#"{"status":"error","error":"No search term provided"}"#).is_err());
        assert_eq!(search_url("sky block&x"), format!("{API}/modpack/search/100?term=sky%20block%26x"));
        assert_eq!(popular_url(), format!("{API}/modpack/popular/installs/FTB/100"));
    }

    #[test]
    fn ftb_pack_parses_detail_and_versions() {
        let p = parse_pack(PACK).unwrap().unwrap();
        let d = &p.detail;
        assert_eq!((d.provider.as_str(), d.project_id.as_str(), d.slug.as_str()), ("ftb", "126", "ftb-presents-direwolf20-121"));
        assert_eq!(d.title, "FTB Presents Direwolf20 1.21");
        assert!(d.description.starts_with("Join Direwolf20"), "{}", d.description);
        assert!(d.body.starts_with("# FTB Presents Direwolf20 1.21"), "{}", d.body);
        assert_eq!(d.body_format, "markdown");
        assert_eq!(d.icon_url.as_deref(), Some("https://cdn.feed-the-beast.com/blob/d9/d9e1ac17b1232176575ee10154dddea0110a26cc2f048c461a1ef288931624c5.png"));
        assert_eq!(d.gallery.len(), 1);
        assert!(d.gallery[0].url.ends_with("5622da90ca4f1b55d9e2ca43f4f61fd1803a100c1f8a6e71bcdb788d8250f080.png"));
        assert_eq!(d.authors[0].name, "FTB Team");
        assert_eq!(d.links.page.as_deref(), Some("https://www.feed-the-beast.com/modpacks/126-ftb-presents-direwolf20-121"));
        assert_eq!(d.links.wiki.as_deref(), Some("https://docs.feed-the-beast.com/"));
        assert_eq!(d.links.issues.as_deref(), Some("https://github.com/ftbteam/ftb-modpack-issues/issues"));
        assert!(d.categories.contains(&"Magic".to_string()));
        assert_eq!(d.downloads, 255780);
        assert_eq!(d.published.as_deref(), Some("2024-09-14T19:53:14Z"));
        assert_eq!(d.updated.as_deref(), Some("2024-08-29T21:51:08Z"));
        assert_eq!((d.game_versions.clone(), d.loaders.clone()), (vec!["1.21.1".to_string()], vec!["neoforge".to_string()]));
        assert_eq!(d.category, "modpack");
        // newest first, game version and loader from the targets, no files
        let ids: Vec<&str> = p.versions.iter().map(|v| v.id.as_str()).collect();
        assert_eq!(ids, vec!["100642", "12486", "12482"]);
        let v = &p.versions[0];
        assert_eq!((v.version_number.as_str(), v.name.as_str(), v.version_type.as_str()), ("1.24.0", "FTB Presents Direwolf20 1.21 1.24.0", "release"));
        assert_eq!((v.game_versions.clone(), v.loaders.clone()), (vec!["1.21.1".to_string()], vec!["neoforge".to_string()]));
        assert!(v.files.is_empty() && v.unavailable.is_none());
        assert!(v.date_published.is_some());
        let h = d.to_hit();
        assert_eq!((h.provider.as_str(), h.project_id.as_str(), h.author.as_str()), ("ftb", "126", "FTB Team"));
        assert_eq!(h.page_url, d.links.page);
        // a private pack or version is left out
        let mut j: Value = serde_json::from_slice(PACK).unwrap();
        j["versions"][0]["private"] = Value::Bool(true);
        assert_eq!(parse_pack(&serde_json::to_vec(&j).unwrap()).unwrap().unwrap().versions.len(), 2);
        j["private"] = Value::Bool(true);
        assert!(parse_pack(&serde_json::to_vec(&j).unwrap()).unwrap().is_none());
    }

    /// Cached as MessagePack arrays (`shared/src/cache.rs` `rmp_serde::to_vec`): every field must come back.
    #[test]
    fn ftb_cached_shapes_survive_messagepack() {
        let p = parse_pack(PACK).unwrap();
        assert_eq!(rmp_serde::from_slice::<Option<Pack>>(&rmp_serde::to_vec(&p).unwrap()).unwrap(), p);
        let ids = parse_ids(SEARCH).unwrap();
        assert_eq!(rmp_serde::from_slice::<Vec<String>>(&rmp_serde::to_vec(&ids).unwrap()).unwrap(), ids);
    }

    #[test]
    fn ftb_files_become_a_pack_without_client_only_files() {
        let m = parse_version(VERSION).unwrap();
        assert_eq!((m.loader.as_str(), m.minecraft.as_deref(), m.files.len()), ("forge", Some("1.18.2"), 6));
        let p = to_pack("FTB StoneBlock 3", &m);
        assert!(p.problems.is_empty(), "{:?}", p.problems);
        assert_eq!((p.name.as_str(), p.loader.as_str(), p.minecraft.as_deref()), ("FTB StoneBlock 3", "forge", Some("1.18.2")));
        assert!(p.archives.is_empty());
        let paths: Vec<&str> = p.files.iter().map(|f| f.path.as_str()).collect();
        // ftb-auxilium is clientonly
        assert_eq!(paths, vec!["config/EnderStorage.cfg", "config/ironfurnaces.toml", "mods/AE2-Things-1.0.7.jar", "kubejs/assets/ftbstoneblock/textures/ui/bg.png", "kubejs/README.txt"]);
        let empty = &p.files[1];
        assert_eq!(empty.size, 0);
        assert_eq!(empty.hashes.sha1.as_deref(), Some("da39a3ee5e6b4b0d3255bfef95601890afd80709"));
        let ae2 = &p.files[2];
        assert!(ae2.url.starts_with("https://edge.forgecdn.net/"), "{}", ae2.url);
        assert_eq!(ae2.hashes.sha512.as_ref().map(String::len), Some(128));
        assert!(ae2.origin.is_none());
        assert_eq!(p.paths().len(), 5);
    }

    #[test]
    fn ftb_download_hosts_and_mirrors() {
        let mut m = parse_version(VERSION).unwrap();
        // the url is elsewhere: the first mirror on an allowed host is used
        m.files[2].url = "https://evil.example/AE2-Things-1.0.7.jar".into();
        let mirror = m.files[2].mirrors[0].clone();
        assert!(mirror.starts_with("https://files.feed-the-beast.com/"), "{mirror}");
        let p = to_pack("x", &m);
        assert!(p.problems.is_empty(), "{:?}", p.problems);
        assert_eq!(p.files[2].url, mirror);
        // no allowed download at all (http is not https): blocks by path
        m.files[2].mirrors = vec!["http://files.feed-the-beast.com/blob/a.jar".into()];
        let p = to_pack("x", &m);
        assert!(p.files.is_empty());
        assert_eq!(p.problems.len(), 1);
        assert!(p.problems[0].starts_with("mods/AE2-Things-1.0.7.jar has no download"), "{}", p.problems[0]);
        // a path that climbs out blocks too
        let mut m = parse_version(VERSION).unwrap();
        m.files[0].path = "./../".into();
        assert!(!to_pack("x", &m).problems.is_empty());
    }
}
