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
pub const MAX_SHELVES: usize = 40;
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
/// Shelves and blocks the Discover page knows how to draw (every block is orderable, hideable, and renamable).
pub const SHELF_KINDS: &[&str] = &[
    "kinds",
    "featured",
    "trending",
    "top_for",
    "jars",
    "genres",
    "recommended",
    "creators",
    "popular",
    "presets",
    "new",
    "updated",
    "resourcepacks",
    "collections",
    "custom",
];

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
// Phase 2 of the "Console + Storefront" Marketplace (owner 2026-11-29, D-046): besides the built-in shelves an admin
// can add custom sections ("Top Plugins for Prison servers") that list hand-picked projects with a note each, or a
// rule (kind, genres, loaders, sort, limit) the app runs as a catalog search; pick the hero's slides with a kicker and
// a line of why; and choose how Trending is made (auto from download gains, a manual list, or pins on top of auto).
// Every addition is optional, so a layout saved before reads as it did.

/// Most projects a custom section, the manual trending list or the pins may hold.
pub const MAX_PICKS: usize = 24;
pub const MAX_HERO: usize = 6;
pub const MAX_PINS: usize = 10;
pub const SHELF_DISPLAYS: &[&str] = &["shelf", "grid", "list"];
pub const RULE_SORTS: &[&str] = &["downloads", "follows", "newest", "updated"];
pub const PICK_CATEGORIES: &[&str] = &["plugin", "mod", "datapack", "resourcepack", "world", "modpack"];

/// A project an admin put on the page, with what the page needs to draw it without asking the provider again.
#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Pick {
    /// `modrinth` | `curseforge` | `hangar` | `ftb` | `atlauncher`.
    pub provider: String,
    pub project_id: String,
    /// Registry category (`plugin`, `mod`, …).
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub slug: String,
    pub title: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub description: String,
    /// https only.
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default)]
    pub downloads: i64,
    /// The admin's line about it (at most 140 characters).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
}

/// A custom section's rule: the app runs it as a catalog search.
#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Rule {
    pub category: String,
    /// Genre ids, any matches (at most 5).
    #[serde(default)]
    pub genres: Vec<String>,
    /// Loader ids (at most 8).
    #[serde(default)]
    pub loaders: Vec<String>,
    /// `downloads` | `follows` | `newest` | `updated`.
    #[serde(default = "default_sort")]
    pub sort: String,
    /// 1 to 24.
    #[serde(default = "default_limit")]
    pub limit: u32,
}

fn default_sort() -> String {
    "downloads".into()
}
fn default_limit() -> u32 {
    12
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Shelf {
    /// `featured` | `trending` | `popular` | `presets` | `new` | `updated` | `custom`
    pub kind: String,
    /// Shown instead of the default title (required for `custom`). `{server}` and `{software}` are filled in.
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub hidden: bool,
    /// `custom` only: a stable id, `[a-z0-9-]`, unique on the page.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    /// A line under the title.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sub: Option<String>,
    /// `shelf` | `grid` | `list` (`custom` only; default shelf).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub display: Option<String>,
    /// `pick` | `rule` (`custom` only).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub items: Vec<Pick>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rule: Option<Rule>,
}

/// One slide an admin chose for the hero.
#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct HeroPick {
    pub item: Pick,
    /// The small line above the title, e.g. "Editors' choice" (at most 40 characters).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kicker: Option<String>,
    /// Why it's here, instead of the project's description (at most 200 characters).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<String>,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Hero {
    /// Hide the big featured slideshow at the top (its items come from the first shelf, as before).
    #[serde(default)]
    pub off: bool,
    /// The admin's slides; empty = the first shelf's top items, as before.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub picks: Vec<HeroPick>,
}

/// How "Trending this week" is made.
#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Trend {
    /// `auto` (biggest download gains) | `manual` (the list below) | `mix` (pins, then auto).
    #[serde(default = "default_mode")]
    pub mode: String,
    /// `week` | `month`: the window auto ranks over.
    #[serde(default = "default_window")]
    pub window: String,
    #[serde(default)]
    pub pins: Vec<Pick>,
    #[serde(default)]
    pub manual: Vec<Pick>,
}

