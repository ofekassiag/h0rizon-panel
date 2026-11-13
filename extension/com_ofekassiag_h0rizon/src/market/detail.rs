//! Project detail (`ListingDetail`) and author pages (v0.6, MARKETPLACE_PLAN.md §3 `meta`, §5).
//!
//! The body is passed through raw (markdown or HTML, capped at 200 KB): the SPA renders it through its allowlist
//! sanitizer (decision D-M4). Every image and link URL here goes through [`safe_https`]; anything else is dropped.
//!
//! Provider facts [Verified 2026-11-13 live unless noted]:
//! - Modrinth `/v2/project/{id|slug}` (body markdown, gallery `[{url,raw_url,featured,title,description,ordering}]`,
//!   license `{id,name,url}`, `issues_url/source_url/wiki_url/discord_url`, `followers`, `published/updated`),
//!   `/v2/project/{id}/members` (`[{role,user:{id,username,avatar_url},ordering}]`), `/v2/user/{id|name}`
//!   (`{id,username,name,avatar_url,bio,created}`), `/v2/user/{id}/projects` (full project objects).
//! - Hangar `/api/v1/projects/{slug}` (`mainPageContent` is empty, `settings.links[].links[]`, `settings.license`),
//!   `/api/v1/pages/main/{slug}` (`text/plain` markdown; JSON Accept answers 406), `/api/v1/projects/{slug}/members`
//!   (`{result:[{user,title}]}`), `/api/v1/users/{name}` (`{name,tagline,createdAt,avatarUrl}`). No gallery API.
//! - CurseForge `/v1/mods/{id}` (`data.screenshots`, `data.links`, `data.authors`, `classId`) and
//!   `/v1/mods/{id}/description` (`{data: html}`) [Unverified: needs an API key]. No license field.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use utoipa::ToSchema;

use super::{Category, Hit, Provider, cap_str, safe_https};

