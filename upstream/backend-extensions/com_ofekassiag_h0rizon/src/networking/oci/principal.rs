//! Who the panel is to OCI. Two sources, picked in Networking settings:
//! - **Instance Principals** (default): no secret anywhere. The VM's identity certificate comes from the instance
//!   metadata service and is exchanged for a short-lived security token
//!   [Verified: oci-go-sdk common/auth/instance_principal_key_provider.go:19, utils.go:26,59-77,
//!   federation_client.go:378-406,527-556,690-701]:
//!   1. IMDS v2 (`http://169.254.169.254/opc/v2`, header `Authorization: Bearer Oracle`): `/identity/cert.pem`,
//!      `/identity/key.pem`, `/identity/intermediate.pem`.
//!   2. A fresh 2048-bit session key pair.
//!   3. `POST https://auth.<region>.oraclecloud.com/v1/x509` `{certificate, publicKey, intermediateCertificates,
//!      fingerprintAlgorithm: "SHA256"}` (PEM bodies without the BEGIN/END lines and newlines), signed with the leaf
//!      key, keyId `<tenancy>/fed-x509-sha256/<sha256 fingerprint, lowercase hex, colon-separated>`, where the tenancy
//!      is the leaf certificate's subject attribute starting `opc-tenant:`.
//!   4. The answer `{token}` is a JWT; API calls are signed with the session key and keyId `ST$<token>`. It is
//!      refreshed a minute before its `exp`, and at once after any 401.
//! - **API key**: for a panel outside OCI. Read from the panel's environment only (`H0_OCI_TENANCY`, `H0_OCI_USER`,
//!   `H0_OCI_FINGERPRINT`, `H0_OCI_KEY_FILE`), never the database or the browser; keyId `<tenancy>/<user>/<fingerprint>`.

use base64::Engine;
use rsa::{RsaPrivateKey, RsaPublicKey, pkcs8::EncodePublicKey};
use std::{
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use super::sign;

pub const IMDS_BASE: &str = "http://169.254.169.254/opc/v2";

#[derive(Clone)]
pub struct Credentials {
    pub key_id: String,
    pub key: Arc<RsaPrivateKey>,
}

#[async_trait::async_trait]
pub trait CredentialSource: Send + Sync {
    async fn get(&self) -> Result<Credentials, anyhow::Error>;
    /// Forget a cached token (after a 401).
    async fn invalidate(&self);
    fn method(&self) -> &'static str;
}

pub async fn imds_get(http: &reqwest::Client, base: &str, path: &str) -> Result<String, anyhow::Error> {
    let res = http
        .get(format!("{base}{path}"))
        .header("Authorization", "Bearer Oracle")
        .timeout(Duration::from_secs(5))
        .send()
        .await
        .map_err(|e| anyhow::anyhow!("the instance metadata service didn't answer ({e}); is the panel running on OCI?"))?;
    if !res.status().is_success() {
        anyhow::bail!("the instance metadata service answered {} for {path}", res.status().as_u16());
    }
    Ok(res.text().await?)
}

/// The region this VM runs in, e.g. `il-jerusalem-1`.
pub async fn imds_region(http: &reqwest::Client, base: &str) -> Result<String, anyhow::Error> {
    let region = imds_get(http, base, "/instance/canonicalRegionName").await?;
    let region = region.trim().to_string();
    if !valid_region(&region) {
        anyhow::bail!("the instance metadata service gave an unexpected region");
    }
    Ok(region)
}

pub fn valid_region(r: &str) -> bool {
    let parts: Vec<&str> = r.split('-').collect();
    parts.len() >= 3
        && parts.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit()))
        && parts.last().is_some_and(|p| p.chars().all(|c| c.is_ascii_digit()))
        && r.len() <= 40
}

/// PEM without its BEGIN/END lines and line breaks: the form the federation endpoint wants.
pub fn sanitize_pem(pem: &str) -> String {
    pem.lines().filter(|l| !l.starts_with("-----")).map(str::trim).collect::<String>()
}

pub fn fingerprint_sha256(der: &[u8]) -> String {
    use rsa::sha2::Digest;
    rsa::sha2::Sha256::digest(der).iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(":")
}

