//! Archive pre-inspection (MARKETPLACE_PLAN.md §9 "Archive traversal / zip bombs"). The extension reads the zip
//! central directory itself before Wings ever extracts anything; Wings' own `resolve_entry_path` (wings
//! `filesystem/archive/extract/mod.rs:51`) is the second layer. Also parses Modrinth `.mrpack` indexes
//! (`modrinth.index.json`, formatVersion 1) and finds a world's `level.dat`.
//!
//! mrpack facts [Verified 2026-11-13: support.modrinth.com/en/articles/8802351-modrinth-modpack-format-mrpack and a
//! live pack]: `files[{path, hashes{sha1, sha512}, env{client, server}, downloads[], fileSize}]`,
//! `dependencies{minecraft, fabric-loader, quilt-loader, forge, neoforge}`, folders `overrides/` and
//! `server-overrides/`; download URLs Modrinth accepts: `cdn.modrinth.com`, `github.com`,
//! `raw.githubusercontent.com`, `gitlab.com`.

use std::{
    collections::{BTreeMap, HashSet},
    io::{Read, Seek},
};

use serde::{Deserialize, Serialize};

use super::paths;

pub const MAX_ENTRIES: usize = 20_000;
pub const MAX_UNCOMPRESSED: u64 = 4 * 1024 * 1024 * 1024;
pub const MAX_RATIO: u64 = 100;
/// Entries smaller than this are not ratio-checked on their own (tiny text files compress far better than 100:1).
pub const RATIO_MIN_ENTRY: u64 = 1024 * 1024;
pub const MAX_INDEX: u64 = 8 * 1024 * 1024;
pub const MAX_MRPACK_FILE: i64 = 512 * 1024 * 1024;
pub const MRPACK_HOSTS: &[&str] = &["cdn.modrinth.com", "github.com", "raw.githubusercontent.com", "gitlab.com"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ArchiveError {
    NotZip(String),
    TooManyEntries,
    TooLarge,
    Bomb(String),
    BadPath(String),
    Symlink(String),
    Duplicate(String),
    Reserved(String),
    Encrypted(String),
    Index(String),
}

impl std::fmt::Display for ArchiveError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotZip(e) => write!(f, "the archive could not be read ({e})"),
            Self::TooManyEntries => write!(f, "the archive has more than {MAX_ENTRIES} entries"),
            Self::TooLarge => write!(f, "the archive unpacks to more than 4 GiB"),
            Self::Bomb(p) => write!(f, "the archive entry {p} is compressed suspiciously well (more than 100:1)"),
            Self::BadPath(p) => write!(f, "the archive entry {p:?} has an unsafe path"),
            Self::Symlink(p) => write!(f, "the archive entry {p} is a symbolic link"),
            Self::Duplicate(p) => write!(f, "the archive contains {p} twice"),
            Self::Reserved(p) => write!(f, "the archive entry {p} is inside a reserved .h0 folder"),
            Self::Encrypted(p) => write!(f, "the archive entry {p} is encrypted"),
            Self::Index(e) => write!(f, "the modpack index is invalid: {e}"),
        }
    }
}

