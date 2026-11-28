//! OCI Core Services: one network security group's ingress rules
//! [Verified: oci-go-sdk core/core_virtualnetwork_client.go:79,558,10026,14047,16359;
//! add_network_security_group_security_rules_details.go:30-33; remove_..._details.go:31; add_security_rule_details.go;
//! security_rule.go; tcp_options.go; port_range.go; list_..._request_response.go:32-37,113-117]:
//! - host `https://iaas.<region>.oraclecloud.com`, API version `20160918`;
//! - `GET /networkSecurityGroups/{id}` → `{id, displayName, vcnId, lifecycleState, ...}`;
//! - `GET /networkSecurityGroups/{id}/securityRules?direction=INGRESS[&page=]` → `[SecurityRule]`, next page in the
//!   `opc-next-page` header;
//! - `POST .../actions/addSecurityRules {securityRules: [AddSecurityRuleDetails]}` (25 at most) → `{securityRules}`;
//! - `POST .../actions/removeSecurityRules {securityRuleIds: [..]}`.
//!
//! 429, 5xx and network errors are retried with backoff; a 401 refreshes the token once.

use serde::Deserialize;
use std::{sync::Arc, time::Duration};

use super::{
    principal::{self, CredentialSource},
    sign,
};
use crate::networking::provider::{CheckStep, FirewallProvider, Protocol, RemoteRule, RuleSpec, tag};

pub const API: &str = "/20160918";
/// Rules per add or remove call [Verified: add_network_security_group_security_rules_details.go:30].
pub const BATCH: usize = 25;
const ATTEMPTS: u32 = 4;

pub fn iaas_base(region: &str) -> String {
    format!("https://iaas.{region}.oraclecloud.com")
}

#[derive(Debug)]
pub struct OciError {
    pub status: u16,
    pub message: String,
}

impl std::fmt::Display for OciError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let hint = match self.status {
            401 => " (the panel couldn't sign in to OCI)",
            403 | 404 => " (the NSG doesn't exist, or the policy doesn't let the panel manage it)",
            409 => " (OCI refused the change; the NSG may be full: 120 rules at most)",
            429 => " (OCI is rate-limiting the panel; it will try again)",
            _ => "",
        };
        write!(f, "OCI answered {}: {}{hint}", self.status, self.message)
    }
}

impl std::error::Error for OciError {}

