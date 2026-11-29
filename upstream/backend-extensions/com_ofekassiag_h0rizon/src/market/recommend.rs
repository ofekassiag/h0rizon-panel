//! Add-on recommendations for one install target (2026-11-29, D-045). The Home Suggestion card and the
//! Marketplace's "Recommended for <server>" row both read `GET .../market/recommendations`.
//!
//! Signals, all read server-side:
//! - **software and version** of the target (`target::resolve`): only projects with a loader the target accepts
//!   (`compat::loaders_for`) and, when the version is known, a release for it;
//! - **what it already has**: the content manifest, files the manifest doesn't know, and indexed titles; a rule is
//!   skipped when anything installed covers it (CoreProtect, Prism or LogBlock all count as a block logger);
//! - **live stats**: 24-hour memory average and peak from Wings' utilization history, crashes (and OOM kills) in the
//!   last 7 days from `server_activities`, peak players in the last 7 days from `h0_player_samples`;
//! - **co-installs on this panel**: projects that other targets sharing at least one add-on with this one also have
//!   (only counts of distinct other servers leave the engine, and only from 2 up, so nothing about another server is
//!   revealed).
//!
//! Candidates are Modrinth projects (curated slugs plus co-installs), resolved in one cached `/v2/projects` call.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use shared::State;
use sqlx::Row;
use utoipa::ToSchema;

use crate::market::{Category, engine::compat};

/// Most items returned.
pub const LIMIT: usize = 8;
/// A co-install counts from this many other servers up (distinct servers, not instances).
const MIN_PEERS: i64 = 2;

/// What the engine knows about the target.
#[derive(Clone, Debug, Default)]
pub struct Facts {
    /// Server or instance name, for the headline.
    pub name: String,
    pub software: Option<String>,
    pub version: Option<String>,
    /// Provider project ids installed (any provider).
    pub installed_ids: HashSet<String>,
    /// Lower-case titles, project ids and file names of everything installed.
    pub installed_names: Vec<String>,
    /// 24-hour memory average and peak, as a share of the limit (0..1).
    pub mem_avg: Option<f64>,
    pub mem_peak: Option<f64>,
    pub crashes_7d: i64,
    pub oom_7d: bool,
    pub peak_players_7d: Option<i32>,
}

/// A project other targets on this panel have.
#[derive(Clone, Debug, PartialEq)]
pub struct Peer {
    pub project_id: String,
    /// Other servers that have it (and share an add-on with this one, unless `popular`).
    pub targets: i64,
    /// true when this target has nothing indexed yet: the count is panel-wide.
    pub popular: bool,
}

/// One Modrinth project, as `/v2/projects` describes it.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Project {
    pub id: String,
    pub slug: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default)]
    pub downloads: i64,
    #[serde(default)]
    pub loaders: Vec<String>,
    #[serde(default)]
    pub game_versions: Vec<String>,
    #[serde(default)]
    pub server_side: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, ToSchema, PartialEq)]
pub struct Rec {
    pub provider: String,
    /// Modrinth project id (what the install engine takes).
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub icon_url: Option<String>,
    pub downloads: i64,
    /// `plugin` | `mod`.
    pub category: String,
    /// Higher is more relevant; only the order matters.
    pub score: i64,
    /// The strongest signal: `memory` | `crash` | `missing` | `peers` | `popular`.
    pub signal: String,
    /// One line about the server ("Halevi is using 91 % of its memory").
    pub headline: String,
    /// Why this project helps.
    pub reason: String,
    /// Every signal that counted, strongest first, plus the compatibility line.
    pub reasons: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, ToSchema)]
pub struct Recommendations {
    pub software: Option<String>,
    pub version: Option<String>,
    /// `plugin` | `mod`; null when the software takes neither (vanilla, unknown).
    pub category: Option<String>,
    pub items: Vec<Rec>,
}

/// The category of add-ons a target takes, from its software.
pub fn kind(software: Option<&str>) -> Option<Category> {
    [Category::Plugin, Category::Mod]
        .into_iter()
        .find(|c| compat::loaders_for(*c, software).is_some_and(|l| !l.is_empty()))
}

struct Rule {
    slug: &'static str,
    cats: &'static [Category],
    /// Lower-case name parts: anything installed containing one covers this rule.
    covers: &'static [&'static str],
    /// Score when nothing else applies (0 = only on its signal).
    base: i64,
    headline: &'static str,
    reason: &'static str,
}

