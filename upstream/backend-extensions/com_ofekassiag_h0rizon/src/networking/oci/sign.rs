//! OCI request signing (HTTP Signatures, `version="1"`, rsa-sha256), as the OCI SDKs do it
//! [Verified: oci-go-sdk common/http_signer.go:69-70,339; oci-python-sdk signer.py]:
//! - GET/DELETE sign `date (request-target) host`;
//! - POST/PUT/PATCH also sign `content-length content-type x-content-sha256`, where `x-content-sha256` is
//!   base64(SHA-256(body));
//! - the federation call (`auth.<region>/v1/x509`) signs without `host` (common/auth/federation_client.go:378).

use base64::Engine;
use rsa::{Pkcs1v15Sign, RsaPrivateKey, pkcs1::DecodeRsaPrivateKey, pkcs8::DecodePrivateKey, sha2::Digest};

/// Headers to send with one request, `authorization` included, in a stable order.
pub type Headers = Vec<(&'static str, String)>;

pub struct Request<'a> {
    pub method: &'a str,
    /// The path plus query, e.g. `/20160918/networkSecurityGroups/ocid1...?page=x`.
    pub path_and_query: &'a str,
    pub host: &'a str,
    pub body: Option<&'a [u8]>,
    /// RFC 1123 GMT, e.g. `Thu, 05 Jan 2014 21:31:40 GMT`.
    pub date: &'a str,
    /// False for the federation endpoint only.
    pub sign_host: bool,
}

pub fn parse_private_key(pem: &str) -> Result<RsaPrivateKey, anyhow::Error> {
    RsaPrivateKey::from_pkcs8_pem(pem)
        .or_else(|_| RsaPrivateKey::from_pkcs1_pem(pem))
        .map_err(|_| anyhow::anyhow!("the private key isn't an RSA key in PEM (PKCS#8 or PKCS#1)"))
}

pub fn body_sha256(body: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(rsa::sha2::Sha256::digest(body))
}

/// The string that gets signed, and the header list that names its lines.
pub fn signing_string(req: &Request<'_>) -> (String, String, Headers) {
    let mut lines: Vec<String> = Vec::new();
    let mut names: Vec<&str> = Vec::new();
    let mut headers: Headers = Vec::new();

    lines.push(format!("date: {}", req.date));
    names.push("date");
    headers.push(("date", req.date.to_string()));

    lines.push(format!("(request-target): {} {}", req.method.to_ascii_lowercase(), req.path_and_query));
    names.push("(request-target)");

    if req.sign_host {
        lines.push(format!("host: {}", req.host));
        names.push("host");
    }

    let upper = req.method.to_ascii_uppercase();
    if matches!(upper.as_str(), "POST" | "PUT" | "PATCH") {
        let body = req.body.unwrap_or_default();
        let len = body.len().to_string();
        let sha = body_sha256(body);
        lines.push(format!("content-length: {len}"));
        lines.push("content-type: application/json".to_string());
        lines.push(format!("x-content-sha256: {sha}"));
        names.extend(["content-length", "content-type", "x-content-sha256"]);
        headers.push(("content-length", len));
        headers.push(("content-type", "application/json".to_string()));
        headers.push(("x-content-sha256", sha));
    }

    (lines.join("\n"), names.join(" "), headers)
}

/// Signs `req` and returns every header to send (date, body headers, authorization).
pub fn sign(req: &Request<'_>, key_id: &str, key: &RsaPrivateKey) -> Result<Headers, anyhow::Error> {
    let (to_sign, names, mut headers) = signing_string(req);
    let digest = rsa::sha2::Sha256::digest(to_sign.as_bytes());
    let signature = key
        .sign(Pkcs1v15Sign::new::<rsa::sha2::Sha256>(), &digest)
        .map_err(|e| anyhow::anyhow!("signing failed: {e}"))?;
    let signature = base64::engine::general_purpose::STANDARD.encode(signature);
    headers.push((
        "authorization",
        format!(
            "Signature version=\"1\",headers=\"{names}\",keyId=\"{key_id}\",algorithm=\"rsa-sha256\",signature=\"{signature}\""
        ),
    ));
    Ok(headers)
}

