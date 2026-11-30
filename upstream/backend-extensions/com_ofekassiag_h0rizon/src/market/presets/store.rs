//! Tables of migration `20261117000000_h0_market_presets` (presets, versions, applications). Runtime `sqlx::query`
//! only (SQLX_OFFLINE builds). Core tables are only read (`users.username`, `servers.memory`).

use std::collections::HashMap;

use chrono::{DateTime, Utc};
use serde_json::{Value, json};
use shared::database::Database;
use sqlx::Row;

use super::{applied::Applied, health::Stats};

#[derive(Clone, Debug)]
pub struct PresetRow {
    pub id: uuid::Uuid,
    pub slug: String,
    pub publisher_uuid: uuid::Uuid,
    pub publisher_name: String,
    pub publisher_verified: bool,
    pub publisher_suspended: bool,
    pub name: String,
    pub summary: String,
    pub body: String,
    pub kind: String,
    pub tags: Vec<String>,
    pub visibility: String,
    pub status: String,
    pub current_version: Option<uuid::Uuid>,
    pub downloads: i64,
    pub cover_url: Option<String>,
    pub gallery: Value,
    pub based_on: Option<uuid::Uuid>,
    pub reject_reason: Option<String>,
    pub submitted_at: Option<DateTime<Utc>>,
    pub deleted: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    /// Made or marked by an admin (round 4): shown as "Official".
    pub official: bool,
}

#[derive(Clone, Debug)]
pub struct VersionRow {
    pub id: uuid::Uuid,
    pub preset_id: uuid::Uuid,
    pub version: String,
    pub manifest: Value,
    pub changelog: String,
    pub status: String,
    pub verified_build: bool,
    pub created_at: DateTime<Utc>,
}

impl PresetRow {
    pub fn gate(&self) -> super::access::Gate<'_> {
        super::access::Gate { owner: self.publisher_uuid, status: &self.status, visibility: &self.visibility, deleted: self.deleted, suspended: self.publisher_suspended }
    }
}

/// Publisher name/verified/suspended: `h0_market_publishers` (v0.9), the username when there is no row.
macro_rules! preset_select {
    () => {
        "SELECT p.id, p.slug, p.publisher_uuid, coalesce(pub.display_name, u.username, '') AS publisher_name, \
         coalesce(pub.verified, false) AS publisher_verified, (pub.suspended_at IS NOT NULL) AS publisher_suspended, \
         p.name, p.summary, p.body, p.kind, p.tags, p.visibility, p.status, p.current_version, p.downloads, p.cover_url, \
         p.gallery, p.based_on, p.reject_reason, p.submitted_at, (p.deleted_at IS NOT NULL) AS deleted, p.created_at, p.updated_at, \
         p.official \
         FROM h0_market_presets p LEFT JOIN users u ON u.uuid = p.publisher_uuid \
         LEFT JOIN h0_market_publishers pub ON pub.user_uuid = p.publisher_uuid"
    };
}

fn map_preset(r: &sqlx::postgres::PgRow) -> Result<PresetRow, sqlx::Error> {
    Ok(PresetRow {
        id: r.try_get("id")?,
        slug: r.try_get("slug")?,
        publisher_uuid: r.try_get("publisher_uuid")?,
        publisher_name: r.try_get::<Option<String>, _>("publisher_name")?.unwrap_or_default(),
        publisher_verified: r.try_get::<Option<bool>, _>("publisher_verified")?.unwrap_or(false),
        publisher_suspended: r.try_get::<Option<bool>, _>("publisher_suspended")?.unwrap_or(false),
        name: r.try_get("name")?,
        summary: r.try_get("summary")?,
        body: r.try_get("body")?,
        kind: r.try_get("kind")?,
        tags: r.try_get("tags")?,
        visibility: r.try_get("visibility")?,
        status: r.try_get("status")?,
        current_version: r.try_get("current_version")?,
        downloads: r.try_get("downloads")?,
        cover_url: r.try_get("cover_url")?,
        gallery: r.try_get("gallery")?,
        based_on: r.try_get("based_on")?,
        reject_reason: r.try_get("reject_reason")?,
        submitted_at: r.try_get("submitted_at")?,
        deleted: r.try_get("deleted")?,
        created_at: r.try_get("created_at")?,
        updated_at: r.try_get("updated_at")?,
        official: r.try_get("official")?,
    })
}

