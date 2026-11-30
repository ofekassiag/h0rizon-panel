//! Pure input checks for reviews, reports, publisher profiles and collections.

use std::collections::BTreeSet;

use serde::Deserialize;
use utoipa::ToSchema;

use crate::market::{Category, Provider, presets::access, safe_https, valid_project_id};

pub const MAX_REVIEW: usize = 2000;
pub const MAX_REPORT: usize = 2000;
pub const MAX_BIO: usize = 1000;
pub const MAX_ITEMS: usize = 100;
pub const MAX_COLLECTIONS: i64 = 50;
pub const TARGET_KINDS: &[&str] = &["listing", "review", "preset", "publisher"];
pub const REASONS: &[&str] = &["malware", "broken", "spam", "inappropriate", "copyright", "other"];

/// Plain multi-line text: `\r\n` → `\n`, trimmed, at most `max` characters, no control characters but line breaks
/// and tabs.
pub fn body(s: &str, max: usize, what: &str) -> Result<String, String> {
    let t = s.replace("\r\n", "\n");
    let t = t.trim();
    if t.chars().count() > max {
        return Err(format!("{what} is longer than {max} characters"));
    }
    if t.chars().any(|c| c.is_control() && c != '\n' && c != '\t') {
        return Err(format!("{what} contains characters that are not allowed"));
    }
    Ok(t.to_string())
}

pub fn one_line(s: &str, min: usize, max: usize, what: &str) -> Result<String, String> {
    let t = s.trim();
    let n = t.chars().count();
    if n < min || n > max || t.chars().any(char::is_control) {
        return Err(format!("{what} must be {min}–{max} characters on one line"));
    }
    Ok(t.to_string())
}

/// A reviewable listing: a provider project or a local preset slug.
pub fn listing(provider: &str, project: &str) -> Result<(), String> {
    if provider == "local" {
        return if access::valid_slug(project) { Ok(()) } else { Err("invalid preset".into()) };
    }
    let p = Provider::parse(provider).ok_or("unknown provider")?;
    if !valid_project_id(p, project) {
        return Err("invalid project id".into());
    }
    Ok(())
}

pub fn review(rating: i64, text: &str) -> Result<(i16, String), String> {
    if !(1..=5).contains(&rating) {
        return Err("the rating must be 1 to 5".into());
    }
    Ok((rating as i16, body(text, MAX_REVIEW, "the review")?))
}

pub fn report(kind: &str, target: &str, reason: &str, text: &str) -> Result<(String, String), String> {
    if !TARGET_KINDS.contains(&kind) {
        return Err("target_kind must be listing, review, preset or publisher".into());
    }
    if !REASONS.contains(&reason) {
        return Err("reason must be malware, broken, spam, inappropriate, copyright or other".into());
    }
    let target = one_line(target, 1, 200, "target_ref")?;
    let text = body(text, MAX_REPORT, "the report")?;
    if reason == "other" && text.is_empty() {
        return Err("say what is wrong".into());
    }
    Ok((target, text))
}

pub fn publisher(name: &str, bio: &str) -> Result<(String, String), String> {
    Ok((one_line(name, 2, 40, "the display name")?, body(bio, MAX_BIO, "the bio")?))
}

/// v1.2 creator profile link.
#[derive(Clone, Debug, Deserialize, serde::Serialize, ToSchema, PartialEq)]
pub struct LinkIn {
    pub label: String,
    pub url: String,
}

/// v1.2 extra creator fields, checked: links (≤5, https only, label ≤30), location (≤60), languages (≤8 of ≤24),
/// team (≤10 display names of ≤40; plain names, not accounts).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct PublisherExtra {
    pub links: Vec<LinkIn>,
    pub location: String,
    pub languages: Vec<String>,
    pub team: Vec<String>,
}

fn short_list(v: &[String], max_n: usize, max_len: usize, what: &str) -> Result<Vec<String>, String> {
    if v.len() > max_n {
        return Err(format!("at most {max_n} {what}"));
    }
    let mut out: Vec<String> = Vec::new();
    for s in v {
        let s = one_line(s, 1, max_len, what)?;
        if !out.iter().any(|o| o.eq_ignore_ascii_case(&s)) {
            out.push(s);
        }
    }
    Ok(out)
}

pub fn publisher_extra(links: &[LinkIn], location: &str, languages: &[String], team: &[String]) -> Result<PublisherExtra, String> {
    if links.len() > 5 {
        return Err("at most 5 links".into());
    }
    let mut out_links = Vec::new();
    for l in links {
        let label = one_line(&l.label, 1, 30, "a link label")?;
        let Some(url) = safe_https(Some(&l.url)) else { return Err("links must be https addresses".into()) };
        out_links.push(LinkIn { label, url });
    }
    let location = if location.trim().is_empty() { String::new() } else { one_line(location, 1, 60, "the location")? };
    Ok(PublisherExtra { links: out_links, location, languages: short_list(languages, 8, 24, "languages")?, team: short_list(team, 10, 40, "team names")? })
}

