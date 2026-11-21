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

/// Ping one server. Never fails: a stopped or slow server is an `unreachable` response.
pub async fn ping(
    client: &wings_api::client::WingsClient,
    server_uuid: uuid::Uuid,
    host: &str,
    port: u16,
    timeout: Duration,
) -> StatusResponse {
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
        Err(_) => StatusResponse::unreachable("timed out"),
        Ok(Err(err)) => {
            tracing::debug!(server = %server_uuid, "minecraft status failed: {err}");
            StatusResponse::unreachable("not answering")
        }
        Ok(Ok(v)) => from_json(&v, started.elapsed().as_millis() as u64),
    }
}

pub fn cache_key(server: uuid::Uuid) -> String {
    format!("h0rizon::mc-status::{server}")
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
}
