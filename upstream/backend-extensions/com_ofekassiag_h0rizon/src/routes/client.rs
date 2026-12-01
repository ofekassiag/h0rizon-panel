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
    //! Marketplace catalog (plan.md §29, MARKETPLACE_PLAN.md §5; extension v0.5 + v0.6). Read-only provider
    //! proxies with a strict download-host allowlist; installing stays the SPA's core `files/pull` + fingerprint
    //! flow until the v0.7 engine. Every route needs a signed-in user (parent router) and shares one per-user rate
    //! limit; provider calls are cached per URL and capped panel-wide per provider.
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

    use crate::market::{
        self, Category, Hit, InstallState, Kind, Provider, SearchOpts, Sort,
        curation::{self, FlagMatch, FlagQuery},
        detail::{self, AuthorProfile, ListingDetail},
        engine::catalog,
    };

    const CACHE_TTL_SECS: u64 = 300;
    const HOME_TTL_SECS: u64 = 600;
    const USER_LIMIT: u64 = 60;
    const USER_WINDOW_SECS: u64 = 60;
    const HOME_ITEMS: u32 = 8;
    const HOME_FEATURED_MAX: usize = 24;
    /// Read per sorted row for Trending's candidate pool (the shelves still show HOME_ITEMS).
    const TREND_CANDIDATES: u32 = 40;
    const TREND_ITEMS: usize = 12;

    #[derive(ToSchema, Serialize)]
    pub struct ProviderInfo {
        id: &'static str,
        name: &'static str,
        /// false = not usable right now (CurseForge without an admin-stored API key).
        enabled: bool,
        kinds: Vec<Kind>,
        /// v0.6: registry categories this provider lists.
        categories: Vec<&'static str>,
    }

    #[derive(ToSchema, Serialize)]
    pub struct ProvidersResponse {
        providers: Vec<ProviderInfo>,
    }

    async fn curseforge_enabled(state: &GetState) -> bool {
        match market::curseforge_key(&state.database).await {
            Ok(k) => k.is_some(),
            Err(err) => {
                tracing::warn!("could not read the CurseForge key: {err:#}");
                false
            }
        }
    }

    async fn disabled_sources(state: &GetState) -> Vec<String> {
        match market::disabled_sources(&state.database).await {
            Ok(list) => list,
            Err(err) => {
                tracing::warn!("could not read disabled sources: {err:#}");
                Vec::new()
            }
        }
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = inline(ProvidersResponse))))]
    pub async fn providers(state: GetState, _user: GetUser) -> ApiResponseResult {
        let cf = curseforge_enabled(&state).await;
        let disabled = disabled_sources(&state).await;
        let providers = Provider::ALL
            .iter()
            .map(|p| ProviderInfo {
                id: p.id(),
                name: p.name(),
                enabled: !disabled.iter().any(|d| d == p.id()) && (*p != Provider::CurseForge || cf),
                kinds: p.kinds().to_vec(),
                categories: Category::ALL.into_iter().filter(|c| c.supported_by(*p)).map(Category::id).collect(),
            })
            .collect();
        ApiResponse::new_serialized(ProvidersResponse { providers }).ok()
    }

    #[derive(ToSchema, Serialize)]
    pub struct CategoryInfo {
        id: &'static str,
        label: &'static str,
        description: &'static str,
        /// Providers that list this category and are usable now (CurseForge only with a key; `local` = H0rizon's
        /// own listings, served from v0.8).
        providers: Vec<&'static str>,
        install: InstallState,
        /// v1.3: the Browse genre facet for this category (`genres=` on search); empty = none.
        genres: Vec<GenreInfo>,
    }

    #[derive(ToSchema, Serialize)]
    pub struct GenreInfo {
        id: &'static str,
        label: &'static str,
        /// Providers that can filter by it (`modrinth`, `hangar`).
        providers: Vec<&'static str>,
    }

    #[derive(ToSchema, Serialize)]
    pub struct CategoriesResponse {
        categories: Vec<CategoryInfo>,
        #[serde(default)]
        disabled_sources: Vec<String>,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = inline(CategoriesResponse))))]
    pub async fn categories(state: GetState, _user: GetUser) -> ApiResponseResult {
        let cf = curseforge_enabled(&state).await;
        let disabled = disabled_sources(&state).await;
        let is_on = |id: &str| !disabled.iter().any(|d| d == id) && (id != "curseforge" || cf);
        let categories = Category::ALL
            .into_iter()
            .map(|c| CategoryInfo {
                id: c.id(),
                label: c.label(),
                description: c.description(),
                providers: c.provider_ids().iter().copied().filter(|p| is_on(p)).collect(),
                install: c.install(),
                genres: c
                    .genres()
                    .iter()
                    .map(|g| GenreInfo {
                        id: g.id,
                        label: g.label,
                        providers: Provider::ALL
                            .into_iter()
                            .filter(|p| is_on(p.id()) && c.supported_by(*p) && g.tag(*p).is_some())
                            .map(Provider::id)
                            .collect(),
                    })
                    .collect(),
            })
            .collect();
        ApiResponse::new_serialized(CategoriesResponse { categories, disabled_sources: disabled }).ok()
    }

    #[derive(Deserialize)]
    pub struct SearchParams {
        #[serde(default)]
        q: String,
        kind: Option<Kind>,
        category: Option<String>,
        #[serde(default)]
        loaders: String,
        game_version: Option<String>,
        #[serde(default)]
        offset: u32,
        sort: Option<String>,
        server_side: Option<bool>,
        /// v1.3: comma-separated genre ids from `categories` (OR-ed).
        #[serde(default)]
        genres: String,
    }

    #[derive(Deserialize)]
    pub struct VersionParams {
        kind: Option<Kind>,
        category: Option<String>,
        #[serde(default)]
        loaders: String,
        game_version: Option<String>,
    }

    #[derive(Deserialize)]
    pub struct DetailParams {
        category: Option<String>,
    }

    #[derive(Deserialize)]
    pub struct HomeParams {
        category: Option<String>,
    }

    fn bad(msg: &str) -> ApiResponse {
        ApiResponse::error(msg).with_status(StatusCode::BAD_REQUEST)
    }

    /// `category` wins over `kind`; one of them is required.
    fn pick_category(kind: Option<Kind>, category: Option<&str>) -> Result<Category, ApiResponse> {
        match (category.map(str::trim).filter(|c| !c.is_empty()), kind) {
            (Some(c), _) => Category::parse(c).ok_or_else(|| bad("unknown category")),
            (None, Some(k)) => Ok(Category::from_kind(k)),
            (None, None) => Err(bad("kind or category is required")),
        }
    }

    fn game_version(raw: Option<&str>) -> Result<Option<&str>, ApiResponse> {
        let gv = raw.map(str::trim).filter(|v| !v.is_empty());
        if gv.is_some_and(|v| !market::valid_game_version(v)) {
            return Err(bad("invalid game version"));
        }
        Ok(gv)
    }

    /// Provider + its API key (CurseForge), after the per-user rate limit.
    async fn provider_and_key(state: &GetState, user: &GetUser, provider: &str) -> Result<(Provider, Option<String>), ApiResponse> {
        let Some(p) = Provider::parse(provider) else {
            return Err(ApiResponse::error("unknown provider").with_status(StatusCode::NOT_FOUND));
        };
        state.cache.ratelimit("h0rizon/market", USER_LIMIT, USER_WINDOW_SECS, user.uuid.to_string()).await?;
        Ok((p, provider_key(state, p).await?))
    }

    async fn provider_key(state: &GetState, p: Provider) -> Result<Option<String>, ApiResponse> {
        if p != Provider::CurseForge {
            return Ok(None);
        }
        match market::curseforge_key(&state.database).await {
            Ok(Some(k)) => Ok(Some(k)),
            Ok(None) => Err(ApiResponse::error("CurseForge is not set up on this panel").with_status(StatusCode::CONFLICT)),
            Err(err) => {
                tracing::warn!("could not read the CurseForge key: {err:#}");
                Err(ApiResponse::error("CurseForge is not available right now").with_status(StatusCode::BAD_GATEWAY))
            }
        }
    }

    /// Provider (must list the category), its API key, after the per-user rate limit.
    async fn prepare(
        state: &GetState,
        user: &GetUser,
        provider: &str,
        category: Category,
    ) -> Result<(Provider, Option<String>), ApiResponse> {
        let Some(p) = Provider::parse(provider) else {
            return Err(ApiResponse::error("unknown provider").with_status(StatusCode::NOT_FOUND));
        };
        if !category.supported_by(p) {
            return Err(bad("this provider has no add-ons of that kind"));
        }
        provider_and_key(state, user, provider).await
    }

    /// Cached provider GET; the panel-wide per-provider cap counts cache misses only. `tag` separates cache
    /// entries whose parsed shape depends on more than the URL.
    async fn get_cached_as<T, F>(
        state: &GetState,
        p: Provider,
        url: String,
        key: Option<String>,
        accept: &'static str,
        tag: &str,
        parse: F,
    ) -> Result<Option<T>, ApiResponse>
    where
        T: Serialize + serde::de::DeserializeOwned + Send + 'static,
        F: FnOnce(&[u8]) -> anyhow::Result<T> + Send + 'static,
    {
        let client = state.client.clone();
        let st = state.clone();
        let cache_key = format!("h0rizon::market::v9::{tag}::{url}");
        state
            .cache
            .cached(&cache_key, CACHE_TTL_SECS, || async move {
                st.cache
                    .ratelimit(format!("h0rizon/market-{}", p.id()), p.global_limit_per_min(), 60, "all")
                    .await
                    .map_err(|_| anyhow::anyhow!("panel-wide {} limit reached", p.name()))?;
                match market::fetch_accept(&client, &url, key.as_deref(), accept).await? {
                    None => Ok::<_, anyhow::Error>(None),
                    Some(body) => Ok(Some(parse(&body)?)),
                }
            })
            .await
            .map_err(|err| {
                tracing::warn!("{} request failed: {err:#}", p.name());
                ApiResponse::error(format!("{} could not be reached right now, try again shortly", p.name()))
                    .with_status(StatusCode::BAD_GATEWAY)
            })
    }

    /// A failed provider call, as the cached routes report it.
    fn unreachable_provider(p: Provider, err: anyhow::Error) -> ApiResponse {
        tracing::warn!("{} request failed: {err:#}", p.name());
        ApiResponse::error(format!("{} could not be reached right now, try again shortly", p.name())).with_status(StatusCode::BAD_GATEWAY)
    }

    async fn get_cached<T, F>(
        state: &GetState,
        p: Provider,
        url: String,
        key: Option<String>,
        tag: &str,
        parse: F,
    ) -> Result<Option<T>, ApiResponse>
    where
        T: Serialize + serde::de::DeserializeOwned + Send + 'static,
        F: FnOnce(&[u8]) -> anyhow::Result<T> + Send + 'static,
    {
        get_cached_as(state, p, url, key, "application/json", tag, parse).await
    }

    /// One search page (shared by the search route and the home sections).
    async fn search_page(
        state: &GetState,
        p: Provider,
        key: Option<String>,
        q: &str,
        o: &SearchOpts<'_>,
    ) -> Result<market::SearchPage, ApiResponse> {
        let url = match p {
            Provider::Modrinth => market::modrinth::search_url_opts(q, o),
            Provider::Hangar => market::hangar::search_url_opts(q, o),
            Provider::CurseForge => market::curseforge::search_url_opts(q, o),
            // modpacks only; loaders, sort and the server-side filter don't apply (FTB: popular by installs without
            // a query; ATLauncher: its own order, a game version filters)
            Provider::Ftb => return catalog::ftb_search(state, q, o.offset, o.limit).await.map_err(|e| unreachable_provider(p, e)),
            Provider::Atlauncher => {
                return catalog::atl_search(state, q, o.game_version, o.offset, o.limit).await.map_err(|e| unreachable_provider(p, e));
            }
        };
        let (offset, category) = (o.offset, o.category);
        Ok(get_cached(state, p, url, key, category.id(), move |b| match p {
            Provider::Modrinth => market::modrinth::parse_search_in(b, offset, Some(category)),
            Provider::Hangar => market::hangar::parse_search(b, offset),
            // FTB and ATLauncher returned above
            Provider::CurseForge | Provider::Ftb | Provider::Atlauncher => market::curseforge::parse_search_in(b, offset, Some(category)),
        })
        .await?
        .unwrap_or(market::SearchPage { hits: vec![], total_hits: 0, offset }))
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(market::SearchPage)),
        (status = BAD_REQUEST, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
        (status = CONFLICT, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
        (status = BAD_GATEWAY, body = ApiError),
    ), params(
        ("provider" = String, description = "modrinth | hangar | curseforge | ftb | atlauncher (the last two: modpacks only)"),
        ("q" = Option<String>, Query, description = "Search text, at most 100 characters"),
        ("kind" = Option<String>, Query, description = "plugin | mod (v0.5; `category` wins when both are given)"),
        ("category" = Option<String>, Query, description = "Registry category id the provider lists (see `categories`)"),
        ("loaders" = Option<String>, Query, description = "Comma-separated loaders for the category (paper, purpur, velocity, fabric, forge, ...)"),
        ("game_version" = Option<String>, Query, description = "Minecraft version, e.g. 1.21.4"),
        ("offset" = Option<u32>, Query, description = "Result offset, multiples of 20, at most 9000"),
        ("sort" = Option<String>, Query, description = "relevance | downloads | follows | newest | updated"),
        ("server_side" = Option<bool>, Query, description = "Only server-side projects (Modrinth); default true for mod and modpack"),
        ("genres" = Option<String>, Query, description = "v1.3: comma-separated genre ids from `categories` (any of them matches). A provider with no tag for any of them answers no hits"),
    ))]
    pub async fn search(
        state: GetState,
        user: GetUser,
        Path(provider): Path<String>,
        Query(params): Query<SearchParams>,
    ) -> ApiResponseResult {
        let category = pick_category(params.kind, params.category.as_deref())?;
        let Some(q) = market::clean_query(&params.q) else { return Err(bad("the search text is too long or invalid")) };
        let Some(loaders) = market::parse_loaders_for(&params.loaders, category) else {
            return Err(bad("unknown loader for this category"));
        };
        let gv = game_version(params.game_version.as_deref())?;
        if params.offset > market::MAX_OFFSET {
            return Err(bad("offset too large"));
        }
        let sort = match params.sort.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            None => None,
            Some(s) => Some(Sort::parse(s).ok_or_else(|| bad("unknown sort"))?),
        };
        let Some(genres) = market::parse_genres(&params.genres, category) else {
            return Err(bad("unknown genre for this category"));
        };
        // a disabled provider returns an empty search page cleanly
        if let Some(p0) = Provider::parse(&provider)
            && disabled_sources(&state).await.iter().any(|d| d == p0.id())
        {
            return ApiResponse::new_serialized(market::SearchPage { hits: vec![], total_hits: 0, offset: params.offset })
                .ok();
        }
        // a provider that can't filter by any picked genre would ignore the filter: answer nothing instead (before
        // the key lookup and rate limit; unknown providers and kinds still get prepare's errors)
        if let Some(p0) = Provider::parse(&provider)
            && category.supported_by(p0)
            && !genres.is_empty()
            && genres.iter().all(|g| g.tag(p0).is_none())
        {
            return ApiResponse::new_serialized(market::SearchPage { hits: vec![], total_hits: 0, offset: params.offset })
                .ok();
        }
        let (p, key) = prepare(&state, &user, &provider, category).await?;
        let opts = SearchOpts {
            sort,
            server_side: params.server_side.unwrap_or(category.server_side_default()),
            genres: &genres,
            ..SearchOpts::new(category, &loaders, gv, params.offset)
        };
        let page = search_page(&state, p, key, &q, &opts).await?;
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
        ("provider" = String, description = "modrinth | hangar | curseforge | ftb | atlauncher (the last two: modpacks only)"),
        ("project" = String, description = "Project id from search (Modrinth id, Hangar slug, CurseForge id, FTB id, ATLauncher safeName)"),
        ("kind" = Option<String>, Query, description = "plugin | mod (v0.5; `category` wins when both are given)"),
        ("category" = Option<String>, Query, description = "Registry category id"),
        ("loaders" = Option<String>, Query, description = "Comma-separated loaders for the category"),
        ("game_version" = Option<String>, Query, description = "Minecraft version, e.g. 1.21.4"),
    ))]
    pub async fn versions(
        state: GetState,
        user: GetUser,
        Path((provider, project)): Path<(String, String)>,
        Query(params): Query<VersionParams>,
    ) -> ApiResponseResult {
        let category = pick_category(params.kind, params.category.as_deref())?;
        let Some(loaders) = market::parse_loaders_for(&params.loaders, category) else {
            return Err(bad("unknown loader for this category"));
        };
        let gv = game_version(params.game_version.as_deref())?;
        let (p, key) = prepare(&state, &user, &provider, category).await?;
        if !market::valid_project_id(p, &project) {
            return Err(bad("invalid project id"));
        }
        let url = match p {
            Provider::Modrinth => market::modrinth::versions_url_for(&project, category, &loaders, gv),
            Provider::Hangar => market::hangar::versions_url(&project, &loaders, gv),
            Provider::CurseForge => market::curseforge::files_url_for(&project, category, &loaders, gv),
            Provider::Ftb | Provider::Atlauncher => {
                let Some(versions) = catalog::listed_versions(&state, p, &project).await.map_err(|e| unreachable_provider(p, e))? else {
                    return ApiResponse::error("project not found").with_status(StatusCode::NOT_FOUND).ok();
                };
                let versions = listed_filter(versions, &loaders, gv);
                return ApiResponse::new_serialized(VersionsResponse { versions }).ok();
            }
        };
        let platform = market::hangar::platform(&loaders);
        let Some(versions) = get_cached(&state, p, url, key, "versions", move |b| match p {
            Provider::Modrinth => market::modrinth::parse_versions(b),
            Provider::Hangar => market::hangar::parse_versions(b, platform),
            // FTB and ATLauncher returned above
            Provider::CurseForge | Provider::Ftb | Provider::Atlauncher => market::curseforge::parse_files(b),
        })
        .await?
        else {
            return ApiResponse::error("project not found").with_status(StatusCode::NOT_FOUND).ok();
        };
        let mut versions = market::restrict_files(versions, category, p);
        market::known_deps::apply(p, &project, &mut versions);
        ApiResponse::new_serialized(VersionsResponse { versions }).ok()
    }

    /// The loader and game version filters on FTB / ATLauncher versions (the providers don't filter): a version
    /// whose loader isn't known (ATLauncher, older than the newest few) is kept.
    fn listed_filter(versions: Vec<market::Version>, loaders: &[String], gv: Option<&str>) -> Vec<market::Version> {
        versions
            .into_iter()
            .filter(|v| loaders.is_empty() || v.loaders.is_empty() || v.loaders.iter().any(|l| loaders.contains(l)))
            .filter(|v| gv.is_none_or(|g| v.game_versions.iter().any(|x| x == g)))
            .collect()
    }

    /// Project detail from the provider (cached per URL). Authors and the long body are extra calls; when one of
    /// those fails the detail is still returned without it.
    async fn load_detail(
        state: &GetState,
        p: Provider,
        key: Option<String>,
        id: &str,
        category: Option<Category>,
    ) -> Result<Option<ListingDetail>, ApiResponse> {
        let tag = format!("detail-{}", category.map(Category::id).unwrap_or("auto"));
        match p {
            Provider::Modrinth => {
                let Some(mut d) = get_cached(state, p, detail::modrinth::project_url(id), None, &tag, move |b| {
                    detail::modrinth::parse_project(b, category)
                })
                .await?
                else {
                    return Ok(None);
                };
                match get_cached(state, p, detail::modrinth::members_url(&d.project_id), None, "members", |b| {
                    detail::modrinth::parse_members(b)
                })
                .await
                {
                    Ok(Some(a)) => d.authors = a,
                    Ok(None) => {}
                    Err(_) => tracing::warn!("modrinth members for {} unavailable", d.project_id),
                }
                Ok(Some(d))
            }
            Provider::Hangar => {
                let Some(mut d) =
                    get_cached(state, p, detail::hangar::project_url(id), None, &tag, |b| detail::hangar::parse_project(b)).await?
                else {
                    return Ok(None);
                };
                if d.body.is_empty() {
                    match get_cached_as(state, p, detail::hangar::main_page_url(&d.slug), None, "text/plain", "page", |b| {
                        detail::hangar::parse_main_page(b)
                    })
                    .await
                    {
                        Ok(Some(body)) => d.set_body(body, "markdown"),
                        Ok(None) => {}
                        Err(_) => tracing::warn!("hangar main page for {} unavailable", d.slug),
                    }
                }
                match get_cached(state, p, detail::hangar::members_url(&d.slug), None, "members", |b| detail::hangar::parse_members(b))
                    .await
                {
                    Ok(Some(a)) if !a.is_empty() => d.authors = a,
                    Ok(_) => {}
                    Err(_) => tracing::warn!("hangar members for {} unavailable", d.slug),
                }
                Ok(Some(d))
            }
            Provider::CurseForge => {
                let Some(mut d) =
                    get_cached(state, p, detail::curseforge::mod_url(id), key.clone(), &tag, |b| detail::curseforge::parse_mod(b))
                        .await?
                else {
                    return Ok(None);
                };
                if let Some(c) = category {
                    d.category = c.id().into();
                }
                match get_cached(state, p, detail::curseforge::description_url(id), key, "description", |b| {
                    detail::curseforge::parse_description(b)
                })
                .await
                {
                    Ok(Some(body)) => d.set_body(body, "html"),
                    Ok(None) => {}
                    Err(_) => tracing::warn!("curseforge description for {id} unavailable"),
                }
                Ok(Some(d))
            }
            Provider::Ftb => Ok(catalog::ftb_pack(state, id).await.map_err(|e| unreachable_provider(p, e))?.map(|x| x.detail)),
            Provider::Atlauncher => Ok(catalog::atl_pack(state, id).await.map_err(|e| unreachable_provider(p, e))?.map(|x| x.detail())),
        }
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(ListingDetail)),
        (status = BAD_REQUEST, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
        (status = CONFLICT, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
        (status = BAD_GATEWAY, body = ApiError),
    ), params(
        ("provider" = String, description = "modrinth | hangar | curseforge | ftb | atlauncher (the last two: modpacks only)"),
        ("project" = String, description = "Project id from search (Modrinth id or slug, Hangar slug, CurseForge id, FTB id, ATLauncher safeName)"),
        ("category" = Option<String>, Query, description = "Category to report (else derived from the provider's project type)"),
    ))]
    pub async fn project(
        state: GetState,
        user: GetUser,
        Path((provider, project)): Path<(String, String)>,
        Query(params): Query<DetailParams>,
    ) -> ApiResponseResult {
        let category = match params.category.as_deref().map(str::trim).filter(|c| !c.is_empty()) {
            None => None,
            Some(c) => Some(Category::parse(c).ok_or_else(|| bad("unknown category"))?),
        };
        let (p, key) = provider_and_key(&state, &user, &provider).await?;
        if category.is_some_and(|c| !c.supported_by(p)) {
            return Err(bad("this provider has no add-ons of that kind"));
        }
        if !market::valid_project_id(p, &project) {
            return Err(bad("invalid project id"));
        }
        match load_detail(&state, p, key, &project, category).await? {
            Some(d) => ApiResponse::new_serialized(d).ok(),
            None => ApiResponse::error("project not found").with_status(StatusCode::NOT_FOUND).ok(),
        }
    }

    #[derive(ToSchema, Serialize)]
    pub struct AuthorResponse {
        author: AuthorProfile,
        projects: Vec<Hit>,
        /// v1.2 "On your servers": the caller's servers with one of these projects installed (install engine index).
        on_your_servers: OnYourServers,
    }

    #[derive(ToSchema, Serialize, Deserialize, Clone, Default)]
    pub struct OnYourServers {
        servers: i64,
        installs: i64,
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(AuthorResponse)),
        (status = BAD_REQUEST, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
        (status = BAD_GATEWAY, body = ApiError),
    ), params(
        ("provider" = String, description = "modrinth | hangar (CurseForge, FTB and ATLauncher have no author API: 404)"),
        ("author" = String, description = "Modrinth user id or username, Hangar user or organization name"),
    ))]
    pub async fn author(state: GetState, user: GetUser, Path((provider, author)): Path<(String, String)>) -> ApiResponseResult {
        let Some(p) = Provider::parse(&provider) else {
            return ApiResponse::error("unknown provider").with_status(StatusCode::NOT_FOUND).ok();
        };
        if matches!(p, Provider::CurseForge | Provider::Ftb | Provider::Atlauncher) {
            return ApiResponse::error(format!("author pages are not available for {}", p.name())).with_status(StatusCode::NOT_FOUND).ok();
        }
        if !detail::valid_author_id(&author) {
            return Err(bad("invalid author id"));
        }
        state.cache.ratelimit("h0rizon/market", USER_LIMIT, USER_WINDOW_SECS, user.uuid.to_string()).await?;
        let not_found = || ApiResponse::error("author not found").with_status(StatusCode::NOT_FOUND).ok();
        let (profile, projects) = match p {
            Provider::Modrinth => {
                let Some(a) = get_cached(&state, p, detail::modrinth::user_url(&author), None, "user", |b| detail::modrinth::parse_user(b))
                    .await?
                else {
                    return not_found();
                };
                let name = a.name.clone();
                let projects = get_cached(&state, p, detail::modrinth::user_projects_url(&a.id), None, "user-projects", move |b| {
                    detail::modrinth::parse_user_projects(b, &name)
                })
                .await?
                .unwrap_or_default();
                (a, projects)
            }
            _ => {
                let Some(a) = get_cached(&state, p, detail::hangar::user_url(&author), None, "user", |b| detail::hangar::parse_user(b))
                    .await?
                else {
                    return not_found();
                };
                let projects = get_cached(&state, p, market::hangar::owner_projects_url(&a.name), None, "user-projects", |b| {
                    market::hangar::parse_search(b, 0)
                })
                .await?
                .map(|s| s.hits)
                .unwrap_or_default();
                (a, projects)
            }
        };
        let ids: Vec<String> = projects.iter().map(|h| h.project_id.clone()).collect();
        let (servers, installs) = crate::market::community::store::installs_on_my_servers(&state.database, user.uuid, p.id(), &ids).await?;
        ApiResponse::new_serialized(AuthorResponse { author: profile, projects, on_your_servers: OnYourServers { servers, installs } }).ok()
    }

    #[derive(ToSchema, Serialize, Deserialize, Clone)]
    pub struct HomeSection {
        /// `featured` | `trending` | `trending-month` | `popular` | `new` | `updated`.
        id: String,
        title: String,
        items: Vec<Hit>,
        /// Trending only: places each item moved since the window started (D-046 phase 2).
        #[serde(default, skip_serializing_if = "Option::is_none")]
        moves: Option<market::trend::Movement>,
    }

    #[derive(ToSchema, Serialize, Deserialize, Clone)]
    pub struct HomeResponse {
        sections: Vec<HomeSection>,
    }

    /// Which provider feeds the sorted home rows for a category: Modrinth when it lists it, else CurseForge (worlds)
    /// when a key is set, else none (the rows come back empty).
    fn home_provider(c: Category, cf: bool) -> Option<Provider> {
        if c.supported_by(Provider::Modrinth) {
            Some(Provider::Modrinth)
        } else if cf && c.supported_by(Provider::CurseForge) {
            Some(Provider::CurseForge)
        } else {
            None
        }
    }

    async fn build_home(state: GetState, category: Category) -> anyhow::Result<HomeResponse> {
        let cf_key = provider_key(&state, Provider::CurseForge).await.ok().flatten();
        let mut sections = vec![];

        // admin featured rows, resolved through the (cached) detail call; rows that fail are skipped
        let rows = curation::featured_for(&state.database, category).await?;
        let mut featured = vec![];
        for r in rows.into_iter().take(HOME_FEATURED_MAX) {
            let Some(p) = Provider::parse(&r.provider) else { continue };
            let key = if p == Provider::CurseForge {
                match &cf_key {
                    Some(k) => Some(k.clone()),
                    None => continue,
                }
            } else {
                None
            };
            match load_detail(&state, p, key, &r.project_id, None).await {
                Ok(Some(d)) => featured.push(d.to_hit()),
                Ok(None) => tracing::warn!("featured {}/{} no longer exists", r.provider, r.project_id),
                Err(_) => tracing::warn!("featured {}/{} could not be loaded", r.provider, r.project_id),
            }
        }
        if !featured.is_empty() {
            sections.push(HomeSection { id: "featured".into(), title: "Featured".into(), items: featured, moves: None });
        }

        let provider = home_provider(category, cf_key.is_some());
        let rows = [
            ("trending", "Trending", Sort::Follows),
            ("popular", "Popular", Sort::Downloads),
            ("new", "New", Sort::Newest),
            ("updated", "Recently updated", Sort::Updated),
        ];
        let mut failures = 0;
        // Trending's candidates: the most followed, most downloaded and recently updated together (40 of each, read
        // with the shelves' own requests), so a project that is climbing fast can enter the pool
        let mut pool: Vec<Hit> = vec![];
        let mut trending_at = None;
        for (id, title, sort) in rows {
            let items = match provider {
                None => vec![],
                Some(p) => {
                    let key = if p == Provider::CurseForge { cf_key.clone() } else { None };
                    let opts = SearchOpts {
                        sort: Some(sort),
                        server_side: category.server_side_default(),
                        limit: if id == "new" { HOME_ITEMS } else { TREND_CANDIDATES },
                        ..SearchOpts::new(category, &[], None, 0)
                    };
                    match search_page(&state, p, key, "", &opts).await {
                        Ok(page) => page.hits,
                        Err(_) => {
                            failures += 1;
                            vec![]
                        }
                    }
                }
            };
            if id != "new" {
                for h in &items {
                    if !pool.iter().any(|x| x.project_id == h.project_id) {
                        pool.push(h.clone());
                    }
                }
            }
            if id == "trending" {
                trending_at = Some(sections.len());
                continue;
            }
            let items = items.into_iter().take(HOME_ITEMS as usize).collect();
            sections.push(HomeSection { id: id.into(), title: title.into(), items, moves: None });
        }
        let trend = trending_sections(&state, category, provider, pool).await;
        let at = trending_at.unwrap_or(sections.len()).min(sections.len());
        sections.splice(at..at, trend);
        if failures == rows.len() {
            // don't cache an all-empty page for 10 minutes because a provider blipped
            anyhow::bail!("every home row failed");
        }
        Ok(HomeResponse { sections })
    }

    /// Auto Trending (D-046 phase 2): the candidates ranked by downloads gained over a week and a month from the
    /// daily snapshots in `market::trend`, today's snapshot written, and how far each moved. Snapshot errors only
    /// cost the gains and moves: the provider's order is served then.
    async fn trending_sections(state: &GetState, category: Category, provider: Option<Provider>, items: Vec<Hit>) -> Vec<HomeSection> {
        let section = |id: &str, items: Vec<Hit>, moves: Option<market::trend::Movement>| HomeSection {
            id: id.into(),
            title: "Trending".into(),
            items,
            moves,
        };
        let Some(p) = provider.filter(|_| !items.is_empty()) else {
            return vec![section("trending", items.clone(), None), section("trending-month", items, None)];
        };
        let (cat, prov) = (category.id(), p.id());
        let db = &state.database;
        let now: Vec<(String, i64)> = items.iter().map(|h| (h.project_id.clone(), h.downloads)).collect();
        let past_w = market::trend::downloads_since(db, cat, prov, 7).await.unwrap_or_default();
        let past_m = market::trend::downloads_since(db, cat, prov, 30).await.unwrap_or_default();
        let week = market::trend::rank_by_gain(&now, &past_w);
        let month = market::trend::rank_by_gain(&now, &past_m);
        let rank_of = |order: &[usize], i: usize| order.iter().position(|x| *x == i).map(|r| r as i32 + 1);
        // ranks are stored only once they come from real gains, so movement never compares against the provider's order
        let rows: Vec<(String, i64, Option<i32>, Option<i32>)> = now
            .iter()
            .enumerate()
            .map(|(i, (id, d))| {
                let w = if past_w.is_empty() { None } else { rank_of(&week, i) };
                let m = if past_m.is_empty() { None } else { rank_of(&month, i) };
                (id.clone(), *d, w, m)
            })
            .collect();
        if let Err(err) = market::trend::record(db, cat, prov, &rows).await {
            tracing::warn!("trending snapshot failed: {err:#}");
        }
        let mut out = vec![];
        for (id, order, days, is_month) in [("trending", &week, 7, false), ("trending-month", &month, 30, true)] {
            let top: Vec<Hit> = order.iter().take(TREND_ITEMS).filter_map(|i| items.get(*i).cloned()).collect();
            let ids: Vec<String> = top.iter().map(|h| h.project_id.clone()).collect();
            let moves = match market::trend::ranks_at(db, cat, prov, days, is_month).await {
                Ok((since, then)) => Some(market::trend::movement(&ids, &then, since)),
                Err(_) => None,
            };
            out.push(section(id, top, moves));
        }
        out
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(HomeResponse)),
        (status = BAD_REQUEST, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
        (status = BAD_GATEWAY, body = ApiError),
    ), params(
        ("category" = Option<String>, Query, description = "Registry category id, default plugin"),
    ))]
    pub async fn home(state: GetState, user: GetUser, Query(params): Query<HomeParams>) -> ApiResponseResult {
        let category = match params.category.as_deref().map(str::trim).filter(|c| !c.is_empty()) {
            None => Category::Plugin,
            Some(c) => Category::parse(c).ok_or_else(|| bad("unknown category"))?,
        };
        state.cache.ratelimit("h0rizon/market", USER_LIMIT, USER_WINDOW_SECS, user.uuid.to_string()).await?;
        let st = state.clone();
        let home = state
            .cache
            .cached(&curation::home_cache_key(category), HOME_TTL_SECS, || build_home(st, category))
            .await
            .map_err(|err| {
                tracing::warn!("marketplace home failed: {err:#}");
                ApiResponse::error("the marketplace could not be loaded right now, try again shortly")
                    .with_status(StatusCode::BAD_GATEWAY)
            })?;
        ApiResponse::new_serialized(home).ok()
    }

    #[derive(ToSchema, Deserialize)]
    pub struct FlagCheckPayload {
        /// At most 200.
        items: Vec<FlagQuery>,
    }

    #[derive(ToSchema, Serialize)]
    pub struct FlagCheckResponse {
        flags: Vec<FlagMatch>,
    }

    /// Admin security flags that match any of the given items (a whole-project flag matches every version).
    #[utoipa::path(post, path = "/", responses(
        (status = OK, body = inline(FlagCheckResponse)),
        (status = BAD_REQUEST, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
    ), request_body = inline(FlagCheckPayload))]
    pub async fn flags_check(
        state: GetState,
        user: GetUser,
        shared::Payload(data): shared::Payload<FlagCheckPayload>,
    ) -> ApiResponseResult {
        if let Err(msg) = curation::validate_flag_query(&data.items) {
            return Err(bad(&msg));
        }
        state.cache.ratelimit("h0rizon/market", USER_LIMIT, USER_WINDOW_SECS, user.uuid.to_string()).await?;
        let flags = curation::check_flags(&state.database, &data.items).await?;
        ApiResponse::new_serialized(FlagCheckResponse { flags }).ok()
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn category_choice() {
            assert_eq!(pick_category(Some(Kind::Mod), None).ok(), Some(Category::Mod));
            assert_eq!(pick_category(Some(Kind::Mod), Some("datapack")).ok(), Some(Category::Datapack));
            assert_eq!(pick_category(Some(Kind::Plugin), Some(" ")).ok(), Some(Category::Plugin));
            assert!(pick_category(None, None).is_err());
            assert!(pick_category(None, Some("shader")).is_err());
            assert_eq!(home_provider(Category::Plugin, false), Some(Provider::Modrinth));
            assert_eq!(home_provider(Category::World, false), None);
            assert_eq!(home_provider(Category::World, true), Some(Provider::CurseForge));
            assert_eq!(home_provider(Category::Preset, true), None);
        }

        #[test]
        fn listed_versions_filter_by_loader_and_game_version() {
            let v = |id: &str, loaders: &[&str], games: &[&str]| market::Version {
                id: id.into(),
                name: id.into(),
                version_number: id.into(),
                version_type: "release".into(),
                game_versions: games.iter().map(|s| s.to_string()).collect(),
                loaders: loaders.iter().map(|s| s.to_string()).collect(),
                date_published: None,
                files: vec![],
                dependencies: vec![],
                unavailable: None,
                changelog: None,
                downloads: None,
            };
            let all = vec![v("a", &["forge"], &["1.20.1"]), v("b", &["neoforge"], &["1.21.1"]), v("c", &[], &["1.21.1"])];
            let ids = |vs: Vec<market::Version>| vs.into_iter().map(|v| v.id).collect::<Vec<_>>();
            assert_eq!(ids(listed_filter(all.clone(), &[], None)), vec!["a", "b", "c"]);
            // an unknown loader (older ATLauncher versions) is kept
            assert_eq!(ids(listed_filter(all.clone(), &["neoforge".into()], None)), vec!["b", "c"]);
            assert_eq!(ids(listed_filter(all, &["forge".into()], Some("1.21.1"))), vec!["c"]);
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
        // v0.7 library (before the `{provider}` catch-alls)
        .merge(super::library::router(state))
        // v0.8 presets
        .merge(super::presets::client_router(state))
        .merge(super::showcase::client_router(state))
        // v0.9 community
        .merge(super::community::client_router(state))
        .merge(super::moderation::client_router(state))
        .merge(super::extras::client_router(state))
        .merge(super::social::client_router(state))
        .merge(super::home::client_router(state))
        .merge(super::v12::client_router(state))
        .nest("/market/providers", OpenApiRouter::new().routes(routes!(market::providers)).with_state(state.clone()))
        .nest("/market/{provider}/search", OpenApiRouter::new().routes(routes!(market::search)).with_state(state.clone()))
        .nest(
            "/market/{provider}/projects/{project}/versions",
            OpenApiRouter::new().routes(routes!(market::versions)).with_state(state.clone()),
        )
        // v0.6 catalog
        .nest("/market/categories", OpenApiRouter::new().routes(routes!(market::categories)).with_state(state.clone()))
        .nest("/market/home", OpenApiRouter::new().routes(routes!(market::home)).with_state(state.clone()))
        .nest("/market/flags/check", OpenApiRouter::new().routes(routes!(market::flags_check)).with_state(state.clone()))
        .nest(
            "/market/{provider}/projects/{project}",
            OpenApiRouter::new().routes(routes!(market::project)).with_state(state.clone()),
        )
        .nest(
            "/market/{provider}/authors/{author}",
            OpenApiRouter::new().routes(routes!(market::author)).with_state(state.clone()),
        )
        .with_state(state.clone())
}