#[derive(Clone, Debug, Deserialize, ToSchema, PartialEq)]
pub struct ItemIn {
    pub provider: String,
    pub project_id: String,
    pub category: String,
    pub note: Option<String>,
    /// Extra (additive): display title and icon, when the SPA knows them.
    pub title: Option<String>,
    pub icon_url: Option<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Item {
    pub provider: String,
    pub project_id: String,
    pub category: String,
    pub note: Option<String>,
    pub title: Option<String>,
    pub icon_url: Option<String>,
}

pub struct CollectionOut {
    pub name: String,
    pub description: String,
    pub items: Vec<Item>,
}

/// One collection item. A listing (provider project or local preset), or (Marketplace prototype, D-046) a SpigotMC
/// resource read in the browser: `spigot` + its numeric id, category plugin. Reviews still take `listing` only.
pub fn item(i: &ItemIn) -> Result<Item, String> {
    if i.provider == "spigot" {
        if !crate::market::social::valid_spigot(&i.project_id) {
            return Err("invalid SpigotMC resource id".into());
        }
    } else {
        listing(&i.provider, &i.project_id)?;
    }
    let cat = Category::parse(&i.category).ok_or_else(|| format!("unknown category {:?}", i.category))?;
    if (i.provider == "local") != (cat == Category::Preset) {
        return Err("presets are listed with provider local, and only presets are".into());
    }
    if i.provider == "spigot" && cat != Category::Plugin {
        return Err("SpigotMC resources are plugins".into());
    }
    let note = match i.note.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
        Some(n) => Some(one_line(n, 1, 200, "a note")?),
        None => None,
    };
    let title = match i.title.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
        Some(n) => Some(one_line(n, 1, 128, "a title")?),
        None => None,
    };
    let icon_url = i.icon_url.as_deref().and_then(|u| safe_https(Some(u))).filter(|u| u.len() <= 512);
    Ok(Item { provider: i.provider.clone(), project_id: i.project_id.clone(), category: cat.id().into(), note, title, icon_url })
}

pub fn collection(name: &str, description: &str, items: &[ItemIn]) -> Result<CollectionOut, String> {
    let name = one_line(name, 1, 64, "the name")?;
    let description = body(description, 500, "the description")?;
    if items.len() > MAX_ITEMS {
        return Err(format!("a collection holds at most {MAX_ITEMS} items"));
    }
    let mut out = vec![];
    let mut seen = BTreeSet::new();
    for i in items {
        let item = item(i)?;
        if !seen.insert((item.provider.clone(), item.project_id.clone())) {
            continue;
        }
        out.push(item);
    }
    Ok(CollectionOut { name, description, items: out })
}

/// Rating distribution `[n1..n5]` and average from `(rating, count)` rows.
pub fn summary(rows: &[(i16, i64)]) -> (Option<f64>, i64, [i64; 5]) {
    let mut dist = [0i64; 5];
    let mut sum = 0i64;
    let mut n = 0i64;
    for (r, c) in rows {
        if (1..=5).contains(r) {
            dist[(*r - 1) as usize] += c;
            sum += *r as i64 * c;
            n += c;
        }
    }
    let avg = (n > 0).then(|| ((sum as f64 / n as f64) * 100.0).round() / 100.0);
    (avg, n, dist)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reviews_and_reports() {
        assert!(review(0, "x").is_err() && review(6, "x").is_err());
        assert_eq!(review(5, "  Great\r\nplugin ").unwrap(), (5, "Great\nplugin".into()));
        assert!(review(4, &"x".repeat(2001)).is_err());
        assert!(review(4, "bell\u{7}").is_err());
        assert!(listing("local", "survival-plus").is_ok());
        assert!(listing("local", "../x").is_err());
        assert!(listing("github", "x").is_err());
        assert!(listing("curseforge", "abc").is_err());
        assert!(report("listing", "modrinth:abc", "malware", "it mines coins").is_ok());
        assert!(report("server", "x", "malware", "").is_err());
        assert!(report("listing", "x", "boring", "").is_err());
        assert!(report("listing", "x", "other", " ").is_err());
        assert!(report("listing", "a\nb", "spam", "").is_err());
        assert!(publisher("A", "").is_err());
        assert!(publisher("Ofek", &"b".repeat(1001)).is_err());
        let link = |u: &str| LinkIn { label: "Site".into(), url: u.into() };
        let e = publisher_extra(&[link("https://example.com")], " Tel Aviv ", &["English".into(), "english".into()], &["Alex".into()]).unwrap();
        assert_eq!(e.location, "Tel Aviv");
        assert_eq!(e.languages, vec!["English".to_string()]);
        assert!(publisher_extra(&[link("http://example.com")], "", &[], &[]).is_err());
        assert!(publisher_extra(&[link("javascript:alert(1)")], "", &[], &[]).is_err());
        assert!(publisher_extra(&[], "", &vec!["x".to_string(); 9], &[]).is_err());
        assert_eq!(summary(&[(5, 3), (1, 1)]), (Some(4.0), 4, [1, 0, 0, 0, 3]));
        assert_eq!(summary(&[]), (None, 0, [0; 5]));
    }

    #[test]
    fn collections() {
        let item = |p: &str, id: &str, c: &str| ItemIn { provider: p.into(), project_id: id.into(), category: c.into(), note: None, title: None, icon_url: Some("javascript:alert(1)".into()) };
        let c = collection("Starter", "", &[item("modrinth", "abc", "plugin"), item("modrinth", "abc", "plugin"), item("local", "survival-plus", "preset")]).unwrap();
        assert_eq!(c.items.len(), 2);
        assert_eq!(c.items[0].icon_url, None);
        assert!(collection("", "", &[]).is_err());
        assert!(collection("x", "", &[item("local", "survival-plus", "plugin")]).is_err());
        assert!(collection("x", "", &[item("modrinth", "abc", "nope")]).is_err());
        let many: Vec<ItemIn> = (0..101).map(|i| item("modrinth", &format!("p{i}"), "mod")).collect();
        assert!(collection("x", "", &many).is_err());
    }
}
