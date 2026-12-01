//! Compatibility between a provider version and an install target (MARKETPLACE_PLAN.md §7 step 2, §13 #5).
//! A port of the SPA's `frontend/src/features/market/compat.ts` (`checkCompat`), so the browser badge and the
//! engine agree. Pure: no network.

use serde::Serialize;
use utoipa::ToSchema;

use crate::market::{Category, Version};

/// What the engine knows about a target (instance or classic game root).
#[derive(Clone, Debug, Default, PartialEq, Serialize, serde::Deserialize, ToSchema)]
pub struct Profile {
    pub game: String,
    /// paper | purpur | vanilla | fabric | quilt | forge | neoforge | folia | velocity | waterfall | bungeecord | spigot
    pub software: Option<String>,
    /// Minecraft version, when known.
    pub version: Option<String>,
    pub java: Option<i64>,
    /// `level-name` from server.properties (validated), default `world`.
    pub level_name: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Compatible,
    NeedsDeps,
    Outdated,
    Incompatible,
    Unknown,
}

#[derive(Clone, Debug, PartialEq, Serialize, ToSchema)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Fix {
    OtherVersion { label: String, version_id: String },
    NewInstance { label: String, software: String, version: Option<String> },
    InstallDeps { label: String },
}

#[derive(Clone, Debug, PartialEq)]
pub struct Compat {
    pub status: Status,
    pub reasons: Vec<String>,
    pub fixes: Vec<Fix>,
    pub best: Option<Version>,
}

const PROXIES: &[&str] = &["velocity", "waterfall", "bungeecord"];
/// Software the instance installer can set up today (ADR 0007 egg).
pub const INSTALLABLE_SOFTWARE: &[&str] = &["paper", "purpur", "vanilla", "fabric"];

fn plugin_loaders_for(s: &str) -> &'static [&'static str] {
    match s {
        "paper" => &["paper", "spigot", "bukkit"],
        "purpur" => &["purpur", "paper", "spigot", "bukkit"],
        "spigot" => &["spigot", "bukkit"],
        "folia" => &["folia"],
        "velocity" => &["velocity"],
        "waterfall" => &["waterfall", "bungeecord"],
        "bungeecord" => &["bungeecord"],
        _ => &[],
    }
}

fn mod_loaders_for(s: &str) -> &'static [&'static str] {
    match s {
        "fabric" => &["fabric"],
        "quilt" => &["quilt", "fabric"],
        "forge" => &["forge"],
        "neoforge" => &["neoforge"],
        _ => &[],
    }
}

pub fn software_name(s: Option<&str>) -> String {
    let Some(s) = s else { return "unknown software".into() };
    match s {
        "paper" => "Paper",
        "purpur" => "Purpur",
        "spigot" => "Spigot",
        "folia" => "Folia",
        "velocity" => "Velocity",
        "waterfall" => "Waterfall",
        "bungeecord" => "BungeeCord",
        "fabric" => "Fabric",
        "quilt" => "Quilt",
        "forge" => "Forge",
        "neoforge" => "NeoForge",
        "vanilla" => "Vanilla",
        "bukkit" => "Bukkit",
        other => other,
    }
    .to_string()
}

/// Loaders a target accepts for a category; None = any (data packs, resource packs, worlds).
pub fn loaders_for(category: Category, software: Option<&str>) -> Option<&'static [&'static str]> {
    let s = software.unwrap_or("");
    match category {
        Category::Plugin => Some(plugin_loaders_for(s)),
        Category::Mod | Category::Modpack => Some(mod_loaders_for(s)),
        _ => None,
    }
}

fn software_for(category: Category, loaders: &[String]) -> Option<&'static str> {
    let has = |l: &str| loaders.iter().any(|x| x == l);
    match category {
        Category::Plugin => {
            if has("paper") || has("spigot") || has("bukkit") {
                Some("paper")
            } else if has("purpur") {
                Some("purpur")
            } else {
                None
            }
        }
        Category::Mod | Category::Modpack => has("fabric").then_some("fabric"),
        _ => None,
    }
}

