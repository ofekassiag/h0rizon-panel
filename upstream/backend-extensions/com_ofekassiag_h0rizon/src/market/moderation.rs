//! Marketplace moderation, phase 3 of the "Console + Storefront" Marketplace (owner 2026-11-30, D-046; migration
//! `20261201000000_h0_market_moderation`): the review rules (hold reviews with links, a word filter, only people who
//! installed it, imported SpigotMC reviews), held reviews, review bans, blocked add-ons (a whole-project `malicious`
//! flag, which the install engine already refuses) and the audit feed (`h0_market_events` moderation rows).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use shared::database::Database;
use sqlx::Row;
use utoipa::ToSchema;

pub const MAX_WORDS: usize = 200;

fn yes() -> bool {
    true
}

/// The review rules. Missing fields take the defaults, so an older saved row still reads.
#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Rules {
    /// Reviews with a link (a URL or a bare domain) wait in Held reviews.
    #[serde(default = "yes")]
    pub hold_links: bool,
    /// Reviews with a word from `words` wait in Held reviews.
    #[serde(default)]
    pub word_filter: bool,
    /// Lowercase words or short phrases; never sent to players.
    #[serde(default)]
    pub words: Vec<String>,
    /// Only people who installed the listing through this panel may review it.
    #[serde(default)]
    pub installed_only: bool,
    /// Show SpigotMC's own reviews on SpigotMC plugins (read by the browser from Spiget).
    #[serde(default = "yes")]
    pub import_spigot: bool,
}

impl Default for Rules {
    fn default() -> Self {
        Self { hold_links: true, word_filter: false, words: vec![], installed_only: false, import_spigot: true }
    }
}

impl Rules {
    /// What players may know (the word list stays with the moderators).
    pub fn public(&self) -> Value {
        json!({
            "hold_links": self.hold_links,
            "word_filter": self.word_filter,
            "installed_only": self.installed_only,
            "import_spigot": self.import_spigot,
        })
    }
}

/// Trims, lowercases, dedupes and bounds the word list.
pub fn validate_rules(mut r: Rules) -> Result<Rules, String> {
    let mut words: Vec<String> = Vec::new();
    for w in &r.words {
        let w = w.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
        if w.is_empty() {
            continue;
        }
        if w.chars().count() < 2 || w.chars().count() > 40 {
            return Err(format!("“{w}”: each filtered word must be 2 to 40 characters"));
        }
        if !words.contains(&w) {
            words.push(w);
        }
    }
    if words.len() > MAX_WORDS {
        return Err(format!("the word filter holds at most {MAX_WORDS} words"));
    }
    r.words = words;
    Ok(r)
}

const TLDS: &[&str] = &[
    "com", "net", "org", "gg", "io", "me", "xyz", "co", "dev", "link", "info", "biz", "us", "uk", "de", "ru", "tk", "ly", "to", "cc", "club",
    "online", "site", "shop", "store", "fun", "pro", "app", "tv", "pw", "su", "eu", "nl", "fr", "il",
];

/// A URL, `www.`, or a bare domain such as `play.cheapmc.net`, `discord.gg/x` or `bit.ly/abc`.
pub fn has_link(text: &str) -> bool {
    let t = text.to_lowercase();
    if t.contains("://") || t.contains("www.") {
        return true;
    }
    t.split(|c: char| c.is_whitespace() || "()[]{}<>\"'“”‘’,;!?".contains(c)).any(|w| {
        let host = w.split('/').next().unwrap_or("").trim_matches(|c: char| c == '.' || c == ':');
        let host = host.split(':').next().unwrap_or("");
        let parts: Vec<&str> = host.split('.').collect();
        parts.len() >= 2
            && parts.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
            && parts[..parts.len() - 1].iter().any(|p| p.chars().any(|c| c.is_ascii_alphabetic()))
            && TLDS.contains(parts.last().unwrap_or(&""))
    })
}

/// The first filtered word or phrase in `text`, matched on word boundaries, ignoring case.
pub fn filtered_word<'a>(text: &str, words: &'a [String]) -> Option<&'a str> {
    let norm: String = text.to_lowercase().chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect();
    let hay = format!(" {} ", norm.split_whitespace().collect::<Vec<_>>().join(" "));
    words.iter().map(String::as_str).find(|w| {
        let n: String = w.chars().map(|c| if c.is_alphanumeric() { c } else { ' ' }).collect();
        let n = n.split_whitespace().collect::<Vec<_>>().join(" ");
        !n.is_empty() && hay.contains(&format!(" {n} "))
    })
}