impl std::error::Error for ArchiveError {}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Entry {
    /// Normalized relative path.
    pub path: String,
    pub size: u64,
    pub dir: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
pub struct Report {
    pub entries: Vec<Entry>,
    pub uncompressed: u64,
}

const S_IFMT: u32 = 0o170000;
const S_IFLNK: u32 = 0o120000;

/// Inspect a zip's central directory. Nothing is decompressed (except `modrinth.index.json` by [`read_index`]).
pub fn inspect<R: Read + Seek>(reader: R) -> Result<(Report, zip::ZipArchive<R>), ArchiveError> {
    let mut z = zip::ZipArchive::new(reader).map_err(|e| ArchiveError::NotZip(e.to_string()))?;
    if z.len() > MAX_ENTRIES {
        return Err(ArchiveError::TooManyEntries);
    }
    if z.has_duplicate_names() {
        return Err(ArchiveError::Duplicate("an entry".into()));
    }
    let mut seen = HashSet::new();
    let mut report = Report::default();
    let mut compressed_total: u64 = 0;
    for i in 0..z.len() {
        let f = z.by_index_raw(i).map_err(|e| ArchiveError::NotZip(e.to_string()))?;
        let raw = String::from_utf8(f.name_raw().to_vec()).map_err(|_| ArchiveError::BadPath(String::from_utf8_lossy(f.name_raw()).into()))?;
        if f.encrypted() {
            return Err(ArchiveError::Encrypted(raw));
        }
        if f.is_symlink() || f.unix_mode().is_some_and(|m| m & S_IFMT == S_IFLNK) {
            return Err(ArchiveError::Symlink(raw));
        }
        let dir = f.is_dir();
        let trimmed = raw.trim_end_matches('/');
        if trimmed.is_empty() {
            return Err(ArchiveError::BadPath(raw));
        }
        // raw checks first: normalize() would hide some of these
        if raw.starts_with('/') || raw.contains('\\') || raw.split('/').any(|s| s == "..") {
            return Err(ArchiveError::BadPath(raw));
        }
        let path = paths::normalize(trimmed).map_err(|_| ArchiveError::BadPath(raw.clone()))?;
        if path.split('/').any(|s| s == ".h0") {
            return Err(ArchiveError::Reserved(path));
        }
        if !seen.insert(path.clone()) {
            return Err(ArchiveError::Duplicate(path));
        }
        let size = f.size();
        let csize = f.compressed_size();
        if size >= RATIO_MIN_ENTRY && size / csize.max(1) > MAX_RATIO {
            return Err(ArchiveError::Bomb(path));
        }
        report.uncompressed = report.uncompressed.saturating_add(size);
        compressed_total = compressed_total.saturating_add(csize);
        if report.uncompressed > MAX_UNCOMPRESSED {
            return Err(ArchiveError::TooLarge);
        }
        drop(f);
        report.entries.push(Entry { path, size, dir });
    }
    if report.uncompressed >= RATIO_MIN_ENTRY && report.uncompressed / compressed_total.max(1) > MAX_RATIO {
        return Err(ArchiveError::Bomb("(whole archive)".into()));
    }
    Ok((report, z))
}

/// Read `modrinth.index.json` (≤ 8 MiB) from an inspected archive.
pub fn read_index<R: Read + Seek>(z: &mut zip::ZipArchive<R>) -> Result<Vec<u8>, ArchiveError> {
    let f = z.by_name("modrinth.index.json").map_err(|_| ArchiveError::Index("modrinth.index.json is missing".into()))?;
    if f.size() > MAX_INDEX {
        return Err(ArchiveError::Index("modrinth.index.json is too large".into()));
    }
    let mut buf = Vec::new();
    f.take(MAX_INDEX + 1).read_to_end(&mut buf).map_err(|e| ArchiveError::Index(e.to_string()))?;
    if buf.len() as u64 > MAX_INDEX {
        return Err(ArchiveError::Index("modrinth.index.json is too large".into()));
    }
    Ok(buf)
}

/// The folder (relative, `""` = archive root) that holds a world's `level.dat`, at most 3 folders deep. Refuses an
/// archive with several worlds at the same shallowest depth.
pub fn find_level_dat(report: &Report) -> Result<String, String> {
    let mut found: Vec<String> = report
        .entries
        .iter()
        .filter(|e| !e.dir && (e.path == "level.dat" || e.path.ends_with("/level.dat")))
        .map(|e| e.path.trim_end_matches("level.dat").trim_end_matches('/').to_string())
        .filter(|dir| dir.is_empty() || dir.split('/').count() <= 3)
        .collect();
    if found.is_empty() {
        return Err("The archive has no level.dat, so it isn't a Minecraft world.".into());
    }
    let depth = |d: &String| if d.is_empty() { 0 } else { d.split('/').count() };
    let min = found.iter().map(depth).min().unwrap_or(0);
    found.retain(|d| depth(d) == min);
    if found.len() > 1 {
        return Err("The archive holds several worlds; pick a single-world download.".into());
    }
    Ok(found.remove(0))
}

/* ---------------- mrpack ---------------- */

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MrIndex {
    pub format_version: i64,
    pub game: String,
    pub version_id: String,
    pub name: String,
    #[serde(default)]
    pub files: Vec<MrFileRaw>,
    #[serde(default)]
    pub dependencies: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MrFileRaw {
    pub path: String,
    #[serde(default)]
    pub hashes: BTreeMap<String, String>,
    pub env: Option<BTreeMap<String, String>>,
    #[serde(default)]
    pub downloads: Vec<String>,
    pub file_size: i64,
}

/// One server file of a modpack, vetted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MrFile {
    pub path: String,
    pub url: String,
    pub sha1: String,
    pub sha512: Option<String>,
    pub size: i64,
}

pub fn parse_index(bytes: &[u8]) -> Result<MrIndex, ArchiveError> {
    let idx: MrIndex = serde_json::from_slice(bytes).map_err(|e| ArchiveError::Index(e.to_string()))?;
    if idx.format_version != 1 {
        return Err(ArchiveError::Index(format!("formatVersion {} is not supported", idx.format_version)));
    }
    if idx.game != "minecraft" {
        return Err(ArchiveError::Index(format!("game {} is not supported", idx.game)));
    }
    if idx.files.len() > MAX_ENTRIES {
        return Err(ArchiveError::TooManyEntries);
    }
    Ok(idx)
}

/// The pack's loader and Minecraft version: `(loader, minecraft)`; loader is `fabric` | `quilt` | `forge` |
/// `neoforge` | `vanilla`.
pub fn pack_target(idx: &MrIndex) -> (String, Option<String>) {
    let d = &idx.dependencies;
    let loader = if d.contains_key("fabric-loader") {
        "fabric"
    } else if d.contains_key("quilt-loader") {
        "quilt"
    } else if d.contains_key("neoforge") {
        "neoforge"
    } else if d.contains_key("forge") {
        "forge"
    } else {
        "vanilla"
    };
    (loader.into(), d.get("minecraft").cloned())
}

fn host_ok(url: &str) -> bool {
    let Ok(u) = reqwest::Url::parse(url) else { return false };
    u.scheme() == "https"
        && u.port().is_none()
        && u.username().is_empty()
        && u.password().is_none()
        && u.host_str().is_some_and(|h| MRPACK_HOSTS.contains(&h))
}

fn hex(s: Option<&String>, n: usize) -> Option<String> {
    s.map(|x| x.to_ascii_lowercase()).filter(|x| x.len() == n && x.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// Server files of a pack: `env.server == "unsupported"` is dropped, every path passes the guard, every URL is https
/// on a Modrinth-accepted host, sha1 is required (the spec makes sha1 + sha512 mandatory), size ≤ 512 MiB.
pub fn server_files(idx: &MrIndex) -> Result<Vec<MrFile>, ArchiveError> {
    let mut out = vec![];
    let mut seen = HashSet::new();
    for f in &idx.files {
        if f.env.as_ref().and_then(|e| e.get("server")).is_some_and(|s| s == "unsupported") {
            continue;
        }
        let path = paths::guard(&f.path, false, None).map_err(|e| ArchiveError::BadPath(format!("{} ({e})", f.path)))?;
        if path.contains(paths::JOB) || path.starts_with(".h0/") {
            return Err(ArchiveError::Reserved(path));
        }
        if !seen.insert(path.clone()) {
            return Err(ArchiveError::Duplicate(path));
        }
        let url = f
            .downloads
            .iter()
            .find(|u| host_ok(u))
            .ok_or_else(|| ArchiveError::Index(format!("{} has no download on an allowed host", f.path)))?;
        let sha1 = hex(f.hashes.get("sha1"), 40).ok_or_else(|| ArchiveError::Index(format!("{} has no sha1", f.path)))?;
        if f.file_size <= 0 || f.file_size > MAX_MRPACK_FILE {
            return Err(ArchiveError::Index(format!("{} has a missing or too large size", f.path)));
        }
        out.push(MrFile { path, url: url.clone(), sha1, sha512: hex(f.hashes.get("sha512"), 128), size: f.file_size });
    }
    Ok(out)
}

/// Override entries (files only) as `(path inside the archive, path in the target)`, `overrides/` first, then
/// `server-overrides/` (which win on the same path, as the spec says).
pub fn overrides(report: &Report) -> Vec<(String, String)> {
    let mut map: BTreeMap<String, String> = BTreeMap::new();
    for prefix in ["overrides/", "server-overrides/"] {
        for e in report.entries.iter().filter(|e| !e.dir) {
            if let Some(rest) = e.path.strip_prefix(prefix)
                && !rest.is_empty()
            {
                map.insert(rest.to_string(), e.path.clone());
            }
        }
    }
    map.into_iter().map(|(to, from)| (from, to)).collect()
}

/// Modrinth CDN file URLs look like `https://cdn.modrinth.com/data/<project>/versions/<version>/<file>`
/// [Verified 2026-11-13]; anything else gives None.
pub fn modrinth_ids(url: &str) -> Option<(String, String)> {
    let rest = url.strip_prefix("https://cdn.modrinth.com/data/")?;
    let mut it = rest.split('/');
    let project = it.next()?;
    (it.next()? == "versions").then_some(())?;
    let version = it.next()?;
    let ok = |s: &str| !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_alphanumeric());
    (ok(project) && ok(version)).then(|| (project.to_string(), version.to_string()))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::io::{Cursor, Write};
    use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

    pub fn build(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut w = ZipWriter::new(Cursor::new(Vec::new()));
        let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        for (name, data) in entries {
            if name.ends_with('/') {
                w.add_directory(name.trim_end_matches('/'), opts).unwrap();
            } else {
                w.start_file(*name, opts).unwrap();
                w.write_all(data).unwrap();
            }
        }
        w.finish().unwrap().into_inner()
    }

    fn check(bytes: Vec<u8>) -> Result<Report, ArchiveError> {
        inspect(Cursor::new(bytes)).map(|(r, _)| r)
    }

    #[test]
    fn accepts_a_plain_world() {
        let r = check(build(&[("MyWorld/", b""), ("MyWorld/level.dat", b"x"), ("MyWorld/region/r.0.0.mca", b"y")])).unwrap();
        assert_eq!(r.entries.len(), 3);
        assert_eq!(find_level_dat(&r).unwrap(), "MyWorld");
        let r = check(build(&[("level.dat", b"x")])).unwrap();
        assert_eq!(find_level_dat(&r).unwrap(), "");
        let r = check(build(&[("a/level.dat", b"x"), ("b/level.dat", b"x")])).unwrap();
        assert!(find_level_dat(&r).is_err());
        let r = check(build(&[("a/b/c/d/level.dat", b"x")])).unwrap();
        assert!(find_level_dat(&r).is_err());
    }

    #[test]
    fn refuses_zip_slip() {
        assert!(matches!(check(build(&[("../evil.txt", b"x")])), Err(ArchiveError::BadPath(_))));
        assert!(matches!(check(build(&[("a/../../evil.txt", b"x")])), Err(ArchiveError::BadPath(_))));
        assert!(matches!(check(build(&[("/etc/cron.d/x", b"x")])), Err(ArchiveError::BadPath(_))));
        assert!(matches!(check(build(&[("a\\..\\b", b"x")])), Err(ArchiveError::BadPath(_))));
        assert!(matches!(check(build(&[("C:/x", b"x")])), Err(ArchiveError::BadPath(_))));
        assert!(matches!(check(build(&[("overrides/.h0/active", b"x")])), Err(ArchiveError::Reserved(_))));
    }

    #[test]
    fn refuses_symlinks() {
        let mut w = ZipWriter::new(Cursor::new(Vec::new()));
        w.add_symlink("link", "/etc/passwd", SimpleFileOptions::default()).unwrap();
        let bytes = w.finish().unwrap().into_inner();
        assert!(matches!(check(bytes), Err(ArchiveError::Symlink(_))));
    }

    #[test]
    fn refuses_bombs_counts_and_duplicates() {
        let zeros = vec![0u8; 4 * 1024 * 1024];
        assert!(matches!(check(build(&[("z.bin", &zeros)])), Err(ArchiveError::Bomb(_))));
        let names: Vec<String> = (0..MAX_ENTRIES + 1).map(|i| format!("f{i}")).collect();
        let entries: Vec<(&str, &[u8])> = names.iter().map(|n| (n.as_str(), &b""[..])).collect();
        assert_eq!(check(build(&entries)), Err(ArchiveError::TooManyEntries));
        // the same file under two spellings
        assert!(matches!(check(build(&[("a/b.txt", b"x"), ("a//b.txt", b"y")])), Err(ArchiveError::Duplicate(_))));
        assert!(matches!(check(b"not a zip".to_vec()), Err(ArchiveError::NotZip(_))));
    }

    pub fn index_json(files: serde_json::Value, deps: serde_json::Value) -> Vec<u8> {
        serde_json::to_vec(&serde_json::json!({
            "formatVersion": 1, "game": "minecraft", "versionId": "1.0", "name": "Pack",
            "files": files, "dependencies": deps,
        }))
        .unwrap()
    }

    fn file(path: &str, server: &str, url: &str) -> serde_json::Value {
        serde_json::json!({
            "path": path, "hashes": {"sha1": "a".repeat(40), "sha512": "b".repeat(128)},
            "env": {"client": "required", "server": server}, "downloads": [url], "fileSize": 10,
        })
    }

    #[test]
    fn mrpack_index_env_and_hosts() {
        let cdn = "https://cdn.modrinth.com/data/AANobbMI/versions/abc123/sodium.jar";
        let bytes = index_json(
            serde_json::json!([
                file("mods/a.jar", "required", cdn),
                file("mods/client-only.jar", "unsupported", cdn),
                file("mods/b.jar", "optional", "https://github.com/x/y/releases/download/1/b.jar"),
            ]),
            serde_json::json!({"minecraft": "1.21.4", "fabric-loader": "0.16.0"}),
        );
        let idx = parse_index(&bytes).unwrap();
        assert_eq!(pack_target(&idx), ("fabric".to_string(), Some("1.21.4".to_string())));
        let files = server_files(&idx).unwrap();
        assert_eq!(files.iter().map(|f| f.path.as_str()).collect::<Vec<_>>(), vec!["mods/a.jar", "mods/b.jar"]);
        assert_eq!(modrinth_ids(cdn), Some(("AANobbMI".to_string(), "abc123".to_string())));
        assert_eq!(modrinth_ids("https://github.com/x"), None);
        // a host Modrinth doesn't accept, http, traversal, .h0
        for bad in [
            file("mods/c.jar", "required", "https://evil.example/c.jar"),
            file("mods/c.jar", "required", "http://cdn.modrinth.com/c.jar"),
            file("../c.jar", "required", cdn),
            file(".h0/active", "required", cdn),
        ] {
            let idx = parse_index(&index_json(serde_json::json!([bad]), serde_json::json!({}))).unwrap();
            assert!(server_files(&idx).is_err());
        }
        let wrong = serde_json::to_vec(&serde_json::json!({"formatVersion": 2, "game": "minecraft", "versionId": "1", "name": "x"})).unwrap();
        assert!(parse_index(&wrong).is_err());
    }

    #[test]
    fn mrpack_overrides_order_and_index_read() {
        let idx = index_json(serde_json::json!([]), serde_json::json!({"minecraft": "1.21.4", "quilt-loader": "1"}));
        let bytes = build(&[
            ("modrinth.index.json", &idx),
            ("overrides/config/a.toml", b"client"),
            ("server-overrides/config/a.toml", b"server"),
            ("overrides/config/b.toml", b"b"),
        ]);
        let (report, mut z) = inspect(Cursor::new(bytes)).unwrap();
        let parsed = parse_index(&read_index(&mut z).unwrap()).unwrap();
        assert_eq!(pack_target(&parsed).0, "quilt");
        let o = overrides(&report);
        assert_eq!(
            o,
            vec![
                ("server-overrides/config/a.toml".to_string(), "config/a.toml".to_string()),
                ("overrides/config/b.toml".to_string(), "config/b.toml".to_string()),
            ]
        );
    }
}
