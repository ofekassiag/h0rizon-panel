//! Marketplace social data for any catalog add-on (Marketplace prototype, D-046; migration
//! `20261202000000_h0_market_social`):
//! - votes (`h0_market_votes`): one +1 or -1 per user and add-on; the score is the sum,
//! - watches (`h0_market_watches`): "tell me about new versions"; a round spawned by the `h0_extras` task every 30
//!   minutes (one at a time) checks up to 25 due provider projects, each every 6 hours, leaving half of each
//!   provider's panel-wide limit free (`h0_market_watch_latest` keeps the newest version seen and the backoff) and
//!   sends a `watch` notification to the watchers when the version changes,
//! - installed together: other add-ons most often installed in the same install targets (server + instance), read
//!   from the engine's index `h0_market_installs`, counted over the servers the caller can open (the whole panel for
//!   full admins), with no server or user named.
//!
//! An add-on is `provider` + project id: an extension provider (`modrinth|hangar|curseforge|ftb|atlauncher`, ids as
//! `valid_project_id`), `spigot` (a SpigotMC resource, read in the browser through Spiget: numeric id) or `local`
//! (a preset, by slug), the same keys reviews and collections use.

use chrono::{DateTime, Utc};
use serde::Serialize;
use shared::{State, database::Database};
use sqlx::Row;

use crate::extras::notify::{self, New};
use crate::market::{
    Category, Provider, Version,
    community::validate,
    engine::{catalog, compat::Profile},
};

pub const MAX_WATCHES: i64 = 500;
/// At most this many add-ons per batch read (a page of cards).
pub const MAX_BATCH: usize = 100;
/// "Installed together": an add-on is shown only when it shares at least this many servers with the one asked about.
pub const TOGETHER_MIN_SERVERS: i64 = 2;
pub const TOGETHER_LIMIT: i64 = 12;
/// Watched projects checked per round (most overdue first); rounds run every `WATCH_ROUND_SECS`.
pub const WATCH_BATCH: i64 = 25;
pub const WATCH_ROUND_SECS: i64 = 30 * 60;
/// A project is checked again this long after a successful check.
pub const WATCH_RECHECK_SECS: i64 = 6 * 3600;

pub fn valid_spigot(id: &str) -> bool {
    !id.is_empty() && id.len() <= 12 && id.bytes().all(|b| b.is_ascii_digit())
}

/// Normalises and checks an add-on key. Returns `(provider, project)`.
pub fn validate(provider: &str, project: &str) -> Result<(String, String), String> {
    let p = provider.trim().to_ascii_lowercase();
    let id = project.trim();
    if p == "spigot" {
        if !valid_spigot(id) {
            return Err("invalid SpigotMC resource id".into());
        }
    } else {
        validate::listing(&p, id)?;
    }
    Ok((p, id.to_string()))
}

/// `items=modrinth:AANobbMI,hangar:ViaVersion,…` → keys, duplicates dropped, at most `MAX_BATCH`.
pub fn parse_items(raw: &str) -> Result<Vec<(String, String)>, String> {
    let mut out: Vec<(String, String)> = Vec::new();
    for part in raw.split(',').map(str::trim).filter(|s| !s.is_empty()) {
        let Some((p, id)) = part.split_once(':') else { return Err(format!("{part:?} is not provider:project")) };
        let k = validate(p, id)?;
        if !out.contains(&k) {
            out.push(k);
        }
    }
    if out.is_empty() {
        return Err("give items as provider:project, comma separated".into());
    }
    if out.len() > MAX_BATCH {
        return Err(format!("at most {MAX_BATCH} items at once"));
    }
    Ok(out)
}