const VERSION_COLS: &str = "id, preset_id, version, manifest, changelog, status, verified_build, created_at";

fn map_version(r: &sqlx::postgres::PgRow) -> Result<VersionRow, sqlx::Error> {
    Ok(VersionRow {
        id: r.try_get("id")?,
        preset_id: r.try_get("preset_id")?,
        version: r.try_get("version")?,
        manifest: r.try_get("manifest")?,
        changelog: r.try_get("changelog")?,
        status: r.try_get("status")?,
        verified_build: r.try_get("verified_build")?,
        created_at: r.try_get("created_at")?,
    })
}

pub async fn preset_by_id(db: &Database, id: uuid::Uuid) -> Result<Option<PresetRow>, sqlx::Error> {
    let r = sqlx::query(concat!(preset_select!(), " WHERE p.id = $1")).bind(id).fetch_optional(db.read()).await?;
    r.as_ref().map(map_preset).transpose()
}

pub async fn preset_by_slug(db: &Database, slug: &str) -> Result<Option<PresetRow>, sqlx::Error> {
    let r = sqlx::query(concat!(preset_select!(), " WHERE p.slug = $1")).bind(slug).fetch_optional(db.read()).await?;
    r.as_ref().map(map_preset).transpose()
}

/// By uuid or slug.
pub async fn preset_by_ref(db: &Database, r: &str) -> Result<Option<PresetRow>, sqlx::Error> {
    match uuid::Uuid::parse_str(r) {
        Ok(id) if r.len() == 36 => preset_by_id(db, id).await,
        _ => preset_by_slug(db, r).await,
    }
}

pub async fn presets_by_ids(db: &Database, ids: &[uuid::Uuid]) -> Result<Vec<PresetRow>, sqlx::Error> {
    let rows = sqlx::query(concat!(preset_select!(), " WHERE p.id = ANY($1)")).bind(ids).fetch_all(db.read()).await?;
    rows.iter().map(map_preset).collect()
}

pub async fn versions(db: &Database, preset: uuid::Uuid) -> Result<Vec<VersionRow>, sqlx::Error> {
    let rows = sqlx::query(sqlx::AssertSqlSafe(format!("SELECT {VERSION_COLS} FROM h0_market_preset_versions WHERE preset_id = $1 ORDER BY created_at DESC LIMIT 200")))
        .bind(preset)
        .fetch_all(db.read())
        .await?;
    rows.iter().map(map_version).collect()
}

/// Versions of many presets (newest first per preset).
pub async fn versions_for(db: &Database, presets: &[uuid::Uuid]) -> Result<HashMap<uuid::Uuid, Vec<VersionRow>>, sqlx::Error> {
    let rows = sqlx::query(sqlx::AssertSqlSafe(format!("SELECT {VERSION_COLS} FROM h0_market_preset_versions WHERE preset_id = ANY($1) ORDER BY created_at DESC")))
        .bind(presets)
        .fetch_all(db.read())
        .await?;
    let mut out: HashMap<uuid::Uuid, Vec<VersionRow>> = HashMap::new();
    for r in rows.iter() {
        let v = map_version(r)?;
        out.entry(v.preset_id).or_default().push(v);
    }
    Ok(out)
}

pub async fn slug_taken(db: &Database, slug: &str) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query("SELECT 1 FROM h0_market_presets WHERE slug = $1").bind(slug).fetch_optional(db.read()).await?.is_some())
}

pub async fn count_owned(db: &Database, user: uuid::Uuid) -> Result<i64, sqlx::Error> {
    sqlx::query("SELECT count(*) AS n FROM h0_market_presets WHERE publisher_uuid = $1 AND deleted_at IS NULL")
        .bind(user)
        .fetch_one(db.read())
        .await?
        .try_get("n")
}

/// Presets of this user waiting for review, plus pending versions of published ones.
pub async fn count_pending(db: &Database, user: uuid::Uuid) -> Result<i64, sqlx::Error> {
    sqlx::query(
        "SELECT count(*) AS n FROM h0_market_preset_versions v JOIN h0_market_presets p ON p.id = v.preset_id \
         WHERE p.publisher_uuid = $1 AND v.status = 'pending' AND p.deleted_at IS NULL",
    )
    .bind(user)
    .fetch_one(db.read())
    .await?
    .try_get("n")
}

