//! `/api/client/h0rizon/servers` — self-serve server creation for signed-in users (ADR 0005).
//! The parent client router has already checked the session (or API key).

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod quota {
    use serde::Serialize;
    use shared::{
        GetState,
        models::user::GetUser,
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize)]
    pub struct Plan {
        memory_mb: i64,
        disk_mb: i64,
        cpu_percent: i32,
        backups: i32,
    }

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        /// Self-serve is switched on and configured. When false, the panel shows no "New server" button.
        enabled: bool,
        max_servers: i32,
        used: i64,
        /// What every self-serve server gets.
        plan: Plan,
    }

    #[utoipa::path(get, path = "/", responses((status = OK, body = inline(Response))))]
    pub async fn route(state: GetState, user: GetUser) -> ApiResponseResult {
        let config = crate::selfserve::load_config(&state.database).await?;
        let max_servers = crate::selfserve::quota(&state.database, user.uuid).await?;
        let used = crate::selfserve::used(&state.database, user.uuid).await?;
        ApiResponse::new_serialized(Response {
            enabled: config.usable(),
            max_servers,
            used,
            plan: Plan {
                memory_mb: config.memory_mb,
                disk_mb: config.disk_mb,
                cpu_percent: config.cpu_percent,
                backups: config.backups,
            },
        })
        .ok()
    }
}