pub fn valid_vote(v: i64) -> Result<i16, String> {
    match v {
        1 | -1 => Ok(v as i16),
        _ => Err("the vote must be 1 or -1".into()),
    }
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Social {
    pub provider: String,
    pub project_id: String,
    /// Up votes minus down votes.
    pub score: i64,
    pub up: i64,
    pub down: i64,
    /// The caller's vote: 1, -1 or null.
    pub my_vote: Option<i16>,
    pub watchers: i64,
    pub watching: bool,
}

impl Social {
    fn empty(provider: &str, project: &str) -> Self {
        Social { provider: provider.into(), project_id: project.into(), score: 0, up: 0, down: 0, my_vote: None, watchers: 0, watching: false }
    }
}

/// Votes and watches for the keys, in the order asked (missing ones are zero).
pub async fn social(db: &Database, user: uuid::Uuid, keys: &[(String, String)]) -> Result<Vec<Social>, sqlx::Error> {
    let ps: Vec<&str> = keys.iter().map(|k| k.0.as_str()).collect();
    let ids: Vec<&str> = keys.iter().map(|k| k.1.as_str()).collect();
    let votes = sqlx::query(
        "SELECT v.provider, v.project_id, coalesce(sum(v.value), 0)::bigint AS score, \
         count(*) FILTER (WHERE v.value > 0) AS up, count(*) FILTER (WHERE v.value < 0) AS down, \
         max(v.value) FILTER (WHERE v.user_uuid = $1) AS mine \
         FROM h0_market_votes v JOIN unnest($2::text[], $3::text[]) AS k(provider, project_id) \
         ON k.provider = v.provider AND k.project_id = v.project_id GROUP BY v.provider, v.project_id",
    )
    .bind(user)
    .bind(&ps)
    .bind(&ids)
    .fetch_all(db.read())
    .await?;
    let watches = sqlx::query(
        "SELECT w.provider, w.project_id, count(*) AS n, bool_or(w.user_uuid = $1) AS mine \
         FROM h0_market_watches w JOIN unnest($2::text[], $3::text[]) AS k(provider, project_id) \
         ON k.provider = w.provider AND k.project_id = w.project_id GROUP BY w.provider, w.project_id",
    )
    .bind(user)
    .bind(&ps)
    .bind(&ids)
    .fetch_all(db.read())
    .await?;
    let mut out: Vec<Social> = keys.iter().map(|(p, id)| Social::empty(p, id)).collect();
    let find = |out: &mut Vec<Social>, p: &str, id: &str| out.iter().position(|s| s.provider == p && s.project_id == id);
    for r in &votes {
        let (p, id): (String, String) = (r.try_get("provider")?, r.try_get("project_id")?);
        if let Some(i) = find(&mut out, &p, &id) {
            out[i].score = r.try_get("score")?;
            out[i].up = r.try_get("up")?;
            out[i].down = r.try_get("down")?;
            out[i].my_vote = r.try_get("mine")?;
        }
    }
    for r in &watches {
        let (p, id): (String, String) = (r.try_get("provider")?, r.try_get("project_id")?);
        if let Some(i) = find(&mut out, &p, &id) {
            out[i].watchers = r.try_get("n")?;
            out[i].watching = r.try_get::<Option<bool>, _>("mine")?.unwrap_or(false);
        }
    }
    Ok(out)
}

pub async fn one(db: &Database, user: uuid::Uuid, provider: &str, project: &str) -> Result<Social, sqlx::Error> {
    let keys = [(provider.to_string(), project.to_string())];
    Ok(social(db, user, &keys).await?.pop().unwrap_or_else(|| Social::empty(provider, project)))
}

pub async fn set_vote(db: &Database, user: uuid::Uuid, provider: &str, project: &str, value: Option<i16>) -> Result<(), sqlx::Error> {
    match value {
        Some(v) => sqlx::query(
            "INSERT INTO h0_market_votes (user_uuid, provider, project_id, value) VALUES ($1, $2, $3, $4) \
             ON CONFLICT (user_uuid, provider, project_id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
        )
        .bind(user)
        .bind(provider)
        .bind(project)
        .bind(v),
        None => sqlx::query("DELETE FROM h0_market_votes WHERE user_uuid = $1 AND provider = $2 AND project_id = $3").bind(user).bind(provider).bind(project),
    }
    .execute(db.write())
    .await?;
    Ok(())
}

/* ---------------- watches ---------------- */

/// What a watch stores besides the key: the category (to read the right versions) and display data from the page.
#[derive(Debug, Clone, PartialEq)]
pub struct WatchIn {
    pub category: String,
    pub title: Option<String>,
    pub icon_url: Option<String>,
}

pub fn watch_in(provider: &str, category: &str, title: Option<&str>, icon_url: Option<&str>) -> Result<WatchIn, String> {
    let cat = Category::parse(category).ok_or_else(|| format!("unknown category {category:?}"))?;
    if (provider == "local") != (cat == Category::Preset) {
        return Err("presets are watched with provider local, and only presets are".into());
    }
    if provider == "spigot" && cat != Category::Plugin {
        return Err("SpigotMC resources are plugins".into());
    }
    if let Some(p) = Provider::parse(provider)
        && !cat.supported_by(p)
    {
        return Err(format!("{} has no {}", p.id(), cat.id()));
    }
    let title = match title.map(str::trim).filter(|t| !t.is_empty()) {
        Some(t) => Some(validate::one_line(t, 1, 128, "the title")?),
        None => None,
    };
    let icon_url = icon_url.and_then(|u| crate::market::safe_https(Some(u))).filter(|u| u.len() <= 512);
    Ok(WatchIn { category: cat.id().into(), title, icon_url })
}

/// Adds or refreshes a watch. Count and insert run in one transaction under a per-user advisory lock, so parallel
/// requests can't pass the cap. `Ok(false)` = the user already watches `MAX_WATCHES` other add-ons.
pub async fn watch(db: &Database, user: uuid::Uuid, provider: &str, project: &str, w: &WatchIn) -> Result<bool, sqlx::Error> {
    let mut tx = db.write().begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended('h0_market_watches:' || $1::text, 0))").bind(user).execute(&mut *tx).await?;
    let r = sqlx::query(
        "SELECT count(*) AS n, bool_or(provider = $2 AND project_id = $3) AS has FROM h0_market_watches WHERE user_uuid = $1",
    )
    .bind(user)
    .bind(provider)
    .bind(project)
    .fetch_one(&mut *tx)
    .await?;
    if !r.try_get::<Option<bool>, _>("has")?.unwrap_or(false) && r.try_get::<i64, _>("n")? >= MAX_WATCHES {
        return Ok(false);
    }
    sqlx::query(
        "INSERT INTO h0_market_watches (user_uuid, provider, project_id, category, title, icon_url) VALUES ($1, $2, $3, $4, $5, $6) \
         ON CONFLICT (user_uuid, provider, project_id) DO UPDATE SET category = EXCLUDED.category, \
         title = coalesce(EXCLUDED.title, h0_market_watches.title), icon_url = coalesce(EXCLUDED.icon_url, h0_market_watches.icon_url)",
    )
    .bind(user)
    .bind(provider)
    .bind(project)
    .bind(&w.category)
    .bind(&w.title)
    .bind(&w.icon_url)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(true)
}