pub struct NewPreset<'a> {
    pub slug: &'a str,
    pub publisher: uuid::Uuid,
    pub name: &'a str,
    pub summary: &'a str,
    pub body: &'a str,
    pub kind: &'a str,
    pub tags: &'a [String],
    pub visibility: &'a str,
    pub based_on: Option<uuid::Uuid>,
    pub cover_url: Option<&'a str>,
    pub gallery: Value,
    pub version: &'a str,
    pub changelog: &'a str,
    pub manifest: Value,
    pub manifest_sha256: &'a str,
}

/// Create a preset (draft) with its first version (draft) in one transaction.
pub async fn insert_preset(db: &Database, n: &NewPreset<'_>) -> Result<uuid::Uuid, sqlx::Error> {
    let mut tx = db.write().begin().await?;
    let id: uuid::Uuid = sqlx::query(
        "INSERT INTO h0_market_presets (slug, publisher_uuid, name, summary, body, kind, tags, visibility, based_on, cover_url, gallery) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id",
    )
    .bind(n.slug)
    .bind(n.publisher)
    .bind(n.name)
    .bind(n.summary)
    .bind(n.body)
    .bind(n.kind)
    .bind(n.tags)
    .bind(n.visibility)
    .bind(n.based_on)
    .bind(n.cover_url)
    .bind(&n.gallery)
    .fetch_one(&mut *tx)
    .await?
    .try_get("id")?;
    sqlx::query(
        "INSERT INTO h0_market_preset_versions (preset_id, version, manifest, manifest_sha256, changelog, status, created_by) \
         VALUES ($1, $2, $3, $4, $5, 'draft', $6)",
    )
    .bind(id)
    .bind(n.version)
    .bind(&n.manifest)
    .bind(n.manifest_sha256)
    .bind(n.changelog)
    .bind(n.publisher)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(id)
}

/// Add a version; `published` also moves `current_version`. Err(None) = the version string exists.
pub async fn insert_version(
    db: &Database,
    preset: uuid::Uuid,
    version: &str,
    manifest: &Value,
    sha: &str,
    changelog: &str,
    status: &str,
    user: uuid::Uuid,
) -> Result<Option<uuid::Uuid>, sqlx::Error> {
    let mut tx = db.write().begin().await?;
    let res = sqlx::query(
        "INSERT INTO h0_market_preset_versions (preset_id, version, manifest, manifest_sha256, changelog, status, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (preset_id, version) DO NOTHING RETURNING id",
    )
    .bind(preset)
    .bind(version)
    .bind(manifest)
    .bind(sha)
    .bind(changelog)
    .bind(status)
    .bind(user)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(row) = res else {
        tx.rollback().await?;
        return Ok(None);
    };
    let id: uuid::Uuid = row.try_get("id")?;
    if status == "published" {
        sqlx::query("UPDATE h0_market_presets SET current_version = $2, updated_at = now() WHERE id = $1").bind(preset).bind(id).execute(&mut *tx).await?;
    } else {
        sqlx::query("UPDATE h0_market_presets SET updated_at = now() WHERE id = $1").bind(preset).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(Some(id))
}

pub struct MetaUpdate {
    pub name: Option<String>,
    pub summary: Option<String>,
    pub body: Option<String>,
    pub tags: Option<Vec<String>>,
    pub visibility: Option<String>,
    /// Some(None) clears it.
    pub cover_url: Option<Option<String>>,
    pub gallery: Option<Value>,
}

pub async fn update_meta(db: &Database, id: uuid::Uuid, m: &MetaUpdate) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE h0_market_presets SET name = coalesce($2, name), summary = coalesce($3, summary), body = coalesce($4, body), \
         tags = coalesce($5, tags), visibility = coalesce($6, visibility), \
         cover_url = CASE WHEN $7 THEN $8 ELSE cover_url END, gallery = coalesce($9, gallery), updated_at = now() WHERE id = $1",
    )
    .bind(id)
    .bind(&m.name)
    .bind(&m.summary)
    .bind(&m.body)
    .bind(&m.tags)
    .bind(&m.visibility)
    .bind(m.cover_url.is_some())
    .bind(m.cover_url.clone().flatten())
    .bind(&m.gallery)
    .execute(db.write())
    .await?;
    Ok(())
}

