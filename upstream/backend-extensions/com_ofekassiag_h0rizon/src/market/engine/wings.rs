//! [`Ops`] on the real panel: the Wings file API through `Node::api_client` (the same calls the core client file
//! routes make, backend/src/routes/api/client/servers/_server_/files/*.rs @ release-1.2.9, with the subuser's
//! ignored files passed along like `.ignoring(server.subuser_ignored_files)`), core backups through
//! `ServerBackup::create` (the client backups POST route's path, incl. its backup-limit check and eviction), and a
//! permission re-check for the job's user before every op.

use std::{io::Cursor, sync::Arc};

use shared::{
    State,
    models::{
        ByUuid, CreatableModel,
        server::{Server, ServerInstallOptions, ServerStatus},
        server_backup::{ServerBackup, ServerBackupKind, retention::EvictionMode},
        user::{CredentialScope, PermissionManager, User},
    },
};
use tokio::io::AsyncReadExt;
use wings_api::client::{ApiHttpError, AsyncRequestReader, WingsClient};

use crate::market::HashAlgo;

use super::{
    manifest::Manifest,
    runner::{Ops, Stat},
    store,
};

/// Credential scope a job was confirmed with (`h0_market_jobs.scope`).
#[derive(Clone, Debug, serde::Serialize, serde::Deserialize, Default)]
pub struct Scope {
    pub api_key: bool,
    #[serde(default)]
    pub user: Vec<String>,
    #[serde(default)]
    pub admin: Vec<String>,
    #[serde(default)]
    pub server: Vec<String>,
}

impl Scope {
    pub fn from_credential(c: &CredentialScope) -> Self {
        match c {
            CredentialScope::Session => Self::default(),
            CredentialScope::ApiKey { user, admin, server } => Self {
                api_key: true,
                user: user.iter().map(|s| s.to_string()).collect(),
                admin: admin.iter().map(|s| s.to_string()).collect(),
                server: server.iter().map(|s| s.to_string()).collect(),
            },
        }
    }

    pub fn to_credential(&self) -> CredentialScope {
        if !self.api_key {
            return CredentialScope::Session;
        }
        let conv = |v: &Vec<String>| Arc::new(v.iter().map(|s| compact_str::CompactString::from(s.as_str())).collect::<Vec<_>>());
        CredentialScope::ApiKey { user: conv(&self.user), admin: conv(&self.admin), server: conv(&self.server) }
    }
}

/// The server as the job's user sees it now (None = no access any more, or the account is suspended).
pub async fn server_for_user(state: &State, user_uuid: uuid::Uuid, server: uuid::Uuid, scope: &Scope) -> anyhow::Result<Option<(Server, PermissionManager)>> {
    let Some(user) = User::by_uuid_optional_cached(&state.database, user_uuid).await? else { return Ok(None) };
    if user.suspended {
        return Ok(None);
    }
    let pm = PermissionManager::new(&user, scope.to_credential());
    let Some(s) = Server::by_user_identifier(&state.database, &pm, &server.to_string()).await? else { return Ok(None) };
    let pm = pm.for_server(&s);
    Ok(Some((s, pm)))
}

pub async fn client_for(state: &State, server: &Server) -> anyhow::Result<WingsClient> {
    Ok(server
        .node
        .fetch_cached(&state.database)
        .await?
        .api_client(&state.database)
        .await?
        .ignoring(server.subuser_ignored_files.clone().unwrap_or_default()))
}

pub struct WingsOps {
    pub state: State,
    pub server: Server,
    pub user: uuid::Uuid,
    pub scope: Scope,
    pub client: WingsClient,
    pub trash: bool,
    pub instance_slug: String,
}

impl WingsOps {
    pub async fn new(state: &State, server_uuid: uuid::Uuid, user: uuid::Uuid, scope: Scope, instance_slug: String) -> anyhow::Result<Option<Self>> {
        let Some((server, _)) = server_for_user(state, user, server_uuid, &scope).await? else { return Ok(None) };
        let client = client_for(state, &server).await?;
        let settings = state.settings.get().await?;
        let trash = server.effective_trash(&settings).retention.is_some();
        drop(settings);
        Ok(Some(Self { state: state.clone(), server, user, scope, client, trash, instance_slug }))
    }
}

fn wings_err(e: ApiHttpError) -> anyhow::Error {
    e.into()
}

fn split(abs: &str) -> (String, String) {
    match abs.rfind('/') {
        Some(0) => ("/".into(), abs[1..].into()),
        Some(i) => (abs[..i].into(), abs[i + 1..].into()),
        None => ("/".into(), abs.into()),
    }
}