pub fn http_date(now: std::time::SystemTime) -> String {
    httpdate::fmt_http_date(now)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rsa::{RsaPublicKey, pkcs8::EncodePrivateKey};
    use std::sync::LazyLock;

    // one 2048-bit key for every test: generating keys is slow in debug builds
    static KEY: LazyLock<RsaPrivateKey> =
        LazyLock::new(|| RsaPrivateKey::new(&mut rand_core::OsRng, 2048).expect("key"));

    fn get() -> Request<'static> {
        Request {
            method: "GET",
            path_and_query: "/20160918/networkSecurityGroups/ocid1.nsg.oc1..x/securityRules?page=abc",
            host: "iaas.il-jerusalem-1.oraclecloud.com",
            body: None,
            date: "Thu, 05 Jan 2014 21:31:40 GMT",
            sign_host: true,
        }
    }

    #[test]
    fn get_signs_date_target_and_host_only() {
        let (s, names, headers) = signing_string(&get());
        assert_eq!(names, "date (request-target) host");
        assert_eq!(
            s,
            "date: Thu, 05 Jan 2014 21:31:40 GMT\n\
             (request-target): get /20160918/networkSecurityGroups/ocid1.nsg.oc1..x/securityRules?page=abc\n\
             host: iaas.il-jerusalem-1.oraclecloud.com"
        );
        assert_eq!(headers.len(), 1);
    }

    #[test]
    fn post_adds_body_headers() {
        let body = br#"{"securityRules":[]}"#;
        let req = Request { method: "POST", body: Some(body), ..get() };
        let (s, names, headers) = signing_string(&req);
        assert_eq!(names, "date (request-target) host content-length content-type x-content-sha256");
        assert!(s.ends_with(&format!(
            "content-length: {}\ncontent-type: application/json\nx-content-sha256: {}",
            body.len(),
            body_sha256(body)
        )));
        assert!(headers.iter().any(|(k, v)| *k == "content-length" && v == "20"));
    }

    #[test]
    fn federation_skips_host() {
        let req = Request { method: "POST", sign_host: false, body: Some(b"{}"), ..get() };
        let (_, names, _) = signing_string(&req);
        assert_eq!(names, "date (request-target) content-length content-type x-content-sha256");
    }

    #[test]
    fn body_hash_is_base64_sha256() {
        // sha256("") = e3b0c442...; base64 of it is the well-known value below
        assert_eq!(body_sha256(b""), "47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=");
    }

    #[test]
    fn signature_verifies_with_the_public_key() {
        let headers = sign(&get(), "ST$token", &KEY).unwrap();
        let auth = &headers.iter().find(|(k, _)| *k == "authorization").unwrap().1;
        assert!(auth.starts_with(
            "Signature version=\"1\",headers=\"date (request-target) host\",keyId=\"ST$token\",algorithm=\"rsa-sha256\",signature=\""
        ));
        let sig = auth.rsplit("signature=\"").next().unwrap().trim_end_matches('"');
        let sig = base64::engine::general_purpose::STANDARD.decode(sig).unwrap();
        let (to_sign, _, _) = signing_string(&get());
        let digest = rsa::sha2::Sha256::digest(to_sign.as_bytes());
        RsaPublicKey::from(&*KEY)
            .verify(Pkcs1v15Sign::new::<rsa::sha2::Sha256>(), &digest, &sig)
            .expect("signature verifies");
    }

    #[test]
    fn reads_pkcs8_and_rejects_garbage() {
        let pem = KEY.to_pkcs8_pem(rsa::pkcs8::LineEnding::LF).unwrap();
        assert!(parse_private_key(&pem).is_ok());
        assert!(parse_private_key("-----BEGIN NOTHING-----").is_err());
    }
}
