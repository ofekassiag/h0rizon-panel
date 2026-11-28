//! Oracle Cloud: a network security group's ingress rules, signed by hand (Oracle has no Rust SDK).

pub mod nsg;
pub mod principal;
pub mod sign;

use std::sync::{Arc, Mutex};

use self::principal::{ApiKey, CredentialSource, InstancePrincipal};

/// Instance Principals tokens live for minutes and federation is slow, so one source is kept per region.
static INSTANCE: Mutex<Option<(String, Arc<InstancePrincipal>)>> = Mutex::new(None);

pub fn http() -> reqwest::Client {
    reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(30))
        .user_agent(concat!("h0rizon-panel/", env!("CARGO_PKG_VERSION")))
        .build()
        .unwrap_or_default()
}

/// The region from settings, else the instance metadata service.
pub async fn region(configured: Option<&str>) -> Result<String, anyhow::Error> {
    match configured {
        Some(r) => Ok(r.to_string()),
        None => principal::imds_region(&http(), principal::IMDS_BASE).await,
    }
}

pub fn credentials(auth: &str, region: &str) -> Result<Arc<dyn CredentialSource>, anyhow::Error> {
    match auth {
        "api_key" => Ok(Arc::new(ApiKey::from_env()?)),
        _ => {
            let mut slot = INSTANCE.lock().unwrap_or_else(|e| e.into_inner());
            if let Some((r, ip)) = slot.as_ref()
                && r == region
            {
                return Ok(ip.clone());
            }
            let ip = Arc::new(InstancePrincipal::new(http(), principal::IMDS_BASE, InstancePrincipal::auth_base_for(region)));
            *slot = Some((region.to_string(), ip.clone()));
            Ok(ip)
        }
    }
}

pub async fn provider(auth: &str, region: Option<&str>, nsg_id: &str) -> Result<nsg::OciNsg, anyhow::Error> {
    let region = self::region(region).await?;
    let creds = credentials(auth, &region)?;
    Ok(nsg::OciNsg::new(http(), nsg::iaas_base(&region), nsg_id.to_string(), creds))
}