const P: &[Category] = &[Category::Plugin];
const M: &[Category] = &[Category::Mod];
const PM: &[Category] = &[Category::Plugin, Category::Mod];

// `{name}` is replaced with the target's name. Slugs verified with GET /v2/projects?ids=[…] on 2026-11-29.
const RULES: &[Rule] = &[
    Rule { slug: "spark", cats: PM, covers: &["spark"], base: 0, headline: "", reason: "spark shows which plugins, mods and chunks use the memory and the CPU." },
    Rule { slug: "ferrite-core", cats: M, covers: &["ferritecore", "ferrite-core"], base: 0, headline: "", reason: "FerriteCore cuts how much memory mods use, without changing the game." },
    Rule {
        slug: "coreprotect",
        cats: P,
        covers: &["coreprotect", "prism", "logblock"],
        base: 40,
        headline: "No block logger found on {name}",
        reason: "CoreProtect records who placed and broke every block, so griefing can be rolled back.",
    },
    Rule {
        slug: "ledger",
        cats: M,
        covers: &["ledger", "coreprotect"],
        base: 40,
        headline: "No block logger found on {name}",
        reason: "Ledger records who placed and broke every block, so griefing can be rolled back.",
    },
    Rule {
        slug: "luckperms",
        cats: PM,
        covers: &["luckperms", "permissionsex", "groupmanager"],
        base: 30,
        headline: "No permissions plugin found on {name}",
        reason: "LuckPerms sets who can use which commands, by group.",
    },
    Rule {
        slug: "chunky",
        cats: PM,
        covers: &["chunky"],
        base: 25,
        headline: "Pre-generate {name}’s world",
        reason: "Chunky builds chunks ahead of time, so exploring doesn’t lag the server.",
    },
    Rule {
        slug: "lithium",
        cats: M,
        covers: &["lithium", "canary", "radium"],
        base: 25,
        headline: "Speed up {name}’s ticks",
        reason: "Lithium optimizes game logic without changing how the game plays.",
    },
    Rule {
        slug: "essentialsx",
        cats: P,
        covers: &["essentials", "cmi"],
        base: 20,
        headline: "No essentials commands on {name}",
        reason: "EssentialsX adds /home, /spawn, /tpa, kits and more.",
    },
    Rule {
        slug: "geyser",
        cats: P,
        covers: &["geyser"],
        base: 20,
        headline: "Let Bedrock players join {name}",
        reason: "Geyser lets phones and consoles join a Java server.",
    },
    Rule {
        slug: "viaversion",
        cats: P,
        covers: &["viaversion"],
        base: 15,
        headline: "Let newer clients join {name}",
        reason: "ViaVersion lets players on newer Minecraft versions join.",
    },
];

fn pct(v: f64) -> i64 {
    (v * 100.0).round() as i64
}

