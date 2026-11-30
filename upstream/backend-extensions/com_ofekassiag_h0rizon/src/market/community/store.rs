//! Tables of migration `20261118000000_h0_market_community`. Runtime `sqlx::query` only. Core tables are only read
//! (`users.username`, `users.created`).

use chrono::{DateTime, NaiveDateTime, Utc};
use serde_json::{Value, json};
use shared::database::Database;
use sqlx::Row;

use super::validate::{CollectionOut, Item};

/* ---------------- reviews ---------------- */

#[derive(Clone, Debug)]
pub struct ReviewRow {
    pub id: uuid::Uuid,
    pub user_uuid: uuid::Uuid,
    pub user_name: String,
    pub rating: i16,
    pub body: String,
    pub verified_install: bool,
    pub created_at: DateTime<Utc>,
    /// Why the rules hold it for a moderator (phase 3); only its author sees a held review.
    pub held: Option<String>,
}

impl ReviewRow {
    pub fn to_json(&self, viewer: uuid::Uuid) -> Value {
        json!({
            "id": self.id,
            "user_name": self.user_name,
            "rating": self.rating,
            "body": self.body,
            "verified_install": self.verified_install,
            "created_at": self.created_at.to_rfc3339(),
            "mine": self.user_uuid == viewer,
            "held": self.held.is_some(),
            // the word list stays with the moderators: the author learns only which rule held it
            "held_reason": self.held.as_deref().map(|h| if h.starts_with("Word filter") { "Word filter" } else { h }),
        })
    }
}

const REVIEW_SELECT: &str = "SELECT r.id, r.user_uuid, coalesce(pub.display_name, u.username, '') AS user_name, r.rating, r.body, r.verified_install, \
     r.created_at, CASE WHEN r.held_at IS NULL THEN NULL ELSE coalesce(r.held_reason, '') END AS held FROM h0_market_reviews r LEFT JOIN users u ON u.uuid = r.user_uuid LEFT JOIN h0_market_publishers pub ON pub.user_uuid = r.user_uuid";

fn map_review(r: &sqlx::postgres::PgRow) -> Result<ReviewRow, sqlx::Error> {
    Ok(ReviewRow {
        id: r.try_get("id")?,
        user_uuid: r.try_get("user_uuid")?,
        user_name: r.try_get::<Option<String>, _>("user_name")?.unwrap_or_default(),
        rating: r.try_get("rating")?,
        body: r.try_get("body")?,
        verified_install: r.try_get("verified_install")?,
        created_at: r.try_get("created_at")?,
        held: r.try_get("held")?,
    })
}

/// Visible reviews, plus the viewer's own held one (only they see it until a moderator publishes it).
pub async fn reviews(db: &Database, provider: &str, project: &str, viewer: uuid::Uuid, offset: i64, limit: i64) -> Result<Vec<ReviewRow>, sqlx::Error> {
    let sql = format!(
        "{REVIEW_SELECT} WHERE r.provider = $1 AND r.project_id = $2 AND r.hidden_at IS NULL AND (r.held_at IS NULL OR r.user_uuid = $5) \
         ORDER BY r.updated_at DESC OFFSET $3 LIMIT $4"
    );
    // REVIEW_SELECT is a constant; inputs are bound
    let rows = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(provider).bind(project).bind(offset).bind(limit).bind(viewer).fetch_all(db.read()).await?;
    rows.iter().map(map_review).collect()
}

pub async fn my_review(db: &Database, provider: &str, project: &str, user: uuid::Uuid) -> Result<Option<ReviewRow>, sqlx::Error> {
    let sql = format!("{REVIEW_SELECT} WHERE r.provider = $1 AND r.project_id = $2 AND r.user_uuid = $3 AND r.hidden_at IS NULL");
    let r = sqlx::query(sqlx::AssertSqlSafe(sql)).bind(provider).bind(project).bind(user).fetch_optional(db.read()).await?;
    r.as_ref().map(map_review).transpose()
}

/// `(rating, count)` of the visible reviews (held ones don't count yet).
pub async fn review_counts(db: &Database, provider: &str, project: &str) -> Result<Vec<(i16, i64)>, sqlx::Error> {
    let rows = sqlx::query("SELECT rating, count(*) AS n FROM h0_market_reviews WHERE provider = $1 AND project_id = $2 AND hidden_at IS NULL AND held_at IS NULL GROUP BY rating")
        .bind(provider)
        .bind(project)
        .fetch_all(db.read())
        .await?;
    rows.iter().map(|r| Ok((r.try_get("rating")?, r.try_get("n")?))).collect()
}

