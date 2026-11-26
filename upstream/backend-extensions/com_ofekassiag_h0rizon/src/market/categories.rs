//! Category registry (MARKETPLACE_PLAN.md §4: "categories are a code registry, not a table") and search sort.
//!
//! A category says which providers can list it and whether the panel can install it yet. Since v0.7 the install
//! engine handles every category except presets; v0.8 adds presets.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use super::{Kind, MOD_LOADERS, PLUGIN_LOADERS, Provider};

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Category {
    Plugin,
    Mod,
    Datapack,
    Resourcepack,
    World,
    Modpack,
    Preset,
}

/// `supported` = installable today, `planned` = browse only.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum InstallState {
    Supported,
    Planned,
}

impl Category {
    pub const ALL: [Category; 7] = [
        Category::Plugin,
        Category::Mod,
        Category::Datapack,
        Category::Resourcepack,
        Category::World,
        Category::Modpack,
        Category::Preset,
    ];

    pub fn parse(s: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|c| c.id() == s)
    }

    pub fn id(self) -> &'static str {
        match self {
            Self::Plugin => "plugin",
            Self::Mod => "mod",
            Self::Datapack => "datapack",
            Self::Resourcepack => "resourcepack",
            Self::World => "world",
            Self::Modpack => "modpack",
            Self::Preset => "preset",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Plugin => "Plugins",
            Self::Mod => "Mods",
            Self::Datapack => "Data packs",
            Self::Resourcepack => "Resource packs",
            Self::World => "Worlds",
            Self::Modpack => "Modpacks",
            Self::Preset => "Server presets",
        }
    }

    pub fn description(self) -> &'static str {
        match self {
            Self::Plugin => "Server plugins for Paper, Purpur, Spigot, Folia and proxies.",
            Self::Mod => "Server-side mods for Fabric, Forge, NeoForge and Quilt.",
            Self::Datapack => "Data packs that change worlds, recipes and game rules without mods.",
            Self::Resourcepack => "Resource packs your server can offer to players.",
            Self::World => "Ready-made maps and worlds.",
            Self::Modpack => "Complete modpacks to run as a server.",
            Self::Preset => "H0rizon server presets: software, content and settings in one step.",
        }
    }

    pub fn install(self) -> InstallState {
        // v0.8: presets install through the engine too (create / replace / update)
        InstallState::Supported
    }

    /// Provider ids that list this category. `local` = H0rizon's own listings (presets, v0.8: `market/presets`).
    /// CurseForge data packs are left out: the class id (6945) can't be verified without an API key.
    pub fn provider_ids(self) -> &'static [&'static str] {
        match self {
            Self::Plugin => &["modrinth", "hangar", "curseforge"],
            Self::Mod | Self::Resourcepack => &["modrinth", "curseforge"],
            Self::Modpack => &["modrinth", "curseforge", "ftb", "atlauncher"],
            Self::Datapack => &["modrinth"],
            Self::World => &["curseforge"],
            Self::Preset => &["local"],
        }
    }

    pub fn supported_by(self, p: Provider) -> bool {
        self.provider_ids().contains(&p.id())
    }

    pub fn from_kind(k: Kind) -> Self {
        match k {
            Kind::Plugin => Self::Plugin,
            Kind::Mod => Self::Mod,
        }
    }

    /// Loader allowlist for `loaders=`: plugin loaders for plugins, mod loaders for everything else (a data pack
    /// or modpack can be filtered by the mod loader it targets; empty is always fine).
    pub fn loaders(self) -> &'static [&'static str] {
        match self {
            Self::Plugin => PLUGIN_LOADERS,
            Self::Preset => &[],
            _ => MOD_LOADERS,
        }
    }

    /// Server-side filter default (Modrinth `server_side` facet): on for mods and modpacks.
    pub fn server_side_default(self) -> bool {
        matches!(self, Self::Mod | Self::Modpack)
    }

    /// Modrinth `project_type` facet value.
    pub fn modrinth_type(self) -> Option<&'static str> {
        match self {
            Self::Plugin => Some("plugin"),
            Self::Mod => Some("mod"),
            Self::Datapack => Some("datapack"),
            Self::Resourcepack => Some("resourcepack"),
            Self::Modpack => Some("modpack"),
            Self::World | Self::Preset => None,
        }
    }

    /// Modrinth version `loaders` filter used when the caller gives none, so a project that is both a mod and a
    /// data pack (common) only lists the files of the requested category [Verified 2026-11-13: data pack versions
    /// carry loader `datapack`, resource packs `minecraft`].
    pub fn modrinth_default_loaders(self) -> &'static [&'static str] {
        match self {
            Self::Datapack => &["datapack"],
            Self::Resourcepack => &["minecraft"],
            _ => &[],
        }
    }

    /// CurseForge `classId` for game 432 [Unverified: CurseForge docs, needs an API key to check].
    pub fn curseforge_class(self) -> Option<u32> {
        match self {
            Self::Plugin => Some(5),
            Self::Mod => Some(6),
            Self::Resourcepack => Some(12),
            Self::World => Some(17),
            Self::Modpack => Some(4471),
            Self::Datapack => Some(6945),
            Self::Preset => None,
        }
    }

    pub fn from_curseforge_class(id: i64) -> Option<Self> {
        Self::ALL.into_iter().find(|c| c.curseforge_class().is_some_and(|x| i64::from(x) == id))
    }

    /// Whether a file name fits the category. Plugins and mods keep the v0.5 rules (any safe name); packs, worlds
    /// and modpacks must be the archive their installer will expect.
    pub fn file_allowed(self, p: Provider, filename: &str) -> bool {
        let lower = filename.to_ascii_lowercase();
        match self {
            Self::Plugin | Self::Mod => true,
            Self::Datapack | Self::Resourcepack | Self::World => lower.ends_with(".zip"),
            Self::Modpack => match p {
                Provider::Modrinth => lower.ends_with(".mrpack"),
                _ => lower.ends_with(".zip"),
            },
            Self::Preset => false,
        }
    }
}