/// Submit: the preset → pending, its draft (and rejected) versions → pending.
pub async fn submit(db: &Database, id: uuid::Uuid) -> Result<(), sqlx::Error> {
    let mut tx = db.write().begin().await?;
    sqlx::query("UPDATE h0_market_presets SET status = 'pending', reject_reason = NULL, submitted_at = now(), updated_at = now() WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("UPDATE h0_market_preset_versions SET status = 'pending' WHERE preset_id = $1 AND status IN ('draft', 'rejected')")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

pub async fn soft_delete(db: &Database, id: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_presets SET deleted_at = now(), updated_at = now() WHERE id = $1").bind(id).execute(db.write()).await?;
    Ok(())
}

/// Apply a moderation transition (`access::moderate`): preset status, pending versions, current version, reason.
pub async fn moderate(db: &Database, id: uuid::Uuid, status: &str, from: &str, to: &str, reason: Option<&str>) -> Result<(), sqlx::Error> {
    let mut tx = db.write().begin().await?;
    sqlx::query("UPDATE h0_market_preset_versions SET status = $3 WHERE preset_id = $1 AND status = $2").bind(id).bind(from).bind(to).execute(&mut *tx).await?;
    sqlx::query(
        "UPDATE h0_market_presets SET status = $2, reject_reason = CASE WHEN $2 IN ('rejected', 'removed') OR $4 = 'rejected' THEN $3 ELSE NULL END, \
         current_version = (SELECT v.id FROM h0_market_preset_versions v WHERE v.preset_id = $1 AND v.status = 'published' ORDER BY v.created_at DESC LIMIT 1), \
         updated_at = now() WHERE id = $1",
    )
    .bind(id)
    .bind(status)
    .bind(reason)
    .bind(to)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

pub async fn set_official(db: &Database, id: uuid::Uuid, on: bool) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_presets SET official = $2 WHERE id = $1").bind(id).bind(on).execute(db.write()).await?;
    Ok(())
}

pub async fn set_verified_build(db: &Database, version: uuid::Uuid, by: uuid::Uuid, on: bool) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE h0_market_preset_versions SET verified_build = $2, verified_by = $3, verified_at = now() WHERE id = $1")
        .bind(version)
        .bind(on)
        .bind(by)
        .execute(db.write())
        .await?;
    Ok(())
}

pub struct ListQuery<'a> {
    pub q: Option<&'a str>,
    pub tag: Option<&'a str>,
    pub kind: Option<&'a str>,
    pub software: Option<&'a str>,
    pub version: Option<&'a str>,
    /// popular | new | updated | rating
    pub sort: &'a str,
    pub offset: i64,
    pub limit: i64,
}

fn like(q: &str) -> String {
    let mut s = String::from("%");
    for c in q.chars() {
        if matches!(c, '%' | '_' | '\\') {
            s.push('\\');
        }
        s.push(c);
    }
    s.push('%');
    s
}

/// The public list (published + public, publisher not suspended), filtered on the current version's manifest.
pub async fn list_public(db: &Database, q: &ListQuery<'_>) -> Result<(Vec<PresetRow>, i64), sqlx::Error> {
    let order = match q.sort {
        "new" => "p.created_at DESC",
        "updated" => "p.updated_at DESC",
        "rating" => "(SELECT avg(r.rating) FROM h0_market_reviews r WHERE r.provider = 'local' AND r.project_id = p.slug AND r.hidden_at IS NULL AND r.held_at IS NULL) DESC NULLS LAST, p.downloads DESC",
        _ => "p.downloads DESC, p.updated_at DESC",
    };
    let filter = "p.deleted_at IS NULL AND p.status = 'published' AND p.visibility = 'public' AND pub.suspended_at IS NULL \
         AND ($1::text IS NULL OR p.name ILIKE $1 OR p.summary ILIKE $1) AND ($2::text IS NULL OR $2 = ANY(p.tags)) \
         AND ($3::text IS NULL OR p.kind = $3) \
         AND ($4::text IS NULL OR v.manifest->'software'->>'id' = $4) \
         AND ($5::text IS NULL OR v.manifest->'software'->>'version' = $5 OR coalesce(v.manifest->'software'->'versions', '[]'::jsonb) ? $5)";
    let from = "FROM h0_market_presets p LEFT JOIN h0_market_publishers pub ON pub.user_uuid = p.publisher_uuid \
         JOIN h0_market_preset_versions v ON v.id = p.current_version";
    let qq = q.q.map(like);
    let total: i64 = sqlx::query(sqlx::AssertSqlSafe(format!("SELECT count(*) AS n {from} WHERE {filter}")))
        .bind(&qq)
        .bind(q.tag)
        .bind(q.kind)
        .bind(q.software)
        .bind(q.version)
        .fetch_one(db.read())
        .await?
        .try_get("n")?;
    let sql = format!(
        "SELECT p.id {from} WHERE {filter} ORDER BY {order} OFFSET $6 LIMIT $7"
    );
    // every part of the SQL is a constant of this function (user input is bound)
    let ids: Vec<uuid::Uuid> = sqlx::query(sqlx::AssertSqlSafe(sql))
        .bind(&qq)
        .bind(q.tag)
        .bind(q.kind)
        .bind(q.software)
        .bind(q.version)
        .bind(q.offset)
        .bind(q.limit)
        .fetch_all(db.read())
        .await?
        .iter()
        .map(|r| r.try_get("id"))
        .collect::<Result<_, _>>()?;
    let mut rows = presets_by_ids(db, &ids).await?;
    rows.sort_by_key(|r| ids.iter().position(|i| *i == r.id));
    Ok((rows, total))
}

