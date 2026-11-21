//! Install targets (ADR 0007): on a multi-instance server (startup runs `.h0/boot.sh`) each `instances/<slug>/` with
//! `.h0/instance.json` `{name, software, version, java…}` is a target and `/.h0/active` names the running one; a
//! classic server has one target, the root `/`, whose software is guessed from the egg name.

use serde::Serialize;
use shared::models::server::Server;
use utoipa::ToSchema;
use wings_api::client::WingsClient;

use super::{compat::Profile, paths, plan, wings};

#[derive(Clone, Debug, Serialize, ToSchema)]
pub struct Target {
    /// Instance slug, null for a classic server.
    pub instance: Option<String>,
    pub name: String,
    /// `/` or `/instances/<slug>`.
    pub root: String,
    pub software: Option<String>,
    pub version: Option<String>,
    pub active: bool,
    #[serde(skip)]
    pub java: Option<i64>,
}

const SOFTWARE: &[&str] =
    &["paper", "purpur", "vanilla", "fabric", "quilt", "forge", "neoforge", "folia", "velocity", "waterfall", "bungeecord", "spigot"];

/// Same test as the SPA's `isMultiInstance`: the startup command runs the H0rizon launcher.
pub fn is_multi(startup: &str) -> bool {
    startup.split_whitespace().any(|w| w == ".h0/boot.sh" || w.ends_with("/.h0/boot.sh"))
}

/// Software of a classic server from its egg name ("Paper", "Fabric Server", …); None when unclear.
pub fn guess_software(egg_name: &str) -> Option<String> {
    let n = egg_name.to_ascii_lowercase();
    // more specific names first (neoforge before forge, purpur before paper)
    ["neoforge", "purpur", "folia", "paper", "spigot", "quilt", "fabric", "forge", "velocity", "waterfall", "bungeecord", "vanilla"]
        .into_iter()
        .find(|s| n.contains(s))
        .map(str::to_string)
}

#[derive(serde::Deserialize)]
struct InstanceJson {
    #[serde(default)]
    name: String,
    software: String,
    version: String,
    java: Option<i64>,
}

pub fn parse_instance(text: &str) -> Option<(String, String, String, Option<i64>)> {
    let m: InstanceJson = serde_json::from_str(text).ok()?;
    let software = m.software.to_ascii_lowercase();
    if !SOFTWARE.contains(&software.as_str()) || !crate::market::valid_game_version(&m.version) {
        return None;
    }
    Some((m.name.trim().chars().take(64).collect(), software, m.version, m.java))
}

pub async fn list(client: &WingsClient, server: &Server) -> anyhow::Result<Vec<Target>> {
    if !is_multi(&server.startup) {
        return Ok(vec![Target {
            instance: None,
            name: server.name.to_string(),
            root: "/".into(),
            software: guess_software(&server.egg.name),
            version: None,
            active: true,
            java: None,
        }]);
    }
    let active = wings::read_text(client, server.uuid, "/.h0/active", 256).await?.map(|s| s.trim().to_string()).filter(|s| paths::valid_slug(s));
    let mut out = vec![];
    for e in wings::list_dir(client, server.uuid, "/instances", 200).await? {
        if !e.directory || !paths::valid_slug(&e.name) {
            continue;
        }
        let slug = e.name.to_string();
        let Some(text) = wings::read_text(client, server.uuid, &format!("/instances/{slug}/.h0/instance.json"), 64 * 1024).await? else { continue };
        let Some((name, software, version, java)) = parse_instance(&text) else { continue };
        out.push(Target {
            active: active.as_deref() == Some(slug.as_str()),
            name: if name.is_empty() { slug.clone() } else { name },
            root: format!("/instances/{slug}"),
            instance: Some(slug),
            software: Some(software),
            version: Some(version),
            java,
        });
    }
    out.sort_by(|a, b| b.active.cmp(&a.active).then(a.root.cmp(&b.root)));
    Ok(out)
}

/// The target a request names (`instance` slug; null = the classic root, or the active instance on a
/// multi-instance server) with its profile (incl. `level-name` from its server.properties).
pub async fn resolve(client: &WingsClient, server: &Server, instance: Option<&str>) -> Result<(Target, Profile, Option<String>), String> {
    let all = list(client, server).await.map_err(|e| format!("could not read the server's instances: {e}"))?;
    let t = match instance {
        Some(s) => all.into_iter().find(|t| t.instance.as_deref() == Some(s)).ok_or("no such instance on this server")?,
        None => {
            if is_multi(&server.startup) {
                all.into_iter().find(|t| t.active).ok_or("this server runs instances and none is active; pick an instance")?
            } else {
                all.into_iter().next().ok_or("no target")?
            }
        }
    };
    let props = wings::read_text(client, server.uuid, &paths::join(&t.root, "server.properties"), 1024 * 1024).await.ok().flatten();
    let profile = Profile {
        game: "minecraft-java".into(),
        software: t.software.clone(),
        version: t.version.clone(),
        java: t.java,
        level_name: plan::level_name(props.as_deref()),
    };
    Ok((t, profile, props))
}

/// `ignored_files` for an instance-only core backup: every other instance plus the launcher markers (matches the
/// SPA's `instanceBackupIgnores`, frontend/src/features/instances/model.ts).
pub async fn backup_ignores(client: &WingsClient, server: &Server, target: &Target) -> Vec<String> {
    let Some(slug) = &target.instance else { return vec![] };
    let mut out = vec!["/.h0/active".to_string(), "/.h0/install".to_string()];
    if let Ok(list) = list(client, server).await {
        for t in list {
            if let Some(s) = t.instance
                && s != *slug
            {
                out.push(format!("/instances/{s}/"));
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detection() {
        assert!(is_multi("sh .h0/boot.sh"));
        assert!(!is_multi("java -jar server.jar"));
        assert_eq!(guess_software("Paper").as_deref(), Some("paper"));
        assert_eq!(guess_software("NeoForge 1.21").as_deref(), Some("neoforge"));
        assert_eq!(guess_software("Purpur (paper fork)").as_deref(), Some("purpur"));
        assert_eq!(guess_software("Generic Java"), None);
        let (n, s, v, j) = parse_instance(r#"{"name":"Survival","software":"Paper","version":"1.21.4","java":21}"#).unwrap();
        assert_eq!((n.as_str(), s.as_str(), v.as_str(), j), ("Survival", "paper", "1.21.4", Some(21)));
        assert!(parse_instance(r#"{"software":"evil","version":"1"}"#).is_none());
        assert!(parse_instance(r#"{"software":"paper","version":"1.21;rm"}"#).is_none());
    }
}