/// Whether a provider project exists, through the engine's cached version lookup (the one installs use).
/// `Ok(None)` = can't tell (CurseForge without a key).
pub async fn provider_project_exists(state: &State, p: Provider, project: &str, category: Category) -> anyhow::Result<Option<bool>> {
    let key = if p == Provider::CurseForge {
        match crate::market::curseforge_key(&state.database).await? {
            Some(k) => Some(k),
            None => return Ok(None),
        }
    } else {
        None
    };
    Ok(Some(catalog::versions(state, p, key, project, category, &Profile::default()).await?.is_some()))
}

pub async fn unwatch(db: &Database, user: uuid::Uuid, provider: &str, project: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_market_watches WHERE user_uuid = $1 AND provider = $2 AND project_id = $3")
        .bind(user)
        .bind(provider)
        .bind(project)
        .execute(db.write())
        .await?;
    Ok(())
}

#[derive(Serialize, Debug)]
pub struct Watched {
    pub provider: String,
    pub project_id: String,
    pub category: String,
    pub title: Option<String>,
    pub icon_url: Option<String>,
    pub created: String,
    /// The newest version the panel has seen (null until the first check, and always for spigot and local).
    pub latest_version_id: Option<String>,
    pub latest_version_number: Option<String>,
    pub checked: Option<String>,
}