/// A genre (the Browse CATEGORY facet, v1.3): our id and label plus the tag each provider filters on. Several picked
/// genres are OR-ed. Modrinth: `categories:<tag>` in one facet group (loaders share that namespace, so the genre
/// group is ANDed with the loader group) [Verified 2026-11-21: `/v2/tag/category`, header `categories`; plugins and
/// data packs use the `mod` names]. Hangar: one `category=<tag>` per genre, repeated params OR [Verified 2026-11-21:
/// `/v3/api-docs` schema Category, counts economy 226 + chat 294 = 520]. CurseForge: none (category ids need a key).
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Genre {
    pub id: &'static str,
    pub label: &'static str,
    pub modrinth: Option<&'static str>,
    pub hangar: Option<&'static str>,
}

const fn g(id: &'static str, label: &'static str, modrinth: Option<&'static str>, hangar: Option<&'static str>) -> Genre {
    Genre { id, label, modrinth, hangar }
}

/// Modrinth-only genre whose id is the Modrinth tag.
const fn mr(id: &'static str, label: &'static str) -> Genre {
    Genre { id, label, modrinth: Some(id), hangar: None }
}

/// Plugins: one list for Modrinth and Hangar (the design system's facet: Admin tools, Economy, Chat, ...).
const PLUGIN_GENRES: &[Genre] = &[
    g("admin", "Admin tools", Some("management"), Some("admin_tools")),
    g("economy", "Economy", Some("economy"), Some("economy")),
    g("chat", "Chat", Some("social"), Some("chat")),
    g("world", "World tools", Some("worldgen"), Some("world_management")),
    g("games", "Minigames", Some("minigame"), Some("games")),
    g("protection", "Protection", None, Some("protection")),
    g("gameplay", "Gameplay", Some("game-mechanics"), Some("gameplay")),
    g("roleplay", "Role-playing", None, Some("role_playing")),
    g("devtools", "Developer tools", Some("library"), Some("dev_tools")),
    mr("utility", "Utility"),
    mr("optimization", "Optimization"),
];

