//! One pack shape for every modpack provider. A provider-specific reader (Modrinth `.mrpack`, CurseForge
//! `manifest.json`, FTB's version manifest in `market::ftb`, ATLauncher's Configs.json in `market::atlauncher`) turns what it downloaded into a [`PackSource`]; `plan::build_modpack`
//! only ever sees this shape. Every file goes through [`vet_files`] (path guard, reserved `.h0` paths, duplicates,
//! https on the source's allowed hosts, a hash, size ≤ 512 MiB) before it can reach a plan.
//!
//! CurseForge facts [Verified: docs.curseforge.com/rest-api, 2026-11-26]: `POST /v1/mods/files {"fileIds": [..]}`
//! and `POST /v1/mods {"modIds": [..]}` answer `{"data": [..]}`; File has `id, modId, displayName, fileName,
//! fileLength, downloadUrl, gameVersions, hashes[{value, algo}], isAvailable`; HashAlgo 1 = Sha1, 2 = Md5; Mod has
//! `id, name, classId`. The client pack zip's `manifest.json`: `minecraft{version, modLoaders[{id, primary}]},
//! manifestType "minecraftModpack", name, files[{projectID, fileID, required}], overrides` (folder, default
//! `overrides`).

use std::collections::{BTreeMap, HashMap, HashSet};

use serde::Deserialize;

use crate::market::{Category, Hashes, Provider, VersionFile, curseforge::PackFileInfo, safe_filename};

use super::{
    archive::{self, ArchiveError, MAX_ENTRIES, MAX_MRPACK_FILE, MrIndex, Report},
    paths,
};

/// The marketplace item behind a pack file (recorded in the content manifest); None = an external file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PackOrigin {
    pub provider: String,
    pub project_id: String,
    pub version_id: String,
}

/// One file a pack downloads into the target (path relative to the target root).
#[derive(Debug, Clone, PartialEq)]
pub struct PackFile {
    pub path: String,
    pub url: String,
    pub hashes: Hashes,
    pub size: i64,
    pub origin: Option<PackOrigin>,
}

/// An archive the pack unpacks (the pack archive's overrides, ATLauncher's `extract` mods and Configs.zip): pulled
/// into staging, unpacked there, and the entries under `prefixes` moved into `into` (a later prefix wins on the same
/// path).
#[derive(Debug, Clone)]
pub struct PackOverrides {
    pub archive: VersionFile,
    pub report: Report,
    /// Folder prefixes inside the archive, each ending in `/` (`""` = the archive root).
    pub prefixes: Vec<String>,
    /// Target folder the files land in (`""` = the target root, else e.g. `mods`), no slashes at the ends.
    pub into: String,
}

/// Everything `plan::build_modpack` needs from a provider.
#[derive(Debug, Clone)]
pub struct PackSource {
    pub name: String,
    /// `fabric` | `quilt` | `forge` | `neoforge` | `vanilla` (or whatever unknown loader the pack names).
    pub loader: String,
    pub minecraft: Option<String>,
    /// Vetted server files.
    pub files: Vec<PackFile>,
    /// Archives unpacked after the downloads, in order: a later archive wins on the same path, a download wins over
    /// every archive.
    pub archives: Vec<PackOverrides>,
    /// Why the pack can't be installed as is; each one blocks the plan.
    pub problems: Vec<String>,
}

impl PackOverrides {
    /// Files only, sorted by path in the target: `(path inside the archive, path in the target)`.
    pub fn moves(&self) -> Vec<(String, String)> {
        let moves = override_moves(&self.report, &self.prefixes);
        if self.into.is_empty() {
            return moves;
        }
        moves.into_iter().map(|(from, to)| (from, format!("{}/{to}", self.into))).collect()
    }
}

/// Files under `prefixes` as `(path inside the archive, path in the target)`; a later prefix wins on the same path.
pub fn override_moves<S: AsRef<str>>(report: &Report, prefixes: &[S]) -> Vec<(String, String)> {
    let mut map: BTreeMap<String, String> = BTreeMap::new();
    for prefix in prefixes {
        for e in report.entries.iter().filter(|e| !e.dir) {
            if let Some(rest) = e.path.strip_prefix(prefix.as_ref())
                && !rest.is_empty()
            {
                map.insert(rest.to_string(), e.path.clone());
            }
        }
    }
    map.into_iter().map(|(to, from)| (from, to)).collect()
}