fn rfc(at: DateTime<Utc>) -> String {
    at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

pub async fn watches(db: &Database, user: uuid::Uuid) -> Result<Vec<Watched>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT w.provider, w.project_id, w.category, w.title, w.icon_url, w.created_at, \
         l.version_id, l.version_number, l.checked_at \
         FROM h0_market_watches w LEFT JOIN h0_market_watch_latest l ON l.provider = w.provider AND l.project_id = w.project_id \
         WHERE w.user_uuid = $1 ORDER BY w.created_at DESC LIMIT $2",
    )
    .bind(user)
    .bind(MAX_WATCHES)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(Watched {
                provider: r.try_get("provider")?,
                project_id: r.try_get("project_id")?,
                category: r.try_get("category")?,
                title: r.try_get("title")?,
                icon_url: r.try_get("icon_url")?,
                created: rfc(r.try_get("created_at")?),
                latest_version_id: r.try_get("version_id")?,
                latest_version_number: r.try_get("version_number")?,
                checked: r.try_get::<Option<DateTime<Utc>>, _>("checked_at")?.map(rfc),
            })
        })
        .collect()
}

/// The newest version: latest `date_published`, else the provider's first (they list newest first).
pub fn newest(versions: &[Version]) -> Option<&Version> {
    versions.iter().filter(|v| v.date_published.is_some()).max_by(|a, b| a.date_published.cmp(&b.date_published)).or(versions.first())
}

pub fn watch_message(provider: &str, project: &str, title: &str, version_id: &str, version_number: &str) -> New {
    New {
        server: None,
        kind: "watch",
        title: format!("{title} {version_number} is out"),
        body: "A new version of an add-on you watch.".into(),
        link: Some(format!("/market/{provider}/{project}")),
        dedupe: format!("watch:{provider}:{project}:{version_id}"),
    }
}

/// A successful check: the newest version (if any) and the next check in `WATCH_RECHECK_SECS`.
async fn record_ok(db: &Database, provider: &str, project: &str, v: Option<(&str, &str)>) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_market_watch_latest (provider, project_id, version_id, version_number, checked_at, next_check_at, failures) \
         VALUES ($1, $2, $3, $4, now(), now() + make_interval(secs => $5), 0) \
         ON CONFLICT (provider, project_id) DO UPDATE SET checked_at = now(), next_check_at = EXCLUDED.next_check_at, failures = 0, \
         version_id = coalesce(EXCLUDED.version_id, h0_market_watch_latest.version_id), \
         version_number = coalesce(EXCLUDED.version_number, h0_market_watch_latest.version_number)",
    )
    .bind(provider)
    .bind(project)
    .bind(v.map(|x| x.0))
    .bind(v.map(|x| x.1))
    .bind(WATCH_RECHECK_SECS as f64)
    .execute(db.write())
    .await?;
    Ok(())
}

/// Backoff after `failures` failed lookups in a row: 15 min, 30, 60, … capped at the normal recheck.
pub fn backoff_secs(failures: i32) -> i64 {
    (15 * 60i64).saturating_mul(1i64 << failures.clamp(0, 10)).min(WATCH_RECHECK_SECS)
}

/// A failed lookup (not a limit): `checked_at` and the version stay; only the next try moves, with a backoff.
async fn record_failure(db: &Database, provider: &str, project: &str, failures: i32) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_market_watch_latest (provider, project_id, next_check_at, failures) VALUES ($1, $2, now() + make_interval(secs => $3), $4) \
         ON CONFLICT (provider, project_id) DO UPDATE SET next_check_at = EXCLUDED.next_check_at, failures = EXCLUDED.failures",
    )
    .bind(provider)
    .bind(project)
    .bind(backoff_secs(failures) as f64)
    .bind(failures + 1)
    .execute(db.write())
    .await?;
    Ok(())
}

