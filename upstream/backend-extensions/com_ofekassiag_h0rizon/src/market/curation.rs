//! Admin curation (v0.6, migration `20261115000000_h0_market_featured`): featured rows on the marketplace home
//! and security flags on provider projects/versions (MARKETPLACE_PLAN.md §4, §13 #17). Both lists are edited as a
//! whole (`PUT` replaces every row in one transaction).

use serde::{Deserialize, Serialize};
use sqlx::Row;
use std::collections::HashSet;
use utoipa::ToSchema;

use super::{Category, Provider, valid_project_id};

pub const MAX_FEATURED: usize = 100;
pub const MAX_FLAGS: usize = 500;
pub const MAX_FLAG_CHECK: usize = 200;
pub const MAX_NOTE: usize = 500;
pub const FLAG_LEVELS: &[&str] = &["malicious", "vulnerable", "deprecated"];

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct FeaturedInput {
    /// `featured` (every home page) or a category id (that category's home page).
    pub section: String,
    pub provider: String,
    pub project_id: String,
    #[serde(default)]
    pub position: i32,
    pub note: Option<String>,
}

#[derive(ToSchema, Serialize, Clone, Debug, PartialEq)]
pub struct FeaturedRow {
    pub id: uuid::Uuid,
    pub section: String,
    pub provider: String,
    pub project_id: String,
    pub position: i32,
    pub note: Option<String>,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct FlagInput {
    pub provider: String,
    pub project_id: String,
    /// null = the whole project.
    pub version_id: Option<String>,
    /// `malicious` | `vulnerable` | `deprecated`.
    pub level: String,
    pub note: String,
}

#[derive(ToSchema, Serialize, Clone, Debug, PartialEq)]
pub struct FlagRow {
    pub id: uuid::Uuid,
    pub provider: String,
    pub project_id: String,
    pub version_id: Option<String>,
    pub level: String,
    pub note: String,
}

/// What the client check returns (no row id).
#[derive(ToSchema, Serialize, Clone, Debug, PartialEq)]
pub struct FlagMatch {
    pub provider: String,
    pub project_id: String,
    pub version_id: Option<String>,
    pub level: String,
    pub note: String,
}

#[derive(ToSchema, Deserialize, Clone, Debug, PartialEq)]
pub struct FlagQuery {
    pub provider: String,
    pub project_id: String,
    pub version_id: Option<String>,
}

/// Cache key of a category's marketplace home (dropped when featured rows change).
pub fn home_cache_key(c: Category) -> String {
    format!("h0rizon::market::v6::home::{}", c.id())
}

pub fn valid_section(s: &str) -> bool {
    s == "featured" || Category::parse(s).is_some()
}

/// Version ids: Modrinth base62, Hangar/CurseForge numeric.
pub fn valid_version_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.".contains(&b))
}

fn valid_listing(provider: &str, project_id: &str) -> Result<(), String> {
    let p = Provider::parse(provider).ok_or_else(|| format!("unknown provider {provider:?}"))?;
    if !valid_project_id(p, project_id) {
        return Err(format!("invalid project id {project_id:?} for {provider}"));
    }
    Ok(())
}

fn clean_note(n: Option<String>) -> Result<Option<String>, String> {
    let n = n.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    if n.as_ref().is_some_and(|s| s.chars().count() > MAX_NOTE || s.chars().any(|c| c.is_control() && c != '\n')) {
        return Err(format!("notes are at most {MAX_NOTE} characters of text"));
    }
    Ok(n)
}

pub fn validate_featured(items: Vec<FeaturedInput>) -> Result<Vec<FeaturedInput>, String> {
    if items.len() > MAX_FEATURED {
        return Err(format!("at most {MAX_FEATURED} featured rows"));
    }
    let mut seen = HashSet::new();
    items
        .into_iter()
        .map(|i| {
            if !valid_section(&i.section) {
                return Err(format!("unknown section {:?} (use featured or a category id)", i.section));
            }
            valid_listing(&i.provider, &i.project_id)?;
            if !(0..=10_000).contains(&i.position) {
                return Err("position must be between 0 and 10000".into());
            }
            if !seen.insert((i.section.clone(), i.provider.clone(), i.project_id.clone())) {
                return Err(format!("{}/{} is listed twice in {}", i.provider, i.project_id, i.section));
            }
            Ok(FeaturedInput { note: clean_note(i.note)?, ..i })
        })
        .collect()
}

