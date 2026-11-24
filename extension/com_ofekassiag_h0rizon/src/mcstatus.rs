//! Minecraft Server List Ping through the Wings query tunnel, shared by the status route and the
//! player-history task. The port is always the server's own primary allocation (no SSRF).

use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};
use utoipa::ToSchema;

#[derive(ToSchema, Serialize, Deserialize, Clone)]
pub struct SamplePlayer {
    pub name: String,
    pub id: String,
}

#[derive(ToSchema, Serialize, Deserialize, Clone)]
pub struct StatusResponse {
    /// false when the game didn't answer (stopped, starting, wrong port, timeout).
    pub reachable: bool,
    pub error: Option<String>,
    pub motd: Option<String>,
    pub version: Option<String>,
    pub protocol: Option<i64>,
    pub players_online: Option<i64>,
    pub players_max: Option<i64>,
    /// Up to ~12 names the server chooses to reveal (may be empty or anonymised).
    pub sample: Vec<SamplePlayer>,
    /// Round trip from the panel, including opening the Wings tunnel (not the in-game ping).
    pub latency_ms: Option<u64>,
}

impl StatusResponse {
    pub fn unreachable(error: &str) -> Self {
        Self {
            reachable: false,
            error: Some(error.to_string()),
            motd: None,
            version: None,
            protocol: None,
            players_online: None,
            players_max: None,
            sample: Vec::new(),
            latency_ms: None,
        }
    }
}

/// `8-4-4-4-12` hex digits, the only player id shape Minecraft uses.
pub fn is_dashed_uuid(id: &str) -> bool {
    id.len() == 36
        && id.char_indices().all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == '-' } else { c.is_ascii_hexdigit() })
}

/// Turn a raw status JSON into a response (sizes capped: the game server is owner-controlled and the result
/// is cached for every subuser).
pub fn from_json(v: &serde_json::Value, latency_ms: u64) -> StatusResponse {
    StatusResponse {
        reachable: true,
        error: None,
        motd: Some(crate::slp::plain_text(&v["description"]).chars().take(1024).collect()),
        version: v["version"]["name"].as_str().map(|x| x.chars().take(128).collect()),
        protocol: v["version"]["protocol"].as_i64(),
        players_online: v["players"]["online"].as_i64(),
        players_max: v["players"]["max"].as_i64(),
        sample: v["players"]["sample"]
            .as_array()
            .map(|a| {
                a.iter()
                    .filter_map(|p| {
                        Some(SamplePlayer {
                            name: p["name"].as_str()?.chars().take(32).collect(),
                            // only well-formed dashed UUIDs: a modded or hostile server controls this string,
                            // and the panel may write it into whitelist.json / ops.json
                            id: p["id"].as_str().filter(|id| is_dashed_uuid(id))?.to_ascii_lowercase(),
                        })
                    })
                    .take(100)
                    .collect()
            })
            .unwrap_or_default(),
        latency_ms: Some(latency_ms),
    }
}

/// Largest server icon kept (Minecraft's own is a 64×64 PNG, a few KiB).
pub const MAX_ICON_BYTES: usize = 65_536;

/// The status answer's `favicon` as PNG bytes: only `data:image/png;base64,`, at most `MAX_ICON_BYTES`, with the
/// PNG signature. Anything else (another type, bad base64, too big, not a PNG) is `None`.
pub fn favicon_png(v: &serde_json::Value) -> Option<Vec<u8>> {
    use base64::Engine;
    let b64 = v["favicon"].as_str()?.strip_prefix("data:image/png;base64,")?;
    // base64 grows 4/3: refuse before decoding anything that can't fit
    if b64.len() > MAX_ICON_BYTES.div_ceil(3) * 4 + 4 {
        return None;
    }
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64.trim()).ok()?;
    (bytes.len() <= MAX_ICON_BYTES && bytes.starts_with(b"\x89PNG\r\n\x1a\n")).then_some(bytes)
}

/// Ping one server. Never fails: a stopped or slow server is an `unreachable` response.
pub async fn ping(
    client: &wings_api::client::WingsClient,
    server_uuid: uuid::Uuid,
    host: &str,
    port: u16,
    timeout: Duration,
) -> StatusResponse {
    ping_with_icon(client, server_uuid, host, port, timeout).await.0
}

