//! Health score (design system HealthScore: start at 100 and subtract, recalculated every 5 minutes from the last
//! 24 hours). Pure scoring in [`score`]; [`gather`] reads the facts: the console log tail (plugin errors), Wings'
//! utilization history (memory and CPU averages) and current disk use, core's `server_activities`
//! (`server:crash.detected`, which Wings logs with `exit_code` and `oom_killed`), core's `server_backups`, the install
//! engine's `h0_market_installs` (updates waiting) and the active target's Java against its Minecraft version.
//! **TPS has no API** (Wings stats have none, and asking the game pollutes the console), so it is never scored and
//! the response says so in `not_counted`.

use chrono::{DateTime, Utc};
use regex::Regex;
use serde::{Deserialize, Serialize};
use shared::{State, models::server::Server};
use sqlx::Row;
use std::sync::LazyLock;
use tokio::io::AsyncReadExt;

use crate::market::engine::{store as engine_store, target, wings};

pub const CACHE_TTL_SECS: u64 = 300;
pub const RETENTION_DAYS: i64 = 30;
const LOG_LINES: u64 = 1000;
const LOG_MAX_BYTES: u64 = 1024 * 1024;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct PluginError {
    pub plugin: String,
    /// The exception class (NullPointerException) when one was seen.
    pub kind: Option<String>,
    pub count: i64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Facts {
    pub errors: Vec<PluginError>,
    pub crashes_7d: i64,
    /// RFC 3339 time of the latest crash and whether the kernel killed it for memory.
    pub last_crash: Option<String>,
    pub last_crash_oom: bool,
    /// 24-hour averages as a share of the limit (0..1); None = unknown or no limit.
    pub mem_avg: Option<f64>,
    pub mem_peak: Option<f64>,
    pub mem_limit_mib: i64,
    pub cpu_avg: Option<f64>,
    pub disk: Option<f64>,
    /// Titles of installed content with an update waiting (install engine).
    pub updates: Vec<String>,
    /// Unix seconds of the latest successful backup; None = none.
    pub last_backup: Option<i64>,
    /// false when the server can't have backups (limit 0 and none exist): the factor is left out.
    pub backups_known: bool,
    pub java: Option<i64>,
    pub java_needed: Option<i64>,
    /// Always None today (no TPS source).
    pub tps: Option<f64>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Factor {
    /// errors | crash | memory | cpu | tps | updates | backup | java | disk
    pub key: String,
    pub title: String,
    pub evidence: String,
    /// Points this costs now (fixing it adds them back).
    pub points: i64,
    /// bad | warn | info
    pub tone: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct Good {
    pub key: String,
    pub label: String,
    pub value: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Health {
    pub score: i64,
    /// poor | fair | good | excellent
    pub band: String,
    /// Sorted by points, largest first.
    pub factors: Vec<Factor>,
    pub good: Vec<Good>,
    /// Factors that could not be scored, by key (always includes `tps`).
    pub not_counted: Vec<String>,
    pub calculated_at: String,
}

pub fn band(score: i64) -> &'static str {
    match score {
        ..=39 => "poor",
        40..=69 => "fair",
        70..=89 => "good",
        _ => "excellent",
    }
}

fn pct(v: f64) -> String {
    format!("{} %", (v * 100.0).round() as i64)
}

fn ago(secs: i64) -> String {
    match secs {
        ..=3599 => format!("{} min ago", (secs / 60).max(1)),
        3600..=172_799 => format!("{} h ago", secs / 3600),
        _ => format!("{} days ago", secs / 86_400),
    }
}

/// The score from the facts, following the design system's rules exactly.
pub fn score(f: &Facts, now: i64) -> Health {
    let mut factors = Vec::new();
    let mut good = Vec::new();
    let mut not_counted = vec!["tps".to_string()];
    let push = |v: &mut Vec<Factor>, key: &str, title: String, evidence: String, points: i64, tone: &str| {
        v.push(Factor { key: key.into(), title, evidence, points, tone: tone.into() })
    };

    if f.errors.is_empty() {
        good.push(Good { key: "errors".into(), label: "Log".into(), value: "no plugin errors".into() });
    } else {
        let top = &f.errors[0];
        let title = if f.errors.len() == 1 { format!("{} throws errors", top.plugin) } else { format!("Errors from {} plugins", f.errors.len()) };
        let evidence = match &top.kind {
            Some(k) => format!("{k}, {} {} · {}", top.count, if top.count == 1 { "time" } else { "times" }, top.plugin),
            None => format!("{} {} in the log · {}", top.count, if top.count == 1 { "error" } else { "errors" }, top.plugin),
        };
        push(&mut factors, "errors", title, evidence, (f.errors.len() as i64 * 4).min(20), "bad");
    }

    if f.crashes_7d > 0 {
        let title = if f.crashes_7d == 1 { "Crashed once this week".to_string() } else { format!("Crashed {} times this week", f.crashes_7d) };
        let evidence = if f.last_crash_oom { "The last one ran out of memory".to_string() } else { "The last one ended with an error".to_string() };
        push(&mut factors, "crash", title, evidence, (f.crashes_7d * 5).min(15), "warn");
    } else {
        good.push(Good { key: "crash".into(), label: "Crashes".into(), value: "none this week".into() });
    }

    match f.mem_avg {
        Some(m) if m > 0.8 => {
            let peak = f.mem_peak.map(|p| format!(", peaks at {}", pct(p))).unwrap_or_default();
            push(&mut factors, "memory", "Memory is near the limit".into(), format!("{} on average{peak}", pct(m)), if m > 0.9 { 10 } else { 5 }, "warn")
        }
        Some(m) => good.push(Good { key: "memory".into(), label: "Memory".into(), value: format!("{} avg", pct(m)) }),
        None => not_counted.push("memory".into()),
    }

    match f.cpu_avg {
        Some(c) if c > 0.8 => push(&mut factors, "cpu", "CPU is near the limit".into(), format!("{} on average", pct(c)), if c > 0.95 { 10 } else { 5 }, "warn"),
        Some(c) => good.push(Good { key: "cpu".into(), label: "CPU".into(), value: format!("{} avg", pct(c)) }),
        None => not_counted.push("cpu".into()),
    }

    if let Some(t) = f.tps {
        // never reached today; kept so a TPS source only has to fill the fact
        not_counted.retain(|k| k != "tps");
        let points = if t < 15.0 { 15 } else if t < 18.0 { 8 } else if t < 19.5 { 2 } else { 0 };
        if points > 0 {
            push(&mut factors, "tps", "TPS dipped below 19.5".into(), format!("Average {t:.1}"), points, "info");
        } else {
            good.push(Good { key: "tps".into(), label: "TPS".into(), value: format!("{t:.1}") });
        }
    }

    if !f.updates.is_empty() {
        let n = f.updates.len();
        let list: Vec<&str> = f.updates.iter().take(3).map(String::as_str).collect();
        let more = if n > 3 { format!(" and {} more", n - 3) } else { String::new() };
        push(&mut factors, "updates", format!("{n} {} waiting", if n == 1 { "update" } else { "updates" }), format!("{}{more}", list.join(", ")), (n as i64).min(5), "info");
    }

    if f.backups_known {
        match f.last_backup {
            Some(at) if now - at <= 48 * 3600 => good.push(Good { key: "backup".into(), label: "Backups".into(), value: ago((now - at).max(0)) }),
            Some(at) => push(&mut factors, "backup", "No backup in 48 hours".into(), format!("The last one was {}", ago(now - at)), 8, "warn"),
            None => push(&mut factors, "backup", "No backup in 48 hours".into(), "This server has no backups yet".into(), 8, "warn"),
        }
    } else {
        not_counted.push("backup".into());
    }

    match (f.java, f.java_needed) {
        (Some(j), Some(n)) if j < n => push(&mut factors, "java", format!("Java {j} is older than needed"), format!("This version wants Java {n} or newer"), 5, "warn"),
        (Some(j), Some(_)) => good.push(Good { key: "java".into(), label: format!("Java {j}"), value: "as needed".into() }),
        _ => not_counted.push("java".into()),
    }

    match f.disk {
        Some(d) if d > 0.9 => push(&mut factors, "disk", "Disk is almost full".into(), format!("{} used", pct(d)), 5, "warn"),
        Some(d) => good.push(Good { key: "disk".into(), label: "Disk".into(), value: pct(d) }),
        None => not_counted.push("disk".into()),
    }

    factors.sort_by(|a, b| b.points.cmp(&a.points));
    let score = (100 - factors.iter().map(|x| x.points).sum::<i64>()).clamp(0, 100);
    Health {
        score,
        band: band(score).into(),
        factors,
        good,
        not_counted,
        calculated_at: DateTime::<Utc>::from_timestamp(now, 0).unwrap_or_default().to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
    }
}

/* ---------------- facts from the log ---------------- */

static PLUGIN_RE: LazyLock<Vec<Regex>> = LazyLock::new(|| {
    [
        r"Could not pass event \S+ to ([A-Za-z0-9_.-]+)",
        r"Error occurred while (?:enabling|disabling|loading) ([A-Za-z0-9_.-]+)",
        r"\[([A-Za-z0-9_.-]+)\] .*(?:Exception|Error)",
        r"Exception (?:in|while) .* ([A-Za-z0-9_.-]+) v[\d.]+",
    ]
    .iter()
    .map(|r| Regex::new(r).expect("static regex"))
    .collect()
});
static EXC_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b(?:[a-z][\w$]*\.)*([A-Z][\w$]*(?:Exception|Error))\b").expect("static regex"));
static LEVEL_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\b(ERROR|SEVERE)\b").expect("static regex"));
static TIME_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\[\d{2}:").expect("static regex"));
static ANSI_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\x1b\[[0-9;?]*[A-Za-z]").expect("static regex"));

/// Errors in the log grouped by plugin (or mod), most frequent first. Same rules as the SPA's `pluginErrors`
/// (web/src/features/server/logFacts.ts), so the card reads the same with or without the extension.
pub fn plugin_errors(log: &str) -> Vec<PluginError> {
    let mut by: Vec<PluginError> = Vec::new();
    let mut open: Option<usize> = None;
    for raw in log.lines() {
        let text = ANSI_RE.replace_all(raw, "");
        if LEVEL_RE.is_match(&text) {
            open = None;
            let Some(name) = PLUGIN_RE.iter().find_map(|re| re.captures(&text).and_then(|c| c.get(1)).map(|m| m.as_str().to_string())) else {
                continue;
            };
            let i = match by.iter().position(|e| e.plugin == name) {
                Some(i) => i,
                None => {
                    by.push(PluginError { plugin: name, kind: None, count: 0 });
                    by.len() - 1
                }
            };
            by[i].count += 1;
            if by[i].kind.is_none() {
                by[i].kind = EXC_RE.captures(&text).and_then(|c| c.get(1)).map(|m| m.as_str().to_string());
            }
            open = Some(i);
        } else if let Some(i) = open.filter(|_| !TIME_RE.is_match(&text)) {
            if by[i].kind.is_none() {
                by[i].kind = EXC_RE.captures(&text).and_then(|c| c.get(1)).map(|m| m.as_str().to_string());
            }
        } else {
            open = None;
        }
    }
    by.sort_by(|a, b| b.count.cmp(&a.count));
    by.truncate(20);
    by
}

/* ---------------- Java ---------------- */

static IMAGE_JAVA_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)(?:java|jdk|jre|temurin|openjdk)[_:-]?v?(\d{1,2})\b|:(\d{1,2})(?:[-.]|$)").expect("static regex"));

/// Java major from a Docker image (`…yolks:java_21`, `eclipse-temurin:17-jre`); None when it doesn't say.
pub fn java_from_image(image: &str) -> Option<i64> {
    let c = IMAGE_JAVA_RE.captures(image)?;
    let v: i64 = c.get(1).or_else(|| c.get(2))?.as_str().parse().ok()?;
    (8..=40).contains(&v).then_some(v)
}

/// The Java a Minecraft release needs (1.20.5+ → 21, 1.18+ → 17, 1.17 → 16, older → 8). None for snapshots and
/// version schemes it doesn't know (nothing is scored then).
pub fn java_needed(version: &str) -> Option<i64> {
    let mut it = version.split('.');
    if it.next()? != "1" {
        return None;
    }
    let minor: i64 = it.next()?.parse().ok()?;
    let patch: i64 = match it.next() {
        Some(p) => p.parse().ok()?,
        None => 0,
    };
    if it.next().is_some() {
        return None;
    }
    Some(match (minor, patch) {
        (m, _) if m > 20 => 21,
        (20, p) if p >= 5 => 21,
        (m, _) if m >= 18 => 17,
        (17, _) => 16,
        _ => 8,
    })
}

/* ---------------- gather ---------------- */

pub fn cache_key(server: uuid::Uuid) -> String {
    format!("h0rizon::health::{server}")
}

async fn log_tail(client: &wings_api::client::WingsClient, server: uuid::Uuid) -> Option<String> {
    let q = wings_api::servers_server_logs::get::Query { lines: Some(LOG_LINES), ..Default::default() };
    let reader = client.get_servers_server_logs(server, &q).await.ok()?;
    let mut buf = Vec::new();
    reader.take(LOG_MAX_BYTES).read_to_end(&mut buf).await.ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// Reads every fact. Wings being unreachable leaves the Wings facts unknown (not scored) instead of failing.
pub async fn gather(state: &State, server: &Server) -> anyhow::Result<Facts> {
    let mut f = Facts { mem_limit_mib: server.memory, ..Default::default() };
    let db = &state.database;

    let row = sqlx::query(
        "SELECT count(*) AS n, max(created) AS last, \
         (array_agg(coalesce((data->>'oom_killed')::boolean, false) ORDER BY created DESC))[1] AS oom \
         FROM server_activities WHERE server_uuid = $1 AND event = 'server:crash.detected' AND created > now() - interval '7 days'",
    )
    .bind(server.uuid)
    .fetch_one(db.read())
    .await?;
    f.crashes_7d = row.try_get("n")?;
    let last: Option<chrono::NaiveDateTime> = row.try_get("last")?;
    f.last_crash = last.map(|t| t.and_utc().to_rfc3339_opts(chrono::SecondsFormat::Secs, true));
    f.last_crash_oom = row.try_get::<Option<bool>, _>("oom")?.unwrap_or(false);

    let row = sqlx::query(
        "SELECT max(completed) FILTER (WHERE successful) AS last, count(*) AS n FROM server_backups \
         WHERE server_uuid = $1 AND deleted IS NULL",
    )
    .bind(server.uuid)
    .fetch_one(db.read())
    .await?;
    let last: Option<chrono::NaiveDateTime> = row.try_get("last")?;
    let n: i64 = row.try_get("n")?;
    f.last_backup = last.map(|t| t.and_utc().timestamp());
    f.backups_known = server.backup_limit > 0 || n > 0;

    let Ok(client) = wings::client_for(state, server).await else { return Ok(f) };

    if let Some(log) = log_tail(&client, server.uuid).await {
        f.errors = plugin_errors(&log);
    }

    let now = Utc::now();
    let q = wings_api::servers_server_utilization_history::get::Query {
        start: Some((now - chrono::Duration::hours(24)).into()),
        end: Some(now.into()),
        points: Some(24),
        ..Default::default()
    };
    if let Ok(h) = client.get_servers_server_utilization_history(server.uuid, &q).await {
        let limit = (server.memory.max(0) as f64) * 1024.0 * 1024.0;
        let mem: Vec<f64> = h.points.iter().filter_map(|p| p.memory_average_bytes).map(|b| b as f64).collect();
        let peak = h.points.iter().filter_map(|p| p.memory_max_bytes).max();
        if limit > 0.0 && !mem.is_empty() {
            f.mem_avg = Some(mem.iter().sum::<f64>() / mem.len() as f64 / limit);
            f.mem_peak = peak.map(|p| p as f64 / limit);
        }
        let cpu: Vec<f64> = h.points.iter().filter_map(|p| p.cpu_average).collect();
        let cpu_limit = if server.cpu > 0 { server.cpu as f64 } else { 100.0 };
        if !cpu.is_empty() {
            f.cpu_avg = Some(cpu.iter().sum::<f64>() / cpu.len() as f64 / cpu_limit);
        }
    }

    if server.disk > 0
        && let Ok(s) = client.get_servers_server(server.uuid).await
    {
        f.disk = Some(s.utilization.disk_bytes as f64 / (server.disk as f64 * 1024.0 * 1024.0));
    }

    if let Ok(targets) = target::list(&client, server).await
        && let Some(t) = targets.iter().find(|t| t.active).or(targets.first())
    {
        f.java = t.java.or_else(|| java_from_image(&server.image));
        f.java_needed = t.version.as_deref().and_then(java_needed);
        let slug = t.instance.clone().unwrap_or_default();
        if let Ok(rows) = engine_store::installs_for_servers(db, &[server.uuid], None, true).await {
            f.updates = rows.into_iter().filter(|r| r.instance_slug == slug).map(|r| r.title.unwrap_or(r.item.project_id)).take(50).collect();
        }
    } else {
        f.java = java_from_image(&server.image);
    }
    Ok(f)
}

/// Stores the score as this hour's sample (the latest of the hour wins).
pub async fn record(db: &shared::database::Database, server: uuid::Uuid, now: i64, score: i64) -> Result<(), sqlx::Error> {
    let bucket = DateTime::<Utc>::from_timestamp(now - now.rem_euclid(3600), 0).unwrap_or_default();
    sqlx::query(
        "INSERT INTO h0_health_samples (server_uuid, bucket, score) VALUES ($1, $2, $3) \
         ON CONFLICT (server_uuid, bucket) DO UPDATE SET score = EXCLUDED.score",
    )
    .bind(server)
    .bind(bucket)
    .bind(score.clamp(0, 100) as i16)
    .execute(db.write())
    .await?;
    Ok(())
}

/// Hourly scores of the last 7 days, oldest first, as `(unix secs, score)`.
pub async fn history(db: &shared::database::Database, server: uuid::Uuid) -> Result<Vec<(i64, i64)>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT extract(epoch FROM bucket)::bigint AS ts, score FROM h0_health_samples \
         WHERE server_uuid = $1 AND bucket > now() - interval '7 days' ORDER BY bucket",
    )
    .bind(server)
    .fetch_all(db.read())
    .await?;
    rows.iter().map(|r| Ok((r.try_get("ts")?, r.try_get::<i16, _>("score")? as i64))).collect()
}

/// Score now minus the score about a week ago (the oldest sample at least 6 days old); None without one.
pub fn trend(history: &[(i64, i64)], now: i64, score: i64) -> Option<i64> {
    history.iter().find(|(ts, _)| now - ts >= 6 * 86_400).map(|(_, s)| score - s)
}

pub async fn prune(db: &shared::database::Database) -> Result<u64, sqlx::Error> {
    Ok(sqlx::query("DELETE FROM h0_health_samples WHERE bucket < now() - make_interval(days => $1::int)")
        .bind(RETENTION_DAYS as i32)
        .execute(db.write())
        .await?
        .rows_affected())
}

/// Computes (or reuses the 5-minute cached) health and records the hourly sample.
pub async fn current(state: &State, server: &Server) -> anyhow::Result<Health> {
    let st = state.clone();
    let srv = server.clone();
    let h: Health = state
        .cache
        .cached(&cache_key(server.uuid), CACHE_TTL_SECS, || async move {
            let facts = gather(&st, &srv).await?;
            let h = score(&facts, Utc::now().timestamp());
            if let Err(e) = record(&st.database, srv.uuid, Utc::now().timestamp(), h.score).await {
                tracing::warn!(server = %srv.uuid, "h0rizon: recording health failed: {e:#}");
            }
            if let Err(e) = super::attention::store(&st.database, srv.uuid, &h, &facts).await {
                tracing::warn!(server = %srv.uuid, "h0rizon: storing the latest health failed: {e:#}");
            }
            Ok::<_, anyhow::Error>(h)
        })
        .await?;
    Ok(h)
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_800_000_000;

    fn healthy() -> Facts {
        Facts {
            mem_avg: Some(0.4),
            cpu_avg: Some(0.3),
            disk: Some(0.29),
            last_backup: Some(NOW - 4 * 3600),
            backups_known: true,
            java: Some(21),
            java_needed: Some(21),
            ..Default::default()
        }
    }

    #[test]
    fn a_healthy_server_scores_100_and_lists_what_is_fine() {
        let h = score(&healthy(), NOW);
        assert_eq!(h.score, 100);
        assert_eq!(h.band, "excellent");
        assert!(h.factors.is_empty());
        assert_eq!(h.not_counted, vec!["tps"]);
        let keys: Vec<&str> = h.good.iter().map(|g| g.key.as_str()).collect();
        assert_eq!(keys, ["errors", "crash", "memory", "cpu", "backup", "java", "disk"]);
        assert_eq!(h.good.iter().find(|g| g.key == "backup").unwrap().value, "4 h ago");
    }

    #[test]
    fn caps_and_points_follow_the_design_rules() {
        let mut f = healthy();
        f.errors = (0..7).map(|i| PluginError { plugin: format!("P{i}"), kind: None, count: 1 }).collect();
        f.crashes_7d = 5;
        f.mem_avg = Some(0.95);
        f.cpu_avg = Some(0.85);
        f.updates = (0..9).map(|i| format!("U{i}")).collect();
        f.last_backup = None;
        f.java = Some(17);
        f.disk = Some(0.95);
        let h = score(&f, NOW);
        let pts = |k: &str| h.factors.iter().find(|x| x.key == k).map(|x| x.points);
        assert_eq!(pts("errors"), Some(20));
        assert_eq!(pts("crash"), Some(15));
        assert_eq!(pts("memory"), Some(10));
        assert_eq!(pts("cpu"), Some(5));
        assert_eq!(pts("updates"), Some(5));
        assert_eq!(pts("backup"), Some(8));
        assert_eq!(pts("java"), Some(5));
        assert_eq!(pts("disk"), Some(5));
        assert_eq!(h.score, 100 - 73);
        assert_eq!(h.band, "poor");
        assert!(h.factors.windows(2).all(|w| w[0].points >= w[1].points));
        assert_eq!(h.factors.iter().find(|x| x.key == "updates").unwrap().evidence, "U0, U1, U2 and 6 more");
    }

    #[test]
    fn thresholds() {
        let mut f = healthy();
        f.mem_avg = Some(0.85);
        f.cpu_avg = Some(0.96);
        let h = score(&f, NOW);
        assert_eq!(h.factors.iter().find(|x| x.key == "memory").unwrap().points, 5);
        assert_eq!(h.factors.iter().find(|x| x.key == "cpu").unwrap().points, 10);
        assert_eq!(h.score, 85);
        assert_eq!(h.band, "good");
        f.last_backup = Some(NOW - 49 * 3600);
        assert_eq!(score(&f, NOW).factors.iter().find(|x| x.key == "backup").unwrap().points, 8);
    }

    #[test]
    fn unknown_facts_are_not_counted_not_penalised() {
        let h = score(&Facts::default(), NOW);
        assert_eq!(h.score, 100);
        for k in ["tps", "memory", "cpu", "backup", "java", "disk"] {
            assert!(h.not_counted.iter().any(|x| x == k), "{k}");
        }
    }

    #[test]
    fn tps_scores_only_when_a_source_exists() {
        let mut f = healthy();
        f.tps = Some(17.0);
        let h = score(&f, NOW);
        assert_eq!(h.factors[0].key, "tps");
        assert_eq!(h.factors[0].points, 8);
        assert!(!h.not_counted.iter().any(|x| x == "tps"));
    }

    #[test]
    fn bands() {
        assert_eq!(band(0), "poor");
        assert_eq!(band(39), "poor");
        assert_eq!(band(40), "fair");
        assert_eq!(band(69), "fair");
        assert_eq!(band(70), "good");
        assert_eq!(band(89), "good");
        assert_eq!(band(90), "excellent");
    }

    #[test]
    fn plugin_errors_group_by_plugin_with_the_exception() {
        let log = "[12:03:41 INFO]: Done (8.1s)!\n\
            [12:03:42 ERROR]: Could not pass event PlayerJoinEvent to Shops v2.1.0\n\
            java.lang.NullPointerException: boom\n\
            \tat a.b.C(C.java:1)\n\
            [12:03:43 ERROR]: Could not pass event PlayerJoinEvent to Shops v2.1.0\n\
            [12:04:00 ERROR]: Error occurred while enabling Foo v1 (Is it up to date?)\n\
            \x1b[31m[12:04:01 ERROR]: [Bar] java.io.IOException: disk\x1b[0m\n\
            [12:05:00 ERROR]: something without a plugin\n";
        let e = plugin_errors(log);
        assert_eq!(e.len(), 3);
        assert_eq!(e[0], PluginError { plugin: "Shops".into(), kind: Some("NullPointerException".into()), count: 2 });
        assert!(e.iter().any(|x| x.plugin == "Bar" && x.kind.as_deref() == Some("IOException")));
        assert!(e.iter().any(|x| x.plugin == "Foo" && x.count == 1));
        assert!(plugin_errors("").is_empty());
    }

    #[test]
    fn java_from_images() {
        assert_eq!(java_from_image("ghcr.io/pterodactyl/yolks:java_21"), Some(21));
        assert_eq!(java_from_image("eclipse-temurin:17-jre"), Some(17));
        assert_eq!(java_from_image("ghcr.io/calagopus/images:java8"), Some(8));
        assert_eq!(java_from_image("ghcr.io/x/y:latest"), None);
        assert_eq!(java_from_image("ghcr.io/x/y:java_99"), None);
    }

    #[test]
    fn java_needed_per_version() {
        assert_eq!(java_needed("1.21.4"), Some(21));
        assert_eq!(java_needed("1.20.5"), Some(21));
        assert_eq!(java_needed("1.20.4"), Some(17));
        assert_eq!(java_needed("1.18"), Some(17));
        assert_eq!(java_needed("1.17.1"), Some(16));
        assert_eq!(java_needed("1.16.5"), Some(8));
        assert_eq!(java_needed("24w14a"), None);
        assert_eq!(java_needed("26.1"), None);
        assert_eq!(java_needed("1.x"), None);
    }

    #[test]
    fn trend_compares_with_a_week_ago() {
        let hist = [(NOW - 7 * 86_400, 60), (NOW - 6 * 86_400, 62), (NOW - 3600, 66)];
        assert_eq!(trend(&hist, NOW, 68), Some(8));
        assert_eq!(trend(&[(NOW - 3600, 66)], NOW, 68), None);
    }
}