/// The `opc-tenant:` value in the certificate's subject.
pub fn tenancy_from_cert(der: &[u8]) -> Result<String, anyhow::Error> {
    let (_, cert) = x509_parser::parse_x509_certificate(der)
        .map_err(|_| anyhow::anyhow!("the instance certificate couldn't be read"))?;
    for attr in cert.subject().iter_attributes() {
        if let Ok(v) = attr.as_str()
            && let Some(t) = v.strip_prefix("opc-tenant:")
        {
            return Ok(t.to_string());
        }
    }
    anyhow::bail!("the instance certificate names no tenancy (no opc-tenant: attribute)")
}

/// The `exp` claim of a JWT, without checking its signature (OCI checks it; we only need to know when to refresh).
pub fn jwt_exp(token: &str) -> Option<u64> {
    let payload = token.split('.').nth(1)?;
    let bytes = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(payload.trim_end_matches('=')).ok()?;
    serde_json::from_slice::<serde_json::Value>(&bytes).ok()?.get("exp")?.as_u64()
}

struct Cached {
    creds: Credentials,
    refresh_at: SystemTime,
}

pub struct InstancePrincipal {
    http: reqwest::Client,
    imds_base: String,
    /// `https://auth.<region>.oraclecloud.com` (a local stub in tests).
    auth_base: String,
    cache: tokio::sync::Mutex<Option<Cached>>,
}

impl InstancePrincipal {
    pub fn new(http: reqwest::Client, imds_base: impl Into<String>, auth_base: impl Into<String>) -> Self {
        Self { http, imds_base: imds_base.into(), auth_base: auth_base.into(), cache: tokio::sync::Mutex::new(None) }
    }

    pub fn auth_base_for(region: &str) -> String {
        format!("https://auth.{region}.oraclecloud.com")
    }

    async fn federate(&self) -> Result<Cached, anyhow::Error> {
        let cert_pem = imds_get(&self.http, &self.imds_base, "/identity/cert.pem").await?;
        let key_pem = imds_get(&self.http, &self.imds_base, "/identity/key.pem").await?;
        let inter_pem = imds_get(&self.http, &self.imds_base, "/identity/intermediate.pem").await?;

        let der = pem::parse(cert_pem.as_bytes())
            .map_err(|_| anyhow::anyhow!("the instance certificate isn't PEM"))?
            .into_contents();
        let tenancy = tenancy_from_cert(&der)?;
        let leaf_key = sign::parse_private_key(&key_pem)?;

        let session = tokio::task::spawn_blocking(|| RsaPrivateKey::new(&mut rand_core::OsRng, 2048)).await??;
        let public_pem = RsaPublicKey::from(&session)
            .to_public_key_pem(rsa::pkcs8::LineEnding::LF)
            .map_err(|e| anyhow::anyhow!("couldn't encode the session key: {e}"))?;

        let body = serde_json::to_vec(&serde_json::json!({
            "certificate": sanitize_pem(&cert_pem),
            "publicKey": sanitize_pem(&public_pem),
            "intermediateCertificates": [sanitize_pem(&inter_pem)],
            "fingerprintAlgorithm": "SHA256",
        }))?;
        let url = reqwest::Url::parse(&format!("{}/v1/x509", self.auth_base))?;
        let host = host_header(&url);
        let date = sign::http_date(SystemTime::now());
        let headers = sign::sign(
            &sign::Request {
                method: "POST",
                path_and_query: &path_and_query(&url),
                host: &host,
                body: Some(&body),
                date: &date,
                sign_host: false,
            },
            &format!("{tenancy}/fed-x509-sha256/{}", fingerprint_sha256(&der)),
            &leaf_key,
        )?;
        let mut req = self.http.post(url).body(body).timeout(Duration::from_secs(15));
        for (k, v) in headers {
            req = req.header(k, v);
        }
        let res = req.send().await.map_err(|e| anyhow::anyhow!("the OCI auth service didn't answer ({e})"))?;
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        if !status.is_success() {
            anyhow::bail!(
                "OCI refused the instance's identity ({}): {}. Check the dynamic group matches this instance.",
                status.as_u16(),
                super::nsg::error_message(&text)
            );
        }
        let token = serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| v.get("token").and_then(|t| t.as_str()).map(str::to_string))
            .ok_or_else(|| anyhow::anyhow!("the OCI auth service answered without a token"))?;
        let now = SystemTime::now();
        let refresh_at = jwt_exp(&token)
            .map(|exp| UNIX_EPOCH + Duration::from_secs(exp.saturating_sub(60)))
            .filter(|t| *t > now)
            .unwrap_or(now + Duration::from_secs(300));
        Ok(Cached { creds: Credentials { key_id: format!("ST${token}"), key: Arc::new(session) }, refresh_at })
    }
}