/// OCI's `{code, message}` error body as one line, without echoing anything else.
pub fn error_message(body: &str) -> String {
    let v: serde_json::Value = serde_json::from_str(body).unwrap_or_default();
    let code = v.get("code").and_then(|c| c.as_str()).unwrap_or("");
    let msg = v.get("message").and_then(|c| c.as_str()).unwrap_or("");
    let s = match (code.is_empty(), msg.is_empty()) {
        (false, false) => format!("{code}: {msg}"),
        (false, true) => code.to_string(),
        (true, false) => msg.to_string(),
        (true, true) => "no details".to_string(),
    };
    s.chars().take(300).collect()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PortRange {
    min: u16,
    max: u16,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PortOptions {
    destination_port_range: Option<PortRange>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SecurityRule {
    id: Option<String>,
    description: Option<String>,
    direction: Option<String>,
    protocol: Option<String>,
    source: Option<String>,
    tcp_options: Option<PortOptions>,
    udp_options: Option<PortOptions>,
}

impl SecurityRule {
    fn into_remote(self) -> Option<RemoteRule> {
        if self.direction.as_deref() != Some("INGRESS") {
            return None;
        }
        let (protocol, range) = match self.protocol.as_deref() {
            Some("6") => (Some(Protocol::Tcp), self.tcp_options.and_then(|o| o.destination_port_range)),
            Some("17") => (Some(Protocol::Udp), self.udp_options.and_then(|o| o.destination_port_range)),
            _ => (None, None),
        };
        Some(RemoteRule {
            id: self.id?,
            description: self.description,
            protocol,
            port_start: range.as_ref().map(|r| r.min),
            port_end: range.as_ref().map(|r| r.max),
            source: self.source,
        })
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Nsg {
    display_name: Option<String>,
    lifecycle_state: Option<String>,
}

pub fn add_details(r: &RuleSpec) -> serde_json::Value {
    let range = serde_json::json!({ "destinationPortRange": { "min": r.port_start, "max": r.port_end } });
    let mut v = serde_json::json!({
        "direction": "INGRESS",
        "protocol": match r.protocol { Protocol::Tcp => "6", Protocol::Udp => "17" },
        "source": r.source_cidr,
        "sourceType": "CIDR_BLOCK",
        "isStateless": false,
        "description": tag(r.tag),
    });
    v[match r.protocol {
        Protocol::Tcp => "tcpOptions",
        Protocol::Udp => "udpOptions",
    }] = range;
    v
}

pub struct OciNsg {
    http: reqwest::Client,
    base: String,
    nsg_id: String,
    creds: Arc<dyn CredentialSource>,
    backoff: Duration,
}

impl OciNsg {
    pub fn new(http: reqwest::Client, base: String, nsg_id: String, creds: Arc<dyn CredentialSource>) -> Self {
        Self { http, base, nsg_id, creds, backoff: Duration::from_secs(1) }
    }

    #[cfg(test)]
    fn with_backoff(mut self, d: Duration) -> Self {
        self.backoff = d;
        self
    }

    async fn call(
        &self,
        method: reqwest::Method,
        url: reqwest::Url,
        body: Option<Vec<u8>>,
        // false for addSecurityRules: a lost answer to a 5xx or timeout may still have created the rules, so only a
        // 429 (refused before any work) is retried; the next sync re-lists and adds what is really missing
        idempotent: bool,
    ) -> Result<(reqwest::header::HeaderMap, String), anyhow::Error> {
        let mut reauthed = false;
        let mut attempt = 0;
        loop {
            attempt += 1;
            let creds = self.creds.get().await?;
            let date = sign::http_date(std::time::SystemTime::now());
            let headers = sign::sign(
                &sign::Request {
                    method: method.as_str(),
                    path_and_query: &principal::path_and_query(&url),
                    host: &principal::host_header(&url),
                    body: body.as_deref(),
                    date: &date,
                    sign_host: true,
                },
                &creds.key_id,
                &creds.key,
            )?;
            let mut req = self.http.request(method.clone(), url.clone()).timeout(Duration::from_secs(20));
            for (k, v) in headers {
                req = req.header(k, v);
            }
            if let Some(b) = &body {
                req = req.body(b.clone());
            }
            let retry_after = match req.send().await {
                Ok(res) => {
                    let status = res.status().as_u16();
                    let headers = res.headers().clone();
                    let text = res.text().await.unwrap_or_default();
                    if (200..300).contains(&status) {
                        return Ok((headers, text));
                    }
                    if status == 401 && !reauthed {
                        reauthed = true;
                        self.creds.invalidate().await;
                        attempt -= 1;
                        continue;
                    }
                    let err = OciError { status, message: error_message(&text) };
                    if !(status == 429 || (idempotent && status >= 500)) || attempt >= ATTEMPTS {
                        return Err(err.into());
                    }
                    headers
                        .get("retry-after")
                        .and_then(|v| v.to_str().ok())
                        .and_then(|v| v.parse::<u64>().ok())
                        .map(|s| Duration::from_secs(s.min(30)))
                }
                Err(e) => {
                    if !idempotent || attempt >= ATTEMPTS {
                        anyhow::bail!("OCI didn't answer ({})", if e.is_timeout() { "timed out" } else { "network error" });
                    }
                    None
                }
            };
            let jitter = Duration::from_millis(u64::from(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().subsec_millis() % 250));
            tokio::time::sleep(retry_after.unwrap_or(self.backoff * 2u32.pow(attempt - 1)) + jitter).await;
        }
    }

    fn url(&self, rest: &str) -> Result<reqwest::Url, anyhow::Error> {
        Ok(reqwest::Url::parse(&format!("{}{API}/networkSecurityGroups/{}{rest}", self.base, self.nsg_id))?)
    }

    async fn get_nsg(&self) -> Result<Nsg, anyhow::Error> {
        let (_, text) = self.call(reqwest::Method::GET, self.url("")?, None, true).await?;
        Ok(serde_json::from_str(&text)?)
    }
}

#[async_trait::async_trait]
impl FirewallProvider for OciNsg {
    fn name(&self) -> &'static str {
        "oci"
    }

    async fn check(&self) -> Vec<CheckStep> {
        let mut steps = Vec::new();
        match self.creds.get().await {
            Ok(_) => steps.push(CheckStep {
                name: "Sign in",
                ok: true,
                detail: match self.creds.method() {
                    "instance_principal" => "Signed in as this instance (Instance Principals).".into(),
                    _ => "Using the API key from the panel's environment.".into(),
                },
            }),
            Err(e) => {
                steps.push(CheckStep { name: "Sign in", ok: false, detail: e.to_string() });
                return steps;
            }
        }
        match self.get_nsg().await {
            Ok(nsg) => {
                let state = nsg.lifecycle_state.unwrap_or_default();
                steps.push(CheckStep {
                    name: "Network security group",
                    ok: state == "AVAILABLE",
                    detail: format!("{} is {}", nsg.display_name.unwrap_or_else(|| "The NSG".into()), state.to_lowercase()),
                });
                if state != "AVAILABLE" {
                    return steps;
                }
            }
            Err(e) => {
                steps.push(CheckStep { name: "Network security group", ok: false, detail: e.to_string() });
                return steps;
            }
        }
        match self.list().await {
            Ok(rules) => {
                let ours = rules.iter().filter(|r| crate::networking::provider::parse_tag(r.description.as_deref()).is_some()).count();
                steps.push(CheckStep {
                    name: "Read rules",
                    ok: true,
                    detail: format!("{} ingress rules, {ours} tagged by H0rizon", rules.len()),
                });
            }
            Err(e) => steps.push(CheckStep { name: "Read rules", ok: false, detail: e.to_string() }),
        }
        steps
    }

    async fn list(&self) -> Result<Vec<RemoteRule>, anyhow::Error> {
        let mut out = Vec::new();
        let mut page: Option<String> = None;
        for _ in 0..50 {
            let mut url = self.url("/securityRules")?;
            {
                let mut q = url.query_pairs_mut();
                q.append_pair("direction", "INGRESS");
                q.append_pair("limit", "100");
                if let Some(p) = &page {
                    q.append_pair("page", p);
                }
            }
            let (headers, text) = self.call(reqwest::Method::GET, url, None, true).await?;
            let rules: Vec<SecurityRule> = serde_json::from_str(&text)?;
            out.extend(rules.into_iter().filter_map(SecurityRule::into_remote));
            page = headers.get("opc-next-page").and_then(|v| v.to_str().ok()).map(str::to_string);
            if page.is_none() {
                return Ok(out);
            }
        }
        anyhow::bail!("the NSG's rule list didn't end after 50 pages")
    }

    async fn add(&self, rules: &[RuleSpec]) -> Result<Vec<RemoteRule>, anyhow::Error> {
        let mut out = Vec::new();
        for chunk in rules.chunks(BATCH) {
            let body = serde_json::to_vec(&serde_json::json!({
                "securityRules": chunk.iter().map(add_details).collect::<Vec<_>>(),
            }))?;
            let (_, text) = self.call(reqwest::Method::POST, self.url("/actions/addSecurityRules")?, Some(body), false).await?;
            #[derive(Deserialize)]
            #[serde(rename_all = "camelCase")]
            struct Added {
                #[serde(default)]
                security_rules: Vec<SecurityRule>,
            }
            let added: Added = serde_json::from_str(&text).unwrap_or(Added { security_rules: Vec::new() });
            out.extend(added.security_rules.into_iter().filter_map(SecurityRule::into_remote));
        }
        Ok(out)
    }

    async fn remove(&self, ids: &[String]) -> Result<(), anyhow::Error> {
        for chunk in ids.chunks(BATCH) {
            let body = serde_json::to_vec(&serde_json::json!({ "securityRuleIds": chunk }))?;
            self.call(reqwest::Method::POST, self.url("/actions/removeSecurityRules")?, Some(body), true).await?;
        }
        Ok(())
    }
}

#[cfg(test)]
pub mod tests {
    //! A local stand-in for OCI: an axum server that checks every request is signed and answers like the NSG API.
    use super::*;
    use crate::networking::oci::principal::Credentials;
    use axum::{
        Json, Router,
        extract::{Path, Query, State as AxState},
        http::{HeaderMap, StatusCode},
        response::IntoResponse,
        routing::{get, post},
    };
    use rsa::RsaPrivateKey;
    use std::{
        collections::HashMap,
        sync::{
            LazyLock, Mutex,
            atomic::{AtomicUsize, Ordering},
        },
    };

    static KEY: LazyLock<Arc<RsaPrivateKey>> =
        LazyLock::new(|| Arc::new(RsaPrivateKey::new(&mut rand_core::OsRng, 2048).expect("key")));

    pub struct FixedCreds {
        pub invalidated: AtomicUsize,
    }
    #[async_trait::async_trait]
    impl CredentialSource for FixedCreds {
        async fn get(&self) -> Result<Credentials, anyhow::Error> {
            Ok(Credentials { key_id: "ST$test".into(), key: KEY.clone() })
        }
        async fn invalidate(&self) {
            self.invalidated.fetch_add(1, Ordering::SeqCst);
        }
        fn method(&self) -> &'static str {
            "instance_principal"
        }
    }

    #[derive(Default)]
    pub struct Stub {
        pub rules: Mutex<Vec<serde_json::Value>>,
        /// Statuses to answer before behaving: e.g. [429, 503] then OK.
        pub fail_first: Mutex<Vec<u16>>,
        pub calls: AtomicUsize,
        pub page_size: usize,
    }

    fn signed(h: &HeaderMap) -> bool {
        h.get("authorization")
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.starts_with("Signature version=\"1\"") && v.contains("keyId=\"ST$test\""))
            && h.contains_key("date")
    }

    fn gate(s: &Stub, h: &HeaderMap) -> Option<axum::response::Response> {
        s.calls.fetch_add(1, Ordering::SeqCst);
        if !signed(h) {
            return Some((StatusCode::UNAUTHORIZED, Json(serde_json::json!({"code":"NotAuthenticated","message":"no"}))).into_response());
        }
        let mut f = s.fail_first.lock().unwrap();
        if !f.is_empty() {
            let code = f.remove(0);
            return Some((StatusCode::from_u16(code).unwrap(), Json(serde_json::json!({"code":"TooMany","message":"slow down"}))).into_response());
        }
        None
    }

    async fn nsg(AxState(s): AxState<Arc<Stub>>, h: HeaderMap, Path(_id): Path<String>) -> axum::response::Response {
        if let Some(r) = gate(&s, &h) {
            return r;
        }
        Json(serde_json::json!({"id":"ocid1.networksecuritygroup.oc1.x.y","displayName":"h0rizon-game","lifecycleState":"AVAILABLE","vcnId":"v"})).into_response()
    }

    async fn list(
        AxState(s): AxState<Arc<Stub>>,
        h: HeaderMap,
        Path(_id): Path<String>,
        Query(q): Query<HashMap<String, String>>,
    ) -> axum::response::Response {
        if let Some(r) = gate(&s, &h) {
            return r;
        }
        let rules = s.rules.lock().unwrap().clone();
        let size = if s.page_size == 0 { usize::MAX } else { s.page_size };
        let start: usize = q.get("page").and_then(|p| p.parse().ok()).unwrap_or(0);
        let page: Vec<_> = rules.iter().skip(start).take(size).cloned().collect();
        let mut headers = HeaderMap::new();
        if start.saturating_add(size) < rules.len() {
            headers.insert("opc-next-page", (start + size).to_string().parse().unwrap());
        }
        (headers, Json(page)).into_response()
    }

    async fn add(AxState(s): AxState<Arc<Stub>>, h: HeaderMap, Path(_id): Path<String>, Json(b): Json<serde_json::Value>) -> axum::response::Response {
        if let Some(r) = gate(&s, &h) {
            return r;
        }
        let mut rules = s.rules.lock().unwrap();
        let new = b["securityRules"].as_array().cloned().unwrap_or_default();
        if new.len() > BATCH || rules.len() + new.len() > 120 {
            return (StatusCode::BAD_REQUEST, Json(serde_json::json!({"code":"LimitExceeded","message":"too many rules"}))).into_response();
        }
        let mut created = Vec::new();
        for mut r in new {
            r["id"] = serde_json::json!(format!("rule{}", s.calls.load(Ordering::SeqCst) * 1000 + rules.len()));
            rules.push(r.clone());
            created.push(r);
        }
        Json(serde_json::json!({ "securityRules": created })).into_response()
    }

    async fn remove(AxState(s): AxState<Arc<Stub>>, h: HeaderMap, Path(_id): Path<String>, Json(b): Json<serde_json::Value>) -> axum::response::Response {
        if let Some(r) = gate(&s, &h) {
            return r;
        }
        let ids: Vec<String> = b["securityRuleIds"].as_array().cloned().unwrap_or_default().into_iter().filter_map(|v| v.as_str().map(str::to_string)).collect();
        s.rules.lock().unwrap().retain(|r| !ids.iter().any(|i| r["id"] == *i));
        StatusCode::OK.into_response()
    }

    pub async fn serve(stub: Arc<Stub>) -> String {
        let app = Router::new()
            .route("/20160918/networkSecurityGroups/{id}", get(nsg))
            .route("/20160918/networkSecurityGroups/{id}/securityRules", get(list))
            .route("/20160918/networkSecurityGroups/{id}/actions/addSecurityRules", post(add))
            .route("/20160918/networkSecurityGroups/{id}/actions/removeSecurityRules", post(remove))
            .with_state(stub);
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.ok() });
        format!("http://{addr}")
    }

    pub fn client(base: String) -> (OciNsg, Arc<FixedCreds>) {
        let creds = Arc::new(FixedCreds { invalidated: AtomicUsize::new(0) });
        let nsg = OciNsg::new(reqwest::Client::new(), base, "ocid1.networksecuritygroup.oc1.x.y".into(), creds.clone())
            .with_backoff(Duration::from_millis(5));
        (nsg, creds)
    }

    pub fn spec(port: u16, p: Protocol) -> RuleSpec {
        RuleSpec { tag: uuid::Uuid::new_v4(), protocol: p, port_start: port, port_end: port, source_cidr: "0.0.0.0/0".into() }
    }

    #[test]
    fn add_details_shape() {
        let r = RuleSpec { tag: uuid::Uuid::nil(), protocol: Protocol::Udp, port_start: 20000, port_end: 30000, source_cidr: "0.0.0.0/0".into() };
        let v = add_details(&r);
        assert_eq!(v["protocol"], "17");
        assert_eq!(v["direction"], "INGRESS");
        assert_eq!(v["sourceType"], "CIDR_BLOCK");
        assert_eq!(v["isStateless"], false);
        assert_eq!(v["udpOptions"]["destinationPortRange"]["min"], 20000);
        assert_eq!(v["udpOptions"]["destinationPortRange"]["max"], 30000);
        assert!(v.get("tcpOptions").is_none());
        assert_eq!(v["description"], "h0rizon:00000000-0000-0000-0000-000000000000");
    }

    #[test]
    fn errors_are_one_line() {
        assert_eq!(error_message(r#"{"code":"NotAuthorizedOrNotFound","message":"nope"}"#), "NotAuthorizedOrNotFound: nope");
        assert_eq!(error_message("<html>"), "no details");
    }

    #[tokio::test]
    async fn add_list_remove_round_trip() {
        let stub = Arc::new(Stub { page_size: 2, ..Default::default() });
        stub.rules.lock().unwrap().push(serde_json::json!({"id":"ext1","direction":"INGRESS","protocol":"6","description":"ssh","tcpOptions":{"destinationPortRange":{"min":22,"max":22}}}));
        stub.rules.lock().unwrap().push(serde_json::json!({"id":"egress1","direction":"EGRESS","protocol":"all"}));
        let (nsg, _) = client(serve(stub.clone()).await);
        let specs = vec![spec(20000, Protocol::Tcp), spec(20000, Protocol::Udp), spec(20001, Protocol::Tcp)];
        let added = nsg.add(&specs).await.unwrap();
        assert_eq!(added.len(), 3);
        let listed = nsg.list().await.unwrap();
        // 4 ingress rules over two pages; the egress one is dropped
        assert_eq!(listed.len(), 4);
        assert!(listed.iter().any(|r| r.id == "ext1" && r.port_start == Some(22)));
        let ours: Vec<String> = listed.iter().filter(|r| r.id != "ext1").map(|r| r.id.clone()).collect();
        nsg.remove(&ours).await.unwrap();
        let left = nsg.list().await.unwrap();
        assert_eq!(left.len(), 1);
        assert_eq!(left[0].id, "ext1");
    }

    #[tokio::test]
    async fn retries_429_and_5xx_then_succeeds() {
        let stub = Arc::new(Stub::default());
        *stub.fail_first.lock().unwrap() = vec![429, 503];
        let (nsg, _) = client(serve(stub.clone()).await);
        assert!(nsg.list().await.unwrap().is_empty());
        assert_eq!(stub.calls.load(Ordering::SeqCst), 3);
    }

    #[tokio::test]
    async fn an_add_is_not_retried_after_a_5xx() {
        let stub = Arc::new(Stub::default());
        *stub.fail_first.lock().unwrap() = vec![503];
        let (nsg, _) = client(serve(stub.clone()).await);
        assert!(nsg.add(&[spec(20000, Protocol::Tcp)]).await.is_err());
        assert_eq!(stub.calls.load(Ordering::SeqCst), 1);
        // but a 429 is
        *stub.fail_first.lock().unwrap() = vec![429];
        assert_eq!(nsg.add(&[spec(20001, Protocol::Tcp)]).await.unwrap().len(), 1);
    }

    #[tokio::test]
    async fn gives_up_after_four_attempts() {
        let stub = Arc::new(Stub::default());
        *stub.fail_first.lock().unwrap() = vec![500, 500, 500, 500, 500];
        let (nsg, _) = client(serve(stub.clone()).await);
        let err = nsg.list().await.unwrap_err().to_string();
        assert!(err.contains("OCI answered 500"), "{err}");
        assert_eq!(stub.calls.load(Ordering::SeqCst), 4);
    }

    #[tokio::test]
    async fn a_401_refreshes_the_token_once() {
        let stub = Arc::new(Stub::default());
        *stub.fail_first.lock().unwrap() = vec![401, 401];
        let (nsg, creds) = client(serve(stub.clone()).await);
        let err = nsg.list().await.unwrap_err().to_string();
        assert!(err.contains("401"), "{err}");
        assert_eq!(creds.invalidated.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn a_403_is_not_retried() {
        let stub = Arc::new(Stub::default());
        *stub.fail_first.lock().unwrap() = vec![403];
        let (nsg, _) = client(serve(stub.clone()).await);
        let err = nsg.add(&[spec(20000, Protocol::Tcp)]).await.unwrap_err().to_string();
        assert!(err.contains("policy"), "{err}");
        assert_eq!(stub.calls.load(Ordering::SeqCst), 1);
    }

    #[tokio::test]
    async fn the_rule_limit_surfaces_as_an_error() {
        let stub = Arc::new(Stub::default());
        let (nsg, _) = client(serve(stub.clone()).await);
        let many: Vec<_> = (0..119).map(|i| spec(20000 + i, Protocol::Tcp)).collect();
        nsg.add(&many).await.unwrap();
        let err = nsg.add(&[spec(30000, Protocol::Tcp), spec(30001, Protocol::Tcp)]).await.unwrap_err().to_string();
        assert!(err.contains("LimitExceeded"), "{err}");
    }

    #[tokio::test]
    async fn a_dead_endpoint_times_out_cleanly() {
        // nothing listens on this port
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        drop(listener);
        let (nsg, _) = client(base);
        let err = nsg.list().await.unwrap_err().to_string();
        assert!(err.contains("didn't answer"), "{err}");
    }

    #[tokio::test]
    async fn check_reports_each_step() {
        let stub = Arc::new(Stub::default());
        let (nsg, _) = client(serve(stub).await);
        let steps = nsg.check().await;
        assert_eq!(steps.len(), 3);
        assert!(steps.iter().all(|s| s.ok), "{steps:?}");
    }
}