const MOD_GENRES: &[Genre] = &[
    mr("adventure", "Adventure"),
    mr("decoration", "Decoration"),
    mr("economy", "Economy"),
    mr("equipment", "Equipment"),
    mr("food", "Food"),
    mr("game-mechanics", "Game mechanics"),
    mr("library", "Library"),
    mr("magic", "Magic"),
    mr("management", "Management"),
    mr("minigame", "Minigames"),
    mr("mobs", "Mobs"),
    mr("optimization", "Optimization"),
    mr("social", "Social"),
    mr("storage", "Storage"),
    mr("technology", "Technology"),
    mr("transportation", "Transportation"),
    mr("utility", "Utility"),
    mr("worldgen", "World generation"),
];

const MODPACK_GENRES: &[Genre] = &[
    mr("adventure", "Adventure"),
    mr("challenging", "Challenging"),
    mr("combat", "Combat"),
    mr("kitchen-sink", "Kitchen sink"),
    mr("lightweight", "Lightweight"),
    mr("magic", "Magic"),
    mr("multiplayer", "Multiplayer"),
    mr("optimization", "Optimization"),
    mr("quests", "Quests"),
    mr("technology", "Technology"),
];

const RESOURCEPACK_GENRES: &[Genre] = &[
    mr("combat", "Combat"),
    mr("decoration", "Decoration"),
    mr("modded", "Modded"),
    mr("realistic", "Realistic"),
    mr("simplistic", "Simplistic"),
    mr("themed", "Themed"),
    mr("tweaks", "Tweaks"),
    mr("utility", "Utility"),
    mr("vanilla-like", "Vanilla-like"),
];

/// At most this many genres per search (above the longest list, so ticking every row works).
pub const MAX_GENRES: usize = 20;

impl Category {
    /// Genres the Browse facet offers for this category (empty = no facet).
    pub fn genres(self) -> &'static [Genre] {
        match self {
            Self::Plugin => PLUGIN_GENRES,
            Self::Mod | Self::Datapack => MOD_GENRES,
            Self::Modpack => MODPACK_GENRES,
            Self::Resourcepack => RESOURCEPACK_GENRES,
            Self::World | Self::Preset => &[],
        }
    }
}

impl Genre {
    /// The tag this provider filters on, if it has one.
    pub fn tag(&self, p: Provider) -> Option<&'static str> {
        match p {
            Provider::Modrinth => self.modrinth,
            Provider::Hangar => self.hangar,
            Provider::CurseForge | Provider::Ftb | Provider::Atlauncher => None,
        }
    }
}

/// Comma-separated genre ids, each from the category's list, at most [`MAX_GENRES`]; duplicates are dropped.
pub fn parse_genres(raw: &str, category: Category) -> Option<Vec<Genre>> {
    let mut out: Vec<Genre> = Vec::new();
    for id in raw.split(',').map(str::trim).filter(|s| !s.is_empty()) {
        let g = *category.genres().iter().find(|g| g.id == id)?;
        if !out.contains(&g) {
            out.push(g);
        }
    }
    (out.len() <= MAX_GENRES).then_some(out)
}

/// Search order. `None` keeps v0.5 behaviour (relevance with text, downloads without).
#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Sort {
    Relevance,
    Downloads,
    Follows,
    Newest,
    Updated,
}