/// Read a file's text through `files/contents` (≤ `max` bytes). None when missing.
pub async fn read_text(client: &WingsClient, server: uuid::Uuid, abs: &str, max: u64) -> anyhow::Result<Option<String>> {
    let q = wings_api::servers_server_files_contents::get::Query { file: Some(abs.into()), max_size: Some(max), ..Default::default() };
    match client.get_servers_server_files_contents(server, &q).await {
        Ok(mut reader) => {
            let mut buf = Vec::new();
            (&mut reader).take(max + 1).read_to_end(&mut buf).await?;
            if buf.len() as u64 > max {
                anyhow::bail!("{abs} is too large");
            }
            Ok(Some(String::from_utf8_lossy(&buf).into_owned()))
        }
        Err(ApiHttpError::Http(s, _)) if s == reqwest::StatusCode::NOT_FOUND => Ok(None),
        Err(ApiHttpError::Http(s, _)) if s == reqwest::StatusCode::PAYLOAD_TOO_LARGE => anyhow::bail!("{abs} is too large"),
        Err(e) => Err(e.into()),
    }
}

/// The last `tail` bytes of a file (streamed; at most `max_read` bytes are read). None when missing.
pub async fn read_tail(client: &WingsClient, server: uuid::Uuid, abs: &str, tail: usize, max_read: u64) -> anyhow::Result<Option<String>> {
    let q = wings_api::servers_server_files_contents::get::Query { file: Some(abs.into()), ..Default::default() };
    match client.get_servers_server_files_contents(server, &q).await {
        Ok(reader) => {
            let mut r = reader.take(max_read);
            let mut ring: Vec<u8> = Vec::with_capacity(tail * 2);
            let mut chunk = vec![0u8; 64 * 1024];
            loop {
                let n = r.read(&mut chunk).await?;
                if n == 0 {
                    break;
                }
                ring.extend_from_slice(&chunk[..n]);
                if ring.len() > tail * 2 {
                    let cut = ring.len() - tail;
                    ring.drain(..cut);
                }
            }
            if ring.len() > tail {
                let cut = ring.len() - tail;
                ring.drain(..cut);
            }
            Ok(Some(String::from_utf8_lossy(&ring).into_owned()))
        }
        Err(ApiHttpError::Http(s, _)) if s == reqwest::StatusCode::NOT_FOUND => Ok(None),
        Err(e) => Err(e.into()),
    }
}

/// `files/stat` for several paths under `root` (relative names) → found entries by name.
pub async fn stat_many(client: &WingsClient, server: uuid::Uuid, root: &str, rels: &[String]) -> anyhow::Result<Vec<wings_api::DirectoryEntry>> {
    let mut out = vec![];
    for chunk in rels.chunks(200) {
        let body = wings_api::servers_server_files_stat::post::RequestBody { root: root.into(), files: chunk.iter().map(|s| s.as_str().into()).collect() };
        match client.post_servers_server_files_stat(server, &body).await {
            Ok(r) => out.extend(r.entries),
            Err(ApiHttpError::Http(s, _)) if s == reqwest::StatusCode::NOT_FOUND => {}
            Err(e) => return Err(e.into()),
        }
    }
    Ok(out)
}

/// `files/fingerprints` for absolute paths → path → hex digest.
pub async fn fingerprints(client: &WingsClient, server: uuid::Uuid, abs: &[String], algo: HashAlgo) -> anyhow::Result<std::collections::HashMap<String, String>> {
    let mut out = std::collections::HashMap::new();
    for chunk in abs.chunks(100) {
        let q = wings_api::servers_server_files_fingerprints::get::Query {
            algorithm: Some(match algo {
                HashAlgo::Sha512 => wings_api::Algorithm::Sha512,
                HashAlgo::Sha1 => wings_api::Algorithm::Sha1,
                HashAlgo::Md5 => wings_api::Algorithm::Md5,
            }),
            files: Some(chunk.iter().map(|s| s.as_str().into()).collect()),
            ..Default::default()
        };
        let r = client.get_servers_server_files_fingerprints(server, &q).await.map_err(wings_err)?;
        for (k, v) in r.fingerprints {
            out.insert(k.to_string(), v.to_string().to_ascii_lowercase());
        }
    }
    Ok(out)
}

