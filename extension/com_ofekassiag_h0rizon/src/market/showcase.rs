//! Marketplace showcase (round 4, owner answer 4; migration `20261120000000_h0_round4`): admin-made badges on
//! provider projects and presets (Staff pick, Verified, New and Popular ready to use, not deletable) and the
//! marketplace home layout (which shelves show, in what order and under what title, and whether the hero shows). Both are
//! edited as a whole (`PUT` replaces everything in one transaction), like the featured rows in `curation`.

use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::Row;
use utoipa::ToSchema;

use super::{Provider, valid_project_id};

pub const MAX_BADGES: usize = 30;
pub const MAX_BADGE_ITEMS: usize = 500;
pub const MAX_SHELVES: usize = 20;
/// Design-system tones a badge may use.
pub const COLORS: &[&str] = &["accent", "ok", "warn", "bad", "teal", "violet", "pink", "gray"];
/// Design-system icons a badge may use.
pub const ICONS: &[&str] = &["star", "check", "spark", "bolt", "shield", "bulb", "eye", "lock", "plug", "box", "layers", "globe", "users", "store"];
/// Where a badge can sit: the four catalog providers, or `preset` (project_id = the preset's id or slug).
pub const BADGE_PROVIDERS: &[&str] = &["modrinth", "curseforge", "hangar", "preset"];

/// A provider project id, or a preset's id/slug for `preset`.
pub fn valid_item(i: &BadgeItem) -> bool {
    match i.provider.as_str() {
        "preset" => !i.project_id.is_empty() && i.project_id.len() <= 64 && i.project_id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'),
        p => Provider::parse(p).is_some_and(|p| valid_project_id(p, &i.project_id)),
    }
}
/// Shelves the home page knows how to draw.
pub const SHELF_KINDS: &[&str] = &["featured", "trending", "popular", "presets", "new", "updated"];

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash)]
pub struct BadgeItem {
    pub provider: String,
    pub project_id: String,
}

#[derive(ToSchema, Deserialize, Clone, Debug)]
pub struct BadgeInput {
    /// Keep an existing badge (built-in ones always keep theirs); a new badge gets one from its name.
    pub slug: Option<String>,
    pub name: String,
    pub color: String,
    pub icon: String,
    #[serde(default)]
    pub items: Vec<BadgeItem>,
}

#[derive(ToSchema, Serialize, Clone, Debug, PartialEq)]
pub struct Badge {
    pub id: uuid::Uuid,
    pub slug: String,
    pub name: String,
    pub color: String,
    pub icon: String,
    pub builtin: bool,
    pub position: i32,
    pub items: Vec<BadgeItem>,
}

/// `Staff pick!` → `staff-pick`.
pub fn slug_of(name: &str) -> String {
    let mut out = String::new();
    for c in name.trim().to_lowercase().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    out.trim_end_matches('-').chars().take(40).collect()
}

/// Checks and normalises a whole badge list. Built-in slugs must stay (they can be renamed, not removed).
pub fn validate_badges(items: Vec<BadgeInput>, builtin: &[String]) -> Result<Vec<(String, BadgeInput)>, String> {
    if items.len() > MAX_BADGES {
        return Err(format!("at most {MAX_BADGES} badges"));
    }
    let mut seen = HashSet::new();
    let mut total = 0;
    let mut out = Vec::new();
    for mut b in items {
        b.name = b.name.trim().to_string();
        let n = b.name.chars().count();
        if n == 0 || n > 40 || b.name.chars().any(char::is_control) {
            return Err("a badge name is 1 to 40 characters".into());
        }
        if !COLORS.contains(&b.color.as_str()) {
            return Err(format!("unknown badge colour {}", b.color));
        }
        if !ICONS.contains(&b.icon.as_str()) {
            return Err(format!("unknown badge icon {}", b.icon));
        }
        let slug = b.slug.clone().filter(|s| !s.is_empty()).unwrap_or_else(|| slug_of(&b.name));
        if slug.is_empty() || slug.len() > 40 || !slug.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
            return Err(format!("badge \"{}\" needs letters or digits in its name", b.name));
        }
        if !seen.insert(slug.clone()) {
            return Err(format!("two badges are called {slug}"));
        }
        let mut items = HashSet::new();
        for i in &b.items {
            if !valid_item(i) {
                return Err(format!("{}:{} can't carry a badge", i.provider, i.project_id));
            }
            items.insert(i.clone());
        }
        total += items.len();
        b.items = items.into_iter().collect();
        b.items.sort_by(|a, c| (&a.provider, &a.project_id).cmp(&(&c.provider, &c.project_id)));
        out.push((slug, b));
    }
    if total > MAX_BADGE_ITEMS {
        return Err(format!("at most {MAX_BADGE_ITEMS} badge placements"));
    }
    for s in builtin {
        if !seen.contains(s) {
            return Err(format!("the built-in badge {s} can be renamed but not removed"));
        }
    }
    Ok(out)
}