pub async fn mine(db: &Database, user: uuid::Uuid) -> Result<Vec<PresetRow>, sqlx::Error> {
    let rows = sqlx::query(concat!(preset_select!(), " WHERE p.publisher_uuid = $1 AND p.deleted_at IS NULL ORDER BY p.updated_at DESC LIMIT 100"))
        .bind(user)
        .fetch_all(db.read())
        .await?;
    rows.iter().map(map_preset).collect()
}

/// Public presets of one publisher.
pub async fn by_publisher(db: &Database, user: uuid::Uuid) -> Result<Vec<PresetRow>, sqlx::Error> {
    let rows = sqlx::query(concat!(
        preset_select!(),
        " WHERE p.publisher_uuid = $1 AND p.deleted_at IS NULL AND p.status = 'published' AND p.visibility = 'public' ORDER BY p.downloads DESC LIMIT 100"
    ))
    .bind(user)
    .fetch_all(db.read())
    .await?;
    rows.iter().map(map_preset).collect()
}

/// Presets and versions waiting for review (oldest first).
pub async fn queue(db: &Database) -> Result<Vec<(PresetRow, VersionRow)>, sqlx::Error> {
    let rows = sqlx::query(sqlx::AssertSqlSafe(format!(
        "SELECT {} FROM h0_market_preset_versions v JOIN h0_market_presets p ON p.id = v.preset_id \
         WHERE v.status = 'pending' AND p.deleted_at IS NULL ORDER BY coalesce(p.submitted_at, v.created_at) LIMIT 200",
        VERSION_COLS.split(", ").map(|c| format!("v.{c}")).collect::<Vec<_>>().join(", ")
    )))
    .fetch_all(db.read())
    .await?;
    let versions: Vec<VersionRow> = rows.iter().map(map_version).collect::<Result<_, _>>()?;
    let ids: Vec<uuid::Uuid> = versions.iter().map(|v| v.preset_id).collect();
    let presets: HashMap<uuid::Uuid, PresetRow> = presets_by_ids(db, &ids).await?.into_iter().map(|p| (p.id, p)).collect();
    Ok(versions.into_iter().filter_map(|v| presets.get(&v.preset_id).cloned().map(|p| (p, v))).collect())
}

/* ---------------- applications, stats, estimates, suggestions ---------------- */

