//! Home › Customize (2026-11-29, D-045): one Home layout for everyone, set by an admin.
//! - `GET /api/client/h0rizon/home/layout`: any signed-in user; `{layout: null}` = the app's default.
//! - `PUT /api/admin/h0rizon/home/layout` `{layout}`: `settings.update`; `{layout: null}` resets it.
//! The layout is section ids per zone plus the hidden ones; the app owns the ids (it drops ones it doesn't know and
//! adds new sections in their default place), so the server only checks the shape and the size.

use shared::State;
use utoipa_axum::{router::OpenApiRouter, routes};

mod h {
    use axum::http::StatusCode;
    use serde::{Deserialize, Serialize};
    use shared::{
        ApiError, GetState,
        models::{admin_activity::GetAdminActivityLogger, user::{GetPermissionManager, GetUser}},
        response::{ApiResponse, ApiResponseResult},
    };
    use sqlx::Row;
    use utoipa::ToSchema;

    #[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
    pub struct Layout {
        /// Full-width sections in order; `columns` marks where the two columns sit.
        pub wide: Vec<String>,
        pub main: Vec<String>,
        pub side: Vec<String>,
        /// Sections nobody sees on Home.
        #[serde(default)]
        pub hidden: Vec<String>,
    }

    #[derive(ToSchema, Serialize, Deserialize)]
    pub struct Body {
        pub layout: Option<Layout>,
    }

    const MAX_IDS: usize = 32;

    fn valid_id(s: &str) -> bool {
        !s.is_empty() && s.len() <= 32 && s.bytes().all(|b| b.is_ascii_lowercase() || b == b'-')
    }

    pub fn check(l: &Layout) -> Result<(), &'static str> {
        for list in [&l.wide, &l.main, &l.side, &l.hidden] {
            if list.len() > MAX_IDS {
                return Err("too many sections");
            }
            if !list.iter().all(|s| valid_id(s)) {
                return Err("section ids are lower-case letters and dashes, at most 32");
            }
        }
        Ok(())
    }

    #[utoipa::path(get, path = "/", responses(
        (status = OK, body = inline(Body)),
        (status = UNAUTHORIZED, body = ApiError),
    ))]
    pub async fn get(state: GetState, _user: GetUser) -> ApiResponseResult {
        let row = sqlx::query("SELECT home_layout FROM h0_settings WHERE id").fetch_one(state.database.read()).await?;
        let raw: Option<serde_json::Value> = row.try_get("home_layout")?;
        // a stored value that no longer parses reads as the default
        let layout = raw.and_then(|v| serde_json::from_value::<Layout>(v).ok()).filter(|l| check(l).is_ok());
        ApiResponse::new_serialized(Body { layout }).ok()
    }

    #[utoipa::path(put, path = "/", responses(
        (status = OK, body = inline(Body)),
        (status = BAD_REQUEST, body = ApiError),
        (status = FORBIDDEN, body = ApiError),
    ), request_body = inline(Body))]
    pub async fn put(
        state: GetState,
        permissions: GetPermissionManager,
        activity_logger: GetAdminActivityLogger,
        shared::Payload(data): shared::Payload<Body>,
    ) -> ApiResponseResult {
        permissions.has_admin_permission("settings.update")?;
        if let Some(l) = &data.layout
            && let Err(e) = check(l)
        {
            return ApiResponse::error(e).with_status(StatusCode::BAD_REQUEST).ok();
        }
        let value = data.layout.as_ref().map(serde_json::to_value).transpose().map_err(anyhow::Error::from)?;
        sqlx::query("UPDATE h0_settings SET home_layout = $1, updated = now() WHERE id")
            .bind(&value)
            .execute(state.database.write())
            .await?;
        activity_logger.log("h0rizon:home-layout.update", serde_json::json!({ "layout": value })).await;
        ApiResponse::new_serialized(data).ok()
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        fn l(wide: &[&str], hidden: &[&str]) -> Layout {
            let v = |a: &[&str]| a.iter().map(|s| s.to_string()).collect();
            Layout { wide: v(wide), main: vec![], side: vec![], hidden: v(hidden) }
        }

        #[test]
        fn checks_ids_and_size() {
            assert!(check(&l(&["stats", "columns"], &["shelf"])).is_ok());
            assert!(check(&l(&["Stats"], &[])).is_err());
            assert!(check(&l(&["a b"], &[])).is_err());
            assert!(check(&l(&[], &[""])).is_err());
            let many: Vec<String> = (0..33).map(|_| "x".to_string()).collect();
            assert!(check(&Layout { wide: many, main: vec![], side: vec![], hidden: vec![] }).is_err());
            // `hidden` may be left out
            let parsed: Layout = serde_json::from_str(r#"{"wide":["columns"],"main":[],"side":[]}"#).unwrap();
            assert!(parsed.hidden.is_empty());
        }
    }
}

pub fn client_router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new().nest("/home/layout", OpenApiRouter::new().routes(routes!(h::get)).with_state(state.clone())).with_state(state.clone())
}

pub fn admin_router(state: &State) -> OpenApiRouter<State> {
    OpenApiRouter::new().nest("/home/layout", OpenApiRouter::new().routes(routes!(h::put)).with_state(state.clone())).with_state(state.clone())
}
