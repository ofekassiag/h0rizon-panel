//! Category registry (MARKETPLACE_PLAN.md §4: "categories are a code registry, not a table") and search sort.
//!
//! A category says which providers can list it and whether the panel can install it yet. Since v0.7 the install
//! engine handles every category except presets (v0.8).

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
        match self {
            // v0.7: the install engine handles every category but presets (v0.8)
            Self::Preset => InstallState::Planned,
            _ => InstallState::Supported,
        }
    }

    /// Provider ids that list this category. `local` = H0rizon's own listings (presets, v0.8; no route yet).
    /// CurseForge data packs are left out: the class id (6945) can't be verified without an API key.
    pub fn provider_ids(self) -> &'static [&'static str] {
        match self {
            Self::Plugin => &["modrinth", "hangar", "curseforge"],
            Self::Mod | Self::Resourcepack | Self::Modpack => &["modrinth", "curseforge"],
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
        assert_eq!(Category::Preset.install(), InstallState::Planned);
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
}