pub fn validate_flags(items: Vec<FlagInput>) -> Result<Vec<FlagInput>, String> {
    if items.len() > MAX_FLAGS {
        return Err(format!("at most {MAX_FLAGS} flags"));
    }
    let mut seen = HashSet::new();
    items
        .into_iter()
        .map(|i| {
            valid_listing(&i.provider, &i.project_id)?;
            let version_id = i.version_id.map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
            if version_id.as_deref().is_some_and(|v| !valid_version_id(v)) {
                return Err("invalid version id".into());
            }
            if !FLAG_LEVELS.contains(&i.level.as_str()) {
                return Err("level must be malicious, vulnerable or deprecated".into());
            }
            let Some(note) = clean_note(Some(i.note))? else {
                return Err("every flag needs a note".into());
            };
            if !seen.insert((i.provider.clone(), i.project_id.clone(), version_id.clone())) {
                return Err(format!("{}/{} is flagged twice", i.provider, i.project_id));
            }
            Ok(FlagInput { version_id, note, ..i })
        })
        .collect()
}

/// Check-request items: invalid ones are an error (the SPA only sends ids it got from us).
pub fn validate_flag_query(items: &[FlagQuery]) -> Result<(), String> {
    if items.len() > MAX_FLAG_CHECK {
        return Err(format!("at most {MAX_FLAG_CHECK} items per check"));
    }
    for i in items {
        valid_listing(&i.provider, &i.project_id)?;
        if i.version_id.as_deref().is_some_and(|v| !v.is_empty() && !valid_version_id(v)) {
            return Err("invalid version id".into());
        }
    }
    Ok(())
}

/* ---------------- database (runtime `sqlx::query`, like the rest of the extension) ---------------- */

pub async fn list_featured(db: &shared::database::Database) -> Result<Vec<FeaturedRow>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, section, provider, project_id, position, note FROM h0_market_featured
         ORDER BY section, position, created_at",
    )
    .fetch_all(db.read())
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(FeaturedRow {
                id: r.try_get("id")?,
                section: r.try_get("section")?,
                provider: r.try_get("provider")?,
                project_id: r.try_get("project_id")?,
                position: r.try_get("position")?,
                note: r.try_get("note")?,
            })
        })
        .collect()
}

/// Rows for one home page: the global `featured` section plus the category's own, in position order.
pub async fn featured_for(db: &shared::database::Database, category: Category) -> Result<Vec<FeaturedRow>, sqlx::Error> {
    Ok(home_rows(list_featured(db).await?, category))
}

/// Filter + dedupe (the same project in both sections shows once) + position order.
pub fn home_rows(rows: Vec<FeaturedRow>, category: Category) -> Vec<FeaturedRow> {
    let mut out: Vec<FeaturedRow> = Vec::new();
    for r in rows.into_iter().filter(|r| r.section == "featured" || r.section == category.id()) {
        if !out.iter().any(|a| a.provider == r.provider && a.project_id == r.project_id) {
            out.push(r);
        }
    }
    out.sort_by_key(|r| r.position);
    out
}

