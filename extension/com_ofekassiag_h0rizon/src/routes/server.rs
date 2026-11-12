//! `/api/client/servers/{server}/h0rizon/...` (session + server access checked by the parent router;
//! the parent also answers 409 while the server is installing, transferring or suspended).

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod minecraft_status {
    use compact_str::ToCompactString;
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{server::GetServer, user::GetPermissionManager},
        response::{ApiResponse, ApiResponseResult},
    };
    use std::time::{Duration, Instant};
    use utoipa::ToSchema;

    const TIMEOUT: Duration = Duration::from_secs(4);
    const CACHE_TTL_SECS: u64 = 10;

    #[derive(ToSchema, Serialize, Deserialize, Clone)]
    pub struct SamplePlayer {
        name: String,
        id: String,
    }

    #[derive(ToSchema, Serialize, Deserialize, Clone)]
    pub struct Response {
        /// false when the game didn't answer (stopped, starting, wrong port, timeout).
        reachable: bool,
        error: Option<String>,
        motd: Option<String>,
        version: Option<String>,
        protocol: Option<i64>,
        players_online: Option<i64>,
        players_max: Option<i64>,
        /// Up to ~12 names the server chooses to reveal (may be empty or anonymised).
        sample: Vec<SamplePlayer>,
        /// Round trip from the panel, including opening the Wings tunnel (not the in-game ping).
        latency_ms: Option<u64>,
    }

    impl Response {
        fn unreachable(error: &str) -> Self {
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

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = UNAUTHORIZED, body = ApiError),
    ), params(
        ("server" = uuid::Uuid, description = "The server ID", example = "123e4567-e89b-12d3-a456-426614174000"),
    ))]
    pub async fn route(state: GetState, permissions: GetPermissionManager, server: GetServer) -> ApiResponseResult {
        // The player list is the same information the console shows.
        permissions.has_server_permission("control.read-console")?;

        let allocation = server
            .allocation
            .as_ref()
            .ok_or_else(|| ApiResponse::error("server has no primary allocation"))?;
        let port = allocation.allocation.port as u16;
        let host = allocation
            .allocation
            .ip_alias
            .clone()
            .unwrap_or_else(|| allocation.allocation.ip.ip().to_compact_string());
        let server_uuid = server.uuid;
        let node = server.node.clone(); // Fetchable<Node> is Clone, not Copy (Node is not Copy)
        let st = state.clone();

        let response = state
            .cache
            .cached(&format!("h0rizon::mc-status::{server_uuid}"), CACHE_TTL_SECS, || async move {
                let client = node.fetch_cached(&st.database).await?.api_client(&st.database).await?;
                let started = Instant::now();
                let result = tokio::time::timeout(TIMEOUT, async {
                    let mut tunnel = client
                        .open_tunnel_tcp(server_uuid, port)
                        .await
                        .map_err(|err| std::io::Error::other(anyhow::Error::from(err)))?;
                    let status = crate::slp::status(&mut tunnel, &host, port).await;
                    // close the WebSocket cleanly instead of just dropping it
                    let _ = tokio::io::AsyncWriteExt::shutdown(&mut tunnel).await;
                    status
                })
                .await;
                Ok::<_, anyhow::Error>(match result {
                    Err(_) => Response::unreachable("timed out"),
                    Ok(Err(err)) => {
                        tracing::debug!(server = %server_uuid, "minecraft status failed: {err}");
                        Response::unreachable("not answering")
                    }
                    Ok(Ok(v)) => Response {
                        reachable: true,
                        error: None,
                        // the game server is owner-controlled and this is cached for every subuser: cap sizes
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
                                            // only well-formed dashed UUIDs: a modded or hostile server controls this
                                            // string, and the panel may write it into whitelist.json / ops.json
                                            id: p["id"].as_str().filter(|id| super::is_dashed_uuid(id))?.to_ascii_lowercase(),
                                        })
                                    })
                                    .take(100)
                                    .collect()
                            })
                            .unwrap_or_default(),
                        latency_ms: Some(started.elapsed().as_millis() as u64),
                    },
                })
            })
            .await?;

        ApiResponse::new_serialized(response).ok()
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest(
            "/minecraft/status",
            OpenApiRouter::new().routes(routes!(minecraft_status::route)).with_state(state.clone()),
        )
        .with_state(state.clone())
}

/// `8-4-4-4-12` hex digits, the only player id shape Minecraft uses.
fn is_dashed_uuid(id: &str) -> bool {
    id.len() == 36
        && id.char_indices().all(|(i, c)| if matches!(i, 8 | 13 | 18 | 23) { c == '-' } else { c.is_ascii_hexdigit() })
}

#[cfg(test)]
mod uuid_tests {
    #[test]
    fn dashed_uuids() {
        assert!(super::is_dashed_uuid("069a79f4-44e9-4726-a5be-fca90e38aaf5"));
        assert!(super::is_dashed_uuid("069A79F4-44E9-4726-A5BE-FCA90E38AAF5"));
        assert!(!super::is_dashed_uuid("069a79f444e94726a5befca90e38aaf5"));
        assert!(!super::is_dashed_uuid("069a79f4-44e9-4726-a5be-fca90e38aaf"));
        assert!(!super::is_dashed_uuid("§cfake-44e9-4726-a5be-fca90e38aaf5x"));
        assert!(!super::is_dashed_uuid("069a79f4_44e9-4726-a5be-fca90e38aaf5"));
    }
}