pub async fn list_badges(db: &shared::database::Database) -> Result<Vec<Badge>, sqlx::Error> {
    let rows = sqlx::query("SELECT id, slug, name, color, icon, builtin, position FROM h0_market_badges ORDER BY position, name")
        .fetch_all(db.read())
        .await?;
    let items = sqlx::query("SELECT badge_id, provider, project_id FROM h0_market_badge_items ORDER BY provider, project_id")
        .fetch_all(db.read())
        .await?;
    let mut by: BTreeMap<uuid::Uuid, Vec<BadgeItem>> = BTreeMap::new();
    for r in &items {
        by.entry(r.try_get("badge_id")?).or_default().push(BadgeItem { provider: r.try_get("provider")?, project_id: r.try_get("project_id")? });
    }
    rows.iter()
        .map(|r| {
            let id: uuid::Uuid = r.try_get("id")?;
            Ok(Badge {
                id,
                slug: r.try_get("slug")?,
                name: r.try_get("name")?,
                color: r.try_get("color")?,
                icon: r.try_get("icon")?,
                builtin: r.try_get("builtin")?,
                position: r.try_get("position")?,
                items: by.remove(&id).unwrap_or_default(),
            })
        })
        .collect()
}

pub async fn builtin_slugs(db: &shared::database::Database) -> Result<Vec<String>, sqlx::Error> {
    let rows = sqlx::query("SELECT slug FROM h0_market_badges WHERE builtin").fetch_all(db.read()).await?;
    rows.iter().map(|r| r.try_get("slug")).collect()
}

/// Replaces every badge and placement (order = list order).
pub async fn replace_badges(db: &shared::database::Database, items: &[(String, BadgeInput)], user: uuid::Uuid) -> Result<(), sqlx::Error> {
    let mut tx = db.write().begin().await?;
    let keep: Vec<String> = items.iter().map(|(s, _)| s.clone()).collect();
    sqlx::query("DELETE FROM h0_market_badges WHERE NOT builtin AND NOT (slug = ANY($1))").bind(&keep).execute(&mut *tx).await?;
    for (pos, (slug, b)) in items.iter().enumerate() {
        let id: uuid::Uuid = sqlx::query(
            "INSERT INTO h0_market_badges (slug, name, color, icon, position) VALUES ($1, $2, $3, $4, $5) \
             ON CONFLICT (slug) DO UPDATE SET name = $2, color = $3, icon = $4, position = $5 RETURNING id",
        )
        .bind(slug)
        .bind(&b.name)
        .bind(&b.color)
        .bind(&b.icon)
        .bind(pos as i32)
        .fetch_one(&mut *tx)
        .await?
        .try_get("id")?;
        sqlx::query("DELETE FROM h0_market_badge_items WHERE badge_id = $1").bind(id).execute(&mut *tx).await?;
        for i in &b.items {
            sqlx::query("INSERT INTO h0_market_badge_items (badge_id, provider, project_id, created_by) VALUES ($1, $2, $3, $4)")
                .bind(id)
                .bind(&i.provider)
                .bind(&i.project_id)
                .bind(user)
                .execute(&mut *tx)
                .await?;
        }
    }
    tx.commit().await
}

/// What a browsing user needs: the badges (no ids) and, per `provider:project_id`, the badge slugs it carries.
pub fn client_view(badges: &[Badge]) -> Value {
    let mut on: BTreeMap<String, Vec<&str>> = BTreeMap::new();
    for b in badges {
        for i in &b.items {
            on.entry(format!("{}:{}", i.provider, i.project_id)).or_default().push(&b.slug);
        }
    }
    serde_json::json!({
        "badges": badges.iter().map(|b| serde_json::json!({"slug": b.slug, "name": b.name, "color": b.color, "icon": b.icon})).collect::<Vec<_>>(),
        "on": on,
    })
}