/// The user installed this listing through the marketplace (a preset: applied it), on any server.
pub async fn verified_install(db: &Database, provider: &str, project: &str, user: uuid::Uuid) -> Result<bool, sqlx::Error> {
    let r = if provider == "local" {
        sqlx::query(
            "SELECT 1 FROM h0_market_preset_applications a JOIN h0_market_presets p ON p.id = a.preset_id WHERE p.slug = $1 AND a.applied_by = $2 LIMIT 1",
        )
        .bind(project)
        .bind(user)
        .fetch_optional(db.read())
        .await?
    } else {
        sqlx::query("SELECT 1 FROM h0_market_installs WHERE provider = $1 AND project_id = $2 AND installed_by = $3 LIMIT 1")
            .bind(provider)
            .bind(project)
            .bind(user)
            .fetch_optional(db.read())
            .await?
    };
    Ok(r.is_some())
}

/// Create or replace the user's review (a hidden one stays hidden: it can't be re-posted to dodge moderation).
/// `held`: why the rules hold it for a moderator (None posts it; an edit is checked again).
pub async fn upsert_review(db: &Database, provider: &str, project: &str, user: uuid::Uuid, rating: i16, body: &str, verified: bool, held: Option<&str>) -> Result<Option<uuid::Uuid>, sqlx::Error> {
    let r = sqlx::query(
        "INSERT INTO h0_market_reviews (provider, project_id, user_uuid, rating, body, verified_install, held_at, held_reason) \
         VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7::text IS NULL THEN NULL ELSE now() END, $7) \
         ON CONFLICT (provider, project_id, user_uuid) DO UPDATE SET rating = $4, body = $5, verified_install = $6, updated_at = now(), \
         held_at = CASE WHEN $7::text IS NULL THEN NULL ELSE now() END, held_reason = $7 \
         WHERE h0_market_reviews.hidden_at IS NULL RETURNING id",
    )
    .bind(provider)
    .bind(project)
    .bind(user)
    .bind(rating)
    .bind(body)
    .bind(verified)
    .bind(held)
    .fetch_optional(db.write())
    .await?;
    r.map(|r| r.try_get("id")).transpose()
}

pub async fn delete_review(db: &Database, provider: &str, project: &str, user: uuid::Uuid) -> Result<bool, sqlx::Error> {
    let r = sqlx::query("DELETE FROM h0_market_reviews WHERE provider = $1 AND project_id = $2 AND user_uuid = $3 AND hidden_at IS NULL")
        .bind(provider)
        .bind(project)
        .bind(user)
        .execute(db.write())
        .await?;
    Ok(r.rows_affected() > 0)
}

pub async fn hide_review(db: &Database, id: uuid::Uuid, by: uuid::Uuid, reason: &str) -> Result<Option<(String, String)>, sqlx::Error> {
    let r = sqlx::query("UPDATE h0_market_reviews SET hidden_at = now(), hidden_by = $2, hidden_reason = $3 WHERE id = $1 RETURNING provider, project_id")
        .bind(id)
        .bind(by)
        .bind(reason)
        .fetch_optional(db.write())
        .await?;
    r.map(|r| Ok((r.try_get("provider")?, r.try_get("project_id")?))).transpose()
}

/* ---------------- reports ---------------- */

pub async fn insert_report(db: &Database, kind: &str, target: &str, reporter: uuid::Uuid, reason: &str, body: &str) -> Result<uuid::Uuid, sqlx::Error> {
    sqlx::query("INSERT INTO h0_market_reports (target_kind, target_ref, reporter, reason, body) VALUES ($1, $2, $3, $4, $5) RETURNING id")
        .bind(kind)
        .bind(target)
        .bind(reporter)
        .bind(reason)
        .bind(body)
        .fetch_one(db.write())
        .await?
        .try_get("id")
}