/// One page of a directory listing (files and folders), up to `max` entries.
pub async fn list_dir(client: &WingsClient, server: uuid::Uuid, dir: &str, max: u64) -> anyhow::Result<Vec<wings_api::DirectoryEntry>> {
    let q = wings_api::servers_server_files_list::get::Query { directory: Some(dir.into()), per_page: Some(max), page: Some(1), ..Default::default() };
    match client.get_servers_server_files_list(server, &q).await {
        Ok(r) => Ok(r.entries),
        Err(ApiHttpError::Http(s, _)) if s == reqwest::StatusCode::NOT_FOUND || s == reqwest::StatusCode::EXPECTATION_FAILED => Ok(vec![]),
        Err(e) => Err(e.into()),
    }
}

/// Wings power state: true unless `offline`.
pub async fn is_running(client: &WingsClient, server: uuid::Uuid) -> anyhow::Result<bool> {
    let s = client.get_servers_server(server).await.map_err(wings_err)?;
    Ok(!matches!(s.state, wings_api::ServerState::Offline))
}

#[async_trait::async_trait]
impl Ops for WingsOps {
    async fn permission(&self, permission: &str) -> Result<(), String> {
        match server_for_user(&self.state, self.user, self.server.uuid, &self.scope).await {
            Ok(Some((s, pm))) => {
                if let Some(reason) = s.unavailable_reason() {
                    return Err(reason.to_string());
                }
                pm.has_server_permission(permission).map_err(|_| format!("you no longer have the {permission} permission on this server"))
            }
            Ok(None) => Err("you no longer have access to this server".into()),
            Err(e) => Err(format!("could not check permissions: {e}")),
        }
    }

    async fn running(&self) -> anyhow::Result<bool> {
        is_running(&self.client, self.server.uuid).await
    }

    async fn stat(&self, abs: &str) -> anyhow::Result<Option<Stat>> {
        let (dir, name) = split(abs);
        let e = stat_many(&self.client, self.server.uuid, &dir, &[name]).await?;
        Ok(e.first().map(|e| Stat { size: e.size, dir: e.directory }))
    }

    async fn pull(&self, url: &str, dir: &str, name: &str) -> anyhow::Result<()> {
        let body = wings_api::servers_server_files_pull::post::RequestBody {
            root: dir.into(),
            url: url.into(),
            file_name: Some(name.into()),
            use_header: false,
            foreground: true,
        };
        self.client.post_servers_server_files_pull(self.server.uuid, &body).await.map_err(wings_err)?;
        Ok(())
    }

    async fn fingerprint(&self, abs: &str, algo: HashAlgo) -> anyhow::Result<Option<String>> {
        Ok(fingerprints(&self.client, self.server.uuid, &[abs.to_string()], algo).await?.remove(abs))
    }

    async fn delete(&self, abs: &str) -> anyhow::Result<()> {
        let (dir, name) = split(abs);
        let body = wings_api::servers_server_files_delete::post::RequestBody { root: dir.into(), files: vec![name.into()] };
        match self.client.post_servers_server_files_delete(self.server.uuid, &body).await {
            Ok(_) => Ok(()),
            Err(ApiHttpError::Http(s, _)) if s == reqwest::StatusCode::NOT_FOUND => Ok(()),
            Err(e) => Err(e.into()),
        }
    }

    async fn trash(&self, abs: &str) -> anyhow::Result<()> {
        if !self.trash {
            return self.delete(abs).await;
        }
        let (dir, name) = split(abs);
        let body = wings_api::servers_server_files_trash::post::RequestBody { root: dir.into(), files: vec![name.into()] };
        let r = self.client.post_servers_server_files_trash(self.server.uuid, &body).await.map_err(wings_err)?;
        if !r.skipped.is_empty() {
            // the trash refused it (e.g. over its usage threshold): the snapshot holds a copy, delete it
            return self.delete(abs).await;
        }
        Ok(())
    }

    async fn copy(&self, from: &str, to: &str) -> anyhow::Result<()> {
        let (to_dir, _) = split(to);
        self.mkdir(&to_dir).await?;
        let body = wings_api::servers_server_files_copy_many::post::RequestBody {
            root: "/".into(),
            files: vec![wings_api::servers_server_files_copy_many::post::RequestBodyFiles {
                from: from.trim_start_matches('/').into(),
                to: to.trim_start_matches('/').into(),
            }],
            overwrite: true,
            foreground: true,
        };
        self.client.post_servers_server_files_copy_many(self.server.uuid, &body).await.map_err(wings_err)?;
        if self.stat(to).await?.is_none() {
            anyhow::bail!("the copy of {from} did not appear");
        }
        Ok(())
    }