/// Upsert (or delete) the application row of one target from its `.h0/preset.json`. A new application of a preset
/// counts as a download.
pub async fn set_application(db: &Database, server: uuid::Uuid, slug: &str, applied: Option<&Applied>, user: uuid::Uuid) -> anyhow::Result<()> {
    let mut tx = db.write().begin().await?;
    let prev: Option<uuid::Uuid> = sqlx::query("SELECT preset_id FROM h0_market_preset_applications WHERE server_uuid = $1 AND instance_slug = $2")
        .bind(server)
        .bind(slug)
        .fetch_optional(&mut *tx)
        .await?
        .map(|r| r.try_get("preset_id"))
        .transpose()?;
    match applied {
        None => {
            sqlx::query("DELETE FROM h0_market_preset_applications WHERE server_uuid = $1 AND instance_slug = $2").bind(server).bind(slug).execute(&mut *tx).await?;
        }
        Some(a) => {
            let job: Option<uuid::Uuid> = a.job_id.as_deref().and_then(|j| uuid::Uuid::parse_str(j).ok());
            sqlx::query(
                "INSERT INTO h0_market_preset_applications (server_uuid, instance_slug, preset_id, preset_version, version, applied_files, job_id, applied_by) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (server_uuid, instance_slug) DO UPDATE SET preset_id = $3, preset_version = $4, \
                 version = $5, applied_files = $6, job_id = $7, applied_by = $8, applied_at = now()",
            )
            .bind(server)
            .bind(slug)
            .bind(a.preset_id)
            .bind(a.version_id)
            .bind(&a.version)
            .bind(serde_json::to_value(&a.files)?)
            .bind(job)
            .bind(user)
            .execute(&mut *tx)
            .await?;
            if prev != Some(a.preset_id) {
                sqlx::query("UPDATE h0_market_presets SET downloads = downloads + 1 WHERE id = $1").bind(a.preset_id).execute(&mut *tx).await?;
            }
        }
    }
    tx.commit().await?;
    Ok(())
}

pub async fn application(db: &Database, server: uuid::Uuid, slug: &str) -> Result<Option<uuid::Uuid>, sqlx::Error> {
    sqlx::query("SELECT preset_id FROM h0_market_preset_applications WHERE server_uuid = $1 AND instance_slug = $2")
        .bind(server)
        .bind(slug)
        .fetch_optional(db.read())
        .await?
        .map(|r| r.try_get("preset_id"))
        .transpose()
}

/// Health inputs per preset: installs (applications), preset job outcomes, crash events, rating (v0.9 reviews).
pub async fn stats(db: &Database, presets: &[PresetRow]) -> Result<HashMap<uuid::Uuid, Stats>, sqlx::Error> {
    let ids: Vec<uuid::Uuid> = presets.iter().map(|p| p.id).collect();
    let id_text: Vec<String> = ids.iter().map(|i| i.to_string()).collect();
    let slugs: Vec<String> = presets.iter().map(|p| p.slug.clone()).collect();
    let mut out: HashMap<uuid::Uuid, Stats> = HashMap::new();
    for p in presets {
        let days = Utc::now().signed_duration_since(p.updated_at).num_days();
        out.insert(p.id, Stats { days_since_update: days, ..Default::default() });
    }
    for r in sqlx::query("SELECT preset_id, count(*) AS n FROM h0_market_preset_applications WHERE preset_id = ANY($1) GROUP BY preset_id")
        .bind(&ids)
        .fetch_all(db.read())
        .await?
    {
        let id: uuid::Uuid = r.try_get("preset_id")?;
        if let Some(s) = out.get_mut(&id) {
            s.installs = r.try_get("n")?;
        }
    }
    for r in sqlx::query(
        "SELECT plan->'preset'->>'id' AS pid, count(*) FILTER (WHERE state = 'succeeded' OR state = 'rolled_back' AND rollback_of IS NULL) AS ok, \
         count(*) FILTER (WHERE state = 'failed') AS bad FROM h0_market_jobs WHERE kind IN ('preset_create', 'preset_apply') \
         AND plan->'preset'->>'id' = ANY($1) GROUP BY 1",
    )
    .bind(&id_text)
    .fetch_all(db.read())
    .await?
    {
        let Some(id) = r.try_get::<Option<String>, _>("pid")?.and_then(|s| uuid::Uuid::parse_str(&s).ok()) else { continue };
        if let Some(s) = out.get_mut(&id) {
            s.succeeded = r.try_get("ok")?;
            s.failed = r.try_get("bad")?;
        }
    }
    for r in sqlx::query(
        "SELECT subject->>'preset_id' AS pid, count(DISTINCT (server_uuid, instance_slug)) AS n FROM h0_market_events \
         WHERE action = 'preset_crash' AND subject->>'preset_id' = ANY($1) GROUP BY 1",
    )
    .bind(&id_text)
    .fetch_all(db.read())
    .await?
    {
        let Some(id) = r.try_get::<Option<String>, _>("pid")?.and_then(|s| uuid::Uuid::parse_str(&s).ok()) else { continue };
        if let Some(s) = out.get_mut(&id) {
            s.crashed = r.try_get("n")?;
        }
    }
    for (slug, avg, n) in ratings(db, "local", &slugs).await? {
        if let Some(p) = presets.iter().find(|p| p.slug == slug)
            && let Some(s) = out.get_mut(&p.id)
        {
            s.rating = Some((avg, n));
        }
    }
    Ok(out)
}