pub async fn open_reports(db: &Database) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT r.id, r.target_kind, r.target_ref, r.reason, r.body, coalesce(u.username, '') AS reporter_name, r.created_at, \
         rv.provider AS rv_provider, rv.project_id AS rv_project, rv.rating AS rv_rating, rv.body AS rv_body, rv.hidden_at IS NOT NULL AS rv_hidden, \
         coalesce(rp.display_name, ru.username, '') AS rv_user \
         FROM h0_market_reports r LEFT JOIN users u ON u.uuid = r.reporter \
         LEFT JOIN h0_market_reviews rv ON r.target_kind = 'review' AND rv.id::text = r.target_ref \
         LEFT JOIN users ru ON ru.uuid = rv.user_uuid LEFT JOIN h0_market_publishers rp ON rp.user_uuid = rv.user_uuid \
         WHERE r.state = 'open' ORDER BY r.created_at LIMIT 200",
    )
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(json!({
                "id": r.try_get::<uuid::Uuid, _>("id")?,
                "target_kind": r.try_get::<String, _>("target_kind")?,
                "target_ref": r.try_get::<String, _>("target_ref")?,
                "reason": r.try_get::<String, _>("reason")?,
                "body": r.try_get::<String, _>("body")?,
                "reporter_name": r.try_get::<Option<String>, _>("reporter_name")?.unwrap_or_default(),
                "created_at": r.try_get::<DateTime<Utc>, _>("created_at")?.to_rfc3339(),
                // phase 3: what a reported review says, for the Moderation tab (None when it's gone)
                "review": match r.try_get::<Option<String>, _>("rv_provider")? {
                    Some(provider) => json!({
                        "provider": provider,
                        "project_id": r.try_get::<Option<String>, _>("rv_project")?,
                        "rating": r.try_get::<Option<i16>, _>("rv_rating")?,
                        "body": r.try_get::<Option<String>, _>("rv_body")?,
                        "user_name": r.try_get::<Option<String>, _>("rv_user")?,
                        "hidden": r.try_get::<Option<bool>, _>("rv_hidden")?.unwrap_or(false),
                    }),
                    None => Value::Null,
                },
            }))
        })
        .collect()
}

pub async fn resolve_report(db: &Database, id: uuid::Uuid, by: uuid::Uuid, resolution: &str) -> Result<bool, sqlx::Error> {
    let r = sqlx::query("UPDATE h0_market_reports SET state = 'resolved', handled_by = $2, handled_at = now(), resolution = $3 WHERE id = $1 AND state = 'open'")
        .bind(id)
        .bind(by)
        .bind(resolution)
        .execute(db.write())
        .await?;
    Ok(r.rows_affected() > 0)
}

/* ---------------- publishers ---------------- */

#[derive(Clone, Debug)]
pub struct PublisherRow {
    pub uuid: uuid::Uuid,
    pub name: String,
    pub bio: String,
    pub verified: bool,
    pub suspended: bool,
    pub joined: String,
    /// v1.2 creator profile fields.
    pub links: Value,
    pub location: String,
    pub languages: Vec<String>,
    pub team: Vec<String>,
}

impl PublisherRow {
    pub fn to_json(&self) -> Value {
        json!({
            "uuid": self.uuid, "name": self.name, "bio": self.bio, "verified": self.verified, "joined": self.joined,
            "links": self.links, "location": self.location, "languages": self.languages, "team": self.team,
        })
    }
}

/// A user as a publisher (profile row when there is one, the username otherwise). None = no such user.
pub async fn publisher(db: &Database, user: uuid::Uuid) -> Result<Option<PublisherRow>, sqlx::Error> {
    let r = sqlx::query(
        "SELECT u.uuid, coalesce(pub.display_name, u.username) AS name, coalesce(pub.bio, '') AS bio, coalesce(pub.verified, false) AS verified, \
         (pub.suspended_at IS NOT NULL) AS suspended, u.created, coalesce(pub.links, '[]'::jsonb) AS links, coalesce(pub.location, '') AS location, \
         coalesce(pub.languages, '{}') AS languages, coalesce(pub.team, '{}') AS team \
         FROM users u LEFT JOIN h0_market_publishers pub ON pub.user_uuid = u.uuid WHERE u.uuid = $1",
    )
    .bind(user)
    .fetch_optional(db.read())
    .await?;
    let Some(r) = r else { return Ok(None) };
    let created: NaiveDateTime = r.try_get("created")?;
    Ok(Some(PublisherRow {
        uuid: r.try_get("uuid")?,
        name: r.try_get::<Option<String>, _>("name")?.unwrap_or_default(),
        bio: r.try_get::<Option<String>, _>("bio")?.unwrap_or_default(),
        verified: r.try_get::<Option<bool>, _>("verified")?.unwrap_or(false),
        suspended: r.try_get::<Option<bool>, _>("suspended")?.unwrap_or(false),
        joined: created.and_utc().to_rfc3339(),
        links: r.try_get("links")?,
        location: r.try_get("location")?,
        languages: r.try_get("languages")?,
        team: r.try_get("team")?,
    }))
}

