//! Provider calls the engine needs (versions for the resolver, Modrinth hash lookups, titles, archive downloads for
//! inspection). Same rules as the catalog routes: URLs are built here, our User-Agent, 8 s timeout, body cap, the
//! panel-wide per-provider cap on cache misses, 5-minute cache.
//!
//! Modrinth hash routes [Verified live 2026-11-13, generic User-Agent]: `POST /v2/version_files {hashes, algorithm}`
//! and `POST /v2/version_files/update {hashes, algorithm, loaders, game_versions, version_types}` both answer a map
//! hash → full version object (with `project_id`); `version_types` is honored. `GET /v2/projects?ids=[…]` gives
//! titles and icons in one call.

use std::{collections::HashMap, io::Write, time::Duration};

use serde_json::Value;
use sha2::{Digest, Sha512};
use shared::State;

use crate::market::{self, Category, Provider, Version};

use super::{compat, resolve};

const CACHE_TTL: u64 = 300;
pub const MAX_ARCHIVE: u64 = 1024 * 1024 * 1024;
const ARCHIVE_TIMEOUT: Duration = Duration::from_secs(300);

async fn limited(state: &State, p: Provider) -> anyhow::Result<()> {
    state
        .cache
        .ratelimit(format!("h0rizon/market-{}", p.id()), p.global_limit_per_min(), 60, "all")
        .await
        .map_err(|_| anyhow::anyhow!("panel-wide {} limit reached", p.name()))
}

/// Cached GET + parse (cache key separate from the catalog routes' keys: the parsed shape is the same, but keeping
/// them apart avoids coupling).
async fn get_cached<T, F>(state: &State, p: Provider, url: String, key: Option<String>, tag: &str, parse: F) -> anyhow::Result<Option<T>>
where
    T: serde::Serialize + serde::de::DeserializeOwned + Send + 'static,
    F: FnOnce(&[u8]) -> anyhow::Result<T> + Send + 'static,
{
    let st = state.clone();
    let client = state.client.clone();
    let cache_key = format!("h0rizon::market::v7::{tag}::{url}");
    state
        .cache
        .cached(&cache_key, CACHE_TTL, || async move {
            limited(&st, p).await?;
            match market::fetch(&client, &url, key.as_deref()).await? {
                None => Ok::<_, anyhow::Error>(None),
                Some(b) => Ok(Some(parse(&b)?)),
            }
        })
        .await
}