fn is_release(v: &Version) -> bool {
    v.version_type.is_empty() || v.version_type == "release"
}

fn installable(v: &Version) -> bool {
    !v.files.is_empty()
}

/// Newest first by publish date (stable, so provider order breaks ties).
pub fn newest(versions: &[Version]) -> Vec<Version> {
    let mut all = versions.to_vec();
    all.sort_by(|a, b| b.date_published.as_deref().unwrap_or("").cmp(a.date_published.as_deref().unwrap_or("")));
    all
}

/// [`check`] for versions listed without files (FTB, ATLauncher: the files are read at install time): every version
/// counts as installable, and `best` is the listed version itself (still without files).
pub fn check_listed(category: Category, versions: &[Version], target: &Profile, where_: &str, channel_beta: bool) -> Compat {
    let marked: Vec<Version> = versions
        .iter()
        .cloned()
        .map(|mut v| {
            if v.files.is_empty() {
                v.files.push(crate::market::VersionFile { url: String::new(), filename: String::new(), size: 0, primary: true, hashes: Default::default() });
            }
            v
        })
        .collect();
    let mut c = check(category, &marked, target, where_, None, channel_beta);
    c.best = c.best.and_then(|b| versions.iter().find(|v| v.id == b.id).cloned());
    c
}

/// `checkCompat` from the SPA. `channel_beta` = the target's update channel is `beta`.
pub fn check(
    category: Category,
    versions: &[Version],
    target: &Profile,
    where_: &str,
    installed_version_id: Option<&str>,
    channel_beta: bool,
) -> Compat {
    let all = newest(versions);
    let mut reasons = vec![];
    let mut fixes = vec![];
    let software = target.software.as_deref();

    if PROXIES.contains(&software.unwrap_or("")) && category != Category::Plugin {
        return Compat {
            status: Status::Incompatible,
            reasons: vec![format!("{where_} is a {} proxy; proxies only run proxy plugins.", software_name(software))],
            fixes,
            best: None,
        };
    }

    let accepts = loaders_for(category, software);
    let loader_ok = |v: &Version| accepts.is_none_or(|a| v.loaders.iter().any(|l| a.contains(&l.as_str())));
    let game_ok = |v: &Version| {
        target.version.as_ref().is_none_or(|tv| v.game_versions.is_empty() || v.game_versions.iter().any(|g| g == tv))
    };
    let channel_ok = |v: &Version| channel_beta || is_release(v);

    if let Some(a) = accepts
        && a.is_empty()
    {
        let loaders: Vec<String> = all.iter().flat_map(|v| v.loaders.clone()).collect();
        let need = software_for(category, &loaders);
        reasons.push(match software {
            Some(_) => format!(
                "{where_} runs {}, which can't load {}.",
                software_name(software),
                if category == Category::Plugin { "plugins" } else { "mods" }
            ),
            None => format!("The software on {where_} is unknown."),
        });
        if let Some(n) = need {
            fixes.push(Fix::NewInstance {
                label: format!("Create a {} instance for it", software_name(Some(n))),
                software: n.into(),
                version: target.version.clone(),
            });
        }
        return Compat { status: Status::Incompatible, reasons, fixes, best: None };
    }

    let for_loader: Vec<&Version> = all.iter().filter(|v| loader_ok(v)).collect();
    if for_loader.is_empty() {
        let mut loaders: Vec<String> = vec![];
        for l in all.iter().flat_map(|v| v.loaders.iter()) {
            if !loaders.contains(l) {
                loaders.push(l.clone());
            }
        }
        let list = loaders.iter().map(|l| software_name(Some(l))).collect::<Vec<_>>().join(", ");
        reasons.push(format!(
            "No version works on {}{}.",
            software_name(software),
            if loaders.is_empty() { String::new() } else { format!("; it supports {list}") }
        ));
        if let Some(n) = software_for(category, &loaders)
            && Some(n) != software
        {
            fixes.push(Fix::NewInstance {
                label: format!("Create a {} instance for it", software_name(Some(n))),
                software: n.into(),
                version: target.version.clone(),
            });
        }
        return Compat { status: Status::Incompatible, reasons, fixes, best: None };
    }

    let matching: Vec<&Version> = for_loader.iter().copied().filter(|v| game_ok(v) && installable(v)).collect();
    let best = matching.iter().copied().find(|v| channel_ok(v)).cloned();
    let Some(best) = best else {
        let other = for_loader
            .iter()
            .copied()
            .find(|v| installable(v) && channel_ok(v))
            .or_else(|| for_loader.iter().copied().find(|v| installable(v)));
        let unavailable = for_loader.iter().copied().find(|v| game_ok(v) && !installable(v));
        if let Some(u) = unavailable.and_then(|u| u.unavailable.clone()) {
            reasons.push(u);
        } else if !matching.is_empty() {
            reasons.push(format!("Only pre-release versions exist for Minecraft {}.", target.version.as_deref().unwrap_or("?")));
        } else {
            reasons.push(format!("No version supports Minecraft {}.", target.version.as_deref().unwrap_or("?")));
        }
        if let Some(o) = other {
            let n = o.game_versions.len();
            let gv = o.game_versions[n.saturating_sub(3)..].join(", ");
            fixes.push(Fix::OtherVersion {
                label: format!("Use {} (for {gv}) anyway", o.version_number),
                version_id: o.id.clone(),
            });
            let need = software_for(category, &o.loaders).or(software);
            if let (Some(need), Some(mc)) = (need, o.game_versions.last())
                && INSTALLABLE_SOFTWARE.contains(&need)
            {
                fixes.push(Fix::NewInstance {
                    label: format!("Create a {} {mc} instance for it", software_name(Some(need))),
                    software: need.into(),
                    version: Some(mc.clone()),
                });
            }
        }
        return Compat { status: Status::Incompatible, reasons, fixes, best: None };
    };

    let required = best.dependencies.iter().filter(|d| d.dependency_type == "required").count();
    if let Some(inst) = installed_version_id
        && inst != best.id
    {
        let installed = all.iter().find(|v| v.id == inst);
        if installed.is_none_or(|i| i.date_published.as_deref().unwrap_or("") < best.date_published.as_deref().unwrap_or("")) {
            return Compat {
                status: Status::Outdated,
                reasons: vec![format!("{} is available.", best.version_number)],
                fixes: vec![],
                best: Some(best),
            };
        }
    }
    if required > 0 {
        let s = if required == 1 { "dependency" } else { "dependencies" };
        let p = if required == 1 { "project" } else { "projects" };
        fixes.push(Fix::InstallDeps { label: format!("Install {required} required {s} too") });
        return Compat {
            status: Status::NeedsDeps,
            reasons: vec![format!("Needs {required} other {p} to work.")],
            fixes,
            best: Some(best),
        };
    }
    Compat { status: Status::Compatible, reasons: vec![], fixes: vec![], best: Some(best) }
}

