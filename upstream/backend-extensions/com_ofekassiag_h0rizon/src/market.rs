//! Marketplace providers (plan.md §29, Phase 8, extension v0.5): one normalized shape for Modrinth, Hangar
//! (PaperMC) and CurseForge, fetched server-side so the browser needs no provider in its CSP.
//!
//! The extension only *reads* provider APIs and hands back download candidates. Installing stays the SPA's
//! existing flow: core `files/pull` (Wings downloads the file), wait for the size, then core `files/fingerprint`
//! against the provider's hash. Every candidate this module returns has already passed the provider's download-host
//! allowlist, a safe file name and a hash; anything else is dropped with a reason.
//!
//! Provider facts [Verified 2026-11-13 against the live APIs unless noted]:
//! - Modrinth v2: `/v2/search` (facets), `/v2/project/{id}/version?loaders&game_versions`, files on
//!   `cdn.modrinth.com` with sha1 + sha512.
//! - Hangar v1: `/api/v1/projects?query&limit&offset&platform&version`, `/api/v1/projects/{slug}/versions?platform&
//!   platformVersion`, files on `hangarcdn.papermc.io` with sha256 (`externalUrl` set = hosted elsewhere = refused).
//! - CurseForge v1 [Unverified: needs an API key]: `/v1/mods/search`, `/v1/mods/{id}/files`, header `x-api-key`;
//!   `downloadUrl` is null when the author forbids third-party downloads (ToS), and such files are refused.
//!
//! - FTB and ATLauncher (modpacks only, no key): `market::ftb` and `market::atlauncher` [Verified 2026-11-26].
//!
//! v0.6 (catalog): category registry + sort (`categories`), project detail and author pages (`detail`), admin
//! featured rows and security flags (`curation`). Search hits gain provider, category, follows, dates, server side,
//! a gallery thumbnail and the license; versions gain the changelog and download count.

pub mod atlauncher;
pub mod categories;
pub mod curation;
pub mod detail;
pub mod engine;
pub mod known_deps;
pub mod ftb;
pub mod community;
pub mod presets;
pub mod recommend;
pub mod moderation;
pub mod showcase;
pub mod social;
pub mod trend;

pub use categories::{Category, Genre, InstallState, Sort, parse_genres};

use serde::{Deserialize, Serialize};
use std::time::Duration;
use utoipa::ToSchema;

pub const USER_AGENT: &str = "com.ofekassiag.h0rizon/0.9 (Calagopus extension; marketplace)";
pub const TIMEOUT: Duration = Duration::from_secs(8);
/// Hard cap on any provider response body (a Hangar page of 20 projects is ~110 kB).
pub const MAX_BODY: usize = 4 * 1024 * 1024;
pub const PAGE: u32 = 20;
pub const MAX_OFFSET: u32 = 9_000;
pub const MAX_VERSIONS: usize = 50;
/// Cap on a version changelog passed to the browser.
pub const MAX_CHANGELOG: usize = 20 * 1024;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum Provider {
    Modrinth,
    Hangar,
    CurseForge,
    /// Feed The Beast modpacks (modpack category only).
    Ftb,
    /// ATLauncher modpacks (modpack category only).
    Atlauncher,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Plugin,
    Mod,
}

impl Provider {
    pub const ALL: [Provider; 5] = [Provider::Modrinth, Provider::Hangar, Provider::CurseForge, Provider::Ftb, Provider::Atlauncher];

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "modrinth" => Some(Self::Modrinth),
            "hangar" => Some(Self::Hangar),
            "curseforge" => Some(Self::CurseForge),
            "ftb" => Some(Self::Ftb),
            "atlauncher" => Some(Self::Atlauncher),
            _ => None,
        }
    }

    pub fn id(self) -> &'static str {
        match self {
            Self::Modrinth => "modrinth",
            Self::Hangar => "hangar",
            Self::CurseForge => "curseforge",
            Self::Ftb => "ftb",
            Self::Atlauncher => "atlauncher",
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Modrinth => "Modrinth",
            Self::Hangar => "Hangar",
            Self::CurseForge => "CurseForge",
            Self::Ftb => "FTB",
            Self::Atlauncher => "ATLauncher",
        }
    }

    pub fn kinds(self) -> &'static [Kind] {
        match self {
            Self::Hangar => &[Kind::Plugin],
            // modpacks only: no v0.5 plugin/mod kind
            Self::Ftb | Self::Atlauncher => &[],
            _ => &[Kind::Plugin, Kind::Mod],
        }
    }

    /// Hosts a download URL may point at (https only). Anything else is refused.
    pub fn download_hosts(self) -> &'static [&'static str] {
        match self {
            Self::Modrinth => &["cdn.modrinth.com"],
            Self::Hangar => &["hangarcdn.papermc.io"],
            Self::CurseForge => &["edge.forgecdn.net", "mediafilez.forgecdn.net"],
            // [Verified 2026-11-26: the hosts in real FTB version manifests]
            Self::Ftb => &["files.feed-the-beast.com", "cdn.feed-the-beast.com", "edge.forgecdn.net"],
            // ATLauncher's own CDN (`download: server`, Configs.zip) plus the `direct` hosts its packs use
            Self::Atlauncher => &["download.nodecdn.net", "edge.forgecdn.net", "media.forgecdn.net", "mediafilez.forgecdn.net", "cdn.modrinth.com"],
        }
    }

    /// Panel-wide cap on real (uncached) requests per minute, below each provider's published limit.
    pub fn global_limit_per_min(self) -> u64 {
        match self {
            Self::Modrinth => 250, // Modrinth: 300/min per IP
            Self::Hangar => 100,
            Self::CurseForge => 100,
            // no published limit (responses say `max-age=300`); a search page hydrates up to 20 packs
            Self::Ftb => 200,
            // static JSON on a CDN: the pack list, then a few Configs.json per pack
            Self::Atlauncher => 120,
        }
    }
}