/// Saves the profile; `extra` None keeps the v1.2 fields as they are (older clients send only name and bio).
pub async fn upsert_publisher(db: &Database, user: uuid::Uuid, name: &str, bio: &str, extra: Option<&super::validate::PublisherExtra>) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_market_publishers (user_uuid, display_name, bio, links, location, languages, team) \
         VALUES ($1, $2, $3, coalesce($4, '[]'::jsonb), coalesce($5, ''), coalesce($6, '{}'), coalesce($7, '{}')) \
         ON CONFLICT (user_uuid) DO UPDATE SET display_name = $2, bio = $3, \
         links = coalesce($4, h0_market_publishers.links), location = coalesce($5, h0_market_publishers.location), \
         languages = coalesce($6, h0_market_publishers.languages), team = coalesce($7, h0_market_publishers.team), updated_at = now()",
    )
    .bind(user)
    .bind(name)
    .bind(bio)
    .bind(extra.map(|e| json!(e.links)))
    .bind(extra.map(|e| e.location.clone()))
    .bind(extra.map(|e| e.languages.clone()))
    .bind(extra.map(|e| e.team.clone()))
    .execute(db.write())
    .await?;
    Ok(())
}

/// v1.2 creator "Releases": the publisher's newest published preset versions (public, listed presets only).
pub async fn releases(db: &Database, publisher: uuid::Uuid) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT p.id, p.slug, p.name, v.version, v.changelog, v.created_at FROM h0_market_preset_versions v \
         JOIN h0_market_presets p ON p.id = v.preset_id \
         WHERE p.publisher_uuid = $1 AND v.status = 'published' AND p.status = 'published' AND p.visibility = 'public' AND p.deleted_at IS NULL \
         ORDER BY v.created_at DESC LIMIT 10",
    )
    .bind(publisher)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            let at: DateTime<Utc> = r.try_get("created_at")?;
            let changelog: String = r.try_get("changelog")?;
            Ok(json!({
                "preset_id": r.try_get::<uuid::Uuid, _>("id")?,
                "slug": r.try_get::<String, _>("slug")?,
                "name": r.try_get::<String, _>("name")?,
                "version": r.try_get::<String, _>("version")?,
                "summary": changelog.lines().next().unwrap_or("").chars().take(200).collect::<String>(),
                "at": at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true),
            }))
        })
        .collect()
}

const VIEWER_SERVERS: &str = "SELECT s.uuid FROM servers s WHERE s.owner_uuid = $1 \
     OR EXISTS (SELECT 1 FROM server_subusers su WHERE su.server_uuid = s.uuid AND su.user_uuid = $1)";

/// v1.2 creator "On your servers": the viewer's servers that have one of these provider projects installed, and
/// how many installs that is.
pub async fn installs_on_my_servers(db: &Database, viewer: uuid::Uuid, provider: &str, projects: &[String]) -> Result<(i64, i64), sqlx::Error> {
    let r = sqlx::query(sqlx::AssertSqlSafe(format!(
        "SELECT count(DISTINCT server_uuid) AS servers, count(*) AS installs FROM h0_market_installs \
         WHERE provider = $2 AND project_id = ANY($3) AND server_uuid IN ({VIEWER_SERVERS})"
    )))
    .bind(viewer)
    .bind(provider)
    .bind(projects)
    .fetch_one(db.read())
    .await?;
    Ok((r.try_get("servers")?, r.try_get("installs")?))
}