impl PackSource {
    /// Every target path the pack can write (downloads, then overrides), for the facts lookup.
    pub fn paths(&self) -> Vec<String> {
        let mut out: Vec<String> = self.files.iter().map(|f| f.path.clone()).collect();
        for a in &self.archives {
            out.extend(a.moves().into_iter().map(|(_, to)| to));
        }
        out
    }
}

/// https, no port or credentials, host on the list.
pub fn host_ok(url: &str, hosts: &[&str]) -> bool {
    let Ok(u) = reqwest::Url::parse(url) else { return false };
    u.scheme() == "https" && u.port().is_none() && u.username().is_empty() && u.password().is_none() && u.host_str().is_some_and(|h| hosts.contains(&h))
}

fn hex(s: &Option<String>, n: usize) -> Option<String> {
    s.as_ref().map(|x| x.to_ascii_lowercase()).filter(|x| x.len() == n && x.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// The checks every pack file passes, whatever the provider: path guard, nothing under `.h0` or `{job}`, no path
/// twice, https on `hosts`, a well-formed sha512, sha1 or md5, 0 < size ≤ 512 MiB.
pub fn vet_files(raw: Vec<PackFile>, hosts: &[&str]) -> Result<Vec<PackFile>, ArchiveError> {
    vet_files_with(raw, hosts, false)
}

/// [`vet_files`], and with `allow_unsized` a size of 0 is allowed too: an empty file (FTB packs ship empty configs) or a
/// size the provider doesn't give (ATLauncher `direct` downloads never carry one). The runner then skips the size
/// check (`size <= 0`) and verifies the hash alone.
pub fn vet_files_with(raw: Vec<PackFile>, hosts: &[&str], allow_unsized: bool) -> Result<Vec<PackFile>, ArchiveError> {
    if raw.len() > MAX_ENTRIES {
        return Err(ArchiveError::TooManyEntries);
    }
    let mut out = Vec::with_capacity(raw.len());
    let mut seen = HashSet::new();
    for f in raw {
        let path = paths::guard(&f.path, false, None).map_err(|e| ArchiveError::BadPath(format!("{} ({e})", f.path)))?;
        if path.contains(paths::JOB) || path.starts_with(".h0/") {
            return Err(ArchiveError::Reserved(path));
        }
        if !seen.insert(path.clone()) {
            return Err(ArchiveError::Duplicate(path));
        }
        if !host_ok(&f.url, hosts) {
            return Err(ArchiveError::Index(format!("{} has no download on an allowed host", f.path)));
        }
        let hashes = Hashes { sha512: hex(&f.hashes.sha512, 128), sha256: None, sha1: hex(&f.hashes.sha1, 40), md5: hex(&f.hashes.md5, 32) };
        if hashes.preferred().is_none() {
            return Err(ArchiveError::Index(format!("{} has no checksum", f.path)));
        }
        if f.size < 0 || (f.size == 0 && !allow_unsized) || f.size > MAX_MRPACK_FILE {
            return Err(ArchiveError::Index(format!("{} has a missing or too large size", f.path)));
        }
        out.push(PackFile { path, hashes, ..f });
    }
    Ok(out)
}

/* ---------------- Modrinth .mrpack ---------------- */

/// A `.mrpack` as a pack: its server files, `overrides/` then `server-overrides/`.
pub fn from_mrpack(idx: &MrIndex, report: Report, archive_file: VersionFile) -> PackSource {
    let (loader, minecraft) = archive::pack_target(idx);
    let mut problems = vec![];
    let files = archive::server_files(idx).unwrap_or_else(|e| {
        problems.push(e.to_string());
        vec![]
    });
    PackSource {
        name: idx.name.clone(),
        loader,
        minecraft,
        files,
        archives: vec![PackOverrides {
            archive: archive_file,
            report,
            prefixes: archive::MRPACK_OVERRIDES.iter().map(|p| p.to_string()).collect(),
            into: String::new(),
        }],
        problems,
    }
}

/* ---------------- CurseForge manifest.json ---------------- */

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CfManifest {
    pub minecraft: CfMinecraft,
    #[serde(default)]
    pub manifest_type: Option<String>,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub files: Vec<CfManifestFile>,
    #[serde(default)]
    pub overrides: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CfMinecraft {
    pub version: String,
    #[serde(default)]
    pub mod_loaders: Vec<CfLoader>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CfLoader {
    pub id: String,
    #[serde(default)]
    pub primary: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CfManifestFile {
    #[serde(rename = "projectID")]
    pub project_id: i64,
    #[serde(rename = "fileID")]
    pub file_id: i64,
    #[serde(default = "yes")]
    pub required: bool,
}

fn yes() -> bool {
    true
}

pub fn parse_cf_manifest(bytes: &[u8]) -> Result<CfManifest, ArchiveError> {
    let m: CfManifest = serde_json::from_slice(bytes).map_err(|e| ArchiveError::Index(e.to_string()))?;
    if let Some(t) = m.manifest_type.as_deref()
        && t != "minecraftModpack"
    {
        return Err(ArchiveError::Index(format!("manifestType {t} is not supported")));
    }
    if m.files.len() > MAX_ENTRIES {
        return Err(ArchiveError::TooManyEntries);
    }
    Ok(m)
}

impl CfManifest {
    /// `forge-47.2.0` → `forge` (the primary loader, else the first); no loader = `vanilla`.
    pub fn loader(&self) -> String {
        let l = self.minecraft.mod_loaders.iter().find(|l| l.primary).or(self.minecraft.mod_loaders.first());
        match l {
            Some(l) => l.id.split('-').next().unwrap_or("").to_ascii_lowercase(),
            None => "vanilla".into(),
        }
    }

    /// File ids of the required files (`required: false` is the pack's optional content: skipped).
    pub fn required_file_ids(&self) -> Vec<i64> {
        self.files.iter().filter(|f| f.required).map(|f| f.file_id).collect()
    }

    /// The overrides folder as an archive prefix (`overrides/`), None when the name isn't one plain folder.
    pub fn overrides_prefix(&self) -> Option<String> {
        let name = self.overrides.as_deref().unwrap_or("overrides").trim_matches('/');
        let ok = !name.is_empty()
            && name.len() <= 64
            && name != "."
            && name != ".."
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b" _-.".contains(&b));
        ok.then(|| format!("{name}/"))
    }
}

/// CurseForge's display name and class of a project (from `POST /v1/mods`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CfModMeta {
    pub name: String,
    pub class_id: Option<i64>,
}

/// `gameVersions` says Client without Server: the file only runs on players' computers.
fn client_only(game_versions: &[String]) -> bool {
    let has = |s: &str| game_versions.iter().any(|g| g.eq_ignore_ascii_case(s));
    has("Client") && !has("Server")
}

/// A CurseForge pack from its manifest and the resolved files. Optional and client-only files are skipped; a
/// required file CurseForge doesn't return, or that has no download URL (the author turned off third-party
/// downloads), blocks the pack by name. Resource packs (class 12) go to `resourcepacks/`, the rest to `mods/`; a file of unknown class goes to `mods/` only
/// when it is a jar, else it blocks the pack.
pub fn from_curseforge(
    m: &CfManifest,
    files: &[PackFileInfo],
    mods: &HashMap<i64, CfModMeta>,
    report: Report,
    archive_file: VersionFile,
) -> PackSource {
    let by_id: HashMap<i64, &PackFileInfo> = files.iter().map(|f| (f.id, f)).collect();
    let mut problems = vec![];
    let mut raw = vec![];
    for mf in m.files.iter().filter(|f| f.required) {
        let Some(f) = by_id.get(&mf.file_id) else {
            problems.push(format!("CurseForge didn't return file {} of project {}, so the pack can't be installed.", mf.file_id, mf.project_id));
            continue;
        };
        if client_only(&f.game_versions) {
            continue;
        }
        let meta = mods.get(&mf.project_id);
        let label = meta.map(|m| m.name.clone()).filter(|n| !n.is_empty()).unwrap_or_else(|| if f.display_name.is_empty() { f.file_name.clone() } else { f.display_name.clone() });
        let url = match (&f.download_url, f.is_available) {
            (Some(u), true) => u.clone(),
            _ => {
                problems.push(format!("{label} can't be downloaded outside CurseForge (its author turned that off), so the pack can't be installed here."));
                continue;
            }
        };
        if !safe_filename(&f.file_name) {
            problems.push(format!("{label} has an unsafe file name."));
            continue;
        }
        // the project's class says where it goes; without it (the mod lookup failed) only a jar is surely a mod
        let dir = match meta.and_then(|m| m.class_id) {
            Some(class) => match Category::from_curseforge_class(class) {
                Some(Category::Resourcepack) => "resourcepacks",
                _ => "mods",
            },
            None if f.file_name.to_ascii_lowercase().ends_with(".jar") => "mods",
            None => {
                problems.push(format!("CurseForge didn't say what kind of file {label} is, so the pack can't be installed here. Try again shortly."));
                continue;
            }
        };
        raw.push(PackFile {
            path: format!("{dir}/{}", f.file_name),
            url,
            hashes: f.hashes.clone(),
            size: f.file_length,
            origin: Some(PackOrigin { provider: Provider::CurseForge.id().into(), project_id: mf.project_id.to_string(), version_id: mf.file_id.to_string() }),
        });
    }
    let files = if problems.is_empty() {
        vet_files(raw, Provider::CurseForge.download_hosts()).unwrap_or_else(|e| {
            problems.push(e.to_string());
            vec![]
        })
    } else {
        vec![]
    };
    let archives = match m.overrides_prefix() {
        Some(p) => vec![PackOverrides { archive: archive_file, report, prefixes: vec![p], into: String::new() }],
        None => {
            problems.push("The pack's overrides folder name is not allowed.".into());
            vec![]
        }
    };
    PackSource { name: m.name.clone(), loader: m.loader(), minecraft: Some(m.minecraft.version.clone()), files, archives, problems }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::market::curseforge;

    pub fn cf_manifest_json(loader: &str) -> Vec<u8> {
        serde_json::to_vec(&serde_json::json!({
            "minecraft": {"version": "1.20.1", "modLoaders": [{"id": "fabric-0.15.0", "primary": false}, {"id": loader, "primary": true}]},
            "manifestType": "minecraftModpack", "manifestVersion": 1, "name": "CF Pack", "version": "1.0", "author": "a",
            "files": [
                {"projectID": 100, "fileID": 1001, "required": true},
                {"projectID": 200, "fileID": 2001, "required": false},
                {"projectID": 300, "fileID": 3001, "required": true},
                {"projectID": 400, "fileID": 4001, "required": true}
            ],
            "overrides": "overrides"
        }))
        .unwrap()
    }

    /// Shaped like the docs' File example (`POST /v1/mods/files` → `{"data": [File]}`).
    pub fn cf_file(id: i64, mod_id: i64, name: &str, url: Option<&str>, game_versions: &[&str]) -> serde_json::Value {
        serde_json::json!({
            "id": id, "gameId": 432, "modId": mod_id, "isAvailable": true, "displayName": name, "fileName": name,
            "releaseType": 1, "fileStatus": 4,
            "hashes": [{"value": "a".repeat(40), "algo": 1}, {"value": "b".repeat(32), "algo": 2}],
            "fileDate": "2024-01-01T00:00:00Z", "fileLength": 1234, "downloadCount": 5, "downloadUrl": url,
            "gameVersions": game_versions, "sortableGameVersions": [], "dependencies": [], "fileFingerprint": 1, "modules": []
        })
    }

    pub fn archive_file() -> VersionFile {
        VersionFile {
            url: "https://edge.forgecdn.net/files/1/1/pack.zip".into(),
            filename: "pack.zip".into(),
            size: 10,
            primary: true,
            hashes: Hashes { sha1: Some("c".repeat(40)), ..Default::default() },
        }
    }

    fn cf_report() -> Report {
        Report {
            entries: vec![
                archive::Entry { path: "manifest.json".into(), size: 1, dir: false },
                archive::Entry { path: "overrides/config/a.toml".into(), size: 1, dir: false },
                archive::Entry { path: "modlist.html".into(), size: 1, dir: false },
            ],
            uncompressed: 3,
        }
    }

    fn mods() -> HashMap<i64, CfModMeta> {
        HashMap::from([
            (100, CfModMeta { name: "Create".into(), class_id: Some(6) }),
            (300, CfModMeta { name: "Faithful".into(), class_id: Some(12) }),
            (400, CfModMeta { name: "Oculus".into(), class_id: Some(6) }),
        ])
    }

    #[test]
    fn curseforge_manifest_parses_and_skips_optional_and_client_only_files() {
        let m = parse_cf_manifest(&cf_manifest_json("forge-47.2.0")).unwrap();
        assert_eq!(m.loader(), "forge");
        assert_eq!(m.required_file_ids(), vec![1001, 3001, 4001]);
        assert_eq!(m.overrides_prefix().as_deref(), Some("overrides/"));
        assert_eq!(parse_cf_manifest(&cf_manifest_json("neoforge-21.1.1")).unwrap().loader(), "neoforge");
        let body = serde_json::to_vec(&serde_json::json!({"data": [
            cf_file(1001, 100, "create-1.20.1.jar", Some("https://edge.forgecdn.net/files/1/1/create-1.20.1.jar"), &["1.20.1", "Forge", "Server", "Client"]),
            cf_file(3001, 300, "faithful.zip", Some("https://mediafilez.forgecdn.net/files/3/1/faithful.zip"), &["1.20.1"]),
            cf_file(4001, 400, "oculus.jar", Some("https://edge.forgecdn.net/files/4/1/oculus.jar"), &["1.20.1", "Forge", "Client"]),
        ]}))
        .unwrap();
        let files = curseforge::parse_pack_files(&body).unwrap();
        assert_eq!(files.len(), 3);
        let p = from_curseforge(&m, &files, &mods(), cf_report(), archive_file());
        assert!(p.problems.is_empty(), "{:?}", p.problems);
        assert_eq!((p.loader.as_str(), p.minecraft.as_deref(), p.name.as_str()), ("forge", Some("1.20.1"), "CF Pack"));
        // 2001 is optional, 4001 (Oculus) client-only
        assert_eq!(p.files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), vec!["mods/create-1.20.1.jar", "resourcepacks/faithful.zip"]);
        let f = &p.files[0];
        assert_eq!(f.hashes.sha1.as_deref(), Some("a".repeat(40).as_str()));
        assert_eq!(f.hashes.md5.as_deref(), Some("b".repeat(32).as_str()));
        assert_eq!(f.origin, Some(PackOrigin { provider: "curseforge".into(), project_id: "100".into(), version_id: "1001".into() }));
        assert_eq!(p.archives[0].moves(), vec![("overrides/config/a.toml".to_string(), "config/a.toml".to_string())]);
        assert_eq!(p.paths(), vec!["mods/create-1.20.1.jar", "resourcepacks/faithful.zip", "config/a.toml"]);
        // the mod lookup failed (no class): a jar still goes to mods/, a zip can't be placed and blocks by name
        let p = from_curseforge(&m, &files, &HashMap::new(), cf_report(), archive_file());
        assert_eq!(p.problems, vec!["CurseForge didn't say what kind of file faithful.zip is, so the pack can't be installed here. Try again shortly.".to_string()], "{:?}", p.problems);
        // a bad manifest type and a traversal overrides name
        let wrong = serde_json::to_vec(&serde_json::json!({"minecraft": {"version": "1"}, "manifestType": "other"})).unwrap();
        assert!(parse_cf_manifest(&wrong).is_err());
        let mut evil = m.clone();
        evil.overrides = Some("../x".into());
        assert!(evil.overrides_prefix().is_none());
    }

    #[test]
    fn curseforge_file_without_download_url_blocks_by_name() {
        let m = parse_cf_manifest(&cf_manifest_json("forge-47.2.0")).unwrap();
        let body = serde_json::to_vec(&serde_json::json!({"data": [
            cf_file(1001, 100, "create-1.20.1.jar", None, &["1.20.1", "Forge"]),
            cf_file(3001, 300, "faithful.zip", Some("https://mediafilez.forgecdn.net/files/3/1/faithful.zip"), &["1.20.1"]),
            cf_file(4001, 400, "oculus.jar", Some("https://edge.forgecdn.net/files/4/1/oculus.jar"), &["Client"]),
        ]}))
        .unwrap();
        let files = curseforge::parse_pack_files(&body).unwrap();
        let p = from_curseforge(&m, &files, &mods(), cf_report(), archive_file());
        assert_eq!(p.problems.len(), 1, "{:?}", p.problems);
        assert!(p.problems[0].starts_with("Create can't be downloaded"), "{}", p.problems[0]);
        // a missing file and a host outside CurseForge's CDN also block
        let p = from_curseforge(&m, &files[1..], &mods(), cf_report(), archive_file());
        assert!(p.problems.iter().any(|x| x.contains("file 1001")), "{:?}", p.problems);
        let body = serde_json::to_vec(&serde_json::json!({"data": [
            cf_file(1001, 100, "create.jar", Some("https://evil.example/create.jar"), &["1.20.1"]),
            cf_file(3001, 300, "faithful.zip", Some("https://mediafilez.forgecdn.net/files/3/1/faithful.zip"), &["1.20.1"]),
            cf_file(4001, 400, "oculus.jar", Some("https://edge.forgecdn.net/files/4/1/oculus.jar"), &["Client"]),
        ]}))
        .unwrap();
        let p = from_curseforge(&m, &curseforge::parse_pack_files(&body).unwrap(), &mods(), cf_report(), archive_file());
        assert!(!p.problems.is_empty());
        assert!(p.files.is_empty());
    }

    #[test]
    fn vet_files_guards_paths_hosts_hashes_and_sizes() {
        let ok = PackFile {
            path: "mods/a.jar".into(),
            url: "https://cdn.modrinth.com/a.jar".into(),
            hashes: Hashes { md5: Some("D".repeat(32)), ..Default::default() },
            size: 10,
            origin: None,
        };
        let hosts = &["cdn.modrinth.com"][..];
        let v = vet_files(vec![ok.clone()], hosts).unwrap();
        assert_eq!(v[0].hashes.md5, Some("d".repeat(32)));
        for bad in [
            PackFile { path: "../a.jar".into(), ..ok.clone() },
            PackFile { path: ".h0/active".into(), ..ok.clone() },
            PackFile { url: "http://cdn.modrinth.com/a.jar".into(), ..ok.clone() },
            PackFile { url: "https://other.example/a.jar".into(), ..ok.clone() },
            PackFile { hashes: Hashes { md5: Some("x".into()), ..Default::default() }, ..ok.clone() },
            PackFile { size: 0, ..ok.clone() },
            PackFile { size: MAX_MRPACK_FILE + 1, ..ok.clone() },
        ] {
            assert!(vet_files(vec![bad.clone()], hosts).is_err(), "{bad:?}");
        }
        assert!(matches!(vet_files(vec![ok.clone(), PackFile { path: "mods//a.jar".into(), ..ok.clone() }], hosts), Err(ArchiveError::Duplicate(_))));
        // size 0 (empty or not given) only where the provider needs it; negative never
        let empty = PackFile { size: 0, ..ok.clone() };
        assert_eq!(vet_files_with(vec![empty.clone()], hosts, true).unwrap()[0].size, 0);
        assert!(vet_files_with(vec![empty], hosts, false).is_err());
        assert!(vet_files_with(vec![PackFile { size: -1, ..ok }], hosts, true).is_err());
    }
}