mod create {
    use axum::http::{HeaderMap, StatusCode};
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{
            ByUuid, CreatableModel,
            nest_egg::NestEgg,
            node_allocation::NodeAllocation,
            server::{AdminApiServerLimits, ApiServerFeatureLimits, CreateServerOptions, Server},
            user::GetUser,
            user_activity::GetUserActivityLogger,
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    const CREATE_LIMIT: u64 = 5;
    const CREATE_WINDOW_SECS: u64 = 600;

    #[derive(ToSchema, Deserialize)]
    pub struct Payload {
        /// 3–64 characters.
        name: String,
    }

    #[derive(ToSchema, Serialize)]
    pub struct Response {
        server: uuid::Uuid,
        /// false when this Idempotency-Key already created a server (the same one is returned).
        created: bool,
    }

    fn deny(status: StatusCode, msg: &str) -> ApiResponseResult {
        ApiResponse::error(msg).with_status(status).ok()
    }

    #[utoipa::path(post, path = "/", responses(
        (status = CREATED, body = inline(Response)),
        (status = OK, body = inline(Response)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
        (status = CONFLICT, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
    ), params(
        ("Idempotency-Key" = String, Header, description = "8–64 letters, digits, - or _; a retry with the same key returns the same server"),
    ), request_body = inline(Payload))]
    pub async fn route(
        state: GetState,
        user: GetUser,
        activity_logger: GetUserActivityLogger,
        headers: HeaderMap,
        shared::Payload(data): shared::Payload<Payload>,
    ) -> ApiResponseResult {
        let Some(key) = headers.get("idempotency-key").and_then(|v| v.to_str().ok()) else {
            return deny(StatusCode::BAD_REQUEST, "an Idempotency-Key header is required");
        };
        if !crate::selfserve::valid_key(key) {
            return deny(StatusCode::BAD_REQUEST, "the Idempotency-Key must be 8–64 letters, digits, - or _");
        }
        let Some(name) = crate::selfserve::clean_name(&data.name) else {
            return deny(StatusCode::BAD_REQUEST, "the server name must be 3–64 characters");
        };
        let external_id = format!("{}{}:{}", crate::selfserve::EXTERNAL_ID_PREFIX, user.uuid, key);

        // one creation at a time per user: the quota check and the insert must not interleave
        let lock = crate::selfserve::user_lock(user.uuid);
        let _guard = lock.lock().await;

        if let Some(server) = crate::selfserve::existing(&state.database, user.uuid, &external_id).await? {
            return ApiResponse::new_serialized(Response { server, created: false }).ok();
        }

        state
            .cache
            .ratelimit("h0rizon/selfserve-create", CREATE_LIMIT, CREATE_WINDOW_SECS, user.uuid.to_string())
            .await?;

        let config = crate::selfserve::load_config(&state.database).await?;
        let (Some(node_uuid), Some(egg_uuid)) = (config.node_uuid, config.egg_uuid) else {
            return deny(StatusCode::FORBIDDEN, "creating servers yourself isn't available on this panel");
        };
        if !config.enabled {
            return deny(StatusCode::FORBIDDEN, "creating servers yourself isn't available on this panel");
        }
        let max = crate::selfserve::quota(&state.database, user.uuid).await?;
        let used = crate::selfserve::used(&state.database, user.uuid).await?;
        if used >= i64::from(max) {
            return deny(
                StatusCode::FORBIDDEN,
                if max == 0 {
                    "your account can't create servers yet; ask an administrator"
                } else {
                    "you've reached your server limit; delete one or ask an administrator"
                },
            );
        }

        let Some(egg) = NestEgg::by_uuid_optional(&state.database, egg_uuid).await? else {
            tracing::warn!("h0rizon self-serve egg {egg_uuid} no longer exists");
            return deny(StatusCode::CONFLICT, "self-serve is misconfigured (egg missing); ask an administrator");
        };
        let (Some(startup), Some(image)) = (egg.startup_commands.values().next(), egg.docker_images.values().next())
        else {
            return deny(StatusCode::CONFLICT, "self-serve is misconfigured (egg has no startup or image)");
        };

        // the node's port pools first (Networking, v1.7); a node without pools keeps the self-serve range
        let pooled = match crate::networking::pick(&state.database, node_uuid).await {
            Ok(p) => p,
            Err(e) => {
                tracing::warn!("h0rizon self-serve pool pick: {e}");
                crate::networking::Pick::NoPools
            }
        };
        let allocation = match pooled {
            crate::networking::Pick::Found(a) => a,
            crate::networking::Pick::Full => {
                return deny(StatusCode::CONFLICT, "no free port is left for new servers; ask an administrator");
            }
            crate::networking::Pick::NoPools => match NodeAllocation::get_random(
                &state.database,
                node_uuid,
                config.port_start as u16,
                config.port_end as u16,
                1,
                &[],
            )
            .await
            {
                Ok(a) if !a.is_empty() => a[0],
                Ok(_) | Err(_) => {
                    return deny(StatusCode::CONFLICT, "no free port is left for new servers; ask an administrator");
                }
            },
        };

        // built through serde like the admin route's payload: the struct carries an extension overlay field
        let feature_limits: ApiServerFeatureLimits = serde_json::from_value(serde_json::json!({
            "allocations": 1,
            "databases": 0,
            "backups": config.backups,
            "schedules": config.schedules,
        }))?;

        let options = CreateServerOptions {
            node_uuid,
            owner_uuid: user.uuid,
            egg_uuid,
            backup_configuration_uuid: None,
            allocation_uuid: Some(allocation),
            allocation_uuids: Vec::new(),
            start_on_completion: false,
            // the H0rizon egg's installer writes the launcher; instances are added afterwards
            skip_installer: false,
            external_id: Some(external_id.as_str().into()),
            name: name.as_str().into(),
            description: Some("Created with H0rizon".into()),
            limits: AdminApiServerLimits {
                cpu: config.cpu_percent,
                memory: config.memory_mb,
                memory_overhead: 0,
                swap: 0,
                disk: config.disk_mb,
                io_weight: None,
                bandwidth: None,
            },
            pinned_cpus: Vec::new(),
            startup: startup.clone(),
            image: image.clone(),
            labels: Default::default(),
            timezone: None,
            trash: None,
            hugepages_passthrough_enabled: false,
            kvm_passthrough_enabled: false,
            feature_limits,
            variables: Default::default(),
        };
        let server = match Server::create(&state, options).await {
            Ok(server) => server,
            // two creations picked the same free port at once (server_allocations is unique); as the admin route
            Err(err) if err.is_unique_violation() => {
                return deny(StatusCode::CONFLICT, "that port was just taken by another new server; please try again");
            }
            Err(err) => return ApiResponse::from(err).ok(),
        };

        activity_logger
            .log(
                "h0rizon:server.create",
                serde_json::json!({ "server": server.uuid, "name": name, "egg": egg_uuid, "node": node_uuid }),
            )
            .await;

        ApiResponse::new_serialized(Response { server: server.uuid, created: true })
            .with_status(StatusCode::CREATED)
            .ok()
    }
}

mod setup {
    use axum::{extract::Path, http::StatusCode};
    use serde::Serialize;
    use shared::{
        ApiError, GetState,
        models::{
            ByUuid,
            server::{Server, ServerInstallOptions, ServerStatus},
            user::GetUser,
            user_activity::GetUserActivityLogger,
        },
        response::{ApiResponse, ApiResponseResult},
    };
    use utoipa::ToSchema;

    const RETRY_LIMIT: u64 = 3;
    const RETRY_WINDOW_SECS: u64 = 600;

