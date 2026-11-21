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
            description: com_ofekassiag_h0rizon::DESCRIPTION,
            authors: &["ofekassiag"],
            version: semver::Version::parse(com_ofekassiag_h0rizon::VERSION).unwrap(),
            extension: Arc::new(com_ofekassiag_h0rizon::ExtensionStruct::default()),
        },
    ]
}