    async fn rename(&self, from: &str, to: &str) -> anyhow::Result<bool> {
        let body = wings_api::servers_server_files_rename::put::RequestBody {
            root: "/".into(),
            files: vec![wings_api::servers_server_files_rename::put::RequestBodyFiles {
                from: from.trim_start_matches('/').into(),
                to: to.trim_start_matches('/').into(),
            }],
        };
        let extra = wings_api::servers_server_files_rename::put::Extra { create_directories: true, ..Default::default() };
        let r = self.client.put_servers_server_files_rename_with(self.server.uuid, &body, &extra).await.map_err(wings_err)?;
        Ok(r.renamed == 1)
    }

    async fn mkdir(&self, abs: &str) -> anyhow::Result<()> {
        if abs == "/" {
            return Ok(());
        }
        let (dir, name) = split(abs);
        let body = wings_api::servers_server_files_create_directory::post::RequestBody { root: dir.into(), name: name.into() };
        match self.client.post_servers_server_files_create_directory(self.server.uuid, &body).await {
            Ok(_) => Ok(()),
            // already there is fine
            Err(ApiHttpError::Http(s, _)) if s == reqwest::StatusCode::CONFLICT || s == reqwest::StatusCode::EXPECTATION_FAILED => {
                match self.stat(abs).await? {
                    Some(st) if st.dir => Ok(()),
                    _ => anyhow::bail!("could not create {abs}"),
                }
            }
            Err(e) => Err(e.into()),
        }
    }

    async fn read_text(&self, abs: &str, max: u64) -> anyhow::Result<Option<String>> {
        read_text(&self.client, self.server.uuid, abs, max).await
    }

    async fn write_text(&self, abs: &str, text: &str) -> anyhow::Result<()> {
        let q = wings_api::servers_server_files_write::post::Query {
            file: Some(abs.into()),
            user: Some(self.user),
            ignored: self.server.subuser_ignored_files.clone(),
            ..Default::default()
        };
        let body = AsyncRequestReader::new(Cursor::new(text.as_bytes().to_vec()));
        self.client.post_servers_server_files_write(self.server.uuid, body, &q).await.map_err(wings_err)?;
        Ok(())
    }

    async fn decompress(&self, dir: &str, file: &str) -> anyhow::Result<()> {
        let body = wings_api::servers_server_files_decompress::post::RequestBody { root: dir.into(), file: file.into(), foreground: true };
        self.client.post_servers_server_files_decompress(self.server.uuid, &body).await.map_err(wings_err)?;
        Ok(())
    }

    async fn backup_start(&self, ignored: &[String]) -> anyhow::Result<uuid::Uuid> {
        let state = &self.state;
        let server = &self.server;
        // as the client backups POST route: one creation at a time per server, limit check with eviction
        let _lock = state.cache.lock(format!("servers::{}::backups", server.uuid), Some(30), Some(5000)).await?;
        let count = ServerBackup::count_by_server_uuid(&state.database, server.uuid).await?;
        if server.backup_limit <= 0 {
            anyhow::bail!("this server has no backup slots");
        }
        if count >= server.backup_limit as i64 {
            let outcome = ServerBackup::evict_for_create(state, server.uuid, ServerBackupKind::Server, EvictionMode::Expendable).await?;
            if count - outcome.evicted as i64 >= server.backup_limit as i64 {
                anyhow::bail!("the backup limit is reached and no old backup may be rotated out; delete one under Backups");
            }
        }
        let metadata = ServerBackup::generate_metadata(state, server).await?;
        let name = if self.instance_slug.is_empty() {
            "H0rizon marketplace restore point".to_string()
        } else {
            format!("H0rizon marketplace restore point ({})", self.instance_slug)
        };
        let options = shared::models::server_backup::CreateServerBackupOptions {
            server,
            name: name.into(),
            backup_group_uuid: None,
            system_backup_policy_uuid: None,
            database_instance: None,
            backup_configuration: None,
            ignored_files: ignored.iter().map(|s| s.as_str().into()).collect(),
            metadata,
        };
        let backup = ServerBackup::create(state, options).await?;
        store::activity(state, self.server.uuid, self.user, "server:backup.create", serde_json::json!({
            "uuid": backup.uuid, "name": backup.name, "ignored_files": backup.ignored_files, "by": "h0rizon-marketplace",
        }))
        .await;
        Ok(backup.uuid)
    }