/* ---------------- normalized shapes (match frontend/src/lib/modrinth.ts) ---------------- */

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Hit {
    /// Id to pass to the versions route (Modrinth id, Hangar slug, CurseForge or FTB numeric id, ATLauncher safeName).
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub author: String,
    pub downloads: i64,
    pub icon_url: Option<String>,
    pub categories: Vec<String>,
    pub versions: Vec<String>,
    /// Link to the project page on the provider's site.
    pub page_url: Option<String>,
    // v0.6 (additive; `default` so v0.5 cache entries still deserialize)
    /// Provider id (`modrinth` | `hangar` | `curseforge` | `ftb` | `atlauncher`).
    #[serde(default)]
    pub provider: String,
    /// Registry category id (`plugin`, `mod`, `datapack`, ...).
    #[serde(default)]
    pub category: String,
    /// Followers (Modrinth), stars (Hangar); None for CurseForge.
    #[serde(default)]
    pub follows: Option<i64>,
    #[serde(default)]
    pub date_modified: Option<String>,
    #[serde(default)]
    pub date_created: Option<String>,
    /// `required` | `optional` | `unsupported` | `unknown` (Modrinth); `required` for Hangar plugins.
    #[serde(default)]
    pub server_side: Option<String>,
    /// Featured (else first) gallery image, https only.
    #[serde(default)]
    pub gallery_thumb: Option<String>,
    /// SPDX id or license name.
    #[serde(default)]
    pub license: Option<String>,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct SearchPage {
    pub hits: Vec<Hit>,
    pub total_hits: i64,
    pub offset: u32,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
/// No `skip_serializing_if`: the panel cache stores values as MessagePack arrays, so a left-out field shifts or
/// shortens the array and every cached read fails (PITFALLS "MessagePack cache").
pub struct Hashes {
    pub sha512: Option<String>,
    pub sha256: Option<String>,
    pub sha1: Option<String>,
    /// CurseForge (algo 2) and ATLauncher give md5; only used when neither sha512 nor sha1 is known.
    pub md5: Option<String>,
}

/// A digest Wings can fingerprint a file with (`files/fingerprints?algorithm=`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HashAlgo {
    Sha512,
    Sha1,
    Md5,
}

impl Hashes {
    /// The digest a downloaded file is verified with: sha512 › sha1 › md5 (sha256 is never checked on a server).
    pub fn preferred(&self) -> Option<(HashAlgo, &str)> {
        self.sha512
            .as_deref()
            .map(|h| (HashAlgo::Sha512, h))
            .or_else(|| self.sha1.as_deref().map(|h| (HashAlgo::Sha1, h)))
            .or_else(|| self.md5.as_deref().map(|h| (HashAlgo::Md5, h)))
    }
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct VersionFile {
    pub url: String,
    pub filename: String,
    pub size: i64,
    pub primary: bool,
    pub hashes: Hashes,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Dependency {
    pub project_id: Option<String>,
    pub version_id: Option<String>,
    /// `required` | `optional` | `incompatible` | `embedded`.
    pub dependency_type: String,
    /// Display name when the provider gives one (Hangar, which often links outside Hangar).
    pub name: Option<String>,
    /// Why it is needed, only for entries from our own list (`source = "known"`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    /// `known` = added from H0rizon's list of requirements a provider can't express (see `market::known_deps`);
    /// absent = the provider said so.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    /// Where to get it when it isn't on the provider (https only, from our own list).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Version {
    pub id: String,
    pub name: String,
    pub version_number: String,
    /// `release` | `beta` | `alpha`.
    pub version_type: String,
    pub game_versions: Vec<String>,
    pub loaders: Vec<String>,
    pub date_published: Option<String>,
    /// Installable files only (allowlisted host, safe name, hash present). Empty = see `unavailable`.
    pub files: Vec<VersionFile>,
    pub dependencies: Vec<Dependency>,
    /// Why nothing is installable (hosted elsewhere, author forbids downloads...), when `files` is empty.
    pub unavailable: Option<String>,
    /// v0.6: raw markdown (Modrinth, Hangar), capped at 20 KB; None for CurseForge (needs a call per file).
    #[serde(default)]
    pub changelog: Option<String>,
    /// v0.6: downloads of this version, when the provider gives them.
    #[serde(default)]
    pub downloads: Option<i64>,
}

/* ---------------- input validation ---------------- */

pub const PLUGIN_LOADERS: &[&str] = &["paper", "purpur", "spigot", "bukkit", "folia", "velocity", "waterfall", "bungeecord"];
pub const MOD_LOADERS: &[&str] = &["fabric", "forge", "neoforge", "quilt"];

pub fn clean_query(q: &str) -> Option<String> {
    let q = q.trim();
    (q.chars().count() <= 100 && !q.chars().any(char::is_control)).then(|| q.to_string())
}

pub fn valid_game_version(v: &str) -> bool {
    !v.is_empty() && v.len() <= 32 && v.bytes().all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

/// Comma-separated loaders, each from the allowlist for the kind; at most 8.
pub fn parse_loaders(raw: &str, kind: Kind) -> Option<Vec<String>> {
    parse_loaders_for(raw, Category::from_kind(kind))
}

/// Comma-separated loaders, each from the category's allowlist ([`Category::loaders`]); at most 8.
pub fn parse_loaders_for(raw: &str, category: Category) -> Option<Vec<String>> {
    let allowed = category.loaders();
    let list: Vec<String> = raw.split(',').map(str::trim).filter(|s| !s.is_empty()).map(str::to_ascii_lowercase).collect();
    (list.len() <= 8 && list.iter().all(|l| allowed.contains(&l.as_str()))).then_some(list)
}

pub fn valid_project_id(p: Provider, id: &str) -> bool {
    match p {
        Provider::CurseForge | Provider::Ftb => !id.is_empty() && id.len() <= 12 && id.bytes().all(|b| b.is_ascii_digit()),
        // the pack's safeName (name without non-alphanumerics): what ATLauncher's own URLs use
        Provider::Atlauncher => !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric()),
        _ => !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.".contains(&b)),
    }
}

/// Same rules as the SPA's `validateName`: one path segment, no control chars, not `.`/`..`, ≤255 bytes.
pub fn safe_filename(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 255
        && name == name.trim()
        && name != "."
        && name != ".."
        && !name.contains(['/', '\\'])
        && !name.chars().any(char::is_control)
}

pub fn allowed_url(p: Provider, url: &str) -> bool {
    let Ok(u) = reqwest::Url::parse(url) else { return false };
    u.scheme() == "https"
        && u.port().is_none()
        && u.username().is_empty()
        && u.password().is_none()
        && u.host_str().is_some_and(|h| p.download_hosts().contains(&h))
}

/// An image or link URL that is safe to hand to the browser: https, a host, no credentials, ≤ 2048 bytes.
pub fn safe_https(url: Option<&str>) -> Option<String> {
    let url = url?.trim();
    if url.is_empty() || url.len() > 2048 {
        return None;
    }
    let u = reqwest::Url::parse(url).ok()?;
    (u.scheme() == "https" && u.host_str().is_some_and(|h| !h.is_empty()) && u.username().is_empty() && u.password().is_none())
        .then(|| u.to_string())
}

/// Truncate to at most `max` bytes on a char boundary.
pub fn cap_str(mut s: String, max: usize) -> String {
    if s.len() > max {
        let mut end = max;
        while !s.is_char_boundary(end) {
            end -= 1;
        }
        s.truncate(end);
    }
    s
}

/// Category check on top of [`vet_file`]: drop files whose name doesn't fit the category (a `.jar` offered as a
/// data pack, a `.zip` as a Modrinth modpack) and say why when nothing is left.
pub fn restrict_files(versions: Vec<Version>, category: Category, p: Provider) -> Vec<Version> {
    versions
        .into_iter()
        .map(|mut v| {
            let before = v.files.len();
            v.files.retain(|f| category.file_allowed(p, &f.filename));
            if before > 0 && v.files.is_empty() {
                v.unavailable = Some(format!("This version has no {} file.", category.id()));
            }
            v
        })
        .collect()
}

/// Search options beyond the v0.5 arguments.
#[derive(Clone, Copy, Debug)]
pub struct SearchOpts<'a> {
    pub category: Category,
    pub loaders: &'a [String],
    pub game_version: Option<&'a str>,
    pub offset: u32,
    pub sort: Option<Sort>,
    pub server_side: bool,
    pub limit: u32,
    /// v1.3: genres, OR-ed ([`Genre`]); a provider without a tag for any of them is skipped by the route.
    pub genres: &'a [Genre],
}

impl<'a> SearchOpts<'a> {
    pub fn new(category: Category, loaders: &'a [String], game_version: Option<&'a str>, offset: u32) -> Self {
        Self { category, loaders, game_version, offset, sort: None, server_side: false, limit: PAGE, genres: &[] }
    }

    /// The picked genres' tags for this provider.
    pub fn genre_tags(&self, p: Provider) -> Vec<&'static str> {
        self.genres.iter().filter_map(|g| g.tag(p)).collect()
    }
}

fn hex_len(s: &Option<String>, n: usize) -> Option<String> {
    s.as_ref().map(|x| x.to_ascii_lowercase()).filter(|x| x.len() == n && x.bytes().all(|b| b.is_ascii_hexdigit()))
}

/// Keep a file only if it is safe to hand to Wings; returns the reason otherwise.
pub fn vet_file(p: Provider, f: VersionFile) -> Result<VersionFile, &'static str> {
    if !allowed_url(p, &f.url) {
        return Err("The download is not hosted on the provider's own servers.");
    }
    if !safe_filename(&f.filename) {
        return Err("The file name is not safe.");
    }
    if f.size <= 0 || f.size > 512 * 1024 * 1024 {
        return Err("The file size is missing or too large.");
    }
    let hashes = Hashes {
        sha512: hex_len(&f.hashes.sha512, 128),
        sha256: hex_len(&f.hashes.sha256, 64),
        sha1: hex_len(&f.hashes.sha1, 40),
        md5: hex_len(&f.hashes.md5, 32),
    };
    if hashes.sha512.is_none() && hashes.sha256.is_none() && hashes.sha1.is_none() && hashes.md5.is_none() {
        return Err("The provider gave no checksum for this file.");
    }
    Ok(VersionFile { hashes, ..f })
}

/* ---------------- Modrinth ---------------- */

pub mod modrinth {
    use super::*;

    pub const API: &str = "https://api.modrinth.com/v2";

    pub fn search_url(q: &str, kind: Kind, loaders: &[String], game_version: Option<&str>, offset: u32) -> String {
        search_url_opts(q, &SearchOpts::new(Category::from_kind(kind), loaders, game_version, offset))
    }

    /// `/v2/search` with facets for the category, loaders, version and (optionally) `server_side` required or
    /// optional [Verified 2026-11-13].
    pub fn search_url_opts(q: &str, o: &SearchOpts) -> String {
        let mut facets: Vec<Vec<String>> = vec![vec![format!("project_type:{}", o.category.modrinth_type().unwrap_or("mod"))]];
        if !o.loaders.is_empty() {
            facets.push(o.loaders.iter().map(|l| format!("categories:{l}")).collect());
        }
        let genres = o.genre_tags(Provider::Modrinth);
        if !genres.is_empty() {
            facets.push(genres.iter().map(|t| format!("categories:{t}")).collect());
        }
        if let Some(v) = o.game_version {
            facets.push(vec![format!("versions:{v}")]);
        }
        if o.server_side {
            facets.push(vec!["server_side:required".into(), "server_side:optional".into()]);
        }
        let index = match o.sort {
            Some(s) => s.modrinth(),
            None if q.is_empty() => "downloads",
            None => "relevance",
        };
        let mut u = reqwest::Url::parse(&format!("{API}/search")).expect("static url");
        u.query_pairs_mut()
            .append_pair("query", q)
            .append_pair("facets", &serde_json::to_string(&facets).unwrap_or_default())
            .append_pair("limit", &o.limit.to_string())
            .append_pair("offset", &o.offset.to_string())
            .append_pair("index", index);
        u.to_string()
    }

    /// Versions for a category: with no loader given, data packs and resource packs filter on their own loader
    /// so a project that is also a mod only lists pack files.
    pub fn versions_url_for(id: &str, category: Category, loaders: &[String], game_version: Option<&str>) -> String {
        if loaders.is_empty() && !category.modrinth_default_loaders().is_empty() {
            let l: Vec<String> = category.modrinth_default_loaders().iter().map(|s| s.to_string()).collect();
            return versions_url(id, &l, game_version);
        }
        versions_url(id, loaders, game_version)
    }

    pub fn versions_url(id: &str, loaders: &[String], game_version: Option<&str>) -> String {
        let mut u = reqwest::Url::parse(&format!("{API}/project/{id}/version")).expect("validated id");
        {
            let mut q = u.query_pairs_mut();
            if !loaders.is_empty() {
                q.append_pair("loaders", &serde_json::to_string(loaders).unwrap_or_default());
            }
            if let Some(v) = game_version {
                q.append_pair("game_versions", &serde_json::to_string(&[v]).unwrap_or_default());
            }
        }
        u.to_string()
    }

    #[derive(Deserialize)]
    struct RawSearch {
        #[serde(default)]
        hits: Vec<RawHit>,
        #[serde(default)]
        total_hits: i64,
    }
    #[derive(Deserialize)]
    struct RawHit {
        project_id: String,
        #[serde(default)]
        slug: String,
        #[serde(default)]
        title: String,
        #[serde(default)]
        description: String,
        #[serde(default)]
        author: String,
        #[serde(default)]
        downloads: i64,
        icon_url: Option<String>,
        #[serde(default)]
        project_type: String,
        #[serde(default)]
        categories: Vec<String>,
        #[serde(default)]
        versions: Vec<String>,
        follows: Option<i64>,
        date_created: Option<String>,
        date_modified: Option<String>,
        server_side: Option<String>,
        license: Option<String>,
        featured_gallery: Option<String>,
        #[serde(default)]
        gallery: Vec<String>,
    }

    /// Category for a Modrinth `project_type` (data packs are often typed `mod`, so callers pass the category
    /// they searched for when they know it).
    pub fn category_of(project_type: &str, loaders: &[String]) -> Category {
        match Category::parse(project_type) {
            Some(Category::Mod)
                if !loaders.is_empty()
                    && loaders.iter().all(|l| PLUGIN_LOADERS.contains(&l.as_str()) || l == "datapack" || l == "minecraft")
                    && loaders.iter().any(|l| PLUGIN_LOADERS.contains(&l.as_str())) =>
            {
                Category::Plugin
            }
            Some(c) => c,
            None => Category::Mod,
        }
    }