/// Why a review must wait for a moderator, or None to post it.
pub fn hold_reason(r: &Rules, text: &str) -> Option<String> {
    if r.hold_links && has_link(text) {
        return Some("Contains a link".into());
    }
    if r.word_filter
        && let Some(w) = filtered_word(text, &r.words)
    {
        return Some(format!("Word filter: “{w}”"));
    }
    None
}

/* ---------------- store ---------------- */

pub async fn rules(db: &Database) -> Result<Rules, sqlx::Error> {
    let row = sqlx::query("SELECT rules FROM h0_market_mod_rules WHERE id = 1").fetch_optional(db.read()).await?;
    Ok(row.and_then(|r| r.try_get::<Value, _>("rules").ok()).and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default())
}

pub async fn put_rules(db: &Database, r: &Rules, user: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_market_mod_rules (id, rules, updated_by, updated_at) VALUES (1, $1, $2, now()) \
         ON CONFLICT (id) DO UPDATE SET rules = $1, updated_by = $2, updated_at = now()",
    )
    .bind(serde_json::to_value(r).unwrap_or_default())
    .bind(user)
    .execute(db.write())
    .await?;
    Ok(())
}

pub async fn banned(db: &Database, user: uuid::Uuid) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query("SELECT 1 FROM h0_market_review_bans WHERE user_uuid = $1").bind(user).fetch_optional(db.read()).await?.is_some())
}

pub async fn bans(db: &Database) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT b.user_uuid, coalesce(pub.display_name, u.username, '') AS name, b.reason, b.created_at FROM h0_market_review_bans b \
         LEFT JOIN users u ON u.uuid = b.user_uuid LEFT JOIN h0_market_publishers pub ON pub.user_uuid = b.user_uuid ORDER BY b.created_at DESC LIMIT 500",
    )
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(json!({
                "user_uuid": r.try_get::<uuid::Uuid, _>("user_uuid")?,
                "user_name": r.try_get::<Option<String>, _>("name")?.unwrap_or_default(),
                "reason": r.try_get::<String, _>("reason")?,
                "created_at": r.try_get::<DateTime<Utc>, _>("created_at")?.to_rfc3339(),
            }))
        })
        .collect()
}

pub async fn review_author(db: &Database, review: uuid::Uuid) -> Result<Option<uuid::Uuid>, sqlx::Error> {
    let r = sqlx::query("SELECT user_uuid FROM h0_market_reviews WHERE id = $1").bind(review).fetch_optional(db.read()).await?;
    r.map(|r| r.try_get("user_uuid")).transpose()
}

/// Hides the review and stops its author reviewing; returns (author, provider, project) or None for no such review.
pub async fn ban_author(db: &Database, review: uuid::Uuid, by: uuid::Uuid, reason: &str) -> Result<Option<(uuid::Uuid, String, String)>, sqlx::Error> {
    let mut tx = db.write().begin().await?;
    let row = sqlx::query(
        "UPDATE h0_market_reviews SET hidden_at = coalesce(hidden_at, now()), hidden_by = coalesce(hidden_by, $2), \
         hidden_reason = coalesce(hidden_reason, $3) WHERE id = $1 RETURNING user_uuid, provider, project_id",
    )
    .bind(review)
    .bind(by)
    .bind(reason)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(row) = row else { return Ok(None) };
    let author: uuid::Uuid = row.try_get("user_uuid")?;
    sqlx::query("INSERT INTO h0_market_review_bans (user_uuid, reason, created_by) VALUES ($1, $2, $3) ON CONFLICT (user_uuid) DO UPDATE SET reason = $2")
        .bind(author)
        .bind(reason)
        .bind(by)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Some((author, row.try_get("provider")?, row.try_get("project_id")?)))
}

pub async fn unban(db: &Database, user: uuid::Uuid) -> Result<bool, sqlx::Error> {
    Ok(sqlx::query("DELETE FROM h0_market_review_bans WHERE user_uuid = $1").bind(user).execute(db.write()).await?.rows_affected() > 0)
}