    async fn backup_wait(&self, backup: uuid::Uuid) -> anyhow::Result<()> {
        let started = std::time::Instant::now();
        loop {
            match ServerBackup::by_server_uuid_uuid(&self.state.database, self.server.uuid, backup).await? {
                None => anyhow::bail!("the backup disappeared"),
                Some(b) if b.completed.is_some() => {
                    return if b.successful { Ok(()) } else { anyhow::bail!("the backup did not succeed") };
                }
                Some(_) => {}
            }
            if started.elapsed() > std::time::Duration::from_secs(6 * 3600) {
                anyhow::bail!("the backup did not finish within 6 hours");
            }
            tokio::time::sleep(std::time::Duration::from_secs(5)).await;
        }
    }

    async fn index(&self, manifest: &Manifest) -> anyhow::Result<()> {
        store::reindex(&self.state.database, self.server.uuid, &self.instance_slug, manifest, self.user).await
    }

    /// The SPA's `installInstance` (frontend/src/features/instances/api.ts, ADR 0007) server-side: instance.json, the
    /// queue marker, then core's `Server::install_with_options` with `truncate_directory: false` (the same call the
    /// client `settings/install` route makes, backend/src/routes/api/client/servers/_server_/settings/install/mod.rs
    /// @ release-1.2.9). The runner only gets here with the server offline.
    async fn instance_install(&self, slug: &str, meta: &str) -> anyhow::Result<()> {
        if !super::paths::valid_slug(slug) {
            anyhow::bail!("invalid instance name");
        }
        self.write_text(&format!("/instances/{slug}/.h0/instance.json"), meta).await?;
        self.write_text("/.h0/install", &format!("{slug}\n")).await?;
        let options = ServerInstallOptions { truncate_directory: false, start_on_completion: false, ..Default::default() };
        self.server.install_with_options(&self.state, options).await?;
        store::activity(&self.state, self.server.uuid, self.user, "server:settings.install", serde_json::json!({
            "truncate_directory": false, "start_on_completion": false, "by": "h0rizon-marketplace", "instance": slug,
        }))
        .await;
        Ok(())
    }

    async fn instance_wait(&self, slug: &str) -> anyhow::Result<()> {
        let started = std::time::Instant::now();
        loop {
            let Some(s) = Server::by_uuid_optional(&self.state.database, self.server.uuid).await? else { anyhow::bail!("the server is gone") };
            match s.status {
                Some(ServerStatus::Installing) => {}
                Some(ServerStatus::InstallFailed) => anyhow::bail!("the server's install failed; see the console"),
                _ => {
                    let meta = read_text(&self.client, self.server.uuid, &format!("/instances/{slug}/.h0/instance.json"), 64 * 1024).await?;
                    let done = meta.as_deref().and_then(|t| serde_json::from_str::<serde_json::Value>(t).ok()).is_some_and(|v| v.get("installed").is_some_and(|i| i.is_string()));
                    if done {
                        // the permission re-check of the next op reads the server through core's cache
                        // (`by_uuid_cached`, BY_UUID_CACHE_TTL s): let "installing" expire there first
                        tokio::time::sleep(std::time::Duration::from_secs(shared::models::BY_UUID_CACHE_TTL + 1)).await;
                        return Ok(());
                    }
                    // the installer clears the queue marker when it is done; still queued = it hasn't run yet
                    let queued = read_text(&self.client, self.server.uuid, "/.h0/install", 256).await?.is_some_and(|q| q.trim() == slug);
                    if !queued || started.elapsed() > std::time::Duration::from_secs(120) {
                        anyhow::bail!("the installer didn't finish the instance; see the console");
                    }
                }
            }
            if started.elapsed() > std::time::Duration::from_secs(30 * 60) {
                anyhow::bail!("the install did not finish within 30 minutes");
            }
            tokio::time::sleep(std::time::Duration::from_secs(5)).await;
        }
    }

    async fn instance_drop(&self, slug: &str) -> anyhow::Result<()> {
        if !super::paths::valid_slug(slug) {
            anyhow::bail!("invalid instance name");
        }
        self.delete(&format!("/instances/{slug}")).await?;
        if read_text(&self.client, self.server.uuid, "/.h0/install", 256).await?.is_some_and(|q| q.trim() == slug) {
            self.delete("/.h0/install").await?;
        }
        Ok(())
    }

    async fn preset_index(&self, applied: Option<&crate::market::presets::applied::Applied>) -> anyhow::Result<()> {
        crate::market::presets::store::set_application(&self.state.database, self.server.uuid, &self.instance_slug, applied, self.user).await
    }
}