/// The panel-wide provider limit (`catalog::limited`) or the provider itself refused: stop the round.
pub fn is_limit_error(e: &anyhow::Error) -> bool {
    let s = format!("{e:#}");
    // only the two messages catalog.rs writes; a bare "429" could be part of a project id in a URL
    s.contains(" limit reached") || s.contains("answered 429")
}

/// Leave at least half of a provider's panel-wide per-minute budget to people browsing.
async fn headroom(state: &State, p: Provider) -> bool {
    !state.cache.ratelimit_reached(format!("h0rizon/market-{}", p.id()), p.global_limit_per_min() / 2, "all").await
}

/// One round of watch checks (spawned by the `h0_extras` task, one round at a time): first deletes check rows
/// nobody watches any more, then checks up to `WATCH_BATCH` due provider projects (never checked first). A
/// provider near its panel-wide limit is skipped for this round, and a limit error ends the round without touching
/// the row. The first check only records the newest version; a later different one notifies the watchers.
pub async fn produce_watches(state: &State) -> anyhow::Result<()> {
    let db = &state.database;
    sqlx::query(
        "DELETE FROM h0_market_watch_latest l WHERE NOT EXISTS \
         (SELECT 1 FROM h0_market_watches w WHERE w.provider = l.provider AND w.project_id = l.project_id)",
    )
    .execute(db.write())
    .await?;
    // CurseForge rows without a key are left out of the batch, or they would fill it every round and starve the rest
    let cf_key: Option<String> = crate::market::curseforge_key(db).await.unwrap_or(None);
    let providers: Vec<&str> =
        Provider::ALL.iter().filter(|p| **p != Provider::CurseForge || cf_key.is_some()).map(|p| p.id()).collect();
    let rows = sqlx::query(
        "SELECT w.provider, w.project_id, min(w.category) AS category, max(coalesce(w.title, w.project_id)) AS title, \
         l.version_id, coalesce(l.failures, 0) AS failures, l.next_check_at \
         FROM h0_market_watches w LEFT JOIN h0_market_watch_latest l ON l.provider = w.provider AND l.project_id = w.project_id \
         WHERE w.provider = ANY($1) AND (l.next_check_at IS NULL OR l.next_check_at <= now()) \
         GROUP BY w.provider, w.project_id, l.version_id, l.failures, l.next_check_at \
         ORDER BY l.next_check_at ASC NULLS FIRST LIMIT $2",
    )
    .bind(&providers)
    .bind(WATCH_BATCH)
    .fetch_all(db.read())
    .await?;
    let mut skipped: Vec<Provider> = Vec::new();
    for r in &rows {
        let (provider, project): (String, String) = (r.try_get("provider")?, r.try_get("project_id")?);
        let (Some(p), Some(cat)) = (Provider::parse(&provider), Category::parse(&r.try_get::<String, _>("category")?)) else { continue };
        if skipped.contains(&p) {
            continue;
        }
        if !headroom(state, p).await {
            skipped.push(p);
            continue;
        }
        let key = if p == Provider::CurseForge {
            match cf_key.clone() {
                Some(k) => Some(k),
                None => continue,
            }
        } else {
            None
        };
        let failures: i32 = r.try_get("failures")?;
        let found = match catalog::versions(state, p, key, &project, cat, &Profile::default()).await {
            Ok(v) => v,
            Err(e) if is_limit_error(&e) => {
                tracing::debug!("h0rizon: watch checks stop for {provider}: {e:#}");
                skipped.push(p);
                continue;
            }
            Err(e) => {
                tracing::debug!("h0rizon: watch check {provider}:{project} failed: {e:#}");
                record_failure(db, &provider, &project, failures).await?;
                continue;
            }
        };
        let Some(v) = found.as_deref().and_then(newest) else {
            record_ok(db, &provider, &project, None).await?;
            continue;
        };
        let before: Option<String> = r.try_get("version_id")?;
        record_ok(db, &provider, &project, Some((&v.id, &v.version_number))).await?;
        if before.as_deref().is_some_and(|b| b != v.id) {
            let users: Vec<uuid::Uuid> = sqlx::query("SELECT user_uuid FROM h0_market_watches WHERE provider = $1 AND project_id = $2")
                .bind(&provider)
                .bind(&project)
                .fetch_all(db.read())
                .await?
                .iter()
                .map(|x| x.try_get("user_uuid"))
                .collect::<Result<_, _>>()?;
            let title: String = r.try_get("title")?;
            notify::push(db, &users, watch_message(&provider, &project, &title, &v.id, &v.version_number)).await?;
        }
    }
    Ok(())
}