/// Whether one explicitly chosen version fits the target (loader + game version), for `version_id` requests.
/// `major.minor` of a Minecraft version ("1.21.1" → "1.21").
fn minor_line(v: &str) -> &str {
    match v.match_indices('.').nth(1) {
        Some((i, _)) => &v[..i],
        None => v,
    }
}

/// v1.2 Content "Version mismatch": does the **installed** version suit the target? `("ok" | "mismatch", reason)`.
/// The loader must match the software; the Minecraft version must be listed exactly for mods and modpacks, and on
/// the same `major.minor` line for plugins and datapacks (plugins usually run across patch releases). A version
/// that lists no Minecraft versions is not judged on that.
pub fn installed_fit(category: Category, v: &Version, target: &Profile) -> (&'static str, Option<String>) {
    let software = target.software.as_deref();
    if PROXIES.contains(&software.unwrap_or("")) && category != Category::Plugin {
        return ("mismatch", Some("Proxies only run proxy plugins.".into()));
    }
    if let Some(a) = loaders_for(category, software)
        && !v.loaders.is_empty()
        && !v.loaders.iter().any(|l| a.contains(&l.as_str()))
    {
        return ("mismatch", Some(format!("{} doesn't run on {}.", v.version_number, software_name(software))));
    }
    if let Some(game) = target.version.as_deref()
        && !v.game_versions.is_empty()
    {
        let strict = matches!(category, Category::Mod | Category::Modpack);
        let fits = if strict { v.game_versions.iter().any(|g| g == game) } else { v.game_versions.iter().any(|g| minor_line(g) == minor_line(game)) };
        if !fits {
            let made_for = v.game_versions.last().cloned().unwrap_or_default();
            return ("mismatch", Some(format!("Made for Minecraft {made_for}; this server runs {game}.")));
        }
    }
    ("ok", None)
}