#[async_trait::async_trait]
impl CredentialSource for InstancePrincipal {
    async fn get(&self) -> Result<Credentials, anyhow::Error> {
        let mut cache = self.cache.lock().await;
        if let Some(c) = cache.as_ref()
            && SystemTime::now() < c.refresh_at
        {
            return Ok(c.creds.clone());
        }
        let fresh = self.federate().await?;
        let creds = fresh.creds.clone();
        *cache = Some(fresh);
        Ok(creds)
    }

    async fn invalidate(&self) {
        *self.cache.lock().await = None;
    }

    fn method(&self) -> &'static str {
        "instance_principal"
    }
}

pub struct ApiKey {
    creds: Credentials,
}

impl ApiKey {
    /// From the panel's environment. The error names the missing variable, never a value.
    pub fn from_env() -> Result<Self, anyhow::Error> {
        let var = |k: &str| std::env::var(k).ok().filter(|v| !v.trim().is_empty()).ok_or_else(|| anyhow::anyhow!("{k} isn't set in the panel's environment"));
        let (tenancy, user, fingerprint, file) =
            (var("H0_OCI_TENANCY")?, var("H0_OCI_USER")?, var("H0_OCI_FINGERPRINT")?, var("H0_OCI_KEY_FILE")?);
        let pem = std::fs::read_to_string(file.trim()).map_err(|_| anyhow::anyhow!("H0_OCI_KEY_FILE can't be read"))?;
        Ok(Self {
            creds: Credentials {
                key_id: format!("{}/{}/{}", tenancy.trim(), user.trim(), fingerprint.trim()),
                key: Arc::new(sign::parse_private_key(&pem)?),
            },
        })
    }
}

#[async_trait::async_trait]
impl CredentialSource for ApiKey {
    async fn get(&self) -> Result<Credentials, anyhow::Error> {
        Ok(self.creds.clone())
    }
    async fn invalidate(&self) {}
    fn method(&self) -> &'static str {
        "api_key"
    }
}

/// `host[:port]` as reqwest sends it in the Host header.
pub fn host_header(url: &reqwest::Url) -> String {
    match (url.host_str(), url.port()) {
        (Some(h), Some(p)) => format!("{h}:{p}"),
        (Some(h), None) => h.to_string(),
        _ => String::new(),
    }
}

pub fn path_and_query(url: &reqwest::Url) -> String {
    match url.query() {
        Some(q) => format!("{}?{q}", url.path()),
        None => url.path().to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn regions() {
        assert!(valid_region("us-gov-ashburn-1"));
        assert!(valid_region("il-jerusalem-1"));
        assert!(valid_region("us-ashburn-1"));
        assert!(!valid_region("il-jerusalem"));
        assert!(!valid_region("IL-jerusalem-1"));
        assert!(!valid_region("il-jerusalem-1/../x"));
        assert!(!valid_region("mtz"));
    }

    #[test]
    fn pem_is_flattened() {
        let pem = "-----BEGIN CERTIFICATE-----\nAAAA\nBBBB\n-----END CERTIFICATE-----\n";
        assert_eq!(sanitize_pem(pem), "AAAABBBB");
    }

    #[test]
    fn fingerprint_format() {
        let fp = fingerprint_sha256(b"");
        assert!(fp.starts_with("e3:b0:c4:42"));
        assert_eq!(fp.len(), 32 * 3 - 1);
    }

    #[test]
    fn jwt_exp_reads_the_claim() {
        let payload = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(br#"{"exp":1700000000,"sub":"x"}"#);
        assert_eq!(jwt_exp(&format!("e30.{payload}.sig")), Some(1_700_000_000));
        assert_eq!(jwt_exp("not-a-jwt"), None);
    }

    #[test]
    fn host_and_path() {
        let u = reqwest::Url::parse("http://127.0.0.1:8123/20160918/x?page=a%2Bb").unwrap();
        assert_eq!(host_header(&u), "127.0.0.1:8123");
        assert_eq!(path_and_query(&u), "/20160918/x?page=a%2Bb");
        let u = reqwest::Url::parse("https://iaas.il-jerusalem-1.oraclecloud.com/20160918/x").unwrap();
        assert_eq!(host_header(&u), "iaas.il-jerusalem-1.oraclecloud.com");
    }
}