    pub fn parse_search(body: &[u8], offset: u32) -> anyhow::Result<SearchPage> {
        parse_search_in(body, offset, None)
    }

    pub fn parse_search_in(body: &[u8], offset: u32, category: Option<Category>) -> anyhow::Result<SearchPage> {
        let raw: RawSearch = serde_json::from_slice(body)?;
        Ok(SearchPage {
            hits: raw
                .hits
                .into_iter()
                .map(|h| Hit {
                    page_url: Some(format!(
                        "https://modrinth.com/{}/{}",
                        if h.project_type.is_empty() { "project" } else { &h.project_type },
                        if h.slug.is_empty() { &h.project_id } else { &h.slug }
                    )),
                    category: category.unwrap_or_else(|| category_of(&h.project_type, &[])).id().into(),
                    provider: Provider::Modrinth.id().into(),
                    project_id: h.project_id,
                    slug: h.slug,
                    title: h.title,
                    description: h.description,
                    author: h.author,
                    downloads: h.downloads,
                    icon_url: safe_https(h.icon_url.as_deref()),
                    categories: h.categories,
                    versions: h.versions,
                    follows: h.follows,
                    date_created: h.date_created,
                    date_modified: h.date_modified,
                    server_side: h.server_side,
                    gallery_thumb: safe_https(h.featured_gallery.as_deref().or(h.gallery.first().map(String::as_str))),
                    license: h.license.filter(|l| !l.is_empty()),
                })
                .collect(),
            total_hits: raw.total_hits,
            offset,
        })
    }

    #[derive(Deserialize)]
    struct RawVersion {
        id: String,
        #[serde(default)]
        name: String,
        #[serde(default)]
        version_number: String,
        #[serde(default)]
        version_type: String,
        #[serde(default)]
        game_versions: Vec<String>,
        #[serde(default)]
        loaders: Vec<String>,
        date_published: Option<String>,
        #[serde(default)]
        files: Vec<RawFile>,
        #[serde(default)]
        dependencies: Vec<RawDep>,
        changelog: Option<String>,
        downloads: Option<i64>,
    }
    #[derive(Deserialize)]
    struct RawFile {
        url: String,
        filename: String,
        #[serde(default)]
        size: i64,
        #[serde(default)]
        primary: bool,
        #[serde(default)]
        hashes: Hashes,
    }
    #[derive(Deserialize)]
    struct RawDep {
        project_id: Option<String>,
        version_id: Option<String>,
        #[serde(default)]
        dependency_type: String,
    }

    pub fn parse_versions(body: &[u8]) -> anyhow::Result<Vec<Version>> {
        let raw: Vec<RawVersion> = serde_json::from_slice(body)?;
        Ok(raw
            .into_iter()
            .take(MAX_VERSIONS)
            .map(|v| {
                // Modrinth marks one file primary; fall back to the first
                let pick = v.files.iter().position(|f| f.primary).unwrap_or(0);
                let mut why = None;
                let files = v
                    .files
                    .into_iter()
                    .enumerate()
                    .filter(|(i, _)| *i == pick)
                    .filter_map(|(_, f)| {
                        match vet_file(
                            Provider::Modrinth,
                            VersionFile { url: f.url, filename: f.filename, size: f.size, primary: true, hashes: f.hashes },
                        ) {
                            Ok(f) => Some(f),
                            Err(e) => {
                                why = Some(e.to_string());
                                None
                            }
                        }
                    })
                    .collect::<Vec<_>>();
                Version {
                    unavailable: if files.is_empty() { why.or_else(|| Some("This version has no files.".into())) } else { None },
                    id: v.id,
                    name: v.name,
                    version_number: v.version_number,
                    version_type: if v.version_type.is_empty() { "release".into() } else { v.version_type },
                    game_versions: v.game_versions,
                    loaders: v.loaders,
                    date_published: v.date_published,
                    files,
                    changelog: v.changelog.filter(|c| !c.trim().is_empty()).map(|c| cap_str(c, MAX_CHANGELOG)),
                    downloads: v.downloads,
                    dependencies: v
                        .dependencies
                        .into_iter()
                        .map(|d| Dependency {
                            project_id: d.project_id,
                            version_id: d.version_id,
                            dependency_type: d.dependency_type,
                            name: None,
                            ..Default::default()
                        })
                        .collect(),
                }
            })
            .collect())
    }
}

/* ---------------- Hangar ---------------- */

pub mod hangar {
    use super::*;
    use std::collections::BTreeMap;

    pub const API: &str = "https://hangar.papermc.io/api/v1";