/// A candidate before its project is resolved; keyed by slug (rules) or id (peers).
#[derive(Clone, Debug)]
struct Cand {
    key: String,
    score: i64,
    /// (score, signal, headline, reason), strongest kept first.
    signals: Vec<(i64, &'static str, String, String)>,
}

fn covered(f: &Facts, covers: &[&str]) -> bool {
    f.installed_names.iter().any(|n| covers.iter().any(|c| n.contains(c)))
}

fn rule_cands(f: &Facts, cat: Category) -> Vec<Cand> {
    let name = if f.name.trim().is_empty() { "this server" } else { f.name.trim() };
    let fill = |s: &str| s.replace("{name}", name);
    let mem_hot = f.mem_avg.is_some_and(|m| m >= 0.8) || f.mem_peak.is_some_and(|m| m >= 0.95);
    let mut out = vec![];
    for r in RULES.iter().filter(|r| r.cats.contains(&cat)) {
        if covered(f, r.covers) {
            continue;
        }
        let mut signals = vec![];
        let is_memory_tool = r.base == 0;
        if is_memory_tool {
            if f.oom_7d {
                signals.push((80, "crash", format!("{name} ran out of memory this week"), r.reason.to_string()));
            } else if mem_hot {
                let shown = f.mem_avg.filter(|m| *m >= 0.8).or(f.mem_peak).unwrap_or(0.0);
                let what = if f.mem_avg.is_some_and(|m| m >= 0.8) { "is using" } else { "peaked at" };
                signals.push((70, "memory", format!("{name} {what} {} % of its memory", pct(shown)), r.reason.to_string()));
            }
            if r.slug == "spark" && f.crashes_7d > 0 && !f.oom_7d {
                let times = if f.crashes_7d == 1 { "once".to_string() } else { format!("{} times", f.crashes_7d) };
                signals.push((40, "crash", format!("{name} crashed {times} this week"), "spark’s profiler shows what was slowing it down before a crash.".into()));
            }
        } else {
            signals.push((r.base, "missing", fill(r.headline), r.reason.to_string()));
            let players = f.peak_players_7d.unwrap_or(0);
            if matches!(r.slug, "coreprotect" | "ledger" | "luckperms") && players >= 3 {
                signals.push((15, "missing", fill(r.headline), format!("Up to {players} players were online this week.")));
            }
            if r.slug == "chunky" && mem_hot {
                // generating chunks while players explore is what pushes memory up
                signals.push((10, "memory", fill(r.headline), "Generating chunks while players explore uses memory.".into()));
            }
        }
        if signals.is_empty() {
            continue;
        }
        signals.sort_by(|a, b| b.0.cmp(&a.0));
        out.push(Cand { key: r.slug.to_string(), score: signals.iter().map(|s| s.0).sum(), signals });
    }
    out
}

fn peer_cands(f: &Facts, peers: &[Peer]) -> Vec<Cand> {
    let name = if f.name.trim().is_empty() { "this server" } else { f.name.trim() };
    peers
        .iter()
        .filter(|p| p.targets >= MIN_PEERS && !f.installed_ids.contains(&p.project_id))
        .map(|p| {
            let (score, signal, headline, reason) = if p.popular {
                ((8 * p.targets).min(32), "popular", "Popular on this panel".to_string(), format!("Installed on {} servers here.", p.targets))
            } else {
                (
                    (15 * p.targets).min(60),
                    "peers",
                    format!("Popular with servers like {name}"),
                    format!("Installed on {} other servers here that share add-ons with {name}.", p.targets),
                )
            };
            Cand { key: p.project_id.clone(), score, signals: vec![(score, signal, headline, reason)] }
        })
        .collect()
}

/// Every candidate key to resolve (slugs and ids), in a stable order.
pub fn keys(f: &Facts, peers: &[Peer]) -> Vec<String> {
    let Some(cat) = kind(f.software.as_deref()) else { return vec![] };
    let mut seen = HashSet::new();
    rule_cands(f, cat).into_iter().chain(peer_cands(f, peers)).map(|c| c.key).filter(|k| seen.insert(k.clone())).collect()
}

/// Scores the candidates against the resolved projects (keyed by id and by slug). Pure: tested below.
pub fn rank(f: &Facts, peers: &[Peer], projects: &HashMap<String, Project>) -> Vec<Rec> {
    let Some(cat) = kind(f.software.as_deref()) else { return vec![] };
    let accepted = compat::loaders_for(cat, f.software.as_deref()).unwrap_or(&[]);
    let mut merged: Vec<(Project, Cand)> = vec![];
    for c in rule_cands(f, cat).into_iter().chain(peer_cands(f, peers)) {
        let Some(p) = projects.get(&c.key) else { continue };
        if f.installed_ids.contains(&p.id) || covered(f, &[p.slug.to_ascii_lowercase().as_str()]) {
            continue;
        }
        if !p.loaders.iter().any(|l| accepted.contains(&l.as_str())) {
            continue;
        }
        if let Some(v) = f.version.as_deref()
            && !p.game_versions.is_empty()
            && !p.game_versions.iter().any(|g| g == v)
        {
            continue;
        }
        if p.server_side.as_deref() == Some("unsupported") {
            continue;
        }
        // a peer row for a project a rule already suggests adds to it
        if let Some((_, m)) = merged.iter_mut().find(|(q, _)| q.id == p.id) {
            m.score += c.score;
            m.signals.extend(c.signals);
        } else {
            merged.push((p.clone(), c));
        }
    }
    let compat_line = match (&f.software, &f.version) {
        (Some(s), Some(v)) => Some(format!("Has a release for {} {v}.", compat::software_name(Some(s)))),
        (Some(s), None) => Some(format!("Works with {}.", compat::software_name(Some(s)))),
        _ => None,
    };
    let mut out: Vec<Rec> = merged
        .into_iter()
        .map(|(p, mut c)| {
            c.signals.sort_by(|a, b| b.0.cmp(&a.0));
            let (_, signal, headline, reason) = c.signals[0].clone();
            let mut reasons: Vec<String> = vec![];
            for (_, _, _, r) in &c.signals {
                if !reasons.contains(r) {
                    reasons.push(r.clone());
                }
            }
            reasons.extend(compat_line.clone());
            Rec {
                provider: "modrinth".into(),
                project_id: p.id,
                slug: p.slug,
                title: p.title,
                description: p.description,
                icon_url: p.icon_url,
                downloads: p.downloads,
                category: cat.id().to_string(),
                score: c.score,
                signal: signal.into(),
                headline,
                reason,
                reasons,
            }
        })
        .collect();
    out.sort_by(|a, b| b.score.cmp(&a.score).then(b.downloads.cmp(&a.downloads)));
    out.truncate(VERIFY);
    out
}

/// How many ranked items get their versions checked (`verified`); at most `LIMIT` are returned.
pub const VERIFY: usize = 12;

/// Keeps the ranked items that have a release for this target's loader *and* version together (the project-level
/// lists in `rank` can't tell: a project may have Fabric releases for 1.21.4 but Paper ones only up to 1.20.6).
/// A project whose versions can't be read is left out. Versions come from the cached catalog call.
pub async fn verified(state: &State, items: Vec<Rec>, profile: &compat::Profile) -> Vec<Rec> {
    let checks = futures_util::future::join_all(items.into_iter().map(|r| async move {
        let Some(cat) = Category::parse(&r.category) else { return None };
        let versions = crate::market::engine::catalog::versions(state, crate::market::Provider::Modrinth, None, &r.project_id, cat, profile)
            .await
            .ok()
            .flatten()?;
        versions.iter().any(|v| compat::version_fits(cat, v, profile).is_ok()).then_some(r)
    }))
    .await;
    checks.into_iter().flatten().take(LIMIT).collect()
}

/* ---------------- reading the signals ---------------- */

/// Co-installs: Modrinth projects (not pulled in as a dependency) on other servers' targets sharing an add-on with
/// this one; when this one has nothing indexed, the panel's most installed ones. Counted per distinct server (never
/// this server's other instances), so two instances of one server never pass the threshold on their own.
pub async fn peers(db: &shared::database::Database, server: uuid::Uuid, slug: &str, category: &str) -> Result<Vec<Peer>, sqlx::Error> {
    let rows = sqlx::query(
        "WITH mine AS ( \
            SELECT DISTINCT project_id FROM h0_market_installs WHERE server_uuid = $1 AND instance_slug = $2 AND provider = 'modrinth' \
         ), others AS ( \
            SELECT server_uuid, instance_slug FROM h0_market_installs \
            WHERE provider = 'modrinth' AND server_uuid <> $1 \
              AND (NOT EXISTS (SELECT 1 FROM mine) OR project_id IN (SELECT project_id FROM mine)) \
            GROUP BY server_uuid, instance_slug \
         ) \
         SELECT i.project_id, count(DISTINCT i.server_uuid) AS n, NOT EXISTS (SELECT 1 FROM mine) AS popular \
         FROM h0_market_installs i JOIN others o ON o.server_uuid = i.server_uuid AND o.instance_slug = i.instance_slug \
         WHERE i.provider = 'modrinth' AND i.category = $3 AND i.required_by = '{}' \
           AND i.project_id NOT IN (SELECT project_id FROM mine) \
         GROUP BY i.project_id HAVING count(DISTINCT i.server_uuid) >= $4 \
         ORDER BY n DESC, i.project_id LIMIT 12",
    )
    .bind(server)
    .bind(slug)
    .bind(category)
    .bind(MIN_PEERS)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| Ok(Peer { project_id: r.try_get("project_id")?, targets: r.try_get("n")?, popular: r.try_get("popular")? }))
        .collect()
}