fn default_mode() -> String {
    "auto".into()
}
fn default_window() -> String {
    "week".into()
}

impl Default for Trend {
    fn default() -> Self {
        Self { mode: default_mode(), window: default_window(), pins: vec![], manual: vec![] }
    }
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Layout {
    pub shelves: Vec<Shelf>,
    #[serde(default = "default_hero")]
    pub hero: Hero,
    #[serde(default)]
    pub trending: Trend,
}

fn default_hero() -> Hero {
    Hero { off: false, picks: vec![] }
}

fn builtin(kind: &str) -> Shelf {
    Shelf { kind: kind.to_string(), title: None, hidden: false, id: None, sub: None, display: None, source: None, items: vec![], rule: None }
}

/// The home page as it has been: the hero, the built-in shelves, presets after the first one.
pub fn default_layout() -> Layout {
    Layout {
        shelves: ["featured", "trending", "popular", "presets", "new", "updated"].iter().map(|k| builtin(k)).collect(),
        hero: default_hero(),
        trending: Trend::default(),
    }
}

/// Trimmed text, or None when empty; an error when too long or it holds control characters.
fn text(v: Option<String>, max: usize, what: &str) -> Result<Option<String>, String> {
    let t = v.as_deref().map(str::trim).filter(|t| !t.is_empty()).map(str::to_string);
    if t.as_ref().is_some_and(|t| t.chars().count() > max || t.chars().any(char::is_control)) {
        return Err(format!("{what} is at most {max} characters"));
    }
    Ok(t)
}

fn token(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Cuts to `max` characters (provider descriptions can be long; the page shows two lines).
fn cut(s: &str, max: usize) -> String {
    s.trim().chars().filter(|c| !c.is_control()).take(max).collect()
}

fn validate_pick(mut p: Pick) -> Result<Pick, String> {
    let Some(prov) = Provider::parse(&p.provider) else { return Err(format!("unknown provider {}", p.provider)) };
    if !valid_project_id(prov, &p.project_id) {
        return Err("a project id is not valid".into());
    }
    if !p.category.is_empty() && !PICK_CATEGORIES.contains(&p.category.as_str()) {
        return Err(format!("unknown category {}", p.category));
    }
    if !p.slug.is_empty() && !valid_project_id(Provider::Modrinth, &p.slug) {
        p.slug = String::new();
    }
    p.title = cut(&p.title, 80);
    if p.title.is_empty() {
        return Err("a project needs a title".into());
    }
    p.author = cut(&p.author, 64);
    p.description = cut(&p.description, 300);
    p.icon_url = p.icon_url.filter(|u| u.starts_with("https://") && u.len() <= 500 && !u.chars().any(char::is_whitespace));
    p.downloads = p.downloads.max(0);
    p.note = text(p.note, 140, "a note")?;
    Ok(p)
}

fn validate_picks(list: Vec<Pick>, max: usize, what: &str) -> Result<Vec<Pick>, String> {
    if list.len() > max {
        return Err(format!("{what} holds at most {max} projects"));
    }
    let mut seen = HashSet::new();
    let mut out = vec![];
    for p in list {
        let p = validate_pick(p)?;
        if seen.insert((p.provider.clone(), p.project_id.clone())) {
            out.push(p);
        }
    }
    Ok(out)
}

fn validate_rule(mut r: Rule) -> Result<Rule, String> {
    if !PICK_CATEGORIES.contains(&r.category.as_str()) {
        return Err(format!("unknown category {}", r.category));
    }
    if r.genres.len() > 5 || r.genres.iter().any(|g| !token(g, 32)) {
        return Err("a rule has at most 5 categories".into());
    }
    if r.loaders.len() > 8 || r.loaders.iter().any(|l| !token(l, 32)) {
        return Err("a rule has at most 8 loaders".into());
    }
    if !RULE_SORTS.contains(&r.sort.as_str()) {
        return Err(format!("unknown sort {}", r.sort));
    }
    r.limit = r.limit.clamp(1, MAX_PICKS as u32);
    Ok(r)
}

pub fn validate_layout(mut l: Layout) -> Result<Layout, String> {
    if l.shelves.len() > MAX_SHELVES {
        return Err(format!("at most {MAX_SHELVES} shelves"));
    }
    let mut seen = HashSet::new();
    let mut shelves = vec![];
    for s in l.shelves {
        if !SHELF_KINDS.contains(&s.kind.as_str()) {
            return Err(format!("unknown shelf {}", s.kind));
        }
        let title = text(s.title, 60, "a shelf title")?;
        let sub = text(s.sub, 120, "a section's line")?;
        if s.kind != "custom" {
            if !seen.insert(s.kind.clone()) {
                return Err(format!("the {} shelf is there twice", s.kind));
            }
            shelves.push(Shelf { title, sub, hidden: s.hidden, ..builtin(&s.kind) });
            continue;
        }
        let id = s.id.unwrap_or_default();
        if !token(&id, 40) || SHELF_KINDS.contains(&id.as_str()) {
            return Err("a custom section needs an id of letters, digits and dashes".into());
        }
        if !seen.insert(format!("custom:{id}")) {
            return Err(format!("the section {id} is there twice"));
        }
        if title.is_none() {
            return Err("a custom section needs a title".into());
        }
        let display = s.display.filter(|d| SHELF_DISPLAYS.contains(&d.as_str())).unwrap_or_else(|| "shelf".into());
        let (source, items, rule) = match s.source.as_deref() {
            Some("rule") => {
                let Some(r) = s.rule else { return Err("a rule section needs its rule".into()) };
                ("rule", vec![], Some(validate_rule(r)?))
            }
            Some("pick") | None => {
                let items = validate_picks(s.items, MAX_PICKS, "a section")?;
                if items.is_empty() {
                    return Err(format!("the section “{}” has no projects", title.as_deref().unwrap_or_default()));
                }
                ("pick", items, None)
            }
            Some(other) => return Err(format!("unknown section source {other}")),
        };
        shelves.push(Shelf { kind: "custom".into(), title, hidden: s.hidden, id: Some(id), sub, display: Some(display), source: Some(source.into()), items, rule });
    }
    l.shelves = shelves;
    if l.hero.picks.len() > MAX_HERO {
        return Err(format!("the hero has at most {MAX_HERO} slides"));
    }
    let mut picks: Vec<HeroPick> = vec![];
    for h in l.hero.picks {
        let item = validate_pick(h.item)?;
        if picks.iter().any(|x| x.item.provider == item.provider && x.item.project_id == item.project_id) {
            continue;
        }
        picks.push(HeroPick { item, kicker: text(h.kicker, 40, "a kicker")?, why: text(h.why, 200, "a slide's line")? });
    }
    l.hero.picks = picks;
    if !["auto", "manual", "mix"].contains(&l.trending.mode.as_str()) {
        return Err(format!("unknown trending mode {}", l.trending.mode));
    }
    if !["week", "month"].contains(&l.trending.window.as_str()) {
        return Err(format!("unknown trending window {}", l.trending.window));
    }
    l.trending.pins = validate_picks(l.trending.pins, MAX_PINS, "Pinned")?;
    l.trending.manual = validate_picks(l.trending.manual, MAX_PICKS, "The trending list")?;
    if l.trending.mode == "manual" && l.trending.manual.is_empty() {
        return Err("a hand-picked Trending needs at least one project".into());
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
        l.shelves.push(Shelf { hidden: true, ..builtin("new") });
        assert!(validate_layout(l).unwrap_err().contains("twice"));
        let odd: Layout = serde_json::from_str(r#"{"shelves":[{"kind":"spam"}]}"#).unwrap();
        assert!(validate_layout(odd).is_err());
        let old: Layout = serde_json::from_str(r#"{"shelves":[{"kind":"new"}]}"#).unwrap();
        assert!(!old.hero.off && !old.shelves[0].hidden);
        assert_eq!(old.trending, Trend::default());
    }

    fn pick(id: &str) -> Pick {
        Pick {
            provider: "modrinth".into(),
            project_id: id.into(),
            category: "plugin".into(),
            slug: id.into(),
            title: format!("  {id} "),
            author: "a".into(),
            description: "d".repeat(400),
            icon_url: Some("http://insecure/x.png".into()),
            downloads: -5,
            note: Some(" Pre-generate the void ".into()),
        }
    }

    fn custom(id: &str) -> Shelf {
        Shelf { kind: "custom".into(), title: Some("Top Plugins for Prison servers".into()), id: Some(id.into()), source: Some("pick".into()), items: vec![pick("chunky")], ..builtin("custom") }
    }

    #[test]
    fn custom_sections_validate() {
        let mut l = default_layout();
        l.shelves.push(custom("prison"));
        l.shelves.push(custom("skyblock"));
        let ok = validate_layout(l.clone()).unwrap();
        let s = ok.shelves.iter().find(|s| s.id.as_deref() == Some("prison")).unwrap();
        assert_eq!(s.display.as_deref(), Some("shelf"));
        let p = &s.items[0];
        assert_eq!((p.title.as_str(), p.description.chars().count(), p.icon_url.as_ref(), p.downloads), ("chunky", 300, None, 0));
        assert_eq!(p.note.as_deref(), Some("Pre-generate the void"));
        // same id twice, no title, no items, a bad id
        let mut twice = l.clone();
        twice.shelves.push(custom("prison"));
        assert!(validate_layout(twice).unwrap_err().contains("twice"));
        let mut untitled = default_layout();
        untitled.shelves.push(Shelf { title: None, ..custom("x") });
        assert!(validate_layout(untitled).is_err());
        let mut empty = default_layout();
        empty.shelves.push(Shelf { items: vec![], ..custom("x") });
        assert!(validate_layout(empty).unwrap_err().contains("no projects"));
        let mut bad_id = default_layout();
        bad_id.shelves.push(custom("Not OK"));
        assert!(validate_layout(bad_id).is_err());
        // a rule section keeps its rule and drops items; the limit is clamped
        let mut rule = default_layout();
        rule.shelves.push(Shelf {
            source: Some("rule".into()),
            rule: Some(Rule { category: "datapack".into(), genres: vec!["worldgen".into()], loaders: vec![], sort: "updated".into(), limit: 99 }),
            ..custom("fresh")
        });
        let r = validate_layout(rule).unwrap();
        let s = r.shelves.last().unwrap();
        assert!(s.items.is_empty());
        assert_eq!(s.rule.as_ref().unwrap().limit, MAX_PICKS as u32);
        let mut bad_sort = default_layout();
        bad_sort.shelves.push(Shelf { source: Some("rule".into()), rule: Some(Rule { category: "plugin".into(), genres: vec![], loaders: vec![], sort: "random".into(), limit: 3 }), ..custom("y") });
        assert!(validate_layout(bad_sort).is_err());
        // built-in shelves never keep custom fields
        let mut b = default_layout();
        b.shelves[0].items = vec![pick("x")];
        assert!(validate_layout(b).unwrap().shelves[0].items.is_empty());
    }

    #[test]
    fn hero_and_trending_validate() {
        let mut l = default_layout();
        l.hero.picks = vec![
            HeroPick { item: pick("geyser"), kicker: Some("Editors' choice".into()), why: None },
            HeroPick { item: pick("geyser"), kicker: None, why: None },
        ];
        l.trending = Trend { mode: "mix".into(), window: "month".into(), pins: vec![pick("a"), pick("a")], manual: vec![] };
        let ok = validate_layout(l.clone()).unwrap();
        assert_eq!(ok.trending.pins.len(), 1);
        assert_eq!(ok.hero.picks.len(), 1);
        let mut manual = l.clone();
        manual.trending.mode = "manual".into();
        assert!(validate_layout(manual).unwrap_err().contains("at least one"));
        let mut odd = l.clone();
        odd.trending.window = "year".into();
        assert!(validate_layout(odd).is_err());
        let mut many = l;
        many.hero.picks = (0..7).map(|i| HeroPick { item: pick(&format!("p{i}")), kicker: None, why: None }).collect();
        assert!(validate_layout(many).is_err());
        let mut bad = pick("z");
        bad.provider = "spigot".into();
        assert!(validate_pick(bad).is_err());
    }
}