/* ---------------- home layout ---------------- */

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Shelf {
    /// `featured` | `trending` | `popular` | `presets` | `new` | `updated`
    pub kind: String,
    /// Shown instead of the default title.
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub hidden: bool,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Hero {
    /// Hide the big featured slideshow at the top (its items come from the first shelf, as before).
    #[serde(default)]
    pub off: bool,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Layout {
    pub shelves: Vec<Shelf>,
    #[serde(default = "default_hero")]
    pub hero: Hero,
}

fn default_hero() -> Hero {
    Hero { off: false }
}

/// The home page as it has been: the hero, the built-in shelves, presets after the first one.
pub fn default_layout() -> Layout {
    Layout {
        shelves: ["featured", "trending", "popular", "presets", "new", "updated"]
            .iter()
            .map(|k| Shelf { kind: (*k).to_string(), title: None, hidden: false })
            .collect(),
        hero: default_hero(),
    }
}

pub fn validate_layout(mut l: Layout) -> Result<Layout, String> {
    if l.shelves.len() > MAX_SHELVES {
        return Err(format!("at most {MAX_SHELVES} shelves"));
    }
    let mut seen = HashSet::new();
    for s in &mut l.shelves {
        if !SHELF_KINDS.contains(&s.kind.as_str()) {
            return Err(format!("unknown shelf {}", s.kind));
        }
        if !seen.insert(s.kind.clone()) {
            return Err(format!("the {} shelf is there twice", s.kind));
        }
        s.title = s.title.as_deref().map(str::trim).filter(|t| !t.is_empty()).map(str::to_string);
        if s.title.as_ref().is_some_and(|t| t.chars().count() > 60 || t.chars().any(char::is_control)) {
            return Err("a shelf title is at most 60 characters".into());
        }
    }
    Ok(l)
}

pub async fn get_layout(db: &shared::database::Database) -> Result<Layout, sqlx::Error> {
    let row = sqlx::query("SELECT layout FROM h0_market_layout WHERE id = 1").fetch_optional(db.read()).await?;
    Ok(row
        .and_then(|r| r.try_get::<Value, _>("layout").ok())
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_else(default_layout))
}

pub async fn put_layout(db: &shared::database::Database, l: &Layout, user: uuid::Uuid) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO h0_market_layout (id, layout, updated_by, updated_at) VALUES (1, $1, $2, now()) \
         ON CONFLICT (id) DO UPDATE SET layout = $1, updated_by = $2, updated_at = now()",
    )
    .bind(serde_json::to_value(l).unwrap_or_default())
    .bind(user)
    .execute(db.write())
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn b(name: &str, slug: Option<&str>) -> BadgeInput {
        BadgeInput { slug: slug.map(str::to_string), name: name.into(), color: "accent".into(), icon: "star".into(), items: vec![] }
    }

    #[test]
    fn slugs() {
        assert_eq!(slug_of("Staff pick!"), "staff-pick");
        assert_eq!(slug_of("  Café  Mods "), "caf-mods");
        assert_eq!(slug_of("!!!"), "");
    }

    #[test]
    fn badges_validate_and_keep_builtins() {
        let built = vec!["staff-pick".to_string()];
        let ok = validate_badges(vec![b("Our pick", Some("staff-pick")), b("Server of the week", None)], &built).unwrap();
        assert_eq!(ok.iter().map(|(s, _)| s.as_str()).collect::<Vec<_>>(), ["staff-pick", "server-of-the-week"]);
        assert!(validate_badges(vec![b("Server of the week", None)], &built).unwrap_err().contains("not removed"));
        assert!(validate_badges(vec![b("A", None), b("a", None)], &[]).is_err());
        let mut bad = b("X", None);
        bad.color = "neon".into();
        assert!(validate_badges(vec![bad], &[]).is_err());
        let mut item = b("Y", None);
        item.items = vec![BadgeItem { provider: "nope".into(), project_id: "x".into() }];
        assert!(validate_badges(vec![item], &[]).is_err());
        let mut dup = b("Z", None);
        dup.items = vec![BadgeItem { provider: "modrinth".into(), project_id: "abc".into() }; 2];
        assert_eq!(validate_badges(vec![dup], &[]).unwrap()[0].1.items.len(), 1);
    }

    #[test]
    fn client_view_maps_items_to_slugs() {
        let badge = Badge {
            id: uuid::Uuid::nil(),
            slug: "new".into(),
            name: "New".into(),
            color: "teal".into(),
            icon: "spark".into(),
            builtin: true,
            position: 0,
            items: vec![BadgeItem { provider: "modrinth".into(), project_id: "AANobbMI".into() }],
        };
        let v = client_view(&[badge]);
        assert_eq!(v["on"]["modrinth:AANobbMI"][0], "new");
        assert!(v["badges"][0].get("id").is_none());
    }

    #[test]
    fn layouts_validate() {
        let mut l = default_layout();
        assert!(validate_layout(l.clone()).is_ok());
        l.shelves[1].title = Some("  Hot right now ".into());
        assert_eq!(validate_layout(l.clone()).unwrap().shelves[1].title.as_deref(), Some("Hot right now"));
        l.shelves.push(Shelf { kind: "new".into(), title: None, hidden: true });
        assert!(validate_layout(l).unwrap_err().contains("twice"));
        let odd: Layout = serde_json::from_str(r#"{"shelves":[{"kind":"spam"}]}"#).unwrap();
        assert!(validate_layout(odd).is_err());
        let old: Layout = serde_json::from_str(r#"{"shelves":[{"kind":"new"}]}"#).unwrap();
        assert!(!old.hero.off && !old.shelves[0].hidden);
    }
}