/// Crashes and OOM kills in the last 7 days, and peak players in the last 7 days.
pub async fn history(db: &shared::database::Database, server: uuid::Uuid) -> Result<(i64, bool, Option<i32>), sqlx::Error> {
    let row = sqlx::query(
        "SELECT count(*) AS n, coalesce(bool_or(coalesce((data->>'oom_killed')::boolean, false)), false) AS oom \
         FROM server_activities WHERE server_uuid = $1 AND event = 'server:crash.detected' AND created > now() - interval '7 days'",
    )
    .bind(server)
    .fetch_one(db.read())
    .await?;
    let players: Option<i32> = sqlx::query_scalar(
        "SELECT max(players) FROM h0_player_samples WHERE server_uuid = $1 AND bucket > (now() at time zone 'utc') - interval '7 days'",
    )
    .bind(server)
    .fetch_one(db.read())
    .await?;
    Ok((row.try_get("n")?, row.try_get("oom")?, players))
}

/// 24-hour memory average and peak as a share of the server's limit, from Wings; None when unknown or unlimited.
pub async fn memory(client: &wings_api::client::WingsClient, server: &shared::models::server::Server) -> (Option<f64>, Option<f64>) {
    let limit = (server.memory.max(0) as f64) * 1024.0 * 1024.0;
    if limit <= 0.0 {
        return (None, None);
    }
    let now = chrono::Utc::now();
    let q = wings_api::servers_server_utilization_history::get::Query {
        start: Some((now - chrono::Duration::hours(24)).into()),
        end: Some(now.into()),
        points: Some(24),
        ..Default::default()
    };
    let Ok(h) = client.get_servers_server_utilization_history(server.uuid, &q).await else { return (None, None) };
    let mem: Vec<f64> = h.points.iter().filter_map(|p| p.memory_average_bytes).map(|b| b as f64).collect();
    let avg = (!mem.is_empty()).then(|| mem.iter().sum::<f64>() / mem.len() as f64 / limit);
    let peak = h.points.iter().filter_map(|p| p.memory_max_bytes).max().map(|p| p as f64 / limit);
    (avg, peak)
}