/// Reviews waiting for a moderator, oldest first.
pub async fn held(db: &Database) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT r.id, r.provider, r.project_id, coalesce(pub.display_name, u.username, '') AS name, r.rating, r.body, r.held_reason, r.held_at, \
         r.verified_install FROM h0_market_reviews r LEFT JOIN users u ON u.uuid = r.user_uuid LEFT JOIN h0_market_publishers pub ON pub.user_uuid = r.user_uuid \
         WHERE r.held_at IS NOT NULL AND r.hidden_at IS NULL ORDER BY r.held_at LIMIT 200",
    )
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(json!({
                "id": r.try_get::<uuid::Uuid, _>("id")?,
                "provider": r.try_get::<String, _>("provider")?,
                "project_id": r.try_get::<String, _>("project_id")?,
                "user_name": r.try_get::<Option<String>, _>("name")?.unwrap_or_default(),
                "rating": r.try_get::<i16, _>("rating")?,
                "body": r.try_get::<String, _>("body")?,
                "reason": r.try_get::<Option<String>, _>("held_reason")?.unwrap_or_default(),
                "verified_install": r.try_get::<bool, _>("verified_install")?,
                "held_at": r.try_get::<DateTime<Utc>, _>("held_at")?.to_rfc3339(),
            }))
        })
        .collect()
}

/// Publishes a held review; returns (provider, project) or None when it isn't held (any more).
pub async fn publish_held(db: &Database, id: uuid::Uuid) -> Result<Option<(String, String)>, sqlx::Error> {
    let r = sqlx::query(
        "UPDATE h0_market_reviews SET held_at = NULL, held_reason = NULL WHERE id = $1 AND held_at IS NOT NULL AND hidden_at IS NULL RETURNING provider, project_id",
    )
    .bind(id)
    .fetch_optional(db.write())
    .await?;
    r.map(|r| Ok((r.try_get("provider")?, r.try_get("project_id")?))).transpose()
}

#[derive(ToSchema, Deserialize, Clone, Debug)]
pub struct BlockInput {
    pub provider: String,
    pub project_id: String,
    pub title: String,
    pub reason: String,
}

/// Blocks a whole project (a `malicious` flag without a version: the install engine refuses it). A whole-project
/// `vulnerable` or `deprecated` flag it replaces is remembered, and comes back on unblock.
pub async fn block(db: &Database, b: &BlockInput, user: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_market_flags (provider, project_id, version_id, level, note, title, created_by) VALUES ($1, $2, NULL, 'malicious', $3, $4, $5) \
         ON CONFLICT (provider, project_id, (coalesce(version_id, ''))) DO UPDATE SET \
         blocked_from_level = CASE WHEN h0_market_flags.level <> 'malicious' THEN h0_market_flags.level ELSE h0_market_flags.blocked_from_level END, \
         blocked_from_note = CASE WHEN h0_market_flags.level <> 'malicious' THEN h0_market_flags.note ELSE h0_market_flags.blocked_from_note END, \
         level = 'malicious', note = $3, title = $4, created_by = $5, created_at = now()",
    )
    .bind(&b.provider)
    .bind(&b.project_id)
    .bind(&b.reason)
    .bind(&b.title)
    .bind(user)
    .execute(db.write())
    .await?;
    Ok(())
}

/// Removes a whole-project block (or puts back the flag it replaced); returns its title when there was one.
pub async fn unblock(db: &Database, provider: &str, project: &str) -> Result<Option<String>, sqlx::Error> {
    let mut tx = db.write().begin().await?;
    let restored = sqlx::query(
        "UPDATE h0_market_flags SET level = blocked_from_level, note = coalesce(blocked_from_note, note), blocked_from_level = NULL, blocked_from_note = NULL \
         WHERE provider = $1 AND project_id = $2 AND version_id IS NULL AND level = 'malicious' AND blocked_from_level IS NOT NULL \
         RETURNING coalesce(title, project_id) AS title",
    )
    .bind(provider)
    .bind(project)
    .fetch_optional(&mut *tx)
    .await?;
    let r = match restored {
        Some(r) => Some(r),
        None => sqlx::query("DELETE FROM h0_market_flags WHERE provider = $1 AND project_id = $2 AND version_id IS NULL AND level = 'malicious' RETURNING coalesce(title, project_id) AS title")
            .bind(provider)
            .bind(project)
            .fetch_optional(&mut *tx)
            .await?,
    };
    tx.commit().await?;
    r.map(|r| r.try_get("title")).transpose()
}