/// `(project_id, avg, count)` of visible reviews (v0.9).
pub async fn ratings(db: &Database, provider: &str, projects: &[String]) -> Result<Vec<(String, f64, i64)>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT project_id, avg(rating)::float8 AS avg, count(*) AS n FROM h0_market_reviews WHERE provider = $1 AND project_id = ANY($2) \
         AND hidden_at IS NULL AND held_at IS NULL GROUP BY project_id",
    )
    .bind(provider)
    .bind(projects)
    .fetch_all(db.read())
    .await?;
    rows.iter().map(|r| Ok((r.try_get("project_id")?, r.try_get("avg")?, r.try_get("n")?))).collect()
}

/// `(memory limit MiB, 30-day player peak)` of each server carrying the preset (§13 #14).
pub async fn estimate_samples(db: &Database, preset: uuid::Uuid) -> Result<Vec<(i64, i64)>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT s.memory AS memory, coalesce((SELECT max(ps.players) FROM h0_player_samples ps WHERE ps.server_uuid = s.uuid \
         AND ps.bucket > (now() at time zone 'utc') - interval '30 days'), 0)::bigint AS peak \
         FROM (SELECT DISTINCT server_uuid FROM h0_market_preset_applications WHERE preset_id = $1) a JOIN servers s ON s.uuid = a.server_uuid LIMIT 500",
    )
    .bind(preset)
    .fetch_all(db.read())
    .await?;
    rows.iter().map(|r| Ok((r.try_get::<i64, _>("memory")?, r.try_get::<i64, _>("peak")?))).collect()
}

/// Published public presets whose current version ships `path` (§13 #13), most installed first.
pub async fn suggestions(db: &Database, path: &str) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT p.slug, p.name, v.manifest, (SELECT count(*) FROM h0_market_preset_applications a WHERE a.preset_id = p.id) AS uses \
         FROM h0_market_presets p JOIN h0_market_preset_versions v ON v.id = p.current_version \
         LEFT JOIN h0_market_publishers pub ON pub.user_uuid = p.publisher_uuid \
         WHERE p.deleted_at IS NULL AND p.status = 'published' AND p.visibility = 'public' AND pub.suspended_at IS NULL \
         AND v.manifest->'files' @> $1 ORDER BY uses DESC, p.downloads DESC LIMIT 10",
    )
    .bind(json!([{ "path": path }]))
    .fetch_all(db.read())
    .await?;
    let mut out = vec![];
    for r in rows {
        let manifest: Value = r.try_get("manifest")?;
        let snippet = manifest
            .get("files")
            .and_then(Value::as_array)
            .and_then(|fs| fs.iter().find(|f| f.get("path").and_then(Value::as_str) == Some(path)))
            .and_then(|f| f.get("content").and_then(Value::as_str))
            .map(|c| c.chars().take(4000).collect::<String>())
            .unwrap_or_default();
        out.push(json!({
            "preset_slug": r.try_get::<String, _>("slug")?,
            "preset_name": r.try_get::<String, _>("name")?,
            "snippet": snippet,
            "uses": r.try_get::<i64, _>("uses")?,
        }));
    }
    Ok(out)
}

pub async fn usernames(db: &Database, users: &[uuid::Uuid]) -> Result<HashMap<uuid::Uuid, String>, sqlx::Error> {
    let rows = sqlx::query("SELECT uuid, username FROM users WHERE uuid = ANY($1)").bind(users).fetch_all(db.read()).await?;
    rows.iter().map(|r| Ok((r.try_get("uuid")?, r.try_get::<String, _>("username")?))).collect()
}

/// Rows of deleted servers (no foreign keys into core tables).
pub async fn prune(db: &Database) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_market_preset_applications WHERE NOT EXISTS (SELECT 1 FROM servers s WHERE s.uuid = h0_market_preset_applications.server_uuid)")
        .execute(db.write())
        .await?;
    Ok(())
}