pub async fn replace_featured(
    db: &shared::database::Database,
    items: &[FeaturedInput],
    user: uuid::Uuid,
) -> Result<(), sqlx::Error> {
    let mut tx = db.write().begin().await?;
    sqlx::query("DELETE FROM h0_market_featured").execute(&mut *tx).await?;
    for i in items {
        sqlx::query(
            "INSERT INTO h0_market_featured (section, provider, project_id, position, note, created_by)
             VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(&i.section)
        .bind(&i.provider)
        .bind(&i.project_id)
        .bind(i.position)
        .bind(&i.note)
        .bind(user)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await
}

pub async fn list_flags(db: &shared::database::Database) -> Result<Vec<FlagRow>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, provider, project_id, version_id, level, note FROM h0_market_flags
         ORDER BY provider, project_id, version_id NULLS FIRST",
    )
    .fetch_all(db.read())
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(FlagRow {
                id: r.try_get("id")?,
                provider: r.try_get("provider")?,
                project_id: r.try_get("project_id")?,
                version_id: r.try_get("version_id")?,
                level: r.try_get("level")?,
                note: r.try_get("note")?,
            })
        })
        .collect()
}

pub async fn replace_flags(db: &shared::database::Database, items: &[FlagInput], user: uuid::Uuid) -> Result<(), sqlx::Error> {
    let mut tx = db.write().begin().await?;
    // a Moderation block (phase 3) keeps its name and the level it replaced when this list is saved again
    let kept = sqlx::query("SELECT provider, project_id, coalesce(version_id, '') AS v, title, blocked_from_level, blocked_from_note FROM h0_market_flags")
        .fetch_all(&mut *tx)
        .await?;
    let mut extra: std::collections::HashMap<(String, String, String), (Option<String>, Option<String>, Option<String>)> = std::collections::HashMap::new();
    for r in &kept {
        extra.insert(
            (r.try_get("provider")?, r.try_get("project_id")?, r.try_get("v")?),
            (r.try_get("title")?, r.try_get("blocked_from_level")?, r.try_get("blocked_from_note")?),
        );
    }
    sqlx::query("DELETE FROM h0_market_flags").execute(&mut *tx).await?;
    for i in items {
        let key = (i.provider.clone(), i.project_id.clone(), i.version_id.clone().unwrap_or_default());
        let (title, from_level, from_note) = extra.get(&key).cloned().unwrap_or_default();
        // the pre-block level only means something while the flag is still the block
        let (from_level, from_note) = if i.level == "malicious" && i.version_id.is_none() { (from_level, from_note) } else { (None, None) };
        sqlx::query(
            "INSERT INTO h0_market_flags (provider, project_id, version_id, level, note, created_by, title, blocked_from_level, blocked_from_note)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        )
        .bind(&i.provider)
        .bind(&i.project_id)
        .bind(&i.version_id)
        .bind(&i.level)
        .bind(&i.note)
        .bind(user)
        .bind(title)
        .bind(from_level)
        .bind(from_note)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await
}

/// Flags matching any queried item: a whole-project flag matches every version, a version flag only that version.
pub async fn check_flags(db: &shared::database::Database, items: &[FlagQuery]) -> Result<Vec<FlagMatch>, sqlx::Error> {
    if items.is_empty() {
        return Ok(vec![]);
    }
    let providers: Vec<String> = items.iter().map(|i| i.provider.clone()).collect();
    let projects: Vec<String> = items.iter().map(|i| i.project_id.clone()).collect();
    let versions: Vec<Option<String>> = items.iter().map(|i| i.version_id.clone().filter(|v| !v.is_empty())).collect();
    let rows = sqlx::query(
        "SELECT DISTINCT f.provider, f.project_id, f.version_id, f.level, f.note
         FROM h0_market_flags f
         JOIN unnest($1::text[], $2::text[], $3::text[]) AS q(provider, project_id, version_id)
           ON f.provider = q.provider AND f.project_id = q.project_id
          AND (f.version_id IS NULL OR f.version_id = q.version_id)
         ORDER BY f.provider, f.project_id, f.version_id NULLS FIRST",
    )
    .bind(providers)
    .bind(projects)
    .bind(versions)
    .fetch_all(db.read())
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(FlagMatch {
                provider: r.try_get("provider")?,
                project_id: r.try_get("project_id")?,
                version_id: r.try_get("version_id")?,
                level: r.try_get("level")?,
                note: r.try_get("note")?,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn f(section: &str, provider: &str, id: &str) -> FeaturedInput {
        FeaturedInput { section: section.into(), provider: provider.into(), project_id: id.into(), position: 0, note: None }
    }

    #[test]
    fn featured_validation() {
        let ok = validate_featured(vec![
            f("featured", "modrinth", "Vebnzrzj"),
            FeaturedInput { note: Some("  staff pick ".into()), ..f("plugin", "hangar", "ViaVersion") },
            FeaturedInput { note: Some("   ".into()), ..f("mod", "curseforge", "238222") },
        ])
        .unwrap();
        assert_eq!(ok[1].note.as_deref(), Some("staff pick"));
        assert_eq!(ok[2].note, None);
        assert!(validate_featured(vec![f("staff-picks", "modrinth", "x")]).is_err());
        assert!(validate_featured(vec![f("featured", "spigotmc", "x")]).is_err());
        assert!(validate_featured(vec![f("featured", "curseforge", "abc")]).is_err());
        assert!(validate_featured(vec![f("featured", "modrinth", "../x")]).is_err());
        assert!(validate_featured(vec![f("featured", "modrinth", "a"), f("featured", "modrinth", "a")]).is_err());
        assert!(validate_featured(vec![f("featured", "modrinth", "a"), f("plugin", "modrinth", "a")]).is_ok());
        assert!(validate_featured(vec![FeaturedInput { position: -1, ..f("featured", "modrinth", "a") }]).is_err());
        assert!(validate_featured(vec![FeaturedInput { note: Some("x".repeat(501)), ..f("featured", "modrinth", "a") }]).is_err());
        assert!(validate_featured((0..101).map(|i| f("featured", "modrinth", &format!("p{i}"))).collect()).is_err());
    }

    fn fl(version: Option<&str>, level: &str, note: &str) -> FlagInput {
        FlagInput {
            provider: "modrinth".into(),
            project_id: "Vebnzrzj".into(),
            version_id: version.map(Into::into),
            level: level.into(),
            note: note.into(),
        }
    }

    #[test]
    fn flag_validation() {
        let ok = validate_flags(vec![fl(None, "deprecated", "use X"), fl(Some("MuQ07Tao"), "malicious", "stealer"), fl(Some(" "), "vulnerable", "a")]);
        assert!(ok.is_err(), "blank version = whole project, which is already flagged");
        let ok = validate_flags(vec![fl(None, "deprecated", "use X"), fl(Some("MuQ07Tao"), "malicious", "stealer")]).unwrap();
        assert_eq!(ok[1].version_id.as_deref(), Some("MuQ07Tao"));
        assert!(validate_flags(vec![fl(None, "bad", "x")]).is_err());
        assert!(validate_flags(vec![fl(None, "malicious", "  ")]).is_err());
        assert!(validate_flags(vec![fl(Some("a/b"), "malicious", "x")]).is_err());
        assert!(validate_flag_query(&[FlagQuery { provider: "hangar".into(), project_id: "ViaVersion".into(), version_id: Some("33541".into()) }]).is_ok());
        assert!(validate_flag_query(&[FlagQuery { provider: "nope".into(), project_id: "x".into(), version_id: None }]).is_err());
        let many: Vec<FlagQuery> = (0..201).map(|i| FlagQuery { provider: "modrinth".into(), project_id: format!("p{i}"), version_id: None }).collect();
        assert!(validate_flag_query(&many).is_err());
        assert!(valid_section("featured") && valid_section("modpack") && !valid_section("x"));
    }

    #[test]
    fn home_row_selection() {
        let row = |section: &str, id: &str, position: i32| FeaturedRow {
            id: uuid::Uuid::nil(),
            section: section.into(),
            provider: "modrinth".into(),
            project_id: id.into(),
            position,
            note: None,
        };
        let rows = vec![row("featured", "a", 5), row("mod", "b", 0), row("plugin", "c", 1), row("plugin", "a", 2)];
        let got: Vec<String> = home_rows(rows, Category::Plugin).into_iter().map(|r| r.project_id).collect();
        assert_eq!(got, vec!["c", "a"]);
    }
}