pub fn version_fits(category: Category, v: &Version, target: &Profile) -> Result<(), String> {
    let software = target.software.as_deref();
    if PROXIES.contains(&software.unwrap_or("")) && category != Category::Plugin {
        return Err("Proxies only run proxy plugins.".into());
    }
    if let Some(a) = loaders_for(category, software) {
        if a.is_empty() {
            return Err(format!("{} can't load {}.", software_name(software), if category == Category::Plugin { "plugins" } else { "mods" }));
        }
        if !v.loaders.iter().any(|l| a.contains(&l.as_str())) {
            return Err(format!("{} {} doesn't run on {}.", v.name, v.version_number, software_name(software)));
        }
    }
    if v.files.is_empty() {
        return Err(v.unavailable.clone().unwrap_or_else(|| "This version has no installable file.".into()));
    }
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::market::{Dependency, Hashes, VersionFile};

    pub fn ver(id: &str, loaders: &[&str], games: &[&str], ty: &str, date: &str) -> Version {
        Version {
            id: id.into(),
            name: format!("P {id}"),
            version_number: id.into(),
            version_type: ty.into(),
            game_versions: games.iter().map(|s| s.to_string()).collect(),
            loaders: loaders.iter().map(|s| s.to_string()).collect(),
            date_published: Some(date.into()),
            files: vec![VersionFile {
                url: format!("https://cdn.modrinth.com/data/x/versions/{id}/{id}.jar"),
                filename: format!("{id}.jar"),
                size: 1000,
                primary: true,
                hashes: Hashes { sha512: Some("a".repeat(128)), sha256: None, sha1: Some("b".repeat(40)), md5: None },
            }],
            dependencies: vec![],
            unavailable: None,
            changelog: None,
            downloads: None,
        }
    }

    pub fn dep(project: &str, ty: &str) -> Dependency {
        Dependency { project_id: Some(project.into()), version_id: None, dependency_type: ty.into(), name: None, ..Default::default() }
    }

    pub fn profile(software: &str, version: &str) -> Profile {
        Profile {
            game: "minecraft-java".into(),
            software: Some(software.into()),
            version: Some(version.into()),
            java: None,
            level_name: "world".into(),
        }
    }

    #[test]
    fn compat_matrix() {
        let vs = vec![
            ver("3", &["paper"], &["1.21.4"], "beta", "2026-03"),
            ver("2", &["paper", "spigot"], &["1.21.4"], "release", "2026-02"),
            ver("1", &["paper"], &["1.20.1"], "release", "2026-01"),
        ];
        // release channel picks the newest release for the game version
        let c = check(Category::Plugin, &vs, &profile("paper", "1.21.4"), "s", None, false);
        assert_eq!(c.status, Status::Compatible);
        assert_eq!(c.best.unwrap().id, "2");
        // beta channel takes the beta
        let c = check(Category::Plugin, &vs, &profile("paper", "1.21.4"), "s", None, true);
        assert_eq!(c.best.unwrap().id, "3");
        // purpur loads paper plugins
        assert_eq!(check(Category::Plugin, &vs, &profile("purpur", "1.21.4"), "s", None, false).status, Status::Compatible);
        // fabric can't load plugins → new paper instance fix
        let c = check(Category::Plugin, &vs, &profile("fabric", "1.21.4"), "s", None, false);
        assert_eq!(c.status, Status::Incompatible);
        assert!(matches!(&c.fixes[0], Fix::NewInstance { software, .. } if software == "paper"));
        // no game version match → other-version fix
        let c = check(Category::Plugin, &vs, &profile("paper", "1.19.4"), "s", None, false);
        assert_eq!(c.status, Status::Incompatible);
        assert!(matches!(&c.fixes[0], Fix::OtherVersion { version_id, .. } if version_id == "2"));
        // proxies only take plugins
        assert_eq!(check(Category::Mod, &vs, &profile("velocity", "1.21.4"), "s", None, false).status, Status::Incompatible);
        // quilt takes fabric mods
        let mods = vec![ver("m", &["fabric"], &["1.21.4"], "release", "2026-01")];
        assert_eq!(check(Category::Mod, &mods, &profile("quilt", "1.21.4"), "s", None, false).status, Status::Compatible);
        assert_eq!(check(Category::Mod, &mods, &profile("forge", "1.21.4"), "s", None, false).status, Status::Incompatible);
        // data packs take any loader
        let dp = vec![ver("d", &["datapack"], &["1.21.4"], "release", "2026-01")];
        assert_eq!(check(Category::Datapack, &dp, &profile("paper", "1.21.4"), "s", None, false).status, Status::Compatible);
        // installed older version → outdated
        let c = check(Category::Plugin, &vs, &profile("paper", "1.21.4"), "s", Some("1"), false);
        assert_eq!(c.status, Status::Outdated);
        // required deps → needs_deps
        let mut with_dep = vs.clone();
        with_dep[1].dependencies = vec![dep("lib", "required"), dep("opt", "optional")];
        let c = check(Category::Plugin, &with_dep, &profile("paper", "1.21.4"), "s", None, false);
        assert_eq!(c.status, Status::NeedsDeps);
        assert!(version_fits(Category::Plugin, &vs[1], &profile("paper", "1.21.4")).is_ok());
        assert!(version_fits(Category::Plugin, &vs[1], &profile("fabric", "1.21.4")).is_err());
    }

    #[test]
    fn installed_version_mismatch() {
        let plugin = ver("a", &["paper"], &["1.21", "1.21.1"], "release", "2026-01-01");
        assert_eq!(installed_fit(Category::Plugin, &plugin, &profile("paper", "1.21.4")).0, "ok");
        let (s, why) = installed_fit(Category::Plugin, &plugin, &profile("paper", "1.20.6"));
        assert_eq!(s, "mismatch");
        assert_eq!(why.as_deref(), Some("Made for Minecraft 1.21.1; this server runs 1.20.6."));
        assert_eq!(installed_fit(Category::Plugin, &plugin, &profile("fabric", "1.21.1")).0, "mismatch");
        let m = ver("b", &["fabric"], &["1.21.1"], "release", "2026-01-01");
        assert_eq!(installed_fit(Category::Mod, &m, &profile("fabric", "1.21.1")).0, "ok");
        assert_eq!(installed_fit(Category::Mod, &m, &profile("fabric", "1.21.4")).0, "mismatch");
        let any = ver("c", &[], &[], "release", "2026-01-01");
        assert_eq!(installed_fit(Category::Mod, &any, &profile("fabric", "1.21.4")).0, "ok");
    }

    #[test]
    fn listed_versions_without_files_are_picked_by_loader_and_game_version() {
        let bare = |id: &str, games: &[&str], date: &str| {
            let mut v = ver(id, &["forge"], games, "release", date);
            v.files.clear();
            v
        };
        let vs = vec![bare("v1", &["1.21.4"], "2026-01-01"), bare("v2", &["1.21.4"], "2026-02-01"), bare("v3", &["1.20.1"], "2026-03-01")];
        // the plain check finds nothing installable
        assert!(check(Category::Modpack, &vs, &profile("forge", "1.21.4"), "S", None, false).best.is_none());
        let best = check_listed(Category::Modpack, &vs, &profile("forge", "1.21.4"), "S", false).best.unwrap();
        assert_eq!(best.id, "v2");
        assert!(best.files.is_empty());
        let r = check_listed(Category::Modpack, &vs, &profile("fabric", "1.21.4"), "S", false);
        assert!(r.best.is_none() && !r.reasons.is_empty());
    }
}
