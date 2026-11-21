//! Software builds ("Build 233 is out"). Every 6 hours the extras task looks at each H0rizon multi-instance server:
//! the active instance's `.h0/instance.json` names `software`, `version` and, once installed, `build` (written by the
//! egg installer and by the SPA's MCJars install). The newest build of that software and version comes from MCJars
//! (`https://mcjars.app/api/v2/builds/{TYPE}/{version}`, the same API the SPA's SoftwarePicker uses), fetched
//! server-side with the market fetcher (timeout, size cap, fixed host; the type and version are checked against
//! strict patterns before they go into the URL) and kept in `h0_software_builds`. A newer build sends a `build`
//! notification. The Settings › Software chip itself is computed by the SPA from MCJars, so it works without the
//! extension. Classic (single-instance) servers have no build record the extension can read, so they are skipped.

use serde::Deserialize;
use shared::State;
use sqlx::Row;

use super::notify::{self, New};
use crate::market::{
    self,
    engine::{paths, target, wings},
};

pub const MCJARS: &str = "https://mcjars.app/api";
pub const REFRESH_SECS: i64 = 6 * 3600;
const MAX_SERVERS: i64 = 300;

/// `paper` → `PAPER` (MCJars type ids), only `[A-Z0-9_]{2,40}`.
pub fn type_id(software: &str) -> Option<String> {
    let t: String = software.trim().to_ascii_uppercase().chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect();
    (2..=40).contains(&t.len()).then_some(t)
}

pub fn valid_version(v: &str) -> bool {
    !v.is_empty()
        && v.len() <= 48
        && v.chars().next().is_some_and(|c| c.is_ascii_alphanumeric())
        && v.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '+' | '_' | '-'))
}

/// The build number from an instance.json `build` (`232`, `#232`, `build 232`); None for `release`, `loader 0.16`.
pub fn build_number(build: &str) -> Option<i64> {
    let b = build.trim().trim_start_matches('#').trim_start_matches("build").trim();
    (!b.is_empty() && b.len() <= 9 && b.chars().all(|c| c.is_ascii_digit())).then(|| b.parse().ok()).flatten()
}

#[derive(Deserialize)]
struct BuildRow {
    #[serde(rename = "buildNumber")]
    build_number: Option<i64>,
    #[serde(default)]
    name: String,
    #[serde(default)]
    experimental: bool,
}

#[derive(Deserialize)]
struct Builds {
    #[serde(default)]
    builds: Vec<BuildRow>,
}

/// Newest stable build `(number, name)` in an MCJars builds reply.
pub fn newest(body: &[u8]) -> Option<(i64, String)> {
    let b: Builds = serde_json::from_slice(body).ok()?;
    b.builds.into_iter().filter(|x| !x.experimental).filter_map(|x| Some((x.build_number?, x.name))).max_by_key(|(n, _)| *n)
}

pub fn message(server: uuid::Uuid, server_name: &str, slug: &str, software: &str, version: &str, have: i64, latest: i64) -> New {
    New {
        server: Some(server),
        kind: "build",
        title: format!("Build {latest} is out"),
        body: format!("{software} {version} on {server_name} runs build {have}. Update it from Settings › Software."),
        link: Some(notify::server_link(server, "settings")),
        dedupe: format!("build:{server}:{slug}:{latest}"),
    }
}

async fn latest(state: &State, ty: &str, version: &str) -> anyhow::Result<Option<i64>> {
    let row = sqlx::query("SELECT build_number FROM h0_software_builds WHERE software = $1 AND version = $2 AND checked_at > now() - make_interval(secs => $3)")
        .bind(ty)
        .bind(version)
        .bind(REFRESH_SECS as f64)
        .fetch_optional(state.database.read())
        .await?;
    if let Some(r) = row {
        return Ok(Some(r.try_get::<i32, _>("build_number")? as i64));
    }
    let url = format!("{MCJARS}/v2/builds/{ty}/{version}?fields=id,name,buildNumber,experimental,created");
    let Some(body) = market::fetch(&state.client, &url, None).await? else { return Ok(None) };
    let Some((n, name)) = newest(&body) else { return Ok(None) };
    sqlx::query(
        "INSERT INTO h0_software_builds (software, version, build_number, build_name) VALUES ($1, $2, $3, $4) \
         ON CONFLICT (software, version) DO UPDATE SET build_number = EXCLUDED.build_number, build_name = EXCLUDED.build_name, checked_at = now()",
    )
    .bind(ty)
    .bind(version)
    .bind(n.clamp(0, i32::MAX as i64) as i32)
    .bind(name.chars().take(100).collect::<String>())
    .execute(state.database.write())
    .await?;
    Ok(Some(n))
}

