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

        let allocation = match NodeAllocation::get_random(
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

pub fn router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new()
        .nest("/quota", OpenApiRouter::new().routes(routes!(quota::route)).with_state(state.clone()))
        .routes(routes!(create::route))
        .with_state(state.clone())
}
