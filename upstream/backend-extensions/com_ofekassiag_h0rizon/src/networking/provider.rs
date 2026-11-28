//! The seam between the panel and a cloud firewall. OCI is the only provider today; another cloud implements this
//! trait and gets pools, exceptions, reconcile and the admin page for free.

use serde::Serialize;
use utoipa::ToSchema;

/// The ownership tag written into a rule's description. The uuid is the `h0_firewall_rules` row.
pub const TAG_PREFIX: &str = "h0rizon:";

pub fn tag(uuid: uuid::Uuid) -> String {
    format!("{TAG_PREFIX}{uuid}")
}

/// The ledger uuid in a description, only when the description is exactly our tag.
pub fn parse_tag(description: Option<&str>) -> Option<uuid::Uuid> {
    let d = description?;
    // uuid parsing also takes braced, urn: and unhyphenated forms: only our exact spelling counts
    d.strip_prefix(TAG_PREFIX).and_then(|u| uuid::Uuid::parse_str(u).ok()).filter(|u| tag(*u) == d)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum Protocol {
    Tcp,
    Udp,
}

impl Protocol {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Tcp => "tcp",
            Self::Udp => "udp",
        }
    }
    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "tcp" => Some(Self::Tcp),
            "udp" => Some(Self::Udp),
            _ => None,
        }
    }
}

/// An ingress rule the panel wants open: `protocol` on `port_start..=port_end` from `source_cidr`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RuleSpec {
    pub tag: uuid::Uuid,
    pub protocol: Protocol,
    pub port_start: u16,
    pub port_end: u16,
    pub source_cidr: String,
}

/// A rule as the cloud reports it (ingress only).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RemoteRule {
    pub id: String,
    pub description: Option<String>,
    pub protocol: Option<Protocol>,
    pub port_start: Option<u16>,
    pub port_end: Option<u16>,
    pub source: Option<String>,
}

#[derive(Serialize, ToSchema, Clone, Debug)]
pub struct CheckStep {
    pub name: &'static str,
    pub ok: bool,
    pub detail: String,
}

#[async_trait::async_trait]
pub trait FirewallProvider: Send + Sync {
    fn name(&self) -> &'static str;
    /// Read-only: can we sign in, does the target exist, can we list its rules.
    async fn check(&self) -> Vec<CheckStep>;
    /// Every ingress rule on the target, ours and others'.
    async fn list(&self) -> Result<Vec<RemoteRule>, anyhow::Error>;
    /// Adds the rules; returns what the cloud created.
    async fn add(&self, rules: &[RuleSpec]) -> Result<Vec<RemoteRule>, anyhow::Error>;
    /// Removes rules by the cloud's id. Callers only pass ids of rules carrying a tag the ledger owns.
    async fn remove(&self, ids: &[String]) -> Result<(), anyhow::Error>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tags_round_trip_and_reject_lookalikes() {
        let u = uuid::Uuid::new_v4();
        assert_eq!(parse_tag(Some(&tag(u))), Some(u));
        assert_eq!(parse_tag(Some("h0rizon:not-a-uuid")), None);
        assert_eq!(parse_tag(Some(&format!("{} extra", tag(u)))), None);
        assert_eq!(parse_tag(Some(&format!("x{}", tag(u)))), None);
        assert_eq!(parse_tag(Some("Minecraft")), None);
        assert_eq!(parse_tag(Some(&format!("h0rizon:{{{u}}}"))), None);
        assert_eq!(parse_tag(Some(&format!("h0rizon:urn:uuid:{u}"))), None);
        assert_eq!(parse_tag(Some(&format!("h0rizon:{}", u.simple()))), None);
        assert_eq!(parse_tag(Some(&format!("h0rizon:{}", u.to_string().to_uppercase()))), None);
        assert_eq!(parse_tag(None), None);
    }
}