/// v1.2 creator "On your servers" for an H0rizon publisher: the viewer's servers with one of their presets applied.
pub async fn presets_on_my_servers(db: &Database, viewer: uuid::Uuid, publisher: uuid::Uuid) -> Result<i64, sqlx::Error> {
    sqlx::query(sqlx::AssertSqlSafe(format!(
        "SELECT count(DISTINCT a.server_uuid) AS n FROM h0_market_preset_applications a JOIN h0_market_presets p ON p.id = a.preset_id \
         WHERE p.publisher_uuid = $2 AND a.server_uuid IN ({VIEWER_SERVERS})"
    )))
    .bind(viewer)
    .bind(publisher)
    .fetch_one(db.read())
    .await?
    .try_get("n")
}

/// verify / unverify / suspend / unsuspend (a row is created from the username when needed).
pub async fn moderate_publisher(db: &Database, user: uuid::Uuid, action: &str, reason: Option<&str>) -> Result<bool, sqlx::Error> {
    let sql = match action {
        "verify" => "UPDATE h0_market_publishers SET verified = true, verified_at = now(), updated_at = now() WHERE user_uuid = $1",
        "unverify" => "UPDATE h0_market_publishers SET verified = false, verified_at = NULL, updated_at = now() WHERE user_uuid = $1",
        "suspend" => "UPDATE h0_market_publishers SET suspended_at = now(), suspended_reason = $2, updated_at = now() WHERE user_uuid = $1",
        "unsuspend" => "UPDATE h0_market_publishers SET suspended_at = NULL, suspended_reason = NULL, updated_at = now() WHERE user_uuid = $1",
        _ => return Ok(false),
    };
    let mut tx = db.write().begin().await?;
    sqlx::query("INSERT INTO h0_market_publishers (user_uuid, display_name) SELECT uuid, username FROM users WHERE uuid = $1 ON CONFLICT (user_uuid) DO NOTHING")
        .bind(user)
        .execute(&mut *tx)
        .await?;
    let q = sqlx::query(sql).bind(user);
    // only the suspension stores a reason
    let q = if action == "suspend" { q.bind(reason) } else { q };
    let r = q.execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(r.rows_affected() > 0)
}

/* ---------------- collections ---------------- */

#[derive(Clone, Debug)]
pub struct CollectionRow {
    pub id: uuid::Uuid,
    pub owner: uuid::Uuid,
    pub owner_name: String,
    pub name: String,
    pub description: String,
    pub public: bool,
    pub items_count: i64,
    pub followers: i64,
    pub following: bool,
}

impl CollectionRow {
    pub fn to_json(&self, viewer: uuid::Uuid) -> Value {
        json!({
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "public": self.public,
            "items_count": self.items_count,
            "followers": self.followers,
            "owner_name": self.owner_name,
            "mine": self.owner == viewer,
            "following": self.following,
        })
    }
}

const COLLECTION_SELECT: &str = "SELECT c.id, c.owner_uuid, coalesce(pub.display_name, u.username, '') AS owner_name, c.name, c.description, c.public, \
     (SELECT count(*) FROM h0_market_collection_items i WHERE i.collection_id = c.id) AS items_count, \
     (SELECT count(*) FROM h0_market_collection_follows f WHERE f.collection_id = c.id) AS followers, \
     EXISTS (SELECT 1 FROM h0_market_collection_follows f WHERE f.collection_id = c.id AND f.user_uuid = $1) AS following \
     FROM h0_market_collections c LEFT JOIN users u ON u.uuid = c.owner_uuid LEFT JOIN h0_market_publishers pub ON pub.user_uuid = c.owner_uuid";

fn map_collection(r: &sqlx::postgres::PgRow) -> Result<CollectionRow, sqlx::Error> {
    Ok(CollectionRow {
        id: r.try_get("id")?,
        owner: r.try_get("owner_uuid")?,
        owner_name: r.try_get::<Option<String>, _>("owner_name")?.unwrap_or_default(),
        name: r.try_get("name")?,
        description: r.try_get("description")?,
        public: r.try_get("public")?,
        items_count: r.try_get("items_count")?,
        followers: r.try_get("followers")?,
        following: r.try_get("following")?,
    })
}

/// `mine` = the viewer's own; otherwise public ones (publisher not suspended), most followed first.
pub async fn collections(db: &Database, viewer: uuid::Uuid, mine: bool) -> Result<Vec<CollectionRow>, sqlx::Error> {
    let filter = if mine {
        "WHERE c.owner_uuid = $1 ORDER BY c.updated_at DESC LIMIT 100"
    } else {
        "WHERE c.public AND pub.suspended_at IS NULL ORDER BY followers DESC, c.updated_at DESC LIMIT 100"
    };
    let rows = sqlx::query(sqlx::AssertSqlSafe(format!("{COLLECTION_SELECT} {filter}"))).bind(viewer).fetch_all(db.read()).await?;
    rows.iter().map(map_collection).collect()
}