async fn post_json(state: &State, url: &str, body: &Value) -> anyhow::Result<Value> {
    limited(state, Provider::Modrinth).await?;
    let mut res = state
        .client
        .post(url)
        .timeout(market::TIMEOUT)
        .header(reqwest::header::USER_AGENT, market::USER_AGENT)
        .header(reqwest::header::ACCEPT, "application/json")
        .json(body)
        .send()
        .await?;
    if !res.status().is_success() {
        anyhow::bail!("Modrinth answered {}", res.status());
    }
    let mut buf = Vec::new();
    while let Some(chunk) = res.chunk().await? {
        if buf.len() + chunk.len() > market::MAX_BODY {
            anyhow::bail!("Modrinth response too large");
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(serde_json::from_slice(&buf)?)
}

/// Versions of a project for a category on a target's loaders (vetted files only), None = not found.
pub async fn versions(
    state: &State,
    p: Provider,
    key: Option<String>,
    project: &str,
    category: Category,
    profile: &compat::Profile,
) -> anyhow::Result<Option<Vec<Version>>> {
    if !market::valid_project_id(p, project) {
        return Ok(None);
    }
    let loaders: Vec<String> = compat::loaders_for(category, profile.software.as_deref())
        .map(|l| l.iter().map(|s| s.to_string()).collect())
        .unwrap_or_default();
    let url = match p {
        Provider::Modrinth => market::modrinth::versions_url_for(project, category, &loaders, None),
        Provider::Hangar => market::hangar::versions_url(project, &loaders, None),
        Provider::CurseForge => market::curseforge::files_url_for(project, category, &loaders, None),
    };
    let platform = market::hangar::platform(&loaders);
    let v = get_cached(state, p, url, key, &format!("versions-{}", category.id()), move |b| match p {
        Provider::Modrinth => market::modrinth::parse_versions(b),
        Provider::Hangar => market::hangar::parse_versions(b, platform),
        Provider::CurseForge => market::curseforge::parse_files(b),
    })
    .await?;
    Ok(v.map(|v| market::restrict_files(v, category, p)))
}

/// The resolver's source: cached provider versions for one target.
pub struct CatalogSource {
    pub state: State,
    pub cf_key: Option<String>,
    pub profile: compat::Profile,
}

#[async_trait::async_trait]
impl resolve::Source for CatalogSource {
    async fn versions(&self, provider: Provider, project: &str, category: Category) -> anyhow::Result<Option<Vec<Version>>> {
        let key = if provider == Provider::CurseForge {
            Some(self.cf_key.clone().ok_or_else(|| anyhow::anyhow!("CurseForge is not set up on this panel"))?)
        } else {
            None
        };
        versions(&self.state, provider, key, project, category, &self.profile).await
    }
}

/// Parse one Modrinth version object (as in `/v2/version_files`) through the normal vetted parser.
fn parse_one(v: &Value) -> Option<(String, Version)> {
    let project = v.get("project_id")?.as_str()?.to_string();
    let bytes = serde_json::to_vec(&[v]).ok()?;
    let mut list = market::modrinth::parse_versions(&bytes).ok()?;
    (!list.is_empty()).then(|| (project, list.remove(0)))
}

/// Modrinth `POST /v2/version_files`: hash → (project id, version). `sha512` picks the algorithm.
pub async fn by_hashes(state: &State, hashes: &[String], sha512: bool) -> anyhow::Result<HashMap<String, (String, Version)>> {
    let mut out = HashMap::new();
    for chunk in hashes.chunks(100) {
        let body = serde_json::json!({ "hashes": chunk, "algorithm": if sha512 { "sha512" } else { "sha1" } });
        let v = post_json(state, &format!("{}/version_files", market::modrinth::API), &body).await?;
        if let Some(map) = v.as_object() {
            for (h, ver) in map {
                if let Some(p) = parse_one(ver) {
                    out.insert(h.to_ascii_lowercase(), p);
                }
            }
        }
    }
    Ok(out)
}

/// Modrinth `POST /v2/version_files/update`: hash → newest version for the loaders/game versions/channel.
pub async fn latest_by_hashes(
    state: &State,
    hashes: &[String],
    sha512: bool,
    loaders: &[String],
    game_versions: &[String],
    beta: bool,
) -> anyhow::Result<HashMap<String, (String, Version)>> {
    let mut out = HashMap::new();
    let types: &[&str] = if beta { &["release", "beta"] } else { &["release"] };
    for chunk in hashes.chunks(100) {
        let mut body = serde_json::json!({
            "hashes": chunk, "algorithm": if sha512 { "sha512" } else { "sha1" }, "version_types": types,
        });
        if !loaders.is_empty() {
            body["loaders"] = serde_json::json!(loaders);
        }
        if !game_versions.is_empty() {
            body["game_versions"] = serde_json::json!(game_versions);
        }
        let v = post_json(state, &format!("{}/version_files/update", market::modrinth::API), &body).await?;
        if let Some(map) = v.as_object() {
            for (h, ver) in map {
                if let Some(p) = parse_one(ver) {
                    out.insert(h.to_ascii_lowercase(), p);
                }
            }
        }
    }
    Ok(out)
}

/// Titles and icons of Modrinth projects: id → (title, icon).
pub async fn modrinth_meta(state: &State, ids: &[String]) -> anyhow::Result<HashMap<String, (String, Option<String>)>> {
    let mut out = HashMap::new();
    for chunk in ids.chunks(100) {
        let list = serde_json::to_string(chunk)?;
        let url = format!("{}/projects?ids={}", market::modrinth::API, urlencode(&list));
        let parsed = get_cached(state, Provider::Modrinth, url, None, "projects-meta", |b| {
            let v: Value = serde_json::from_slice(b)?;
            let mut m: Vec<(String, String, Option<String>)> = vec![];
            for p in v.as_array().cloned().unwrap_or_default() {
                if let (Some(id), Some(t)) = (p.get("id").and_then(Value::as_str), p.get("title").and_then(Value::as_str)) {
                    let icon = market::safe_https(p.get("icon_url").and_then(Value::as_str));
                    m.push((id.to_string(), market::cap_str(t.to_string(), 200), icon));
                }
            }
            Ok(m)
        })
        .await?
        .unwrap_or_default();
        for (id, t, i) in parsed {
            out.insert(id, (t, i));
        }
    }
    Ok(out)
}

fn urlencode(s: &str) -> String {
    s.bytes()
        .map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") })
        .collect()
}

/// Download an archive (allowlisted provider host) into a temp file, ≤ 1 GiB, checking size and sha512/sha1 while
/// streaming, so its central directory can be inspected before Wings ever extracts it. Nothing reaches a server.
pub async fn download_archive(state: &State, p: Provider, url: &str, size: i64, hashes: &market::Hashes) -> anyhow::Result<std::fs::File> {
    if !market::allowed_url(p, url) {
        anyhow::bail!("the archive is not hosted on the provider's own servers");
    }
    if size <= 0 || size as u64 > MAX_ARCHIVE {
        anyhow::bail!("the archive is larger than 1 GiB");
    }
    limited(state, p).await?;
    let mut res = state
        .client
        .get(url)
        .timeout(ARCHIVE_TIMEOUT)
        .header(reqwest::header::USER_AGENT, market::USER_AGENT)
        .send()
        .await?;
    if !res.status().is_success() {
        anyhow::bail!("the provider answered {}", res.status());
    }
    let mut file = tempfile::tempfile()?;
    let mut total: u64 = 0;
    let mut h512 = Sha512::new();
    let mut h1 = sha1::Sha1::new();
    while let Some(chunk) = res.chunk().await? {
        total += chunk.len() as u64;
        if total > MAX_ARCHIVE || total > size as u64 {
            anyhow::bail!("the archive is larger than the provider said");
        }
        h512.update(&chunk);
        h1.update(&chunk);
        file.write_all(&chunk)?;
    }
    if total != size as u64 {
        anyhow::bail!("the archive download was incomplete");
    }
    let ok = match (&hashes.sha512, &hashes.sha1) {
        (Some(want), _) => hex::encode(h512.finalize()) == *want,
        (None, Some(want)) => hex::encode(h1.finalize()) == *want,
        _ => false,
    };
    if !ok {
        anyhow::bail!("the archive did not match the provider's checksum");
    }
    use std::io::Seek;
    file.seek(std::io::SeekFrom::Start(0))?;
    Ok(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_encoding() {
        assert_eq!(urlencode("[\"a b\"]"), "%5B%22a%20b%22%5D");
    }
}