#[derive(Deserialize)]
struct InstanceBuild {
    #[serde(default)]
    build: Option<serde_json::Value>,
}

pub async fn produce(state: &State) -> anyhow::Result<()> {
    let rows = sqlx::query("SELECT uuid FROM servers WHERE NOT suspended AND status IS NULL AND startup LIKE '%.h0/boot.sh%' LIMIT $1")
        .bind(MAX_SERVERS)
        .fetch_all(state.database.read())
        .await?;
    for r in &rows {
        let id: uuid::Uuid = r.try_get("uuid")?;
        if let Err(e) = check_server(state, id).await {
            tracing::debug!(server = %id, "h0rizon: build check failed: {e:#}");
        }
    }
    Ok(())
}

async fn check_server(state: &State, id: uuid::Uuid) -> anyhow::Result<()> {
    let Some(server) = <shared::models::server::Server as shared::models::ByUuid>::by_uuid_optional(&state.database, id).await? else { return Ok(()) };
    let client = wings::client_for(state, &server).await?;
    let targets = target::list(&client, &server).await?;
    let Some(t) = targets.into_iter().find(|t| t.active && t.instance.is_some()) else { return Ok(()) };
    let (Some(sw), Some(version), Some(slug)) = (t.software.clone(), t.version.clone(), t.instance.clone()) else { return Ok(()) };
    let (Some(ty), true) = (type_id(&sw), valid_version(&version)) else { return Ok(()) };
    let meta = wings::read_text(&client, server.uuid, &paths::join(&t.root, ".h0/instance.json"), 64 * 1024).await?;
    let have = meta
        .and_then(|m| serde_json::from_str::<InstanceBuild>(&m).ok())
        .and_then(|m| m.build)
        .and_then(|b| match b {
            serde_json::Value::Number(n) => n.as_i64(),
            serde_json::Value::String(s) => build_number(&s),
            _ => None,
        });
    let Some(have) = have else { return Ok(()) };
    let Some(newest) = latest(state, &ty, &version).await? else { return Ok(()) };
    if newest > have {
        notify::to_server(&state.database, server.uuid, "settings.install", message(server.uuid, &server.name, &slug, &sw, &version, have, newest)).await?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn type_ids_and_versions_are_strict() {
        assert_eq!(type_id("paper").as_deref(), Some("PAPER"));
        assert_eq!(type_id("velocity-ctd").as_deref(), Some("VELOCITY_CTD"));
        assert_eq!(type_id("x"), None);
        assert!(valid_version("1.21.4"));
        assert!(valid_version("24w14a"));
        assert!(!valid_version("../x"));
        assert!(!valid_version("1.21/../.."));
        assert!(!valid_version(""));
    }

    #[test]
    fn build_numbers() {
        assert_eq!(build_number("232"), Some(232));
        assert_eq!(build_number("#232"), Some(232));
        assert_eq!(build_number("build 7"), Some(7));
        assert_eq!(build_number("release"), None);
        assert_eq!(build_number("loader 0.16.9"), None);
        assert_eq!(build_number(""), None);
    }

    #[test]
    fn newest_stable_build() {
        let body = br##"{"success":true,"builds":[{"id":1,"name":"#231","buildNumber":231,"experimental":false},
            {"id":3,"name":"#234","buildNumber":234,"experimental":true},{"id":2,"name":"#233","buildNumber":233,"experimental":false}]}"##;
        assert_eq!(newest(body), Some((233, "#233".into())));
        assert_eq!(newest(b"{}"), None);
        assert_eq!(newest(b"not json"), None);
    }

    #[test]
    fn message_text() {
        let n = message(uuid::Uuid::nil(), "smp", "main", "paper", "1.21.4", 232, 233);
        assert_eq!(n.title, "Build 233 is out");
        assert_eq!(n.body, "paper 1.21.4 on smp runs build 232. Update it from Settings › Software.");
        assert_eq!(n.dedupe, format!("build:{}:main:233", uuid::Uuid::nil()));
    }
}