pub async fn collection(db: &Database, viewer: uuid::Uuid, id: uuid::Uuid) -> Result<Option<CollectionRow>, sqlx::Error> {
    let r = sqlx::query(sqlx::AssertSqlSafe(format!("{COLLECTION_SELECT} WHERE c.id = $2"))).bind(viewer).bind(id).fetch_optional(db.read()).await?;
    r.as_ref().map(map_collection).transpose()
}

pub async fn count_collections(db: &Database, owner: uuid::Uuid) -> Result<i64, sqlx::Error> {
    sqlx::query("SELECT count(*) AS n FROM h0_market_collections WHERE owner_uuid = $1").bind(owner).fetch_one(db.read()).await?.try_get("n")
}

/// Items with display data: the stored title/icon, else the content index's cached title (providers) or the preset
/// name (local).
pub async fn items(db: &Database, id: uuid::Uuid) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT i.provider, i.project_id, i.category, i.note, \
         coalesce(i.title, (SELECT p.name FROM h0_market_presets p WHERE i.provider = 'local' AND p.slug = i.project_id AND p.deleted_at IS NULL), \
           (SELECT m.title FROM h0_market_installs m WHERE m.provider = i.provider AND m.project_id = i.project_id AND m.title IS NOT NULL LIMIT 1)) AS title, \
         coalesce(i.icon_url, (SELECT m.icon_url FROM h0_market_installs m WHERE m.provider = i.provider AND m.project_id = i.project_id AND m.icon_url IS NOT NULL LIMIT 1)) AS icon_url \
         FROM h0_market_collection_items i WHERE i.collection_id = $1 ORDER BY i.position",
    )
    .bind(id)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(json!({
                "provider": r.try_get::<String, _>("provider")?,
                "project_id": r.try_get::<String, _>("project_id")?,
                "category": r.try_get::<String, _>("category")?,
                "note": r.try_get::<Option<String>, _>("note")?,
                "title": r.try_get::<Option<String>, _>("title")?,
                "icon_url": r.try_get::<Option<String>, _>("icon_url")?,
            }))
        })
        .collect()
}

