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

mod market {
    //! Marketplace search and versions (plan.md §29, extension v0.5). Read-only provider proxies with a strict
    //! download-host allowlist; installing stays the SPA's core `files/pull` + fingerprint flow.
    use axum::{
        extract::{Path, Query},
        http::StatusCode,
    };
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::user::GetUser,
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    use crate::market::{self, Kind, Provider};

    const CACHE_TTL_SECS: u64 = 300;
    const USER_LIMIT: u64 = 60;
    const USER_WINDOW_SECS: u64 = 60;

    #[derive(ToSchema, Serialize)]
    pub struct ProviderInfo {
        id: &'static str,
        name: &'static str,
        /// false = not usable right now (CurseForge without an admin-stored API key).
        enabled: bool,
        kinds: Vec<Kind>,
    }

    #[derive(ToSchema, Serialize)]
    pub struct ProvidersResponse {
        providers: Vec<ProviderInfo>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = inline(ProvidersResponse))))]
    pub async fn providers(state: GetState, _user: GetUser) -> ApiResponseResult {
        let cf = match market::curseforge_key(&state.database).await {
            Ok(k) => k.is_some(),
            Err(err) => {
                tracing::warn!("could not read the CurseForge key: {err:#}");
                false
            }
        };
        let providers = Provider::ALL
            .iter()
            .map(|p| ProviderInfo {
                id: p.id(),
                name: p.name(),
                enabled: *p != Provider::CurseForge || cf,
                kinds: p.kinds().to_vec(),
            })
            .collect();
        ApiResponse::new_serialized(ProvidersResponse { providers }).ok()
    }

    #[derive(Deserialize)]
    pub struct SearchParams {
        #[serde(default)]
        q: String,
        kind: Kind,
        #[serde(default)]
        loaders: String,
        game_version: Option<String>,
        #[serde(default)]
        offset: u32,
    }

    #[derive(Deserialize)]
    pub struct VersionParams {
        kind: Kind,
        #[serde(default)]
        loaders: String,
        game_version: Option<String>,
    }

    fn bad(msg: &str) -> ApiResponseResult {
        ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST).ok()
    }

    /// Provider, its API key (CurseForge) or an error response. Also applies the per-user rate limit.
    async fn prepare(
        state: &GetState,
        user: &GetUser,
        provider: &str,
        kind: Kind,
    ) -> Result<(Provider, Option<String>), ApiResponse> {
        let Some(p) = Provider::parse(provider) else {
            return Err(ApiResponse::error("unknown provider").with_status(StatusCode::NOT_FOUND));
        };
        if !p.kinds().contains(&kind) {
            return Err(ApiResponse::error("this provider has no add-ons of that kind").with_status(StatusCode::BAD_REQUEST));
        }
        state.cache.ratelimit("h0rizon/market", USER_LIMIT, USER_WINDOW_SECS, user.uuid.to_string()).await?;
        let key = if p == Provider::CurseForge {
            match market::curseforge_key(&state.database).await {
                Ok(Some(k)) => Some(k),
                Ok(None) => {
                    return Err(ApiResponse::error("CurseForge is not set up on this panel").with_status(StatusCode::CONFLICT));
                }
                Err(err) => {
                    tracing::warn!("could not read the CurseForge key: {err:#}");
                    return Err(ApiResponse::error("CurseForge is not available right now").with_status(StatusCode::BAD_GATEWAY));
                }
            }
        } else {
            None
        };
        Ok((p, key))
    }

    /// Cached provider GET; the panel-wide per-provider cap counts cache misses only.
    async fn get_cached<T, F>(state: &GetState, p: Provider, url: String, key: Option<String>, parse: F) -> Result<Option<T>, ApiResponse>
    where
        T: Serialize + serde::de::DeserializeOwned + Send + 'static,
        F: FnOnce(&[u8]) -> anyhow::Result<T> + Send + 'static,
    {
        let client = state.client.clone();
        let st = state.clone();
        let cache_key = format!("h0rizon::market::{url}");
        state
            .cache
            .cached(&cache_key, CACHE_TTL_SECS, || async move {
                st.cache
                    .ratelimit(format!("h0rizon/market-{}", p.id()), p.global_limit_per_min(), 60, "all")
                    .await
                    .map_err(|_| anyhow::anyhow!("panel-wide {} limit reached", p.name()))?;
                match market::fetch(&client, &url, key.as_deref()).await? {
                    None => Ok::<_, anyhow::Error>(None),
                    Some(body) => Ok(Some(parse(&body)?)),
                }
            })
            .await
            .map_err(|err| {
                tracing::warn!("{} request failed: {err:#}", p.name());
                ApiResponse::error(&format!("{} could not be reached right now, try again shortly", p.name()))
                    .with_status(StatusCode::BAD_GATEWAY)
            })
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(market::SearchPage)),
        (status = BAD_REQUEST, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
        (status = CONFLICT, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
        (status = BAD_GATEWAY, body = ApiError),
    ), params(
        ("provider" = String, description = "modrinth | hangar | curseforge"),
        ("q" = Option<String>, Query, description = "Search text, at most 100 characters"),
        ("kind" = String, Query, description = "plugin | mod"),
        ("loaders" = Option<String>, Query, description = "Comma-separated loaders for the kind (paper, purpur, velocity, fabric, forge, ...)"),
        ("game_version" = Option<String>, Query, description = "Minecraft version, e.g. 1.21.4"),
        ("offset" = Option<u32>, Query, description = "Result offset, multiples of 20, at most 9000"),
    ))]
    pub async fn search(
        state: GetState,
        user: GetUser,
        Path(provider): Path<String>,
        Query(params): Query<SearchParams>,
    ) -> ApiResponseResult {
        let Some(q) = market::clean_query(&params.q) else { return bad("the search text is too long or invalid") };
        let Some(loaders) = market::parse_loaders(&params.loaders, params.kind) else {
            return bad("unknown loader for this kind");
        };
        let gv = params.game_version.as_deref().map(str::trim).filter(|v| !v.is_empty());
        if gv.is_some_and(|v| !market::valid_game_version(v)) {
            return bad("invalid game version");
        }
        if params.offset > market::MAX_OFFSET {
            return bad("offset too large");
        }
        let (p, key) = match prepare(&state, &user, &provider, params.kind).await {
            Ok(x) => x,
            Err(e) => return Err(e),
        };
        let offset = params.offset;
        let url = match p {
            Provider::Modrinth => market::modrinth::search_url(&q, params.kind, &loaders, gv, offset),
            Provider::Hangar => market::hangar::search_url(&q, &loaders, gv, offset),
            Provider::CurseForge => market::curseforge::search_url(&q, params.kind, &loaders, gv, offset),
        };
        let page = get_cached(&state, p, url, key, move |b| match p {
            Provider::Modrinth => market::modrinth::parse_search(b, offset),
            Provider::Hangar => market::hangar::parse_search(b, offset),
            Provider::CurseForge => market::curseforge::parse_search(b, offset),
        })
        .await?
        .unwrap_or(market::SearchPage { hits: vec![], total_hits: 0, offset });
        ApiResponse::new_serialized(page).ok()
    }

    #[derive(ToSchema, Serialize)]
    pub struct VersionsResponse {
        versions: Vec<market::Version>,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(VersionsResponse)),
        (status = BAD_REQUEST, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
        (status = CONFLICT, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
        (status = BAD_GATEWAY, body = ApiError),
    ), params(
        ("provider" = String, description = "modrinth | hangar | curseforge"),
        ("project" = String, description = "Project id from search (Modrinth id, Hangar slug, CurseForge id)"),
        ("kind" = String, Query, description = "plugin | mod"),
        ("loaders" = Option<String>, Query, description = "Comma-separated loaders for the kind"),
        ("game_version" = Option<String>, Query, description = "Minecraft version, e.g. 1.21.4"),
    ))]
    pub async fn versions(
        state: GetState,
        user: GetUser,
        Path((provider, project)): Path<(String, String)>,
        Query(params): Query<VersionParams>,
    ) -> ApiResponseResult {
        let Some(loaders) = market::parse_loaders(&params.loaders, params.kind) else {
            return bad("unknown loader for this kind");
        };
        let gv = params.game_version.as_deref().map(str::trim).filter(|v| !v.is_empty());
        if gv.is_some_and(|v| !market::valid_game_version(v)) {
            return bad("invalid game version");
        }
        let (p, key) = match prepare(&state, &user, &provider, params.kind).await {
            Ok(x) => x,
            Err(e) => return Err(e),
        };
        if !market::valid_project_id(p, &project) {
            return bad("invalid project id");
        }
        let url = match p {
            Provider::Modrinth => market::modrinth::versions_url(&project, &loaders, gv),
            Provider::Hangar => market::hangar::versions_url(&project, &loaders, gv),
            Provider::CurseForge => market::curseforge::files_url(&project, params.kind, &loaders, gv),
        };
        let platform = market::hangar::platform(&loaders);
        let Some(versions) = get_cached(&state, p, url, key, move |b| match p {
            Provider::Modrinth => market::modrinth::parse_versions(b),
            Provider::Hangar => market::hangar::parse_versions(b, platform),
            Provider::CurseForge => market::curseforge::parse_files(b),
        })
        .await?
        else {
            return ApiResponse::error("project not found").with_status(StatusCode::NOT_FOUND).ok();
        };
        ApiResponse::new_serialized(VersionsResponse { versions }).ok()
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest(
            "/minecraft/profiles/{name}",
            OpenApiRouter::new().routes(routes!(minecraft_profile::route)).with_state(state.clone()),
        )
        .nest("/servers", super::servers::router(state))
        .nest("/market/providers", OpenApiRouter::new().routes(routes!(market::providers)).with_state(state.clone()))
        .nest("/market/{provider}/search", OpenApiRouter::new().routes(routes!(market::search)).with_state(state.clone()))
        .nest(
            "/market/{provider}/projects/{project}/versions",
            OpenApiRouter::new().routes(routes!(market::versions)).with_state(state.clone()),
        )
        .with_state(state.clone())
}