/// `ping`, plus the server icon from the same answer (see `favicon_png`).
pub async fn ping_with_icon(
    client: &wings_api::client::WingsClient,
    server_uuid: uuid::Uuid,
    host: &str,
    port: u16,
    timeout: Duration,
) -> (StatusResponse, Option<Vec<u8>>) {
    let started = Instant::now();
    let result = tokio::time::timeout(timeout, async {
        let mut tunnel = client
            .open_tunnel_tcp(server_uuid, port)
            .await
            .map_err(|err| std::io::Error::other(anyhow::Error::from(err)))?;
        let status = crate::slp::status(&mut tunnel, host, port).await;
        // close the WebSocket cleanly instead of just dropping it
        let _ = tokio::io::AsyncWriteExt::shutdown(&mut tunnel).await;
        status
    })
    .await;
    match result {
        Err(_) => (StatusResponse::unreachable("timed out"), None),
        Ok(Err(err)) => {
            tracing::debug!(server = %server_uuid, "minecraft status failed: {err}");
            (StatusResponse::unreachable("not answering"), None)
        }
        Ok(Ok(v)) => (from_json(&v, started.elapsed().as_millis() as u64), favicon_png(&v)),
    }
}

/// Remember the icon of a ping answer for `routes::server` (`/minecraft/icon`) and the admin route. `None` (stopped
/// server, no favicon) keeps whatever is cached: the icon outlives the server being offline.
pub async fn store_icon(state: &shared::State, server: uuid::Uuid, icon: Option<Vec<u8>>) {
    let Some(icon) = icon else { return };
    if let Err(err) = state.cache.set(&icon_key(server), crate::fleet::ICON_TTL_SECS, &icon).await {
        tracing::debug!("h0rizon: icon cache write failed: {err:#}");
    }
}

pub fn cache_key(server: uuid::Uuid) -> String {
    format!("h0rizon::mc-status::{server}")
}

/// Admin › All servers' fleet entry for one server (`fleet::FleetEntry`, 120 s).
pub fn fleet_key(server: uuid::Uuid) -> String {
    format!("h0rizon::fleet-status::{server}")
}

/// The last server icon seen for one server (PNG bytes, 24 h).
pub fn icon_key(server: uuid::Uuid) -> String {
    format!("h0rizon::server-icon::{server}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dashed_uuids() {
        assert!(is_dashed_uuid("069a79f4-44e9-4726-a5be-fca90e38aaf5"));
        assert!(is_dashed_uuid("069A79F4-44E9-4726-A5BE-FCA90E38AAF5"));
        assert!(!is_dashed_uuid("069a79f444e94726a5befca90e38aaf5"));
        assert!(!is_dashed_uuid("069a79f4-44e9-4726-a5be-fca90e38aaf"));
        assert!(!is_dashed_uuid("§cfake-44e9-4726-a5be-fca90e38aaf5x"));
        assert!(!is_dashed_uuid("069a79f4_44e9-4726-a5be-fca90e38aaf5"));
    }

    #[test]
    fn from_json_caps_and_filters() {
        let v = serde_json::json!({
            "description": "hi", "version": {"name": "Paper 1.21", "protocol": 767},
            "players": {"online": 3, "max": 20, "sample": [
                {"name": "a", "id": "069a79f4-44e9-4726-a5be-fca90e38aaf5"}, {"name": "bad", "id": "nope"}]}
        });
        let r = from_json(&v, 12);
        assert!(r.reachable);
        assert_eq!(r.players_online, Some(3));
        assert_eq!(r.sample.len(), 1);
    }

    fn png(len: usize) -> Vec<u8> {
        let mut v = b"\x89PNG\r\n\x1a\n".to_vec();
        v.resize(len, 0);
        v
    }

    fn favicon_json(bytes: &[u8], prefix: &str) -> serde_json::Value {
        use base64::Engine;
        serde_json::json!({ "favicon": format!("{prefix}{}", base64::engine::general_purpose::STANDARD.encode(bytes)) })
    }

    #[test]
    fn favicon_ok() {
        let v = favicon_json(&png(1000), "data:image/png;base64,");
        assert_eq!(favicon_png(&v).map(|b| b.len()), Some(1000));
    }

    #[test]
    fn favicon_rejects_jpeg_prefix() {
        assert!(favicon_png(&favicon_json(&png(100), "data:image/jpeg;base64,")).is_none());
    }

    #[test]
    fn favicon_rejects_oversize() {
        assert!(favicon_png(&favicon_json(&png(MAX_ICON_BYTES + 1), "data:image/png;base64,")).is_none());
        assert!(favicon_png(&favicon_json(&png(MAX_ICON_BYTES), "data:image/png;base64,")).is_some());
    }

    #[test]
    fn favicon_rejects_non_png_magic() {
        assert!(favicon_png(&favicon_json(&[0u8; 100], "data:image/png;base64,")).is_none());
        assert!(favicon_png(&serde_json::json!({ "favicon": "data:image/png;base64,!!notbase64" })).is_none());
        assert!(favicon_png(&serde_json::json!({})).is_none());
    }

    #[test]
    fn fleet_and_icon_keys() {
        let id = uuid::Uuid::nil();
        assert_eq!(fleet_key(id), "h0rizon::fleet-status::00000000-0000-0000-0000-000000000000");
        assert_eq!(icon_key(id), "h0rizon::server-icon::00000000-0000-0000-0000-000000000000");
    }
}