async fn write_items(tx: &mut sqlx::Transaction<'_, sqlx::Postgres>, id: uuid::Uuid, items: &[Item]) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_market_collection_items WHERE collection_id = $1").bind(id).execute(&mut **tx).await?;
    for (n, i) in items.iter().enumerate() {
        sqlx::query(
            "INSERT INTO h0_market_collection_items (collection_id, position, provider, project_id, category, note, title, icon_url) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        )
        .bind(id)
        .bind(n as i32)
        .bind(&i.provider)
        .bind(&i.project_id)
        .bind(&i.category)
        .bind(&i.note)
        .bind(&i.title)
        .bind(&i.icon_url)
        .execute(&mut **tx)
        .await?;
    }
    Ok(())
}

pub async fn create_collection(db: &Database, owner: uuid::Uuid, c: &CollectionOut, public: bool) -> Result<uuid::Uuid, sqlx::Error> {
    let mut tx = db.write().begin().await?;
    let id: uuid::Uuid = sqlx::query("INSERT INTO h0_market_collections (owner_uuid, name, description, public) VALUES ($1, $2, $3, $4) RETURNING id")
        .bind(owner)
        .bind(&c.name)
        .bind(&c.description)
        .bind(public)
        .fetch_one(&mut *tx)
        .await?
        .try_get("id")?;
    write_items(&mut tx, id, &c.items).await?;
    tx.commit().await?;
    Ok(id)
}

pub async fn update_collection(db: &Database, id: uuid::Uuid, c: &CollectionOut, public: bool) -> Result<(), sqlx::Error> {
    let mut tx = db.write().begin().await?;
    sqlx::query("UPDATE h0_market_collections SET name = $2, description = $3, public = $4, updated_at = now() WHERE id = $1")
        .bind(id)
        .bind(&c.name)
        .bind(&c.description)
        .bind(public)
        .execute(&mut *tx)
        .await?;
    write_items(&mut tx, id, &c.items).await?;
    tx.commit().await?;
    Ok(())
}

pub async fn delete_collection(db: &Database, id: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_market_collections WHERE id = $1").bind(id).execute(db.write()).await?;
    Ok(())
}

pub async fn follow(db: &Database, id: uuid::Uuid, user: uuid::Uuid, on: bool) -> Result<(), sqlx::Error> {
    if on {
        sqlx::query("INSERT INTO h0_market_collection_follows (collection_id, user_uuid) VALUES ($1, $2) ON CONFLICT DO NOTHING")
            .bind(id)
            .bind(user)
            .execute(db.write())
            .await?;
    } else {
        sqlx::query("DELETE FROM h0_market_collection_follows WHERE collection_id = $1 AND user_uuid = $2").bind(id).bind(user).execute(db.write()).await?;
    }
    Ok(())
}

/// Adds one item at the end (Marketplace "Save to collection"). The collection row is locked so two adds can't take
/// the same position. `Ok(false)` = the collection is full; an item already in it is left where it is.
pub async fn add_item(db: &Database, id: uuid::Uuid, i: &Item, max: usize) -> Result<bool, sqlx::Error> {
    let mut tx = db.write().begin().await?;
    sqlx::query("SELECT id FROM h0_market_collections WHERE id = $1 FOR UPDATE").bind(id).execute(&mut *tx).await?;
    let r = sqlx::query(
        "SELECT count(*) AS n, coalesce(max(position) + 1, 0) AS next, \
         bool_or(provider = $2 AND project_id = $3) AS has FROM h0_market_collection_items WHERE collection_id = $1",
    )
    .bind(id)
    .bind(&i.provider)
    .bind(&i.project_id)
    .fetch_one(&mut *tx)
    .await?;
    if r.try_get::<Option<bool>, _>("has")?.unwrap_or(false) {
        tx.commit().await?;
        return Ok(true);
    }
    if r.try_get::<i64, _>("n")? >= max as i64 {
        return Ok(false);
    }
    sqlx::query(
        "INSERT INTO h0_market_collection_items (collection_id, position, provider, project_id, category, note, title, icon_url) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(id)
    .bind(r.try_get::<i32, _>("next")?)
    .bind(&i.provider)
    .bind(&i.project_id)
    .bind(&i.category)
    .bind(&i.note)
    .bind(&i.title)
    .bind(&i.icon_url)
    .execute(&mut *tx)
    .await?;
    sqlx::query("UPDATE h0_market_collections SET updated_at = now() WHERE id = $1").bind(id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(true)
}

/// Removes one item; `false` = it wasn't in the collection.
pub async fn remove_item(db: &Database, id: uuid::Uuid, provider: &str, project: &str) -> Result<bool, sqlx::Error> {
    let n = sqlx::query("DELETE FROM h0_market_collection_items WHERE collection_id = $1 AND provider = $2 AND project_id = $3")
        .bind(id)
        .bind(provider)
        .bind(project)
        .execute(db.write())
        .await?
        .rows_affected();
    if n > 0 {
        sqlx::query("UPDATE h0_market_collections SET updated_at = now() WHERE id = $1").bind(id).execute(db.write()).await?;
    }
    Ok(n > 0)
}

/// The viewer's own collections, each with whether it holds this item ("Save to collection" checkmarks).
pub async fn mine_with_item(db: &Database, owner: uuid::Uuid, provider: &str, project: &str) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT c.id, c.name, c.public, \
         (SELECT count(*) FROM h0_market_collection_items i WHERE i.collection_id = c.id) AS items_count, \
         EXISTS (SELECT 1 FROM h0_market_collection_items i WHERE i.collection_id = c.id AND i.provider = $2 AND i.project_id = $3) AS contains \
         FROM h0_market_collections c WHERE c.owner_uuid = $1 ORDER BY c.updated_at DESC LIMIT 100",
    )
    .bind(owner)
    .bind(provider)
    .bind(project)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(json!({
                "id": r.try_get::<uuid::Uuid, _>("id")?,
                "name": r.try_get::<String, _>("name")?,
                "public": r.try_get::<bool, _>("public")?,
                "items_count": r.try_get::<i64, _>("items_count")?,
                "contains": r.try_get::<bool, _>("contains")?,
            }))
        })
        .collect()
}