pub async fn blocked(db: &Database) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT f.provider, f.project_id, coalesce(f.title, f.project_id) AS title, f.note, coalesce(u.username, '') AS by, f.created_at FROM h0_market_flags f \
         LEFT JOIN users u ON u.uuid = f.created_by WHERE f.version_id IS NULL AND f.level = 'malicious' ORDER BY f.created_at DESC LIMIT 500",
    )
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(json!({
                "provider": r.try_get::<String, _>("provider")?,
                "project_id": r.try_get::<String, _>("project_id")?,
                "title": r.try_get::<String, _>("title")?,
                "reason": r.try_get::<String, _>("note")?,
                "by": r.try_get::<Option<String>, _>("by")?.unwrap_or_default(),
                "created_at": r.try_get::<DateTime<Utc>, _>("created_at")?.to_rfc3339(),
            }))
        })
        .collect()
}

/// Moderation and Discover changes, newest first (`before`: an event id for the next page).
pub async fn audit(db: &Database, before: Option<i64>, limit: i64) -> Result<Vec<Value>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT e.id, e.at, coalesce(u.username, '') AS who, e.outcome, e.subject FROM h0_market_events e LEFT JOIN users u ON u.uuid = e.user_uuid \
         WHERE e.action IN ('moderate', 'layout') AND ($1::bigint IS NULL OR e.id < $1) ORDER BY e.id DESC LIMIT $2",
    )
    .bind(before)
    .bind(limit)
    .fetch_all(db.read())
    .await?;
    rows.iter()
        .map(|r| {
            Ok(json!({
                "id": r.try_get::<i64, _>("id")?,
                "at": r.try_get::<DateTime<Utc>, _>("at")?.to_rfc3339(),
                "who": r.try_get::<Option<String>, _>("who")?.unwrap_or_default(),
                "action": r.try_get::<String, _>("outcome")?,
                "detail": r.try_get::<Value, _>("subject")?,
            }))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_are_found() {
        for t in [
            "join play.cheapmc.net for FREE ranks",
            "see https://x.y",
            "www.example.com",
            "Use my fork, link in bio: github.com/kenji/perms",
            "discord.gg/abc!",
            "bit.ly/3x",
        ] {
            assert!(has_link(t), "{t}");
        }
        for t in ["Works on 1.21.4, version 2.5.0 is great", "Paper. Works fine.", "e.g. homes", "", "v1.2.3.4 build"] {
            assert!(!has_link(t), "{t}");
        }
    }

    #[test]
    fn words_match_whole_words() {
        let w = vec!["trash".to_string(), "free op".to_string()];
        assert_eq!(filtered_word("This update is TRASH, it wiped my homes", &w), Some("trash"));
        assert_eq!(filtered_word("Gives free   OP!", &w), Some("free op"));
        assert_eq!(filtered_word("trashcan plugin works", &w), None);
    }

    #[test]
    fn hold_reasons_follow_the_rules() {
        let mut r = Rules::default();
        assert_eq!(hold_reason(&r, "see play.x.net"), Some("Contains a link".into()));
        r.hold_links = false;
        assert_eq!(hold_reason(&r, "see play.x.net"), None);
        r.words = vec!["trash".into()];
        assert_eq!(hold_reason(&r, "trash"), None, "the filter is off");
        r.word_filter = true;
        assert_eq!(hold_reason(&r, "Trash."), Some("Word filter: “trash”".into()));
    }

    #[test]
    fn rules_validate_and_default() {
        let r: Rules = serde_json::from_value(json!({})).unwrap();
        assert_eq!(r, Rules::default());
        let r = validate_rules(Rules { words: vec!["  Free   OP ".into(), "free op".into(), "".into()], ..Rules::default() }).unwrap();
        assert_eq!(r.words, vec!["free op"]);
        assert!(validate_rules(Rules { words: vec!["x".into()], ..Rules::default() }).is_err());
        assert!(validate_rules(Rules { words: (0..201).map(|i| format!("w{i}")).collect(), ..Rules::default() }).is_err());
        assert!(!Rules::default().public().as_object().unwrap().contains_key("words"));
    }
}
