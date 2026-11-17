//! Creator Follow (design system CreatorProfile "Follow", "Followers"): a user follows a marketplace author
//! (`modrinth|hangar|curseforge|spigot`, by the provider's author id) or an H0rizon publisher (`h0rizon`, by user
//! UUID). Table `h0_market_follows`. Followers of an H0rizon publisher get a notification when one of their presets
//! is published (`produce`); provider authors have no feed we poll, so following them only counts and lists.

use chrono::{DateTime, Utc};
use serde::Serialize;
use shared::database::Database;
use sqlx::Row;

use super::notify::{self, New};

pub const PROVIDERS: &[&str] = &["modrinth", "hangar", "curseforge", "spigot", "h0rizon"];
pub const MAX_FOLLOWS: i64 = 500;

/// Provider from the list, author 1–64 of `[A-Za-z0-9_.-]` (Modrinth ids, Hangar names, CurseForge and SpigotMC
/// numbers, UUIDs). Returns the normalised pair.
pub fn validate(provider: &str, author: &str) -> Result<(String, String), String> {
    let p = provider.trim().to_ascii_lowercase();
    if !PROVIDERS.contains(&p.as_str()) {
        return Err("unknown provider".into());
    }
    let a = author.trim();
    if a.is_empty() || a.len() > 64 || !a.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '-')) {
        return Err("invalid author".into());
    }
    let a = if p == "h0rizon" {
        uuid::Uuid::parse_str(a).map_err(|_| "invalid publisher".to_string())?.to_string()
    } else {
        a.to_string()
    };
    Ok((p, a))
}

#[derive(Serialize)]
pub struct State {
    pub following: bool,
    pub followers: i64,
}

pub async fn state(db: &Database, user: uuid::Uuid, provider: &str, author: &str) -> Result<State, sqlx::Error> {
    let r = sqlx::query(
        "SELECT count(*) AS n, bool_or(user_uuid = $1) AS mine FROM h0_market_follows WHERE provider = $2 AND author = $3",
    )
    .bind(user)
    .bind(provider)
    .bind(author)
    .fetch_one(db.read())
    .await?;
    Ok(State { followers: r.try_get("n")?, following: r.try_get::<Option<bool>, _>("mine")?.unwrap_or(false) })
}

pub async fn count(db: &Database, user: uuid::Uuid) -> Result<i64, sqlx::Error> {
    sqlx::query("SELECT count(*) AS n FROM h0_market_follows WHERE user_uuid = $1").bind(user).fetch_one(db.read()).await?.try_get("n")
}

pub async fn follow(db: &Database, user: uuid::Uuid, provider: &str, author: &str) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO h0_market_follows (user_uuid, provider, author) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING")
        .bind(user)
        .bind(provider)
        .bind(author)
        .execute(db.write())
        .await?;
    Ok(())
}

pub async fn unfollow(db: &Database, user: uuid::Uuid, provider: &str, author: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM h0_market_follows WHERE user_uuid = $1 AND provider = $2 AND author = $3")
        .bind(user)
        .bind(provider)
        .bind(author)
        .execute(db.write())
        .await?;
    Ok(())
}

#[derive(Serialize)]
pub struct Followed {
    pub provider: String,
    pub author: String,
    pub created: String,
}

pub async fn list(db: &Database, user: uuid::Uuid) -> Result<Vec<Followed>, sqlx::Error> {
    let rows = sqlx::query("SELECT provider, author, created_at FROM h0_market_follows WHERE user_uuid = $1 ORDER BY created_at DESC LIMIT $2")
        .bind(user)
        .bind(MAX_FOLLOWS)
        .fetch_all(db.read())
        .await?;
    rows.iter()
        .map(|r| {
            let at: DateTime<Utc> = r.try_get("created_at")?;
            Ok(Followed { provider: r.try_get("provider")?, author: r.try_get("author")?, created: at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true) })
        })
        .collect()
}

pub fn preset_message(publisher: &str, publisher_uuid: uuid::Uuid, preset: &str, id: uuid::Uuid) -> New {
    New {
        server: None,
        kind: "follow",
        title: format!("{publisher} published {preset}"),
        body: "A new preset from a creator you follow.".into(),
        link: Some(format!("/market/creators/h0rizon/{publisher_uuid}")),
        dedupe: format!("follow:preset:{id}"),
    }
}

/// Presets that became public since the cursor, sent to the publisher's followers.
pub async fn produce(db: &Database) -> anyhow::Result<()> {
    let since = notify::cursor(db, "follow").await?;
    let rows = sqlx::query(
        "SELECT p.id, p.name, p.publisher_uuid, p.updated_at, coalesce(pub.display_name, u.username, 'A creator') AS publisher \
         FROM h0_market_presets p LEFT JOIN h0_market_publishers pub ON pub.user_uuid = p.publisher_uuid \
         LEFT JOIN users u ON u.uuid = p.publisher_uuid \
         WHERE p.status = 'published' AND p.visibility = 'public' AND p.deleted_at IS NULL AND p.updated_at > $1 \
         ORDER BY p.updated_at LIMIT 200",
    )
    .bind(since)
    .fetch_all(db.read())
    .await?;
    let mut last = since;
    for r in &rows {
        let publisher: uuid::Uuid = r.try_get("publisher_uuid")?;
        let users: Vec<uuid::Uuid> = sqlx::query("SELECT user_uuid FROM h0_market_follows WHERE provider = 'h0rizon' AND author = $1 AND user_uuid <> $2")
            .bind(publisher.to_string())
            .bind(publisher)
            .fetch_all(db.read())
            .await?
            .iter()
            .map(|x| x.try_get("user_uuid"))
            .collect::<Result<_, _>>()?;
        let n = preset_message(&r.try_get::<String, _>("publisher")?, publisher, &r.try_get::<String, _>("name")?, r.try_get("id")?);
        notify::push(db, &users, n).await?;
        last = last.max(r.try_get::<DateTime<Utc>, _>("updated_at")?);
    }
    notify::advance(db, "follow", last).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_providers_and_authors() {
        assert_eq!(validate("Modrinth", " abc_1.2-x ").unwrap(), ("modrinth".into(), "abc_1.2-x".into()));
        assert!(validate("github", "abc").is_err());
        assert!(validate("modrinth", "").is_err());
        assert!(validate("modrinth", "a/b").is_err());
        assert!(validate("modrinth", &"a".repeat(65)).is_err());
        assert!(validate("h0rizon", "not-a-uuid").is_err());
        let id = "6F9619FF-8B86-D011-B42D-00C04FC964FF";
        assert_eq!(validate("h0rizon", id).unwrap().1, id.to_ascii_lowercase());
    }

    #[test]
    fn preset_message_links_the_creator_page() {
        let n = preset_message("Steve", uuid::Uuid::nil(), "Survival+", uuid::Uuid::nil());
        assert_eq!(n.title, "Steve published Survival+");
        assert_eq!(n.link.as_deref(), Some("/market/creators/h0rizon/00000000-0000-0000-0000-000000000000"));
        assert_eq!(n.kind, "follow");
    }
}