    #[derive(ToSchema, Serialize)]
    pub struct Empty {}

    /// First-run setup state of one of the caller's own servers. Core already locks every client route of a server
    /// while it installs or after a failed install (409), so the SPA only needs to know whether to show the setup
    /// screen and whether "Try again" is allowed. 404 when the server isn't the caller's.
    #[utoipa::path(get, path = "/{server}/setup", responses(
        (status = OK, body = inline(crate::selfserve::SetupState)),
        (status = NOT_FOUND, body = ApiError),
    ), params(("server" = uuid::Uuid, description = "The server ID")))]
    pub async fn get(state: GetState, user: GetUser, Path(server): Path<uuid::Uuid>) -> ApiResponseResult {
        match crate::selfserve::load_setup_state(&state.database, user.uuid, server).await? {
            Some(s) => ApiResponse::new_serialized(s).ok(),
            None => ApiResponse::error("server not found").with_status(StatusCode::NOT_FOUND).ok(),
        }
    }

    /// Runs a failed first install again. Only for the caller's own self-serve server whose install failed; the
    /// server is locked by core until the install succeeds, so nothing else can be using it. `truncate_directory`
    /// stays false (CLAUDE.md rule 7).
    #[utoipa::path(post, path = "/{server}/setup/retry", responses(
        (status = ACCEPTED, body = inline(Empty)),
        (status = FORBIDDEN, body = ApiError),
        (status = NOT_FOUND, body = ApiError),
        (status = CONFLICT, body = ApiError),
        (status = TOO_MANY_REQUESTS, body = ApiError),
        (status = BAD_GATEWAY, body = ApiError),
    ), params(("server" = uuid::Uuid, description = "The server ID")))]
    pub async fn retry(
        state: GetState,
        user: GetUser,
        activity_logger: GetUserActivityLogger,
        Path(server_uuid): Path<uuid::Uuid>,
    ) -> ApiResponseResult {
        let not_found = || ApiResponse::error("server not found").with_status(StatusCode::NOT_FOUND).ok();
        state
            .cache
            .ratelimit("h0rizon/setup-retry", RETRY_LIMIT, RETRY_WINDOW_SECS, user.uuid.to_string())
            .await?;

        let Some(setup) = crate::selfserve::load_setup_state(&state.database, user.uuid, server_uuid).await? else {
            return not_found();
        };
        if !setup.self_serve {
            return ApiResponse::error("only servers you created yourself can be set up again here")
                .with_status(StatusCode::FORBIDDEN)
                .ok();
        }
        if !setup.can_retry {
            return ApiResponse::error("this server's installation has not failed")
                .with_status(StatusCode::CONFLICT)
                .ok();
        }
        let Some(mut server) = Server::by_uuid_optional(&state.database, server_uuid).await? else {
            return not_found();
        };

        // InstallFailed -> none, atomically: a second click (or the stock "unlock") that got there first wins
        if !server
            .try_set_status(state.database.write(), Some(ServerStatus::InstallFailed), None)
            .await?
        {
            return ApiResponse::error("this server's installation has not failed")
                .with_status(StatusCode::CONFLICT)
                .ok();
        }

        let options = ServerInstallOptions { truncate_directory: false, ..Default::default() };
        if let Err(err) = server.install_with_options(&state, options).await {
            tracing::warn!("h0rizon setup retry for {server_uuid} failed to start: {err:#}");
            // put the lock back: the install never started, so the server must not look ready
            if let Err(err) = server
                .try_set_status(state.database.write(), None, Some(ServerStatus::InstallFailed))
                .await
            {
                tracing::error!("h0rizon setup retry for {server_uuid}: could not restore install_failed: {err:#}");
            }
            Server::invalidate_cached(&state.database, server_uuid).await;
            return ApiResponse::error("the node refused to start the installation; try again in a moment")
                .with_status(StatusCode::BAD_GATEWAY)
                .ok();
        }
        Server::invalidate_cached(&state.database, server_uuid).await;

        activity_logger
            .log("h0rizon:server.retry-install", serde_json::json!({ "server": server_uuid }))
            .await;

        ApiResponse::new_serialized(Empty {}).with_status(StatusCode::ACCEPTED).ok()
    }
}

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest("/quota", OpenApiRouter::new().routes(routes!(quota::route)).with_state(state.clone()))
        .routes(routes!(create::route))
        .routes(routes!(setup::get))
        .routes(routes!(setup::retry))
        .with_state(state.clone())
}
