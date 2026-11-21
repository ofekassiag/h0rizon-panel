#![allow(clippy::default_constructed_unit_structs)]
#![allow(unused_imports)]

use shared::extensions::{ConstructedExtension, distr::MetadataToml};
use std::sync::Arc;

pub fn list() -> Vec<ConstructedExtension> {
    vec![
        ConstructedExtension {
            metadata_toml: MetadataToml {
                package_name: "com.ofekassiag.h0rizon".to_string(),
                name: "H0rizon Panel".to_string(),
                panel_version: semver::VersionReq::parse(">=1.2.9").unwrap(),
                license_text: None,
            },
            package_name: "com.ofekassiag.h0rizon",
            description: "H0rizon Panel backend: Minecraft status, player history, player lookups, self-serve server creation with quotas, first-run setup retry, marketplace catalog (Modrinth, Hangar, CurseForge: search, project pages, authors, home, featured, security flags) and install engine (plans, dependency resolver, durable jobs with rollback, content manifests, updates, crash detective) and server presets (h0preset/1 manifests, create/replace/update with 3-way merges, save as preset, moderation queue) and community (reviews, reports, publisher profiles, collections) and extras (health score with history, notifications, creator follows, stop when empty, schedule run history, software build checks).",
            authors: &["ofekassiag"],
            version: semver::Version::parse("1.1.0").unwrap(),
            extension: Arc::new(com_ofekassiag_h0rizon::ExtensionStruct::default()),
        },
    ]
}