/// Lower-case file name of a content path (`plugins/CoreProtect-22.4.jar` → `coreprotect-22.4.jar`).
pub fn file_name(path: &str) -> String {
    path.rsplit('/').next().unwrap_or(path).to_ascii_lowercase()
}

/// Resolves slugs and ids in one cached `/v2/projects` call; the map has each project under its id and its slug.
pub async fn resolve(state: &State, keys: &[String]) -> anyhow::Result<HashMap<String, Project>> {
    let mut out = HashMap::new();
    if keys.is_empty() {
        return Ok(out);
    }
    let keys: Vec<String> = keys.iter().filter(|k| crate::market::valid_project_id(crate::market::Provider::Modrinth, k)).cloned().collect();
    for p in crate::market::engine::catalog::modrinth_projects(state, &keys).await? {
        out.insert(p.slug.clone(), p.clone());
        out.insert(p.id.clone(), p);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn proj(id: &str, slug: &str, loaders: &[&str], games: &[&str]) -> Project {
        Project {
            id: id.into(),
            slug: slug.into(),
            title: slug.into(),
            loaders: loaders.iter().map(|s| s.to_string()).collect(),
            game_versions: games.iter().map(|s| s.to_string()).collect(),
            downloads: 10,
            ..Default::default()
        }
    }

    fn catalog() -> HashMap<String, Project> {
        let list = [
            proj("SPK", "spark", &["fabric", "forge", "neoforge"], &["1.21.4"]),
            proj("FER", "ferrite-core", &["fabric", "neoforge"], &["1.21.4"]),
            proj("CP", "coreprotect", &["paper", "spigot"], &["1.21.4"]),
            proj("LED", "ledger", &["fabric"], &["1.21.4"]),
            proj("LP", "luckperms", &["paper", "fabric"], &["1.21.4"]),
            proj("CHK", "chunky", &["paper", "fabric"], &["1.21.4"]),
            proj("LIT", "lithium", &["fabric"], &["1.21.1"]),
            proj("ESS", "essentialsx", &["paper"], &["1.21.4"]),
            proj("GEY", "geyser", &["paper"], &["1.21.4"]),
            proj("VIA", "viaversion", &["paper"], &["1.21.4"]),
            proj("TAB", "tab-was-taken", &["paper"], &["1.21.4"]),
        ];
        let mut m = HashMap::new();
        for p in list {
            m.insert(p.slug.clone(), p.clone());
            m.insert(p.id.clone(), p);
        }
        m
    }

    #[test]
    fn rank_keeps_at_most_verify() {
        assert!(rank(&facts("paper", Some("1.21.4"), &[]), &[], &catalog()).len() <= VERIFY);
    }

    fn facts(software: &str, version: Option<&str>, installed: &[&str]) -> Facts {
        Facts {
            name: "Halevi".into(),
            software: Some(software.into()),
            version: version.map(str::to_string),
            installed_names: installed.iter().map(|s| s.to_string()).collect(),
            ..Default::default()
        }
    }

    fn slugs(r: &[Rec]) -> Vec<&str> {
        r.iter().map(|x| x.slug.as_str()).collect()
    }

    #[test]
    fn plugins_skip_what_is_covered_and_order_by_score() {
        let f = facts("paper", Some("1.21.4"), &["prism-3.0.jar", "luckperms"]);
        let r = rank(&f, &[], &catalog());
        assert_eq!(slugs(&r), ["chunky", "essentialsx", "geyser", "viaversion"]);
        assert_eq!(r[0].headline, "Pre-generate Halevi’s world");
        assert_eq!(r[0].category, "plugin");
        assert_eq!(r[0].reasons.last().unwrap(), "Has a release for Paper 1.21.4.");
    }

    #[test]
    fn mods_filter_by_loader_and_version() {
        // lithium has no 1.21.4 release; spark and ferrite-core only show on a signal
        let r = rank(&facts("fabric", Some("1.21.4"), &[]), &[], &catalog());
        assert_eq!(slugs(&r), ["ledger", "luckperms", "chunky"]);
        assert!(rank(&facts("vanilla", Some("1.21.4"), &[]), &[], &catalog()).is_empty());
    }

    #[test]
    fn memory_and_crashes_lead() {
        let mut f = facts("fabric", Some("1.21.4"), &[]);
        f.mem_avg = Some(0.912);
        let r = rank(&f, &[], &catalog());
        assert_eq!(slugs(&r)[..2], ["spark", "ferrite-core"]);
        assert_eq!(r[0].headline, "Halevi is using 91 % of its memory");
        assert_eq!(r[0].signal, "memory");
        f.mem_avg = Some(0.5);
        f.oom_7d = true;
        f.crashes_7d = 2;
        let r = rank(&f, &[], &catalog());
        assert_eq!(r[0].headline, "Halevi ran out of memory this week");
        f.oom_7d = false;
        let r = rank(&f, &[], &catalog());
        assert_eq!((r[0].slug.as_str(), r[0].headline.as_str()), ("spark", "Halevi crashed 2 times this week"));
    }

    #[test]
    fn peers_count_from_two_and_merge_with_rules() {
        let f = facts("paper", Some("1.21.4"), &["coreprotect"]);
        let peers = vec![
            Peer { project_id: "TAB".into(), targets: 4, popular: false },
            Peer { project_id: "GEY".into(), targets: 3, popular: false },
            Peer { project_id: "VIA".into(), targets: 1, popular: false },
        ];
        let r = rank(&f, &peers, &catalog());
        assert_eq!(slugs(&r)[..2], ["geyser", "tab-was-taken"]);
        assert_eq!(r[0].score, 20 + 45);
        assert_eq!(r[1].signal, "peers");
        assert_eq!(r[1].reason, "Installed on 4 other servers here that share add-ons with Halevi.");
        // one peer below the threshold adds nothing
        assert_eq!(r.iter().find(|x| x.slug == "viaversion").unwrap().score, 15);
    }

    #[test]
    fn installed_ids_and_slugs_are_never_suggested() {
        let mut f = facts("paper", Some("1.21.4"), &[]);
        f.installed_ids.insert("CHK".into());
        f.installed_names.push("geyser-spigot.jar".into());
        let r = rank(&f, &[Peer { project_id: "CHK".into(), targets: 5, popular: true }], &catalog());
        assert!(!slugs(&r).contains(&"chunky"));
        assert!(!slugs(&r).contains(&"geyser"));
    }

    #[test]
    fn keys_cover_rules_and_peers_once() {
        let f = facts("paper", None, &[]);
        let k = keys(&f, &[Peer { project_id: "TAB".into(), targets: 2, popular: true }]);
        assert!(k.contains(&"coreprotect".to_string()) && k.contains(&"TAB".to_string()));
        assert!(!k.contains(&"ledger".to_string()));
        assert_eq!(file_name("plugins/CoreProtect-22.4.jar"), "coreprotect-22.4.jar");
    }
}