/* ---------------- installed together ---------------- */

#[derive(Serialize, Debug)]
pub struct Together {
    pub provider: String,
    pub project_id: String,
    pub category: String,
    pub title: Option<String>,
    pub icon_url: Option<String>,
    /// Install targets (server + instance) in scope that have both.
    pub servers: i64,
}

/// Servers a user can open: owner or subuser (as `community::store` "On your servers").
const ACCESSIBLE: &str = "SELECT s.uuid FROM servers s WHERE s.owner_uuid = $3 \
     OR EXISTS (SELECT 1 FROM server_subusers su WHERE su.server_uuid = s.uuid AND su.user_uuid = $3)";

/// Install targets (server + instance) holding the add-on, and the add-ons most often installed beside it. `viewer`
/// = only servers that user can open (owner or subuser); `None` = the whole panel (for full admins). Below
/// `TOGETHER_MIN_SERVERS` targets in scope nothing is returned (`0`, no items), so a count can't hint at someone
/// else's installs. Files a modpack manages are left out. Only counts leave this function.
pub async fn together(db: &Database, provider: &str, project: &str, viewer: Option<uuid::Uuid>) -> Result<(i64, Vec<Together>), sqlx::Error> {
    let scope = format!("($3::uuid IS NULL OR server_uuid IN ({ACCESSIBLE}))");
    let total: i64 = sqlx::query(sqlx::AssertSqlSafe(format!(
        "SELECT count(DISTINCT server_uuid::text || '/' || instance_slug) AS n FROM h0_market_installs \
         WHERE provider = $1 AND project_id = $2 AND {scope}"
    )))
    .bind(provider)
    .bind(project)
    .bind(viewer)
    .fetch_one(db.read())
    .await?
    .try_get("n")?;
    if total < TOGETHER_MIN_SERVERS {
        return Ok((0, vec![]));
    }
    let rows = sqlx::query(sqlx::AssertSqlSafe(format!(
        "WITH t AS (SELECT DISTINCT server_uuid, instance_slug FROM h0_market_installs WHERE provider = $1 AND project_id = $2 AND {scope}) \
         SELECT i.provider, i.project_id, min(i.category) AS category, max(i.title) AS title, max(i.icon_url) AS icon_url, \
         count(DISTINCT i.server_uuid::text || '/' || i.instance_slug) AS n \
         FROM h0_market_installs i JOIN t ON t.server_uuid = i.server_uuid AND t.instance_slug = i.instance_slug \
         WHERE NOT (i.provider = $1 AND i.project_id = $2) AND i.origin <> 'modpack' \
         GROUP BY i.provider, i.project_id HAVING count(DISTINCT i.server_uuid) >= $4 \
         ORDER BY n DESC, max(i.title) LIMIT $5"
    )))
    .bind(provider)
    .bind(project)
    .bind(viewer)
    .bind(TOGETHER_MIN_SERVERS)
    .bind(TOGETHER_LIMIT)
    .fetch_all(db.read())
    .await?;
    let items = rows
        .iter()
        .map(|r| {
            Ok(Together {
                provider: r.try_get("provider")?,
                project_id: r.try_get("project_id")?,
                category: r.try_get("category")?,
                title: r.try_get("title")?,
                icon_url: r.try_get("icon_url")?,
                servers: r.try_get("n")?,
            })
        })
        .collect::<Result<Vec<_>, sqlx::Error>>()?;
    Ok((total, items))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_keys() {
        assert_eq!(validate(" Modrinth ", "AANobbMI").unwrap(), ("modrinth".into(), "AANobbMI".into()));
        assert_eq!(validate("spigot", "28140").unwrap().1, "28140");
        assert!(validate("spigot", "luckperms").is_err());
        assert!(validate("spigot", "1234567890123").is_err());
        assert!(validate("curseforge", "abc").is_err());
        assert!(validate("github", "x").is_err());
        assert!(validate("local", "survival-plus").is_ok());
        assert!(validate("local", "Bad Slug").is_err());
        assert!(validate("modrinth", "a/b").is_err());
    }

    #[test]
    fn parses_batches() {
        let k = parse_items("modrinth:abc, hangar:ViaVersion,modrinth:abc,,spigot:1").unwrap();
        assert_eq!(k.len(), 3);
        assert_eq!(k[1], ("hangar".into(), "ViaVersion".into()));
        assert!(parse_items("").is_err());
        assert!(parse_items("modrinth").is_err());
        let many: Vec<String> = (0..=MAX_BATCH).map(|i| format!("spigot:{i}")).collect();
        assert!(parse_items(&many.join(",")).is_err());
    }

    #[test]
    fn votes_are_plus_or_minus_one() {
        assert_eq!(valid_vote(1), Ok(1));
        assert_eq!(valid_vote(-1), Ok(-1));
        assert!(valid_vote(0).is_err());
        assert!(valid_vote(2).is_err());
    }

    #[test]
    fn watch_input() {
        let w = watch_in("modrinth", "mod", Some("  Sodium "), Some("https://cdn.modrinth.com/x.png")).unwrap();
        assert_eq!(w.title.as_deref(), Some("Sodium"));
        assert!(watch_in("modrinth", "nope", None, None).is_err());
        assert!(watch_in("local", "mod", None, None).is_err());
        assert!(watch_in("local", "preset", None, None).is_ok());
        assert!(watch_in("spigot", "mod", None, None).is_err());
        assert!(watch_in("ftb", "plugin", None, None).is_err());
        assert_eq!(watch_in("hangar", "plugin", None, Some("http://x/y.png")).unwrap().icon_url, None);
    }

    fn ver(id: &str, date: Option<&str>) -> Version {
        Version {
            id: id.into(),
            name: id.into(),
            version_number: format!("v{id}"),
            version_type: "release".into(),
            game_versions: vec![],
            loaders: vec![],
            date_published: date.map(Into::into),
            files: vec![],
            dependencies: vec![],
            unavailable: None,
            changelog: None,
            downloads: None,
        }
    }

    #[test]
    fn picks_the_newest_version() {
        let v = [ver("a", Some("2026-01-01T00:00:00Z")), ver("b", Some("2026-03-01T00:00:00Z")), ver("c", None)];
        assert_eq!(newest(&v).unwrap().id, "b");
        assert_eq!(newest(&[ver("x", None), ver("y", None)]).unwrap().id, "x");
        assert!(newest(&[]).is_none());
    }

    #[test]
    fn backs_off_and_spots_limit_errors() {
        assert_eq!(backoff_secs(0), 900);
        assert_eq!(backoff_secs(2), 3600);
        assert_eq!(backoff_secs(40), WATCH_RECHECK_SECS);
        assert!(is_limit_error(&anyhow::anyhow!("panel-wide Hangar limit reached")));
        assert!(is_limit_error(&anyhow::anyhow!("Hangar answered 429 Too Many Requests")));
        assert!(!is_limit_error(&anyhow::anyhow!("Hangar answered 500 Internal Server Error")));
        assert!(!is_limit_error(&anyhow::anyhow!("error sending request for url (https://api.curseforge.com/v1/mods/324290/files)")));
    }

    #[test]
    fn watch_message_links_the_item_page() {
        let n = watch_message("modrinth", "AANobbMI", "Sodium", "v9", "0.6.0");
        assert_eq!(n.title, "Sodium 0.6.0 is out");
        assert_eq!(n.kind, "watch");
        assert_eq!(n.link.as_deref(), Some("/market/modrinth/AANobbMI"));
        assert_eq!(n.dedupe, "watch:modrinth:AANobbMI:v9");
    }
}