    /// Hangar platform for our loader names: Paper covers Paper-API servers (Purpur, Folia, Spigot-compatible).
    pub fn platform(loaders: &[String]) -> &'static str {
        if loaders.iter().any(|l| l == "velocity") {
            "VELOCITY"
        } else if loaders.iter().any(|l| l == "waterfall" || l == "bungeecord") {
            "WATERFALL"
        } else {
            "PAPER"
        }
    }

    pub fn search_url(q: &str, loaders: &[String], game_version: Option<&str>, offset: u32) -> String {
        search_url_opts(q, &SearchOpts::new(Category::Plugin, loaders, game_version, offset))
    }

    /// `/api/v1/projects` (plugins only; Hangar has no server-side flag, everything is server-side).
    pub fn search_url_opts(q: &str, o: &SearchOpts) -> String {
        let mut u = reqwest::Url::parse(&format!("{API}/projects")).expect("static url");
        {
            let mut p = u.query_pairs_mut();
            p.append_pair("limit", &o.limit.to_string())
                .append_pair("offset", &o.offset.to_string())
                .append_pair("platform", platform(o.loaders));
            if !q.is_empty() {
                p.append_pair("query", q);
            }
            let sort = match o.sort {
                Some(s) => s.hangar(),
                None if q.is_empty() => Some("-downloads"),
                None => None,
            };
            if let Some(s) = sort {
                p.append_pair("sort", s);
            }
            if let Some(v) = o.game_version {
                p.append_pair("version", v);
            }
            for t in o.genre_tags(Provider::Hangar) {
                p.append_pair("category", t);
            }
        }
        u.to_string()
    }

    /// Projects owned by a user or organization [Verified 2026-11-13: `owner=` filters, count = projectCount].
    pub fn owner_projects_url(owner: &str) -> String {
        let mut u = reqwest::Url::parse(&format!("{API}/projects")).expect("static url");
        u.query_pairs_mut()
            .append_pair("limit", "25")
            .append_pair("offset", "0")
            .append_pair("owner", owner)
            .append_pair("sort", "-downloads");
        u.to_string()
    }

    pub fn versions_url(slug: &str, loaders: &[String], game_version: Option<&str>) -> String {
        let mut u = reqwest::Url::parse(&format!("{API}/projects/{slug}/versions")).expect("validated slug");
        {
            let mut p = u.query_pairs_mut();
            p.append_pair("limit", &MAX_VERSIONS.to_string())
                .append_pair("offset", "0")
                .append_pair("platform", platform(loaders));
            if let Some(v) = game_version {
                p.append_pair("platformVersion", v);
            }
        }
        u.to_string()
    }

    #[derive(Deserialize)]
    struct Pagination {
        #[serde(default)]
        count: i64,
    }
    #[derive(Deserialize)]
    struct RawSearch {
        pagination: Pagination,
        #[serde(default)]
        result: Vec<RawProject>,
    }
    #[derive(Deserialize)]
    struct Namespace {
        owner: String,
        slug: String,
    }
    #[derive(Deserialize, Default)]
    struct Stats {
        #[serde(default)]
        downloads: i64,
        stars: Option<i64>,
    }
    #[derive(Deserialize, Default)]
    struct License {
        name: Option<String>,
        #[serde(rename = "type")]
        kind: Option<String>,
    }
    #[derive(Deserialize, Default)]
    struct Settings {
        #[serde(default)]
        license: License,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawProject {
        name: String,
        namespace: Namespace,
        #[serde(default)]
        stats: Stats,
        #[serde(default)]
        category: String,
        #[serde(default)]
        description: String,
        avatar_url: Option<String>,
        #[serde(default)]
        supported_platforms: BTreeMap<String, Vec<String>>,
        created_at: Option<String>,
        last_updated: Option<String>,
        #[serde(default)]
        settings: Settings,
    }

    pub fn parse_search(body: &[u8], offset: u32) -> anyhow::Result<SearchPage> {
        let raw: RawSearch = serde_json::from_slice(body)?;
        Ok(SearchPage {
            hits: raw
                .result
                .into_iter()
                .map(|p| {
                    let mut categories: Vec<String> = p.supported_platforms.keys().map(|k| k.to_ascii_lowercase()).collect();
                    if !p.category.is_empty() {
                        categories.push(p.category.clone());
                    }
                    let mut versions: Vec<String> = p.supported_platforms.into_values().flatten().collect();
                    versions.sort();
                    versions.dedup();
                    let license = p.settings.license.name.filter(|n| !n.is_empty()).or(p.settings.license.kind.filter(|n| !n.is_empty()));
                    Hit {
                        page_url: Some(format!("https://hangar.papermc.io/{}/{}", p.namespace.owner, p.namespace.slug)),
                        project_id: p.namespace.slug.clone(),
                        slug: p.namespace.slug,
                        title: p.name,
                        description: p.description,
                        author: p.namespace.owner,
                        downloads: p.stats.downloads,
                        icon_url: safe_https(p.avatar_url.as_deref()),
                        categories,
                        versions,
                        provider: Provider::Hangar.id().into(),
                        category: Category::Plugin.id().into(),
                        follows: p.stats.stars,
                        date_created: p.created_at,
                        date_modified: p.last_updated,
                        server_side: Some("required".into()),
                        gallery_thumb: None,
                        license,
                    }
                })
                .collect(),
            total_hits: raw.pagination.count,
            offset,
        })
    }

    #[derive(Deserialize)]
    struct RawVersions {
        #[serde(default)]
        result: Vec<RawVersion>,
    }
    #[derive(Deserialize, Default)]
    struct Channel {
        #[serde(default)]
        name: String,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct FileInfo {
        name: String,
        #[serde(default)]
        size_bytes: i64,
        sha256_hash: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Download {
        file_info: Option<FileInfo>,
        external_url: Option<String>,
        download_url: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct PluginDep {
        name: String,
        project_id: Option<serde_json::Value>,
        #[serde(default)]
        required: bool,
    }
    #[derive(Deserialize, Default)]
    #[serde(rename_all = "camelCase")]
    struct VersionStats {
        total_downloads: Option<i64>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawVersion {
        id: serde_json::Value,
        name: String,
        created_at: Option<String>,
        description: Option<String>,
        #[serde(default)]
        stats: VersionStats,
        #[serde(default)]
        channel: Channel,
        #[serde(default)]
        downloads: BTreeMap<String, Download>,
        #[serde(default)]
        platform_dependencies: BTreeMap<String, Vec<String>>,
        #[serde(default)]
        plugin_dependencies: BTreeMap<String, Vec<PluginDep>>,
    }

    fn channel_type(c: &str) -> &'static str {
        let c = c.to_ascii_lowercase();
        if c.contains("alpha") || c.contains("snapshot") || c.contains("dev") {
            "alpha"
        } else if c.contains("beta") || c.contains("pre") || c.contains("rc") {
            "beta"
        } else {
            "release"
        }
    }

    pub fn parse_versions(body: &[u8], platform: &str) -> anyhow::Result<Vec<Version>> {
        let raw: RawVersions = serde_json::from_slice(body)?;
        Ok(raw
            .result
            .into_iter()
            .take(MAX_VERSIONS)
            .map(|mut v| {
                let id = match &v.id {
                    serde_json::Value::String(s) => s.clone(),
                    other => other.to_string(),
                };
                let mut why = None;
                let files: Vec<VersionFile> = match v.downloads.remove(platform) {
                    None => {
                        why = Some(format!("No {} download for this version.", platform.to_ascii_lowercase()));
                        vec![]
                    }
                    Some(d) if d.download_url.is_none() || d.external_url.is_some() => {
                        why = Some("This version is hosted outside Hangar; download it from the project page.".into());
                        vec![]
                    }
                    Some(d) => match d.file_info {
                        None => {
                            why = Some("Hangar gave no file details for this version.".into());
                            vec![]
                        }
                        Some(fi) => match vet_file(
                            Provider::Hangar,
                            VersionFile {
                                url: d.download_url.unwrap_or_default(),
                                filename: fi.name,
                                size: fi.size_bytes,
                                primary: true,
                                hashes: Hashes { sha256: fi.sha256_hash, ..Default::default() },
                            },
                        ) {
                            Ok(f) => vec![f],
                            Err(e) => {
                                why = Some(e.into());
                                vec![]
                            }
                        },
                    },
                };
                Version {
                    unavailable: why,
                    version_type: channel_type(&v.channel.name).into(),
                    version_number: v.name.clone(),
                    name: v.name,
                    id,
                    game_versions: v.platform_dependencies.remove(platform).unwrap_or_default(),
                    loaders: vec![platform.to_ascii_lowercase()],
                    date_published: v.created_at,
                    files,
                    changelog: v.description.filter(|c| !c.trim().is_empty()).map(|c| cap_str(c, MAX_CHANGELOG)),
                    downloads: v.stats.total_downloads,
                    dependencies: v
                        .plugin_dependencies
                        .remove(platform)
                        .unwrap_or_default()
                        .into_iter()
                        .map(|d| Dependency {
                            project_id: d.project_id.map(|p| match p {
                                serde_json::Value::String(s) => s,
                                other => other.to_string(),
                            }),
                            version_id: None,
                            dependency_type: if d.required { "required" } else { "optional" }.into(),
                            name: Some(d.name),
                            ..Default::default()
                        })
                        .collect(),
                }
            })
            .collect())
    }
}

/* ---------------- CurseForge ---------------- */

pub mod curseforge {
    use super::*;

    pub const API: &str = "https://api.curseforge.com/v1";
    /// Minecraft's game id; class ids: 5 = Bukkit plugins, 6 = mods [Unverified: CurseForge docs, no key here].
    pub const GAME_MINECRAFT: u32 = 432;

    pub fn class_id(kind: Kind) -> u32 {
        match kind {
            Kind::Plugin => 5,
            Kind::Mod => 6,
        }
    }

    /// `modLoaderType`: 1 Forge, 4 Fabric, 5 Quilt, 6 NeoForge (only for mods, first matching loader).
    pub fn loader_type(kind: Kind, loaders: &[String]) -> Option<u32> {
        if kind != Kind::Mod {
            return None;
        }
        loaders.iter().find_map(|l| match l.as_str() {
            "forge" => Some(1),
            "fabric" => Some(4),
            "quilt" => Some(5),
            "neoforge" => Some(6),
            _ => None,
        })
    }

    /// Loader filter for categories that run on a mod loader (mods, modpacks).
    pub fn loader_type_for(category: Category, loaders: &[String]) -> Option<u32> {
        match category {
            Category::Mod | Category::Modpack => loader_type(Kind::Mod, loaders),
            _ => None,
        }
    }

    pub fn search_url(q: &str, kind: Kind, loaders: &[String], game_version: Option<&str>, offset: u32) -> String {
        search_url_opts(q, &SearchOpts::new(Category::from_kind(kind), loaders, game_version, offset))
    }

    /// `/v1/mods/search` [Unverified: needs a key]. Unknown classes fall back to mods (never reached: the route
    /// only allows categories the registry lists for CurseForge).
    pub fn search_url_opts(q: &str, o: &SearchOpts) -> String {
        let mut u = reqwest::Url::parse(&format!("{API}/mods/search")).expect("static url");
        {
            let mut p = u.query_pairs_mut();
            p.append_pair("gameId", &GAME_MINECRAFT.to_string())
                .append_pair("classId", &o.category.curseforge_class().unwrap_or(6).to_string())
                .append_pair("index", &o.offset.to_string())
                .append_pair("pageSize", &o.limit.to_string())
                .append_pair("sortField", &o.sort.map(Sort::curseforge).unwrap_or(2).to_string())
                .append_pair("sortOrder", "desc");
            if !q.is_empty() {
                p.append_pair("searchFilter", q);
            }
            if let Some(v) = o.game_version {
                p.append_pair("gameVersion", v);
            }
            if let Some(t) = loader_type_for(o.category, o.loaders) {
                p.append_pair("modLoaderType", &t.to_string());
            }
        }
        u.to_string()
    }

    pub fn files_url(id: &str, kind: Kind, loaders: &[String], game_version: Option<&str>) -> String {
        files_url_for(id, Category::from_kind(kind), loaders, game_version)
    }

    pub fn files_url_for(id: &str, category: Category, loaders: &[String], game_version: Option<&str>) -> String {
        let mut u = reqwest::Url::parse(&format!("{API}/mods/{id}/files")).expect("validated id");
        {
            let mut p = u.query_pairs_mut();
            p.append_pair("pageSize", &MAX_VERSIONS.to_string()).append_pair("index", "0");
            if let Some(v) = game_version {
                p.append_pair("gameVersion", v);
            }
            if let Some(t) = loader_type_for(category, loaders) {
                p.append_pair("modLoaderType", &t.to_string());
            }
        }
        u.to_string()
    }

    #[derive(Deserialize, Default)]
    #[serde(rename_all = "camelCase")]
    struct Pagination {
        #[serde(default)]
        total_count: i64,
    }
    #[derive(Deserialize)]
    struct RawSearch {
        #[serde(default)]
        data: Vec<RawMod>,
        #[serde(default)]
        pagination: Pagination,
    }
    #[derive(Deserialize)]
    struct Author {
        name: String,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Logo {
        thumbnail_url: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Links {
        website_url: Option<String>,
    }
    #[derive(Deserialize)]
    struct RawCategory {
        name: String,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct LatestIndex {
        game_version: String,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Screenshot {
        thumbnail_url: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawMod {
        id: i64,
        #[serde(default)]
        slug: String,
        #[serde(default)]
        name: String,
        #[serde(default)]
        summary: String,
        #[serde(default)]
        download_count: f64,
        #[serde(default)]
        authors: Vec<Author>,
        logo: Option<Logo>,
        links: Option<Links>,
        #[serde(default)]
        categories: Vec<RawCategory>,
        #[serde(default)]
        latest_files_indexes: Vec<LatestIndex>,
        /// false = the author forbids third-party downloads.
        allow_mod_distribution: Option<bool>,
        class_id: Option<i64>,
        date_created: Option<String>,
        date_modified: Option<String>,
        #[serde(default)]
        screenshots: Vec<Screenshot>,
    }

    pub fn parse_search(body: &[u8], offset: u32) -> anyhow::Result<SearchPage> {
        parse_search_in(body, offset, None)
    }

    pub fn parse_search_in(body: &[u8], offset: u32, category: Option<Category>) -> anyhow::Result<SearchPage> {
        let raw: RawSearch = serde_json::from_slice(body)?;
        Ok(SearchPage {
            hits: raw
                .data
                .into_iter()
                // a project whose author forbids third-party downloads can never be installed here
                .filter(|m| m.allow_mod_distribution != Some(false))
                .map(|m| {
                    let mut versions: Vec<String> = m.latest_files_indexes.into_iter().map(|i| i.game_version).collect();
                    versions.sort();
                    versions.dedup();
                    let cat = category.or_else(|| m.class_id.and_then(Category::from_curseforge_class)).unwrap_or(Category::Mod);
                    Hit {
                        project_id: m.id.to_string(),
                        slug: m.slug,
                        title: m.name,
                        description: m.summary,
                        author: m.authors.into_iter().next().map(|a| a.name).unwrap_or_default(),
                        downloads: m.download_count as i64,
                        icon_url: safe_https(m.logo.and_then(|l| l.thumbnail_url).as_deref()),
                        categories: m.categories.into_iter().map(|c| c.name).collect(),
                        versions,
                        page_url: safe_https(m.links.and_then(|l| l.website_url).as_deref()),
                        provider: Provider::CurseForge.id().into(),
                        category: cat.id().into(),
                        follows: None,
                        date_created: m.date_created,
                        date_modified: m.date_modified,
                        server_side: None,
                        gallery_thumb: safe_https(m.screenshots.into_iter().find_map(|s| s.thumbnail_url).as_deref()),
                        license: None,
                    }
                })
                .collect(),
            total_hits: raw.pagination.total_count,
            offset,
        })
    }

    #[derive(Deserialize)]
    struct RawFiles {
        #[serde(default)]
        data: Vec<RawFile>,
    }
    #[derive(Deserialize)]
    struct RawHash {
        value: String,
        algo: i64,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawDep {
        mod_id: i64,
        relation_type: i64,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawFile {
        id: i64,
        #[serde(default)]
        display_name: String,
        file_name: String,
        #[serde(default)]
        release_type: i64,
        file_date: Option<String>,
        #[serde(default)]
        file_length: i64,
        download_url: Option<String>,
        #[serde(default)]
        game_versions: Vec<String>,
        #[serde(default)]
        hashes: Vec<RawHash>,
        #[serde(default = "yes")]
        is_available: bool,
        #[serde(default)]
        dependencies: Vec<RawDep>,
        download_count: Option<f64>,
    }
    fn yes() -> bool {
        true
    }

    pub fn parse_files(body: &[u8]) -> anyhow::Result<Vec<Version>> {
        let raw: RawFiles = serde_json::from_slice(body)?;
        Ok(raw
            .data
            .into_iter()
            .take(MAX_VERSIONS)
            .map(|f| {
                // CurseForge mixes loader names into gameVersions ("Fabric", "1.20.1", "Java 17")
                let (loaders, game_versions): (Vec<String>, Vec<String>) = f
                    .game_versions
                    .into_iter()
                    .filter(|g| !g.starts_with("Java"))
                    .partition(|g| g.chars().next().is_some_and(|c| c.is_ascii_alphabetic()));
                // HashAlgo 1 = Sha1, 2 = Md5 [Verified: docs.curseforge.com/rest-api FileHash, 2026-11-26]
                let sha1 = f.hashes.iter().find(|h| h.algo == 1).map(|h| h.value.clone());
                let md5 = f.hashes.iter().find(|h| h.algo == 2).map(|h| h.value.clone());
                let mut why = None;
                let files = match (f.is_available, f.download_url) {
                    (false, _) => {
                        why = Some("CurseForge lists this file as unavailable.".to_string());
                        vec![]
                    }
                    (true, None) => {
                        why = Some("The author doesn't allow downloads outside CurseForge.".to_string());
                        vec![]
                    }
                    (true, Some(url)) => match vet_file(
                        Provider::CurseForge,
                        VersionFile {
                            url,
                            filename: f.file_name.clone(),
                            size: f.file_length,
                            primary: true,
                            hashes: Hashes { sha1, md5, ..Default::default() },
                        },
                    ) {
                        Ok(v) => vec![v],
                        Err(e) => {
                            why = Some(e.into());
                            vec![]
                        }
                    },
                };
                Version {
                    unavailable: why,
                    id: f.id.to_string(),
                    name: if f.display_name.is_empty() { f.file_name.clone() } else { f.display_name },
                    version_number: f.file_name,
                    version_type: match f.release_type {
                        2 => "beta",
                        3 => "alpha",
                        _ => "release",
                    }
                    .into(),
                    game_versions,
                    loaders: loaders.into_iter().map(|l| l.to_ascii_lowercase()).collect(),
                    date_published: f.file_date,
                    files,
                    changelog: None,
                    downloads: f.download_count.map(|d| d as i64),
                    dependencies: f
                        .dependencies
                        .into_iter()
                        .map(|d| Dependency {
                            project_id: Some(d.mod_id.to_string()),
                            version_id: None,
                            dependency_type: match d.relation_type {
                                3 => "required",
                                5 => "incompatible",
                                1 => "embedded",
                                _ => "optional",
                            }
                            .into(),
                            name: None,
                            ..Default::default()
                        })
                        .collect(),
                }
            })
            .collect())
    }

    /// `POST /v1/mods/files` (body `{"fileIds": [..]}`) [Verified: docs.curseforge.com/rest-api, 2026-11-26].
    pub const FILES_BY_ID: &str = "https://api.curseforge.com/v1/mods/files";
    /// `POST /v1/mods` (body `{"modIds": [..]}`) [Verified: docs.curseforge.com/rest-api, 2026-11-26].
    pub const MODS_BY_ID: &str = "https://api.curseforge.com/v1/mods";

    /// One file of a CurseForge modpack, as `POST /v1/mods/files` gives it (not vetted: the pack reader does that).
    #[derive(Debug, Clone, PartialEq)]
    pub struct PackFileInfo {
        pub id: i64,
        pub mod_id: i64,
        pub display_name: String,
        pub file_name: String,
        pub file_length: i64,
        /// None = the author turned off third-party downloads.
        pub download_url: Option<String>,
        /// Raw, loaders and sides included (`"Forge"`, `"Client"`, `"Server"`, `"1.20.1"`).
        pub game_versions: Vec<String>,
        pub hashes: Hashes,
        pub is_available: bool,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawPackFile {
        id: i64,
        #[serde(default)]
        mod_id: i64,
        #[serde(default)]
        display_name: String,
        #[serde(default)]
        file_name: String,
        #[serde(default)]
        file_length: i64,
        download_url: Option<String>,
        #[serde(default)]
        game_versions: Vec<String>,
        #[serde(default)]
        hashes: Vec<RawHash>,
        #[serde(default = "yes")]
        is_available: bool,
    }

    #[derive(Deserialize)]
    struct DataList<T> {
        #[serde(default = "Vec::new")]
        data: Vec<T>,
    }

    pub fn parse_pack_files(body: &[u8]) -> anyhow::Result<Vec<PackFileInfo>> {
        let raw: DataList<RawPackFile> = serde_json::from_slice(body)?;
        Ok(raw
            .data
            .into_iter()
            .map(|f| PackFileInfo {
                id: f.id,
                mod_id: f.mod_id,
                display_name: f.display_name,
                file_name: f.file_name,
                file_length: f.file_length,
                download_url: f.download_url.filter(|u| !u.is_empty()),
                game_versions: f.game_versions,
                hashes: Hashes {
                    sha1: f.hashes.iter().find(|h| h.algo == 1).map(|h| h.value.clone()),
                    md5: f.hashes.iter().find(|h| h.algo == 2).map(|h| h.value.clone()),
                    ..Default::default()
                },
                is_available: f.is_available,
            })
            .collect())
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawModMeta {
        id: i64,
        #[serde(default)]
        name: String,
        class_id: Option<i64>,
    }

    /// `POST /v1/mods` → mod id → (name, class id).
    pub fn parse_mod_meta(body: &[u8]) -> anyhow::Result<Vec<(i64, String, Option<i64>)>> {
        let raw: DataList<RawModMeta> = serde_json::from_slice(body)?;
        Ok(raw.data.into_iter().map(|m| (m.id, cap_str(m.name, 200), m.class_id)).collect())
    }
}

/* ---------------- settings (CurseForge key, migration 20261114000000_h0_market) ---------------- */

/// The admin-stored CurseForge key, decrypted (stored encrypted with the panel's key, like core secrets).
pub async fn curseforge_key(db: &shared::database::Database) -> anyhow::Result<Option<String>> {
    use sqlx::Row;
    let row = sqlx::query("SELECT curseforge_api_key FROM h0_settings WHERE id").fetch_one(db.read()).await?;
    let stored: Option<String> = row.try_get("curseforge_api_key")?;
    match stored {
        None => Ok(None),
        Some(s) => Ok(Some(db.decrypt_base64(s).await?.to_string()).filter(|k| !k.is_empty())),
    }
}

/// Store (encrypted) or clear the CurseForge key.
pub async fn set_curseforge_key(db: &shared::database::Database, key: Option<&str>) -> anyhow::Result<()> {
    let enc = match key {
        Some(k) => Some(db.encrypt_base64(k.to_string()).await?.to_string()),
        None => None,
    };
    sqlx::query("UPDATE h0_settings SET curseforge_api_key = $1, updated = now() WHERE id")
        .bind(enc)
        .execute(db.write())
        .await?;
    Ok(())
}

/// Whether CurseForge takes this key: Some(true) when it answers, Some(false) when it refuses it (401/403; its
/// CloudFront answers 403 with an empty body for a missing or wrong key [Verified 2026-11-27 with curl]), None when
/// CurseForge can't be reached. One small request (the Minecraft game record).
pub async fn check_curseforge_key(client: &reqwest::Client, key: &str) -> Option<bool> {
    match fetch(client, &format!("{}/games/432", curseforge::API), Some(key)).await {
        Ok(_) => Some(true),
        Err(e) => key_refused(&e.to_string()).then_some(false),
    }
}

/// A `fetch` error that means the key was refused, not that CurseForge was unreachable.
pub fn key_refused(e: &str) -> bool {
    e.contains("401") || e.contains("403")
}

/// Every marketplace catalog source that an admin can toggle on or off.
pub const ALL_SOURCES: &[&str] = &["modrinth", "hangar", "curseforge", "spigot", "ftb", "atlauncher"];

/// Catalog sources currently disabled by an administrator.
pub async fn disabled_sources(db: &shared::database::Database) -> anyhow::Result<Vec<String>> {
    use sqlx::Row;
    let row = sqlx::query("SELECT disabled_sources FROM h0_settings WHERE id").fetch_one(db.read()).await?;
    let list: Vec<String> = row.try_get("disabled_sources")?;
    Ok(list)
}

/// Save the list of disabled marketplace catalog sources (normalised and deduplicated).
pub async fn set_disabled_sources(db: &shared::database::Database, disabled: &[String]) -> anyhow::Result<Vec<String>> {
    let mut clean: Vec<String> = Vec::new();
    for raw in disabled {
        let s = raw.trim().to_ascii_lowercase();
        if ALL_SOURCES.contains(&s.as_str()) && !clean.contains(&s) {
            clean.push(s);
        }
    }
    sqlx::query("UPDATE h0_settings SET disabled_sources = $1, updated = now() WHERE id")
        .bind(&clean)
        .execute(db.write())
        .await?;
    Ok(clean)
}

pub fn valid_api_key(k: &str) -> bool {
    (16..=200).contains(&k.len()) && k.bytes().all(|b| b.is_ascii_graphic())
}

/* ---------------- fetching ---------------- */

/// GET a provider URL with our User-Agent, a timeout and a body cap. Only provider API hosts are ever fetched
/// (every URL comes from the builders above, never from the client).
pub async fn fetch(client: &reqwest::Client, url: &str, api_key: Option<&str>) -> anyhow::Result<Option<Vec<u8>>> {
    fetch_accept(client, url, api_key, "application/json").await
}

/// [`fetch`] with another `Accept` (Hangar's main page is `text/plain` and answers 406 to JSON
/// [Verified 2026-11-13]).
pub async fn fetch_accept(
    client: &reqwest::Client,
    url: &str,
    api_key: Option<&str>,
    accept: &str,
) -> anyhow::Result<Option<Vec<u8>>> {
    let mut req = client
        .get(url)
        .timeout(TIMEOUT)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .header(reqwest::header::ACCEPT, accept);
    if let Some(k) = api_key {
        req = req.header("x-api-key", k);
    }
    let mut res = req.send().await?;
    if res.status() == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    let res_status = res.status();
    if !res_status.is_success() {
        anyhow::bail!("provider answered {res_status}");
    }
    if res.content_length().is_some_and(|l| l as usize > MAX_BODY) {
        anyhow::bail!("provider response too large");
    }
    let mut body = Vec::new();
    while let Some(chunk) = res.chunk().await? {
        if body.len() + chunk.len() > MAX_BODY {
            anyhow::bail!("provider response too large");
        }
        body.extend_from_slice(&chunk);
    }
    Ok(Some(body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inputs() {
        assert!(clean_query("  luck perms ").as_deref() == Some("luck perms"));
        assert!(clean_query(&"x".repeat(101)).is_none());
        assert!(clean_query("a\nb").is_none());
        assert!(valid_game_version("1.21.4"));
        assert!(valid_game_version("26.1-pre2"));
        assert!(!valid_game_version("1.21 4"));
        assert!(!valid_game_version(""));
        assert_eq!(parse_loaders("paper, purpur", Kind::Plugin), Some(vec!["paper".into(), "purpur".into()]));
        assert_eq!(parse_loaders("", Kind::Mod), Some(vec![]));
        assert_eq!(parse_loaders("fabric", Kind::Plugin), None);
        assert_eq!(parse_loaders("paper", Kind::Mod), None);
        assert!(valid_project_id(Provider::Modrinth, "AANobbMI"));
        assert!(valid_project_id(Provider::Hangar, "LuckTAB"));
        assert!(!valid_project_id(Provider::Hangar, "../x"));
        assert!(!valid_project_id(Provider::Modrinth, "a/b"));
        assert!(valid_project_id(Provider::CurseForge, "238222"));
        assert!(!valid_project_id(Provider::CurseForge, "abc"));
        assert!(valid_project_id(Provider::Ftb, "126"));
        assert!(!valid_project_id(Provider::Ftb, "ftb-skies"));
        assert!(valid_project_id(Provider::Atlauncher, "DigitalReality"));
        assert!(!valid_project_id(Provider::Atlauncher, "Digital-Reality"));
        assert!(!valid_project_id(Provider::Atlauncher, ".."));
        assert!(safe_filename("LuckPerms-5.4.jar"));
        assert!(!safe_filename("../evil.jar"));
        assert!(!safe_filename(".."));
        assert!(!safe_filename(" x.jar"));
    }

    #[test]
    fn download_allowlist() {
        assert!(allowed_url(Provider::Modrinth, "https://cdn.modrinth.com/data/x/versions/y/a.jar"));
        assert!(!allowed_url(Provider::Modrinth, "http://cdn.modrinth.com/a.jar"));
        assert!(!allowed_url(Provider::Modrinth, "https://cdn.modrinth.com.evil.net/a.jar"));
        assert!(!allowed_url(Provider::Modrinth, "https://user@cdn.modrinth.com/a.jar"));
        assert!(!allowed_url(Provider::Modrinth, "https://cdn.modrinth.com:8443/a.jar"));
        assert!(!allowed_url(Provider::Modrinth, "https://hangarcdn.papermc.io/a.jar"));
        assert!(allowed_url(Provider::Hangar, "https://hangarcdn.papermc.io/plugins/a/b.jar"));
        assert!(allowed_url(Provider::CurseForge, "https://edge.forgecdn.net/files/1/2/a.jar"));
        assert!(!allowed_url(Provider::CurseForge, "https://www.curseforge.com/a.jar"));
        assert!(allowed_url(Provider::Ftb, "https://files.feed-the-beast.com/blob/f0/a.toml"));
        assert!(allowed_url(Provider::Ftb, "https://edge.forgecdn.net/files/1/2/a.jar"));
        assert!(!allowed_url(Provider::Ftb, "https://download.nodecdn.net/a.jar"));
        assert!(allowed_url(Provider::Atlauncher, "https://download.nodecdn.net/containers/atl/packs/A/files/a.jar"));
        assert!(allowed_url(Provider::Atlauncher, "https://cdn.modrinth.com/data/a.jar"));
        assert!(!allowed_url(Provider::Atlauncher, "https://github.com/a.jar"));
        // FTB and ATLauncher list modpacks only, under their own ids
        for p in Provider::ALL {
            assert_eq!(Provider::parse(p.id()), Some(p));
        }
        assert_eq!((Provider::Ftb.id(), Provider::Ftb.name(), Provider::Atlauncher.id(), Provider::Atlauncher.name()), ("ftb", "FTB", "atlauncher", "ATLauncher"));
        for c in Category::ALL {
            assert_eq!(c.supported_by(Provider::Ftb), c == Category::Modpack, "{c:?}");
            assert_eq!(c.supported_by(Provider::Atlauncher), c == Category::Modpack, "{c:?}");
        }
        assert!(Provider::Ftb.kinds().is_empty() && Provider::Atlauncher.kinds().is_empty());
    }

    #[test]
    fn urls() {
        let u = modrinth::search_url("luck", Kind::Plugin, &["paper".into()], Some("1.21.4"), 20);
        assert!(u.starts_with("https://api.modrinth.com/v2/search?query=luck&facets="));
        assert!(u.contains("offset=20") && u.contains("index=relevance"));
        let u = hangar::search_url("", &["velocity".into()], None, 0);
        assert!(u.contains("platform=VELOCITY") && u.contains("sort=-downloads") && !u.contains("query="));
        assert_eq!(hangar::platform(&["paper".into()]), "PAPER");
        assert_eq!(hangar::platform(&["bungeecord".into()]), "WATERFALL");
        let u = hangar::versions_url("LuckTAB", &[], Some("1.21.4"));
        assert!(u.contains("/projects/LuckTAB/versions?") && u.contains("platformVersion=1.21.4"));
        let u = curseforge::search_url("jei", Kind::Mod, &["fabric".into()], Some("1.20.1"), 40);
        assert!(u.contains("gameId=432") && u.contains("classId=6") && u.contains("modLoaderType=4") && u.contains("index=40"));
        assert!(!curseforge::search_url("", Kind::Plugin, &["paper".into()], None, 0).contains("modLoaderType"));
    }

    const SHA512: &str = "a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1";
    const SHA256: &str = "112679f380443098f8cc338f23fd5166cc1b482bf3e3be87a9d02f7219ecde43";

    #[test]
    fn modrinth_parsing() {
        let s = br#"{"hits":[{"project_id":"Vebnzrzj","slug":"luckperms","title":"LuckPerms","description":"perms","author":"Luck","downloads":5,"icon_url":null,"project_type":"plugin","categories":["paper"],"versions":["1.21.4"]}],"total_hits":1}"#;
        let p = modrinth::parse_search(s, 0).unwrap();
        assert_eq!(p.hits[0].project_id, "Vebnzrzj");
        assert_eq!(p.hits[0].page_url.as_deref(), Some("https://modrinth.com/plugin/luckperms"));
        let v = format!(
            r#"[{{"id":"v1","name":"5.4","version_number":"5.4.1","version_type":"release","game_versions":["1.21.4"],"loaders":["paper"],
                "files":[{{"url":"https://cdn.modrinth.com/a.jar","filename":"a.jar","size":10,"primary":false,"hashes":{{"sha512":"{SHA512}","sha1":"bad"}}}},
                         {{"url":"https://cdn.modrinth.com/b.jar","filename":"b.jar","size":10,"primary":true,"hashes":{{"sha512":"{SHA512}"}}}}],
                "dependencies":[{{"project_id":"dep","version_id":null,"dependency_type":"required"}}]}},
               {{"id":"v2","name":"evil","version_number":"0","files":[{{"url":"https://evil.example/x.jar","filename":"x.jar","size":1,"primary":true,"hashes":{{"sha512":"{SHA512}"}}}}]}}]"#
        );
        let vs = modrinth::parse_versions(v.as_bytes()).unwrap();
        assert_eq!(vs[0].files.len(), 1);
        assert_eq!(vs[0].files[0].filename, "b.jar");
        assert_eq!(vs[0].files[0].hashes.sha1, None);
        assert_eq!(vs[0].dependencies[0].dependency_type, "required");
        assert!(vs[1].files.is_empty());
        assert!(vs[1].unavailable.as_deref().unwrap().contains("not hosted"));
        assert_eq!(vs[1].version_type, "release");
    }

    #[test]
    fn hangar_parsing() {
        let s = br#"{"pagination":{"count":213,"limit":2,"offset":0},"result":[{"id":6745,"name":"LuckTAB","namespace":{"owner":"LucasTHCR","slug":"LuckTAB"},"stats":{"downloads":301},"category":"chat","description":"tab","avatarUrl":"https://hangarcdn.papermc.io/avatars/project/6745.webp","supportedPlatforms":{"PAPER":["1.21.4","1.21"]},"mainPageContent":"long"}]}"#;
        let p = hangar::parse_search(s, 0).unwrap();
        assert_eq!(p.total_hits, 213);
        assert_eq!(p.hits[0].project_id, "LuckTAB");
        assert_eq!(p.hits[0].author, "LucasTHCR");
        assert_eq!(p.hits[0].versions, vec!["1.21", "1.21.4"]);
        assert_eq!(p.hits[0].page_url.as_deref(), Some("https://hangar.papermc.io/LucasTHCR/LuckTAB"));
        let v = format!(
            r#"{{"pagination":{{"count":2}},"result":[
              {{"id":1,"name":"2.9.0","createdAt":"2026-10-31T14:11:02Z","channel":{{"name":"Release"}},
                "downloads":{{"PAPER":{{"fileInfo":{{"name":"LuckTAB-2.9.0.jar","sizeBytes":153302,"sha256Hash":"{SHA256}"}},"externalUrl":null,"downloadUrl":"https://hangarcdn.papermc.io/plugins/x/LuckTAB-2.9.0.jar"}}}},
                "platformDependencies":{{"PAPER":["1.21.4"]}},
                "pluginDependencies":{{"PAPER":[{{"name":"LuckPerms","projectId":null,"required":true,"platform":"PAPER"}}]}}}},
              {{"id":2,"name":"2.8-SNAPSHOT","channel":{{"name":"Snapshot"}},
                "downloads":{{"PAPER":{{"fileInfo":null,"externalUrl":"https://github.com/x","downloadUrl":null}}}}}}]}}"#
        );
        let vs = hangar::parse_versions(v.as_bytes(), "PAPER").unwrap();
        assert_eq!(vs[0].files[0].hashes.sha256.as_deref(), Some(SHA256));
        assert_eq!(vs[0].files[0].size, 153302);
        assert_eq!(vs[0].game_versions, vec!["1.21.4"]);
        assert_eq!(vs[0].dependencies[0].name.as_deref(), Some("LuckPerms"));
        assert_eq!(vs[0].dependencies[0].dependency_type, "required");
        assert_eq!(vs[0].id, "1");
        assert!(vs[1].files.is_empty());
        assert_eq!(vs[1].version_type, "alpha");
        assert!(vs[1].unavailable.as_deref().unwrap().contains("outside Hangar"));
        // wrong platform requested: nothing installable
        let vs = hangar::parse_versions(v.as_bytes(), "VELOCITY").unwrap();
        assert!(vs[0].files.is_empty());
    }

    #[test]
    fn curseforge_parsing() {
        let s = br#"{"data":[
            {"id":238222,"slug":"jei","name":"JEI","summary":"items","downloadCount":1.5e8,"authors":[{"name":"mezz"}],"logo":{"thumbnailUrl":"https://media.forgecdn.net/x.png"},"links":{"websiteUrl":"https://www.curseforge.com/minecraft/mc-mods/jei"},"categories":[{"name":"API"}],"latestFilesIndexes":[{"gameVersion":"1.20.1"}],"allowModDistribution":true},
            {"id":1,"name":"Locked","allowModDistribution":false}],
          "pagination":{"index":0,"pageSize":20,"resultCount":2,"totalCount":2}}"#;
        let p = curseforge::parse_search(s, 0).unwrap();
        assert_eq!(p.hits.len(), 1);
        assert_eq!(p.hits[0].project_id, "238222");
        assert_eq!(p.hits[0].downloads, 150_000_000);
        let f = br#"{"data":[
            {"id":11,"displayName":"JEI 15","fileName":"jei-15.jar","releaseType":1,"fileLength":1000,"downloadUrl":"https://edge.forgecdn.net/files/1/1/jei-15.jar","gameVersions":["1.20.1","Forge","Java 17"],"hashes":[{"value":"0123456789abcdef0123456789abcdef01234567","algo":1},{"value":"00","algo":2}],"isAvailable":true,"dependencies":[{"modId":5,"relationType":3}]},
            {"id":12,"fileName":"jei-14.jar","releaseType":2,"fileLength":1000,"downloadUrl":null,"gameVersions":["1.19"],"hashes":[]}]}"#;
        let vs = curseforge::parse_files(f).unwrap();
        assert_eq!(vs[0].files[0].hashes.sha1.as_deref(), Some("0123456789abcdef0123456789abcdef01234567"));
        assert_eq!(vs[0].loaders, vec!["forge"]);
        assert_eq!(vs[0].game_versions, vec!["1.20.1"]);
        assert_eq!(vs[0].dependencies[0].dependency_type, "required");
        assert!(vs[1].files.is_empty());
        assert_eq!(vs[1].version_type, "beta");
        assert!(vs[1].unavailable.as_deref().unwrap().contains("doesn't allow"));
    }

    #[test]
    fn v06_search_fields() {
        // trimmed from https://api.modrinth.com/v2/search?facets=[["project_type:datapack"]]&index=follows (2026-11-13)
        let s = br#"{"hits":[{"project_id":"tpehi7ww","project_type":"mod","all_project_types":["datapack","mod"],"slug":"dungeons-and-taverns","author":"NovaWostra","title":"Dungeons and Taverns","description":"A Structure Datapack","categories":["adventure","datapack"],"versions":["1.21.4"],"downloads":22230478,"follows":9176,"icon_url":"https://cdn.modrinth.com/data/tpehi7ww/a_96.webp","date_created":"2023-01-19T02:02:05.205540+00:00","date_modified":"2026-10-31T04:01:57.759218+00:00","license":"LicenseRef-All-Rights-Reserved","client_side":"optional","server_side":"required","featured_gallery":"https://cdn.modrinth.com/data/tpehi7ww/images/93_350.webp","gallery":["https://cdn.modrinth.com/data/tpehi7ww/images/9b_350.webp"]},
            {"project_id":"x","project_type":"modpack","icon_url":"http://evil.example/i.png","featured_gallery":null,"gallery":["https://cdn.modrinth.com/g.webp"],"license":""}],"total_hits":2}"#;
        let p = modrinth::parse_search_in(s, 0, Some(Category::Datapack)).unwrap();
        let h = &p.hits[0];
        assert_eq!((h.provider.as_str(), h.category.as_str()), ("modrinth", "datapack"));
        assert_eq!(h.follows, Some(9176));
        assert_eq!(h.server_side.as_deref(), Some("required"));
        assert_eq!(h.gallery_thumb.as_deref(), Some("https://cdn.modrinth.com/data/tpehi7ww/images/93_350.webp"));
        assert_eq!(h.license.as_deref(), Some("LicenseRef-All-Rights-Reserved"));
        assert_eq!(h.date_modified.as_deref(), Some("2026-10-31T04:01:57.759218+00:00"));
        assert_eq!(p.hits[1].icon_url, None, "http icon dropped");
        assert_eq!(p.hits[1].gallery_thumb.as_deref(), Some("https://cdn.modrinth.com/g.webp"));
        assert_eq!(p.hits[1].license, None);
        // without a category the project type decides (v0.5 callers)
        assert_eq!(modrinth::parse_search(s, 0).unwrap().hits[1].category, "modpack");
        // v0.5 cache entries (no v0.6 fields) still deserialize
        let old = r#"{"project_id":"a","slug":"a","title":"A","description":"","author":"x","downloads":1,"icon_url":null,"categories":[],"versions":[],"page_url":null}"#;
        let h: Hit = serde_json::from_str(old).unwrap();
        assert_eq!(h.provider, "");
        // trimmed from https://hangar.papermc.io/api/v1/projects?sort=-stars (2026-11-13)
        let s = br#"{"pagination":{"count":1},"result":[{"createdAt":"2022-12-22T14:20:08Z","name":"ViaVersion","namespace":{"owner":"ViaVersion","slug":"ViaVersion"},"stats":{"downloads":10,"stars":512},"category":"protocols","lastUpdated":"2026-11-07T09:38:30Z","settings":{"license":{"name":"GPL","url":"https://x","type":"GPL"}},"supportedPlatforms":{"PAPER":["1.21.4"]},"avatarUrl":"https://hangarcdn.papermc.io/avatars/project/31.webp"}]}"#;
        let h = &hangar::parse_search(s, 0).unwrap().hits[0];
        assert_eq!((h.provider.as_str(), h.category.as_str()), ("hangar", "plugin"));
        assert_eq!(h.follows, Some(512));
        assert_eq!(h.license.as_deref(), Some("GPL"));
        assert_eq!(h.date_created.as_deref(), Some("2022-12-22T14:20:08Z"));
        let s = br#"{"data":[{"id":1,"name":"W","classId":17,"dateCreated":"2020-01-01T00:00:00Z","screenshots":[{"thumbnailUrl":"https://media.forgecdn.net/t.png"}]}],"pagination":{"totalCount":1}}"#;
        let h = &curseforge::parse_search(s, 0).unwrap().hits[0];
        assert_eq!((h.provider.as_str(), h.category.as_str()), ("curseforge", "world"));
        assert_eq!(h.gallery_thumb.as_deref(), Some("https://media.forgecdn.net/t.png"));
    }

    #[test]
    fn v13_genre_search_urls() {
        let l = vec!["paper".to_string()];
        let g = parse_genres("economy,chat,protection", Category::Plugin).unwrap();
        let o = SearchOpts { genres: &g, ..SearchOpts::new(Category::Plugin, &l, Some("1.21.4"), 0) };
        let u = reqwest::Url::parse(&modrinth::search_url_opts("", &o)).unwrap();
        let q: std::collections::HashMap<_, _> = u.query_pairs().into_owned().collect();
        // protection has no Modrinth tag: left out of the OR group
        assert_eq!(
            q["facets"],
            r#"[["project_type:plugin"],["categories:paper"],["categories:economy","categories:social"],["versions:1.21.4"]]"#
        );
        let u = reqwest::Url::parse(&hangar::search_url_opts("", &o)).unwrap();
        let cats: Vec<String> = u.query_pairs().filter(|(k, _)| k == "category").map(|(_, v)| v.into_owned()).collect();
        assert_eq!(cats, ["economy", "chat", "protection"]);
        assert!(o.genre_tags(Provider::CurseForge).is_empty());
        let none = SearchOpts::new(Category::Plugin, &l, None, 0);
        assert!(!hangar::search_url_opts("", &none).contains("category="));
        assert!(!modrinth::search_url_opts("", &none).contains("social"));
    }

    #[test]
    fn v06_search_urls() {
        let l: Vec<String> = vec![];
        let o = SearchOpts { sort: Some(Sort::Newest), server_side: true, limit: 8, ..SearchOpts::new(Category::Modpack, &l, None, 0) };
        let u = modrinth::search_url_opts("", &o);
        let dec = reqwest::Url::parse(&u).unwrap();
        let q: std::collections::HashMap<_, _> = dec.query_pairs().into_owned().collect();
        assert_eq!(q["index"], "newest");
        assert_eq!(q["limit"], "8");
        assert_eq!(q["facets"], r#"[["project_type:modpack"],["server_side:required","server_side:optional"]]"#);
        let u = hangar::search_url_opts("via", &SearchOpts { sort: Some(Sort::Follows), ..SearchOpts::new(Category::Plugin, &l, None, 0) });
        assert!(u.contains("query=via") && u.contains("sort=-stars"));
        let u = hangar::search_url_opts("via", &SearchOpts { sort: Some(Sort::Relevance), ..SearchOpts::new(Category::Plugin, &l, None, 0) });
        assert!(!u.contains("sort="));
        assert!(hangar::owner_projects_url("kennytv").contains("owner=kennytv"));
        let u = curseforge::search_url_opts("", &SearchOpts { sort: Some(Sort::Downloads), ..SearchOpts::new(Category::World, &l, None, 0) });
        assert!(u.contains("classId=17") && u.contains("sortField=6") && !u.contains("modLoaderType"));
        let fab = vec!["fabric".to_string()];
        assert!(curseforge::files_url_for("1", Category::Modpack, &fab, None).contains("modLoaderType=4"));
        let u = modrinth::versions_url_for("tpehi7ww", Category::Datapack, &l, None);
        assert!(u.contains("loaders=%5B%22datapack%22%5D"));
        assert!(!modrinth::versions_url_for("x", Category::Mod, &l, None).contains("loaders"));
        assert_eq!(parse_loaders_for("fabric", Category::Modpack), Some(vec!["fabric".into()]));
        assert_eq!(parse_loaders_for("", Category::Datapack), Some(vec![]));
        assert_eq!(parse_loaders_for("paper", Category::Datapack), None);
        assert_eq!(modrinth::category_of("mod", &["paper".into(), "fabric".into()]), Category::Mod);
        assert_eq!(modrinth::category_of("mod", &["paper".into(), "velocity".into()]), Category::Plugin);
        assert_eq!(modrinth::category_of("shader", &[]), Category::Mod);
    }

    #[test]
    fn v06_versions() {
        // trimmed from https://api.modrinth.com/v2/project/luckperms/version (2026-11-13)
        let v = format!(
            r#"[{{"id":"MuQ07Tao","name":"v5.5.87","version_number":"v5.5.87-neoforge","changelog":"This update brings 26.3.","downloads":4625,"version_type":"release","loaders":["neoforge"],
                "files":[{{"url":"https://cdn.modrinth.com/data/Vebnzrzj/versions/MuQ07Tao/LuckPerms-NeoForge-5.5.87.jar","filename":"LuckPerms-NeoForge-5.5.87.jar","size":1475767,"primary":true,"hashes":{{"sha512":"{SHA512}"}}}}]}},
               {{"id":"b","changelog":"   ","files":[{{"url":"https://cdn.modrinth.com/p.mrpack","filename":"Pack 1.mrpack","size":5,"primary":true,"hashes":{{"sha512":"{SHA512}"}}}}]}},
               {{"id":"c","changelog":"{}","files":[]}}]"#,
            "x".repeat(MAX_CHANGELOG + 10)
        );
        let vs = modrinth::parse_versions(v.as_bytes()).unwrap();
        assert_eq!(vs[0].changelog.as_deref(), Some("This update brings 26.3."));
        assert_eq!(vs[0].downloads, Some(4625));
        assert_eq!(vs[1].changelog, None);
        assert_eq!(vs[2].changelog.as_ref().unwrap().len(), MAX_CHANGELOG);
        let mp = restrict_files(vs.clone(), Category::Modpack, Provider::Modrinth);
        assert!(mp[0].files.is_empty() && mp[0].unavailable.as_deref() == Some("This version has no modpack file."));
        assert_eq!(mp[1].files.len(), 1);
        assert_eq!(mp[2].unavailable.as_deref(), Some("This version has no files."), "untouched when already empty");
        assert_eq!(restrict_files(vs, Category::Mod, Provider::Modrinth)[0].files.len(), 1);
        let h = format!(
            r#"{{"result":[{{"id":33541,"name":"5.12.3","description":"[22ea5af](https://github.com/x) Fix","stats":{{"totalDownloads":7,"platformDownloads":{{}}}},"channel":{{"name":"Snapshot"}},
               "downloads":{{"PAPER":{{"fileInfo":{{"name":"ViaVersion-5.12.3-SNAPSHOT.jar","sizeBytes":6519553,"sha256Hash":"{SHA256}"}},"externalUrl":null,"downloadUrl":"https://hangarcdn.papermc.io/plugins/ViaVersion/ViaVersion/versions/5.12.3/PAPER/ViaVersion-5.12.3-SNAPSHOT.jar"}}}}}}]}}"#
        );
        let vs = hangar::parse_versions(h.as_bytes(), "PAPER").unwrap();
        assert_eq!(vs[0].downloads, Some(7));
        assert!(vs[0].changelog.as_deref().unwrap().ends_with(" Fix"));
        let f = br#"{"data":[{"id":11,"fileName":"w.zip","fileLength":10,"downloadUrl":"https://edge.forgecdn.net/files/1/1/w.zip","hashes":[{"value":"0123456789abcdef0123456789abcdef01234567","algo":1}],"downloadCount":42}]}"#;
        let vs = curseforge::parse_files(f).unwrap();
        assert_eq!((vs[0].downloads, vs[0].changelog.as_deref()), (Some(42), None));
        assert_eq!(cap_str("héllo".into(), 2), "h");
    }

    #[test]
    fn vetting() {
        let ok = VersionFile {
            url: "https://cdn.modrinth.com/a.jar".into(),
            filename: "a.jar".into(),
            size: 5,
            primary: true,
            hashes: Hashes { sha512: Some(SHA512.to_uppercase()), ..Default::default() },
        };
        assert_eq!(vet_file(Provider::Modrinth, ok.clone()).unwrap().hashes.sha512.as_deref(), Some(SHA512));
        assert!(vet_file(Provider::Modrinth, VersionFile { size: 0, ..ok.clone() }).is_err());
        assert!(vet_file(Provider::Modrinth, VersionFile { hashes: Hashes::default(), ..ok.clone() }).is_err());
        assert!(vet_file(Provider::Modrinth, VersionFile { filename: "a/b.jar".into(), ..ok }).is_err());
    }

    #[test]
    fn a_refused_curseforge_key_is_told_apart_from_an_unreachable_curseforge() {
        assert!(key_refused("provider answered 403 Forbidden"));
        assert!(key_refused("provider answered 401 Unauthorized"));
        assert!(!key_refused("provider answered 500 Internal Server Error"));
        assert!(!key_refused("error sending request for url (https://api.curseforge.com/v1/games/432)"));
    }

    /// The panel cache stores values as MessagePack arrays (`shared/src/cache.rs`, `rmp_serde::to_vec`): a field left
    /// out shortens the array and the read fails ("invalid length 2, expected struct Hashes with 3 elements").
    #[test]
    fn hashes_survive_the_cache() {
        let h = Hashes { sha512: Some(SHA512.into()), sha256: None, sha1: Some("b".repeat(40)), md5: Some("c".repeat(32)) };
        let back: Hashes = rmp_serde::from_slice(&rmp_serde::to_vec(&h).unwrap()).unwrap();
        assert_eq!(back, h);
    }

    #[test]
    fn preferred_hash_is_sha512_then_sha1_then_md5() {
        let all = Hashes { sha512: Some("a".into()), sha256: Some("d".into()), sha1: Some("b".into()), md5: Some("c".into()) };
        assert_eq!(all.preferred(), Some((HashAlgo::Sha512, "a")));
        assert_eq!(Hashes { sha512: None, ..all.clone() }.preferred(), Some((HashAlgo::Sha1, "b")));
        assert_eq!(Hashes { sha512: None, sha1: None, ..all.clone() }.preferred(), Some((HashAlgo::Md5, "c")));
        assert_eq!(Hashes { sha256: Some("d".into()), ..Default::default() }.preferred(), None);
        // an md5-only file passes vetting
        let f = VersionFile {
            url: "https://cdn.modrinth.com/a.jar".into(),
            filename: "a.jar".into(),
            size: 5,
            primary: true,
            hashes: Hashes { md5: Some("C".repeat(32)), ..Default::default() },
        };
        assert_eq!(vet_file(Provider::Modrinth, f).unwrap().hashes.md5, Some("c".repeat(32)));
    }
}