pub const MAX_BODY_TEXT: usize = 200 * 1024;
pub const MAX_GALLERY: usize = 30;
pub const MAX_AUTHOR_PROJECTS: usize = 50;

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct GalleryItem {
    pub url: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub featured: bool,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Author {
    /// Pass to the authors route (Modrinth user id, Hangar user name, CurseForge numeric id).
    pub id: String,
    pub name: String,
    pub url: Option<String>,
    pub avatar_url: Option<String>,
    pub role: Option<String>,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct License {
    pub id: String,
    pub name: String,
    pub url: Option<String>,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Links {
    pub page: Option<String>,
    pub source: Option<String>,
    pub issues: Option<String>,
    pub wiki: Option<String>,
    pub discord: Option<String>,
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ListingDetail {
    pub provider: String,
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    /// Raw markdown / HTML (see `body_format`), at most 200 KB, may be "". Render only through the SPA sanitizer.
    pub body: String,
    /// `markdown` | `html` | `text`.
    pub body_format: String,
    /// true when `body` was cut at 200 KB.
    pub body_truncated: bool,
    pub icon_url: Option<String>,
    pub gallery: Vec<GalleryItem>,
    pub authors: Vec<Author>,
    pub license: Option<License>,
    pub links: Links,
    pub categories: Vec<String>,
    pub game_versions: Vec<String>,
    pub loaders: Vec<String>,
    pub downloads: i64,
    pub followers: Option<i64>,
    pub client_side: Option<String>,
    pub server_side: Option<String>,
    pub published: Option<String>,
    pub updated: Option<String>,
    /// Registry category id.
    pub category: String,
}

impl ListingDetail {
    pub fn set_body(&mut self, body: String, format: &str) {
        self.body_truncated = body.len() > MAX_BODY_TEXT;
        self.body = cap_str(body, MAX_BODY_TEXT);
        self.body_format = format.into();
    }

    /// The search-card shape for this project (featured rows on the home page).
    pub fn to_hit(&self) -> Hit {
        Hit {
            project_id: self.project_id.clone(),
            slug: self.slug.clone(),
            title: self.title.clone(),
            description: self.description.clone(),
            author: self.authors.first().map(|a| a.name.clone()).unwrap_or_default(),
            downloads: self.downloads,
            icon_url: self.icon_url.clone(),
            categories: self.categories.clone(),
            versions: self.game_versions.clone(),
            page_url: self.links.page.clone(),
            provider: self.provider.clone(),
            category: self.category.clone(),
            follows: self.followers,
            date_modified: self.updated.clone(),
            date_created: self.published.clone(),
            server_side: self.server_side.clone(),
            gallery_thumb: self.gallery.iter().find(|g| g.featured).or(self.gallery.first()).map(|g| g.url.clone()),
            license: self.license.as_ref().map(|l| if l.name.is_empty() { l.id.clone() } else { l.name.clone() }),
        }
    }
}

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct AuthorProfile {
    pub id: String,
    pub name: String,
    pub avatar_url: Option<String>,
    pub bio: Option<String>,
    pub url: Option<String>,
    pub joined: Option<String>,
}

/// Validated author id (Modrinth id/username, Hangar name).
pub fn valid_author_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b"_-.".contains(&b))
}

fn non_empty(s: Option<String>) -> Option<String> {
    s.map(|x| x.trim().to_string()).filter(|x| !x.is_empty())
}

/* ---------------- Modrinth ---------------- */

pub mod modrinth {
    use super::*;
    use crate::market::modrinth::{API, category_of};

    pub fn project_url(id: &str) -> String {
        format!("{API}/project/{id}")
    }
    pub fn members_url(id: &str) -> String {
        format!("{API}/project/{id}/members")
    }
    pub fn user_url(id: &str) -> String {
        format!("{API}/user/{id}")
    }
    pub fn user_projects_url(id: &str) -> String {
        format!("{API}/user/{id}/projects")
    }

    #[derive(Deserialize)]
    struct RawGallery {
        url: Option<String>,
        #[serde(default)]
        featured: bool,
        title: Option<String>,
        description: Option<String>,
        #[serde(default)]
        ordering: i64,
    }
    #[derive(Deserialize)]
    struct RawLicense {
        #[serde(default)]
        id: String,
        #[serde(default)]
        name: String,
        url: Option<String>,
    }
    #[derive(Deserialize)]
    struct RawProject {
        id: String,
        #[serde(default)]
        slug: String,
        #[serde(default)]
        title: String,
        #[serde(default)]
        description: String,
        body: Option<String>,
        #[serde(default)]
        project_type: String,
        icon_url: Option<String>,
        #[serde(default)]
        gallery: Vec<RawGallery>,
        license: Option<RawLicense>,
        issues_url: Option<String>,
        source_url: Option<String>,
        wiki_url: Option<String>,
        discord_url: Option<String>,
        #[serde(default)]
        categories: Vec<String>,
        #[serde(default)]
        additional_categories: Vec<String>,
        #[serde(default)]
        game_versions: Vec<String>,
        #[serde(default)]
        loaders: Vec<String>,
        #[serde(default)]
        downloads: i64,
        followers: Option<i64>,
        client_side: Option<String>,
        server_side: Option<String>,
        published: Option<String>,
        updated: Option<String>,
    }

    fn convert(p: RawProject, category: Option<Category>) -> ListingDetail {
        let category = category.unwrap_or_else(|| category_of(&p.project_type, &p.loaders));
        let mut gallery = p.gallery;
        gallery.sort_by_key(|g| (!g.featured, g.ordering));
        let page_type = if p.project_type.is_empty() { "project" } else { &p.project_type };
        let page = safe_https(Some(&format!("https://modrinth.com/{page_type}/{}", if p.slug.is_empty() { &p.id } else { &p.slug })));
        let mut categories = p.categories;
        categories.extend(p.additional_categories);
        let mut d = ListingDetail {
            provider: Provider::Modrinth.id().into(),
            project_id: p.id,
            slug: p.slug,
            title: p.title,
            description: p.description,
            body: String::new(),
            body_format: "markdown".into(),
            body_truncated: false,
            icon_url: safe_https(p.icon_url.as_deref()),
            gallery: gallery
                .into_iter()
                .filter_map(|g| {
                    Some(GalleryItem {
                        url: safe_https(g.url.as_deref())?,
                        title: non_empty(g.title),
                        description: non_empty(g.description),
                        featured: g.featured,
                    })
                })
                .take(MAX_GALLERY)
                .collect(),
            authors: vec![],
            license: p.license.filter(|l| !l.id.is_empty() || !l.name.is_empty()).map(|l| License {
                id: l.id,
                name: l.name,
                url: safe_https(l.url.as_deref()),
            }),
            links: Links {
                page,
                source: safe_https(p.source_url.as_deref()),
                issues: safe_https(p.issues_url.as_deref()),
                wiki: safe_https(p.wiki_url.as_deref()),
                discord: safe_https(p.discord_url.as_deref()),
            },
            categories,
            game_versions: p.game_versions,
            loaders: p.loaders,
            downloads: p.downloads,
            followers: p.followers,
            client_side: p.client_side,
            server_side: p.server_side,
            published: p.published,
            updated: p.updated,
            category: category.id().into(),
        };
        d.set_body(p.body.unwrap_or_default(), "markdown");
        d
    }

    /// `category` overrides the type Modrinth reports (data packs often say `mod`).
    pub fn parse_project(body: &[u8], category: Option<Category>) -> anyhow::Result<ListingDetail> {
        Ok(convert(serde_json::from_slice(body)?, category))
    }

    #[derive(Deserialize)]
    struct RawUser {
        id: String,
        #[serde(default)]
        username: String,
        name: Option<String>,
        avatar_url: Option<String>,
        bio: Option<String>,
        created: Option<String>,
    }
    #[derive(Deserialize)]
    struct RawMember {
        #[serde(default)]
        role: String,
        user: RawUser,
        #[serde(default)]
        ordering: i64,
        #[serde(default = "yes")]
        accepted: bool,
    }
    fn yes() -> bool {
        true
    }

    fn user_page(username: &str) -> Option<String> {
        safe_https(Some(&format!("https://modrinth.com/user/{username}")))
    }

    pub fn parse_members(body: &[u8]) -> anyhow::Result<Vec<Author>> {
        let mut raw: Vec<RawMember> = serde_json::from_slice(body)?;
        raw.retain(|m| m.accepted);
        raw.sort_by_key(|m| m.ordering);
        Ok(raw
            .into_iter()
            .take(20)
            .map(|m| Author {
                url: user_page(&m.user.username),
                name: m.user.username,
                id: m.user.id,
                avatar_url: safe_https(m.user.avatar_url.as_deref()),
                role: non_empty(Some(m.role)),
            })
            .collect())
    }

    pub fn parse_user(body: &[u8]) -> anyhow::Result<AuthorProfile> {
        let u: RawUser = serde_json::from_slice(body)?;
        Ok(AuthorProfile {
            url: user_page(&u.username),
            name: non_empty(u.name).unwrap_or_else(|| u.username.clone()),
            id: u.id,
            avatar_url: safe_https(u.avatar_url.as_deref()),
            bio: non_empty(u.bio).map(|b| cap_str(b, 2000)),
            joined: u.created,
        })
    }

    /// `/v2/user/{id}/projects` returns full project objects; cards only, at most 50, bodies dropped.
    pub fn parse_user_projects(body: &[u8], author: &str) -> anyhow::Result<Vec<Hit>> {
        let raw: Vec<RawProject> = serde_json::from_slice(body)?;
        Ok(raw
            .into_iter()
            .take(MAX_AUTHOR_PROJECTS)
            .map(|p| {
                let mut h = convert(RawProject { body: None, ..p }, None).to_hit();
                h.author = author.to_string();
                h
            })
            .collect())
    }
}

/* ---------------- Hangar ---------------- */

pub mod hangar {
    use super::*;
    use crate::market::hangar::API;

    pub fn project_url(slug: &str) -> String {
        format!("{API}/projects/{slug}")
    }
    /// Main page markdown (`text/plain`).
    pub fn main_page_url(slug: &str) -> String {
        format!("{API}/pages/main/{slug}")
    }
    pub fn members_url(slug: &str) -> String {
        format!("{API}/projects/{slug}/members?limit=25&offset=0")
    }
    pub fn user_url(name: &str) -> String {
        format!("{API}/users/{name}")
    }

    #[derive(Deserialize)]
    struct Namespace {
        owner: String,
        slug: String,
    }
    #[derive(Deserialize, Default)]
    struct Stats {
        #[serde(default)]
        downloads: i64,
        stars: Option<i64>,
    }
    #[derive(Deserialize)]
    struct RawLink {
        #[serde(default)]
        name: String,
        url: Option<String>,
    }
    #[derive(Deserialize)]
    struct RawLinkGroup {
        #[serde(default)]
        links: Vec<RawLink>,
    }
    #[derive(Deserialize, Default)]
    struct RawLicense {
        name: Option<String>,
        url: Option<String>,
        #[serde(rename = "type")]
        kind: Option<String>,
    }
    #[derive(Deserialize, Default)]
    struct Settings {
        #[serde(default)]
        links: Vec<RawLinkGroup>,
        license: Option<RawLicense>,
        #[serde(default)]
        keywords: Vec<String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawProject {
        name: String,
        namespace: Namespace,
        #[serde(default)]
        stats: Stats,
        #[serde(default)]
        category: String,
        #[serde(default)]
        description: String,
        avatar_url: Option<String>,
        #[serde(default)]
        supported_platforms: BTreeMap<String, Vec<String>>,
        created_at: Option<String>,
        published_at: Option<String>,
        last_updated: Option<String>,
        #[serde(default)]
        settings: Settings,
        main_page_content: Option<String>,
    }

    fn is_discord(url: &str) -> bool {
        reqwest::Url::parse(url)
            .ok()
            .and_then(|u| u.host_str().map(str::to_string))
            .is_some_and(|h| ["discord.gg", "discord.com", "www.discord.gg", "www.discord.com"].contains(&h.as_str()))
    }

    fn map_links(groups: Vec<RawLinkGroup>, page: Option<String>) -> Links {
        let mut l = Links { page, ..Default::default() };
        for link in groups.into_iter().flat_map(|g| g.links) {
            let Some(url) = safe_https(link.url.as_deref()) else { continue };
            let name = link.name.to_ascii_lowercase();
            let slot = if is_discord(&url) || name.contains("discord") {
                &mut l.discord
            } else if name.contains("source") || name == "github" || name == "code" {
                &mut l.source
            } else if name.contains("issue") || name.contains("bug") {
                &mut l.issues
            } else if name.contains("wiki") || name.contains("doc") {
                &mut l.wiki
            } else {
                continue;
            };
            if slot.is_none() {
                *slot = Some(url);
            }
        }
        l
    }

    /// The body comes from the main page route (fill it with [`ListingDetail::set_body`]); `mainPageContent` is
    /// used only if Hangar ever fills it.
    pub fn parse_project(body: &[u8]) -> anyhow::Result<ListingDetail> {
        let p: RawProject = serde_json::from_slice(body)?;
        let loaders: Vec<String> = p.supported_platforms.keys().map(|k| k.to_ascii_lowercase()).collect();
        let mut game_versions: Vec<String> = p.supported_platforms.into_values().flatten().collect();
        game_versions.sort();
        game_versions.dedup();
        let page = safe_https(Some(&format!("https://hangar.papermc.io/{}/{}", p.namespace.owner, p.namespace.slug)));
        let mut categories = vec![];
        if !p.category.is_empty() {
            categories.push(p.category);
        }
        categories.extend(p.settings.keywords.into_iter().take(10));
        let license = p.settings.license.and_then(|l| {
            let kind = non_empty(l.kind);
            let name = non_empty(l.name).or(kind.clone())?;
            Some(License { id: kind.unwrap_or_else(|| name.clone()), name, url: safe_https(l.url.as_deref()) })
        });
        let mut d = ListingDetail {
            provider: Provider::Hangar.id().into(),
            project_id: p.namespace.slug.clone(),
            slug: p.namespace.slug,
            title: p.name,
            description: p.description,
            body: String::new(),
            body_format: "markdown".into(),
            body_truncated: false,
            icon_url: safe_https(p.avatar_url.as_deref()),
            gallery: vec![],
            authors: vec![Author {
                id: p.namespace.owner.clone(),
                url: safe_https(Some(&format!("https://hangar.papermc.io/{}", p.namespace.owner))),
                name: p.namespace.owner,
                avatar_url: None,
                role: Some("Owner".into()),
            }],
            license,
            links: map_links(p.settings.links, page),
            categories,
            game_versions,
            loaders,
            downloads: p.stats.downloads,
            followers: p.stats.stars,
            client_side: None,
            server_side: Some("required".into()),
            published: p.published_at.or(p.created_at),
            updated: p.last_updated,
            category: Category::Plugin.id().into(),
        };
        d.set_body(p.main_page_content.unwrap_or_default(), "markdown");
        Ok(d)
    }

    #[derive(Deserialize)]
    struct RawMember {
        user: String,
        title: Option<String>,
    }
    #[derive(Deserialize)]
    struct RawMembers {
        #[serde(default)]
        result: Vec<RawMember>,
    }

    pub fn parse_members(body: &[u8]) -> anyhow::Result<Vec<Author>> {
        let raw: RawMembers = serde_json::from_slice(body)?;
        Ok(raw
            .result
            .into_iter()
            .filter(|m| valid_author_id(&m.user))
            .take(20)
            .map(|m| Author {
                id: m.user.clone(),
                url: safe_https(Some(&format!("https://hangar.papermc.io/{}", m.user))),
                name: m.user,
                avatar_url: None,
                role: non_empty(m.title),
            })
            .collect())
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawUser {
        name: String,
        tagline: Option<String>,
        created_at: Option<String>,
        avatar_url: Option<String>,
    }

    pub fn parse_user(body: &[u8]) -> anyhow::Result<AuthorProfile> {
        let u: RawUser = serde_json::from_slice(body)?;
        Ok(AuthorProfile {
            id: u.name.clone(),
            url: safe_https(Some(&format!("https://hangar.papermc.io/{}", u.name))),
            name: u.name,
            avatar_url: safe_https(u.avatar_url.as_deref()),
            bio: non_empty(u.tagline).map(|b| cap_str(b, 2000)),
            joined: u.created_at,
        })
    }

    /// Main page body: plain UTF-8 markdown.
    pub fn parse_main_page(body: &[u8]) -> anyhow::Result<String> {
        Ok(String::from_utf8_lossy(body).into_owned())
    }
}

/* ---------------- CurseForge [Unverified: needs an API key] ---------------- */

pub mod curseforge {
    use super::*;
    use crate::market::curseforge::API;

    pub fn mod_url(id: &str) -> String {
        format!("{API}/mods/{id}")
    }
    pub fn description_url(id: &str) -> String {
        format!("{API}/mods/{id}/description")
    }

    #[derive(Deserialize)]
    struct RawAuthor {
        id: i64,
        #[serde(default)]
        name: String,
        url: Option<String>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawImage {
        url: Option<String>,
        thumbnail_url: Option<String>,
        title: Option<String>,
        description: Option<String>,
    }
    #[derive(Deserialize, Default)]
    #[serde(rename_all = "camelCase")]
    struct RawLinks {
        website_url: Option<String>,
        wiki_url: Option<String>,
        issues_url: Option<String>,
        source_url: Option<String>,
    }
    #[derive(Deserialize)]
    struct RawCategory {
        #[serde(default)]
        name: String,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawIndex {
        #[serde(default)]
        game_version: String,
        mod_loader: Option<i64>,
    }
    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct RawMod {
        id: i64,
        #[serde(default)]
        slug: String,
        #[serde(default)]
        name: String,
        #[serde(default)]
        summary: String,
        #[serde(default)]
        download_count: f64,
        #[serde(default)]
        authors: Vec<RawAuthor>,
        logo: Option<RawImage>,
        #[serde(default)]
        screenshots: Vec<RawImage>,
        #[serde(default)]
        links: RawLinks,
        #[serde(default)]
        categories: Vec<RawCategory>,
        #[serde(default)]
        latest_files_indexes: Vec<RawIndex>,
        class_id: Option<i64>,
        date_created: Option<String>,
        date_modified: Option<String>,
        date_released: Option<String>,
    }
    #[derive(Deserialize)]
    struct Wrapped<T> {
        data: T,
    }

    fn loader_name(t: i64) -> Option<&'static str> {
        match t {
            1 => Some("forge"),
            4 => Some("fabric"),
            5 => Some("quilt"),
            6 => Some("neoforge"),
            _ => None,
        }
    }

    pub fn parse_mod(body: &[u8]) -> anyhow::Result<ListingDetail> {
        let m: RawMod = serde_json::from_slice::<Wrapped<RawMod>>(body)?.data;
        let category = m.class_id.and_then(Category::from_curseforge_class).unwrap_or(Category::Mod);
        let mut game_versions: Vec<String> = m.latest_files_indexes.iter().map(|i| i.game_version.clone()).collect();
        game_versions.sort();
        game_versions.dedup();
        let mut loaders: Vec<String> =
            m.latest_files_indexes.iter().filter_map(|i| i.mod_loader.and_then(loader_name)).map(String::from).collect();
        loaders.sort();
        loaders.dedup();
        Ok(ListingDetail {
            provider: Provider::CurseForge.id().into(),
            project_id: m.id.to_string(),
            slug: m.slug,
            title: m.name,
            description: m.summary,
            body: String::new(),
            body_format: "html".into(),
            body_truncated: false,
            icon_url: safe_https(m.logo.and_then(|l| l.thumbnail_url).as_deref()),
            gallery: m
                .screenshots
                .into_iter()
                .filter_map(|s| {
                    Some(GalleryItem {
                        url: safe_https(s.url.as_deref().or(s.thumbnail_url.as_deref()))?,
                        title: non_empty(s.title),
                        description: non_empty(s.description),
                        featured: false,
                    })
                })
                .take(MAX_GALLERY)
                .collect(),
            authors: m
                .authors
                .into_iter()
                .take(20)
                .map(|a| Author { id: a.id.to_string(), name: a.name, url: safe_https(a.url.as_deref()), avatar_url: None, role: None })
                .collect(),
            license: None,
            links: Links {
                page: safe_https(m.links.website_url.as_deref()),
                source: safe_https(m.links.source_url.as_deref()),
                issues: safe_https(m.links.issues_url.as_deref()),
                wiki: safe_https(m.links.wiki_url.as_deref()),
                discord: None,
            },
            categories: m.categories.into_iter().map(|c| c.name).collect(),
            game_versions,
            loaders,
            downloads: m.download_count as i64,
            followers: None,
            client_side: None,
            server_side: None,
            published: m.date_released.or(m.date_created),
            updated: m.date_modified,
            category: category.id().into(),
        })
    }

    pub fn parse_description(body: &[u8]) -> anyhow::Result<String> {
        Ok(serde_json::from_slice::<Wrapped<Option<String>>>(body)?.data.unwrap_or_default())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // trimmed from https://api.modrinth.com/v2/project/tpehi7ww and /v2/project/luckperms/members (2026-11-13)
    const M_PROJECT: &str = r##"{"client_side":"optional","server_side":"required","game_versions":["1.21.4","26.3"],
        "id":"tpehi7ww","slug":"dungeons-and-taverns","project_type":"mod","title":"Dungeons and Taverns",
        "description":"A Structure Datapack","body":"# Hi\n<script>x</script>","body_url":null,
        "published":"2023-01-19T02:02:05.205540Z","updated":"2026-10-31T04:01:57.759218Z",
        "license":{"id":"LicenseRef-All-Rights-Reserved","name":"","url":null},"downloads":22230478,"followers":9176,
        "categories":["adventure","worldgen"],"additional_categories":["mobs"],"loaders":["datapack","fabric","forge","neoforge"],
        "icon_url":"https://cdn.modrinth.com/data/tpehi7ww/icon_96.webp","issues_url":"https://github.com/x/issues",
        "source_url":"http://insecure.example/src","wiki_url":null,"discord_url":"https://discord.gg/abc",
        "gallery":[{"url":"https://cdn.modrinth.com/data/tpehi7ww/images/c5_350.webp","raw_url":"x","featured":false,"title":"Firewatch towers","description":"","created":"2023","ordering":0},
                   {"url":"https://cdn.modrinth.com/data/tpehi7ww/images/93_350.webp","featured":true,"title":"Taverns","description":"beds","ordering":0},
                   {"url":"javascript:alert(1)","featured":false,"ordering":1}]}"##;
    const M_MEMBERS: &str = r#"[{"role":"Owner","team_id":"R4rvuFPx","user":{"id":"iRtG8gdL","username":"lucko","avatar_url":"https://avatars0.githubusercontent.com/u/8352868?v=4","bio":null,"created":"2021-01-05T13:08:25.863305Z","role":"developer"},"permissions":null,"accepted":true,"ordering":0}]"#;

    #[test]
    fn modrinth_detail() {
        let d = modrinth::parse_project(M_PROJECT.as_bytes(), None).unwrap();
        assert_eq!(d.project_id, "tpehi7ww");
        assert_eq!(d.category, "mod");
        assert_eq!(d.body_format, "markdown");
        assert!(d.body.starts_with("# Hi"));
        assert_eq!(d.gallery.len(), 2, "javascript: url dropped");
        assert!(d.gallery[0].featured && d.gallery[0].title.as_deref() == Some("Taverns"));
        assert_eq!(d.gallery[1].description, None);
        assert_eq!(d.links.source, None, "http link dropped");
        assert_eq!(d.links.discord.as_deref(), Some("https://discord.gg/abc"));
        assert_eq!(d.links.page.as_deref(), Some("https://modrinth.com/mod/dungeons-and-taverns"));
        assert_eq!(d.license.as_ref().unwrap().id, "LicenseRef-All-Rights-Reserved");
        assert_eq!(d.categories, vec!["adventure", "worldgen", "mobs"]);
        assert_eq!(d.followers, Some(9176));
        let d = modrinth::parse_project(M_PROJECT.as_bytes(), Some(Category::Datapack)).unwrap();
        assert_eq!(d.category, "datapack");
        let h = d.to_hit();
        assert_eq!(h.gallery_thumb.as_deref(), Some("https://cdn.modrinth.com/data/tpehi7ww/images/93_350.webp"));
        assert_eq!(h.provider, "modrinth");
        assert_eq!(h.license.as_deref(), Some("LicenseRef-All-Rights-Reserved"));
        let a = modrinth::parse_members(M_MEMBERS.as_bytes()).unwrap();
        assert_eq!(a[0].name, "lucko");
        assert_eq!(a[0].id, "iRtG8gdL");
        assert_eq!(a[0].role.as_deref(), Some("Owner"));
        assert_eq!(a[0].url.as_deref(), Some("https://modrinth.com/user/lucko"));
    }

    #[test]
    fn modrinth_body_cap() {
        let big = format!(r#"{{"id":"x","body":"{}é"}}"#, "a".repeat(MAX_BODY_TEXT - 1));
        let d = modrinth::parse_project(big.as_bytes(), None).unwrap();
        assert!(d.body_truncated);
        assert_eq!(d.body.len(), MAX_BODY_TEXT - 1, "cut on a char boundary");
    }

    #[test]
    fn modrinth_author() {
        let u = br#"{"id":"iRtG8gdL","username":"lucko","name":null,"avatar_url":"https://avatars0.githubusercontent.com/u/8352868?v=4","bio":null,"created":"2021-01-05T13:08:25.863305Z","role":"developer","badges":0}"#;
        let a = modrinth::parse_user(u).unwrap();
        assert_eq!(a.name, "lucko");
        assert_eq!(a.joined.as_deref(), Some("2021-01-05T13:08:25.863305Z"));
        assert_eq!(a.bio, None);
        let ps = format!("[{}]", M_PROJECT.replace(r#""loaders":["datapack","fabric","forge","neoforge"]"#, r#""loaders":["paper","spigot"]"#));
        let hits = modrinth::parse_user_projects(ps.as_bytes(), "lucko").unwrap();
        assert_eq!(hits[0].author, "lucko");
        assert_eq!(hits[0].category, "plugin", "mod-typed project with only plugin loaders");
        assert!(valid_author_id("lucko") && !valid_author_id("../x") && !valid_author_id(""));
    }

    // trimmed from https://hangar.papermc.io/api/v1/projects/ViaVersion, /members, /users/kennytv (2026-11-13)
    const H_PROJECT: &str = r#"{"createdAt":"2022-12-22T14:20:08Z","publishedAt":"2022-12-22T14:25:04Z","id":31,"name":"ViaVersion",
        "namespace":{"owner":"ViaVersion","slug":"ViaVersion"},"stats":{"views":1,"downloads":1500000,"stars":512,"watchers":3},
        "category":"protocols","description":"Allow newer clients","lastUpdated":"2026-11-07T09:38:30Z","visibility":"public",
        "settings":{"links":[{"id":0,"type":"top","title":"top","links":[{"id":1,"name":"Issues","url":"https://github.com/ViaVersion/ViaVersion/issues"},
            {"id":2,"name":"Source","url":"https://github.com/ViaVersion/ViaVersion/"},{"id":3,"name":"Support","url":"https://discord.gg/ViaVersion"},
            {"id":4,"name":"Wiki","url":"https://docs.viaversion.com/"},{"id":5,"name":"Donate","url":"https://github.com/sponsors/kennytv"}]}],
          "tags":[],"license":{"name":"GPL","url":"https://github.com/ViaVersion/ViaVersion/blob/master/LICENSE","type":"GPL"},"keywords":["protocol"]},
        "supportedPlatforms":{"PAPER":["1.21.4","1.8"],"VELOCITY":["3.4"]},"mainPageContent":"","memberNames":null,
        "avatarUrl":"https://hangarcdn.papermc.io/avatars/project/31.webp?v=1"}"#;

    #[test]
    fn hangar_detail() {
        let mut d = hangar::parse_project(H_PROJECT.as_bytes()).unwrap();
        assert_eq!(d.project_id, "ViaVersion");
        assert_eq!(d.category, "plugin");
        assert_eq!(d.loaders, vec!["paper", "velocity"]);
        assert_eq!(d.game_versions, vec!["1.21.4", "1.8", "3.4"]);
        assert_eq!(d.links.issues.as_deref(), Some("https://github.com/ViaVersion/ViaVersion/issues"));
        assert_eq!(d.links.source.as_deref(), Some("https://github.com/ViaVersion/ViaVersion/"));
        assert_eq!(d.links.discord.as_deref(), Some("https://discord.gg/ViaVersion"));
        assert_eq!(d.links.wiki.as_deref(), Some("https://docs.viaversion.com/"));
        assert_eq!(d.links.page.as_deref(), Some("https://hangar.papermc.io/ViaVersion/ViaVersion"));
        assert_eq!(d.license.as_ref().unwrap().name, "GPL");
        assert_eq!(d.followers, Some(512));
        assert_eq!(d.published.as_deref(), Some("2022-12-22T14:25:04Z"));
        assert_eq!(d.body, "");
        let page = hangar::parse_main_page(b"<center>\n**For ViaVersion updates**").unwrap();
        d.set_body(page, "markdown");
        assert!(d.body.starts_with("<center>"));
        let m = br#"{"pagination":{"count":2,"limit":25,"offset":0},"result":[{"user":"ViaVersion","userId":4,"title":"Owner","permissions":[]},{"user":"kennytv","userId":2,"title":"Core Developer","permissions":[]}]}"#;
        let a = hangar::parse_members(m).unwrap();
        assert_eq!(a.len(), 2);
        assert_eq!(a[1].role.as_deref(), Some("Core Developer"));
        assert_eq!(a[1].url.as_deref(), Some("https://hangar.papermc.io/kennytv"));
        let u = br#"{"createdAt":"2022-12-22T14:04:13.95166Z","id":2,"name":"kennytv","tagline":"Turning the world upsidedown.","roles":[1,4],"projectCount":12,"locked":false,"nameHistory":[],"avatarUrl":"https://hangarcdn.papermc.io/avatars/user/1f5a.webp?v=3","socials":{"website":"https://kennytv.eu/"},"isOrganization":false}"#;
        let p = hangar::parse_user(u).unwrap();
        assert_eq!(p.id, "kennytv");
        assert_eq!(p.bio.as_deref(), Some("Turning the world upsidedown."));
        assert_eq!(p.joined.as_deref(), Some("2022-12-22T14:04:13.95166Z"));
    }

    #[test]
    fn curseforge_detail() {
        // shape from the CurseForge docs (GET /v1/mods/{modId}), not a live capture
        let b = br#"{"data":{"id":238222,"gameId":432,"name":"JEI","slug":"jei","links":{"websiteUrl":"https://www.curseforge.com/minecraft/mc-mods/jei","wikiUrl":"","issuesUrl":"https://github.com/mezz/JustEnoughItems/issues","sourceUrl":"https://github.com/mezz/JustEnoughItems"},
            "summary":"View items","downloadCount":3.5e8,"classId":6,"categories":[{"name":"API"}],"authors":[{"id":17072262,"name":"mezz","url":"https://www.curseforge.com/members/mezz"}],
            "logo":{"thumbnailUrl":"https://media.forgecdn.net/avatars/thumbnails/29/69/64/64/635838945588716414.jpeg","url":"x"},
            "screenshots":[{"title":"Recipes","description":"","thumbnailUrl":"https://media.forgecdn.net/t.png","url":"https://media.forgecdn.net/s.png"},{"url":"ftp://bad"}],
            "latestFilesIndexes":[{"gameVersion":"1.20.1","modLoader":1},{"gameVersion":"1.20.1","modLoader":4},{"gameVersion":"1.12.2","modLoader":null}],
            "dateCreated":"2015-11-23T00:00:00Z","dateModified":"2026-10-01T00:00:00Z","dateReleased":"2026-09-30T00:00:00Z"}}"#;
        let d = curseforge::parse_mod(b).unwrap();
        assert_eq!(d.project_id, "238222");
        assert_eq!(d.body_format, "html");
        assert_eq!(d.category, "mod");
        assert_eq!(d.gallery.len(), 1);
        assert_eq!(d.gallery[0].url, "https://media.forgecdn.net/s.png");
        assert_eq!(d.loaders, vec!["fabric", "forge"]);
        assert_eq!(d.game_versions, vec!["1.12.2", "1.20.1"]);
        assert_eq!(d.links.wiki, None);
        assert_eq!(d.authors[0].id, "17072262");
        assert_eq!(d.published.as_deref(), Some("2026-09-30T00:00:00Z"));
        assert_eq!(curseforge::parse_description(br#"{"data":"<p>Hi</p>"}"#).unwrap(), "<p>Hi</p>");
    }

    #[test]
    fn safe_urls() {
        assert_eq!(safe_https(Some("https://a.example/x.png")).as_deref(), Some("https://a.example/x.png"));
        assert_eq!(safe_https(Some("http://a.example/x.png")), None);
        assert_eq!(safe_https(Some("https://u:p@a.example/")), None);
        assert_eq!(safe_https(Some("data:image/png;base64,AAAA")), None);
        assert_eq!(safe_https(Some("")), None);
        assert_eq!(safe_https(None), None);
    }
}
