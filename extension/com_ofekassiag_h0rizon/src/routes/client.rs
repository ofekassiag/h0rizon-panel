//! `/api/client/h0rizon/...` (session checked by the parent router).

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod minecraft_profile {
    use axum::{extract::Path, http::StatusCode};
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::user::GetUser,
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    const CACHE_TTL_SECS: u64 = 3600;
    /// "No such account" is remembered only briefly: a name created or renamed right after a lookup must not
    /// stay "not found" for an hour.
    const MISS_TTL_SECS: u64 = 300;
    /// Mojang allows ~600 requests / 10 min per IP for the whole panel; keep each user well below.
    const USER_LIMIT: u64 = 30;
    const USER_WINDOW_SECS: u64 = 60;
    /// Panel-wide cap on real Mojang requests (cache misses), under Mojang's ~600 per 10 minutes per IP.
    const GLOBAL_LIMIT: u64 = 500;
    const GLOBAL_WINDOW_SECS: u64 = 600;

    #[derive(ToSchema, Serialize, Deserialize, Clone)]
    pub struct Response {
        /// Dashed UUID, as stored in whitelist.json / ops.json.
        uuid: String,
        name: String,
    }

    #[derive(Deserialize)]
    struct MojangProfile {
        id: String,
        name: String,
    }

    pub fn valid_name(name: &str) -> bool {
        (3..=16).contains(&name.len()) && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
    }

    pub fn dashed(id: &str) -> Option<String> {
        if id.len() != 32 || !id.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        let id = id.to_ascii_lowercase();
        Some(format!("{}-{}-{}-{}-{}", &id[0..8], &id[8..12], &id[12..16], &id[16..20], &id[20..32]))
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Response)),
        (status = BAD_REQUEST, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
    ), params(
        ("name" = String, description = "Minecraft Java username", example = "Notch"),
    ))]
    pub async fn route(state: GetState, user: GetUser, Path(name): Path<String>) -> ApiResponseResult {
        if !valid_name(&name) {
            return Err(ApiResponse::error("invalid minecraft username"));
        }
        state
            .cache
            .ratelimit("h0rizon/minecraft-profile", USER_LIMIT, USER_WINDOW_SECS, user.uuid.to_string())
            .await?;

        let key = format!("h0rizon::mc-profile::{}", name.to_ascii_lowercase());
        let miss_key = format!("h0rizon::mc-profile-miss::{}", name.to_ascii_lowercase());
        let not_found = || Err(ApiResponse::error("no Minecraft account with that name").with_status(StatusCode::NOT_FOUND));
        if state.cache.exists(&miss_key).await.unwrap_or(false) {
            return not_found();
        }
        let client = state.client.clone();
        let st = state.clone();
        let lookup = name.clone();
        let profile: Option<Response> = state
            .cache
            .cached(&key, CACHE_TTL_SECS, || async move {
                // panel-wide cap on real Mojang calls (cache misses only), below Mojang's ~600 per 10 min per IP
                st.cache
                    .ratelimit("h0rizon/minecraft-profile-global", GLOBAL_LIMIT, GLOBAL_WINDOW_SECS, "all")
                    .await
                    .map_err(|_| anyhow::anyhow!("panel-wide Mojang lookup limit reached"))?;
                let res = client
                    .get(format!("https://api.mojang.com/users/profiles/minecraft/{lookup}"))
                    .timeout(std::time::Duration::from_secs(5))
                    .send()
                    .await?;
                if res.status() == reqwest::StatusCode::NOT_FOUND || res.status() == reqwest::StatusCode::NO_CONTENT {
                    return Ok::<_, anyhow::Error>(None);
                }
                let p: MojangProfile = res.error_for_status()?.json().await?;
                Ok(dashed(&p.id).map(|uuid| Response { uuid, name: p.name }))
            })
            .await
            .map_err(|err| {
                tracing::warn!("mojang lookup failed: {err:#}");
                ApiResponse::error("could not look the name up right now, try again shortly").with_status(StatusCode::BAD_GATEWAY)
            })?;

        match profile {
            Some(p) => ApiResponse::new_serialized(p).ok(),
            None => {
                // `cached` stored the miss for CACHE_TTL_SECS; move it to the short-lived miss key instead
                // (Cache::set / Cache::invalidate, shared/src/cache.rs @ release-1.2.9)
                if let Err(err) = state.cache.set(&miss_key, MISS_TTL_SECS, &true).await {
                    tracing::warn!("could not cache mojang miss: {err:#}");
                }
                if let Err(err) = state.cache.invalidate(&key).await {
                    tracing::warn!("could not drop cached mojang miss: {err:#}");
                }
                not_found()
            }
        }
    }

    #[cfg(test)]
    mod tests {
        #[test]
        fn names_and_uuids() {
            assert!(super::valid_name("Notch"));
            assert!(super::valid_name("a_b"));
            assert!(!super::valid_name("ab"));
            assert!(!super::valid_name("bad name"));
            assert!(!super::valid_name("x".repeat(17).as_str()));
            assert_eq!(
                super::dashed("069A79F444E94726A5BEFCA90E38AAF5").as_deref(),
                Some("069a79f4-44e9-4726-a5be-fca90e38aaf5")
            );
            assert_eq!(super::dashed("nope"), None);
        }
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest(
            "/minecraft/profiles/{name}",
            OpenApiRouter::new().routes(routes!(minecraft_profile::route)).with_state(state.clone()),
        )
        .nest("/servers", super::servers::router(state))
        .with_state(state.clone())
}