impl Sort {
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "relevance" => Some(Self::Relevance),
            "downloads" => Some(Self::Downloads),
            "follows" => Some(Self::Follows),
            "newest" => Some(Self::Newest),
            "updated" => Some(Self::Updated),
            _ => None,
        }
    }

    /// Modrinth `index=` [Verified 2026-11-13: relevance, downloads, follows, newest, updated].
    pub fn modrinth(self) -> &'static str {
        match self {
            Self::Relevance => "relevance",
            Self::Downloads => "downloads",
            Self::Follows => "follows",
            Self::Newest => "newest",
            Self::Updated => "updated",
        }
    }

    /// Hangar `sort=` [Verified 2026-11-13: -downloads, -stars, -newest, -updated answer 200, unknown values 400].
    /// Relevance = no sort parameter (Hangar ranks by the query).
    pub fn hangar(self) -> Option<&'static str> {
        match self {
            Self::Relevance => None,
            Self::Downloads => Some("-downloads"),
            Self::Follows => Some("-stars"),
            Self::Newest => Some("-newest"),
            Self::Updated => Some("-updated"),
        }
    }

    /// CurseForge `sortField` [Unverified: docs enum ModsSearchSortField: 2 Popularity, 3 LastUpdated,
    /// 6 TotalDownloads, 11 ReleasedDate]. CurseForge has no follower count, so `follows` uses popularity.
    pub fn curseforge(self) -> u32 {
        match self {
            Self::Relevance | Self::Follows => 2,
            Self::Downloads => 6,
            Self::Newest => 11,
            Self::Updated => 3,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry() {
        for c in Category::ALL {
            assert_eq!(Category::parse(c.id()), Some(c));
            assert!(!c.provider_ids().is_empty());
        }
        assert_eq!(Category::parse("shader"), None);
        assert!(Category::Plugin.supported_by(Provider::Hangar));
        assert!(!Category::Mod.supported_by(Provider::Hangar));
        assert!(!Category::World.supported_by(Provider::Modrinth));
        assert!(Category::World.supported_by(Provider::CurseForge));
        assert_eq!(Category::Plugin.install(), InstallState::Supported);
        assert_eq!(Category::Modpack.install(), InstallState::Supported);
        assert_eq!(Category::Preset.install(), InstallState::Supported);
        assert_eq!(Category::from_curseforge_class(4471), Some(Category::Modpack));
        assert_eq!(Category::from_curseforge_class(1), None);
        assert_eq!(serde_json::to_string(&Category::Resourcepack).unwrap(), "\"resourcepack\"");
        assert_eq!(serde_json::to_string(&InstallState::Planned).unwrap(), "\"planned\"");
    }

    #[test]
    fn files_and_sorts() {
        assert!(Category::Mod.file_allowed(Provider::Modrinth, "x.jar"));
        assert!(Category::Datapack.file_allowed(Provider::Modrinth, "Dungeons and Taverns v6.1.0.zip"));
        assert!(!Category::Datapack.file_allowed(Provider::Modrinth, "dnt.jar"));
        assert!(Category::Modpack.file_allowed(Provider::Modrinth, "UMC Enhanced 0.0.2.mrpack"));
        assert!(!Category::Modpack.file_allowed(Provider::Modrinth, "pack.zip"));
        assert!(Category::Modpack.file_allowed(Provider::CurseForge, "pack.ZIP"));
        assert!(!Category::Preset.file_allowed(Provider::Modrinth, "a.zip"));
        assert_eq!(Sort::parse("newest"), Some(Sort::Newest));
        assert_eq!(Sort::parse("stars"), None);
        assert_eq!(Sort::Follows.hangar(), Some("-stars"));
        assert_eq!(Sort::Relevance.hangar(), None);
        assert_eq!(Sort::Updated.curseforge(), 3);
    }

    #[test]
    fn genres() {
        let p = parse_genres("economy, chat,economy", Category::Plugin).unwrap();
        assert_eq!(p.iter().map(|g| g.id).collect::<Vec<_>>(), ["economy", "chat"]);
        assert_eq!(p[1].tag(Provider::Modrinth), Some("social"));
        assert_eq!(p[1].tag(Provider::Hangar), Some("chat"));
        assert_eq!(p[1].tag(Provider::CurseForge), None);
        assert_eq!(parse_genres("", Category::Mod), Some(vec![]));
        assert_eq!(parse_genres("chat", Category::Mod), None); // plugin-only id
        assert_eq!(parse_genres("magic", Category::World), None);
        assert_eq!(parse_genres("magic", Category::Datapack).unwrap()[0].modrinth, Some("magic"));
        let all = MOD_GENRES.iter().map(|g| g.id).collect::<Vec<_>>().join(",");
        assert_eq!(parse_genres(&all, Category::Mod).map(|v| v.len()), Some(MOD_GENRES.len()));
        assert!(Category::ALL.iter().all(|c| c.genres().len() <= MAX_GENRES));
        for c in Category::ALL {
            let ids: Vec<_> = c.genres().iter().map(|g| g.id).collect();
            let mut d = ids.clone();
            d.sort();
            d.dedup();
            assert_eq!(ids.len(), d.len(), "{c:?}");
            for g in c.genres() {
                assert!(g.modrinth.is_some() || g.hangar.is_some(), "{}", g.id);
                assert!(!g.id.contains(','));
            }
        }
    }
}