/// Live-response check: `H0_MARKET_FIXTURES=<dir> cargo test -- --ignored live_fixtures` with saved provider
/// responses (m_search.json, m_ver.json, h_search.json, h_top.json, h_ver.json).
#[cfg(test)]
mod live {
    #[test]
    #[ignore]
    fn live_fixtures() {
        let Ok(dir) = std::env::var("H0_MARKET_FIXTURES") else { return };
        let read = |n: &str| std::fs::read(format!("{dir}/{n}")).unwrap();
        let s = super::modrinth::parse_search(&read("m_search.json"), 0).unwrap();
        assert!(!s.hits.is_empty());
        let v = super::modrinth::parse_versions(&read("m_ver.json")).unwrap();
        assert!(v.iter().any(|x| !x.files.is_empty()), "no installable modrinth version");
        for n in ["h_search.json", "h_top.json"] {
            let s = super::hangar::parse_search(&read(n), 0).unwrap();
            assert!(!s.hits.is_empty() && s.total_hits > 0);
        }
        let v = super::hangar::parse_versions(&read("h_ver.json"), "PAPER").unwrap();
        assert!(v.iter().any(|x| !x.files.is_empty()), "no installable hangar version");
        // v0.6 (optional files): m_proj.json, m_members.json, m_user.json, m_user_projects.json, h_proj.json
        let opt = |n: &str| std::fs::read(format!("{dir}/{n}")).ok();
        if let Some(b) = opt("m_proj.json") {
            assert!(!super::detail::modrinth::parse_project(&b, None).unwrap().title.is_empty());
        }
        if let Some(b) = opt("m_members.json") {
            assert!(!super::detail::modrinth::parse_members(&b).unwrap().is_empty());
        }
        if let Some(b) = opt("m_user.json") {
            super::detail::modrinth::parse_user(&b).unwrap();
        }
        if let Some(b) = opt("m_user_projects.json") {
            assert!(!super::detail::modrinth::parse_user_projects(&b, "x").unwrap().is_empty());
        }
        if let Some(b) = opt("h_proj.json") {
            assert!(!super::detail::hangar::parse_project(&b).unwrap().title.is_empty());
        }
    }
}
