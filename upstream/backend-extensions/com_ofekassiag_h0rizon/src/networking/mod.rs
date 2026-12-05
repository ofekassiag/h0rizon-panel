//! Admin › Infrastructure › Networking (extension 1.7; design: docs/design/port-allocator-oci.md, migration
//! `20261128000000_h0_networking`).
//!
//! - **Pools** are port ranges on a node and IP. Making one fills core's `node_allocations` with every port in the
//!   range (`NodeAllocation::create_many`, which skips ports that already exist), so the admin wizard and self-serve
//!   pick from them like any allocation. Wings publishes each port as TCP and UDP, so a pool wants two firewall rules.
//! - **Exceptions** are single ports outside every pool that an admin asks to open. Ports below 1024 (except the mail
//!   ports in `MAIL_PORTS`, opened for TCP only) and the panel's own ports (`DENIED_PORTS`) are refused.
//! - **The firewall** (OCI network security group) is driven toward what pools and exceptions want by `sync`: from the
//!   background task every 10 minutes, after every change, and from "Sync now". Only rules tagged with a ledger uuid
//!   are ever removed (`reconcile`). A rule counts as open only once OCI lists it; a server counts as ready only when
//!   it runs and answers, never because a rule exists.
//! - Switching the firewall off stops all OCI calls and leaves existing rules where they are.

pub mod oci;
pub mod provider;
pub mod reconcile;
pub mod task;

use serde::{Deserialize, Serialize};
use shared::models::node_allocation::NodeAllocation;
use sqlx::Row;
use std::{
    collections::{HashMap, HashSet},
    str::FromStr,
    sync::LazyLock,
};
use utoipa::ToSchema;

use self::provider::{FirewallProvider, Protocol, RemoteRule, RuleSpec, parse_tag};

/// Never opened, never pooled: SSH, HTTP(S), Wings SFTP, Postgres, Redis/Valkey, the panel and Wings' API.
pub const DENIED_PORTS: &[i32] = &[22, 80, 443, 2022, 5432, 6379, 8000, 8080];
/// Privileged ports an exception may open despite the 1024 floor (self-hosted mail: SMTP, SMTPS, submission, IMAPS).
/// Mail needs no UDP, so these open TCP only.
pub const MAIL_PORTS: &[i32] = &[25, 465, 587, 993];
/// OCI allows 120 rules per NSG (ingress + egress) [Verified: docs.oracle.com servicelimits]; the panel keeps to 100
/// so the owner's own rules still fit.
pub const MAX_RULES: usize = 100;
pub const MAX_POOL_PORTS: i32 = 20_000;

static NSG_ID: LazyLock<regex::Regex> = LazyLock::new(|| {
    regex::Regex::new(r"^ocid1\.networksecuritygroup\.[a-z0-9]+\.[a-z0-9-]*\.[a-z0-9._-]+$").expect("regex")
});

type Db = shared::database::Database;

pub fn port_problem(port: i32) -> Option<String> {
    if !(1024..=65_535).contains(&port) && !MAIL_PORTS.contains(&port) {
        return Some("ports must be between 1024 and 65535, except the mail ports 25, 465, 587 and 993".into());
    }
    if DENIED_PORTS.contains(&port) {
        return Some(format!("port {port} belongs to the panel or the host and is never opened"));
    }
    None
}

pub fn range_problem(start: i32, end: i32) -> Option<String> {
    if !(1024..=65_535).contains(&start) || !(1024..=65_535).contains(&end) {
        return Some("ports must be between 1024 and 65535".into());
    }
    if end < start {
        return Some("the range ends before it starts".into());
    }
    if end - start + 1 > MAX_POOL_PORTS {
        return Some(format!("a pool holds at most {MAX_POOL_PORTS} ports"));
    }
    if let Some(p) = DENIED_PORTS.iter().find(|p| (start..=end).contains(*p)) {
        return Some(format!("the range includes port {p}, which belongs to the panel or the host"));
    }
    None
}

/// A CIDR Postgres accepts as `cidr` (no host bits set), e.g. `0.0.0.0/0` or `203.0.113.0/24`.
pub fn cidr_problem(c: &str) -> Option<String> {
    match sqlx::types::ipnetwork::IpNetwork::from_str(c.trim()) {
        Ok(n) if c.contains('/') && n.network() == n.ip() => None,
        Ok(_) => Some("write the network address with its prefix, e.g. 0.0.0.0/0 or 203.0.113.0/24".into()),
        Err(_) => Some("that isn't a CIDR block, e.g. 0.0.0.0/0".into()),
    }
}

// ---------------------------------------------------------------------------------------------------------------
// Settings

#[derive(ToSchema, Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Settings {
    /// `none` (the default: the panel never calls a cloud) or `oci`.
    pub firewall: String,
    /// `instance_principal` (no secret) or `api_key` (from the panel's environment).
    pub oci_auth: String,
    /// Empty: read from the instance metadata service.
    pub oci_region: Option<String>,
    pub oci_nsg_id: Option<String>,
    /// Who may reach game ports. `0.0.0.0/0` is everyone.
    pub source_cidr: String,
}

impl Settings {
    pub fn validate(&self) -> Result<(), String> {
        if !["none", "oci"].contains(&self.firewall.as_str()) {
            return Err("firewall must be none or oci".into());
        }
        if !["instance_principal", "api_key"].contains(&self.oci_auth.as_str()) {
            return Err("sign-in must be instance_principal or api_key".into());
        }
        if let Some(r) = &self.oci_region
            && !oci::principal::valid_region(r)
        {
            return Err("the region looks like il-jerusalem-1".into());
        }
        if let Some(n) = &self.oci_nsg_id
            && !NSG_ID.is_match(n)
        {
            return Err("the NSG OCID starts with ocid1.networksecuritygroup.".into());
        }
        if self.firewall == "oci" && self.oci_nsg_id.is_none() {
            return Err("paste the NSG's OCID before switching the OCI firewall on".into());
        }
        if let Some(p) = cidr_problem(&self.source_cidr) {
            return Err(p);
        }
        Ok(())
    }

    /// Blank strings become None, so an emptied field clears the setting.
    pub fn normalised(mut self) -> Self {
        let blank = |o: Option<String>| o.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        self.oci_region = blank(self.oci_region);
        self.oci_nsg_id = blank(self.oci_nsg_id);
        self.source_cidr = self.source_cidr.trim().to_string();
        self
    }
}

#[derive(ToSchema, Serialize, Clone, Debug)]
pub struct Status {
    pub last_sync: Option<chrono::DateTime<chrono::Utc>>,
    pub last_error: Option<String>,
    /// Ingress rules on the NSG that the panel didn't make (left alone).
    pub external_rules: Option<i32>,
}

pub async fn load_settings(db: &Db) -> Result<(Settings, Status), sqlx::Error> {
    let r = sqlx::query(
        "SELECT net_firewall, oci_auth, oci_region, oci_nsg_id, net_source_cidr::text AS cidr, net_last_sync, \
         net_last_error, net_external_rules FROM h0_settings WHERE id",
    )
    .fetch_one(db.read())
    .await?;
    Ok((
        Settings {
            firewall: r.try_get("net_firewall")?,
            oci_auth: r.try_get("oci_auth")?,
            oci_region: r.try_get("oci_region")?,
            oci_nsg_id: r.try_get("oci_nsg_id")?,
            source_cidr: r.try_get("cidr")?,
        },
        Status {
            last_sync: r.try_get("net_last_sync")?,
            last_error: r.try_get("net_last_error")?,
            external_rules: r.try_get("net_external_rules")?,
        },
    ))
}

pub async fn save_settings(db: &Db, s: &Settings) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE h0_settings SET net_firewall = $1, oci_auth = $2, oci_region = $3, oci_nsg_id = $4, \
         net_source_cidr = $5::cidr, updated = now() WHERE id",
    )
    .bind(&s.firewall)
    .bind(&s.oci_auth)
    .bind(&s.oci_region)
    .bind(&s.oci_nsg_id)
    .bind(&s.source_cidr)
    .execute(db.write())
    .await?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------------------------
// Activity

pub async fn event(db: &Db, level: &str, message: impl Into<String>, data: serde_json::Value) {
    let message: String = message.into();
    if let Err(e) = sqlx::query("INSERT INTO h0_network_events (level, message, data) VALUES ($1, $2, $3)")
        .bind(level)
        .bind(&message)
        .bind(data)
        .execute(db.write())
        .await
    {
        tracing::warn!("h0rizon networking: couldn't record an event: {e}");
    }
}

#[derive(ToSchema, Serialize)]
pub struct Event {
    pub id: i64,
    pub created: chrono::DateTime<chrono::Utc>,
    pub level: String,
    pub message: String,
    pub data: serde_json::Value,
}

pub async fn events(db: &Db, before: Option<i64>, limit: i64) -> Result<Vec<Event>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, created, level, message, data FROM h0_network_events WHERE ($1::bigint IS NULL OR id < $1) \
         ORDER BY id DESC LIMIT $2",
    )
    .bind(before)
    .bind(limit)
    .fetch_all(db.read())
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(Event {
                id: r.try_get("id")?,
                created: r.try_get("created")?,
                level: r.try_get("level")?,
                message: r.try_get("message")?,
                data: r.try_get("data")?,
            })
        })
        .collect()
}

// ---------------------------------------------------------------------------------------------------------------
// Pools

#[derive(ToSchema, Serialize, Clone, Debug)]
pub struct Pool {
    pub uuid: uuid::Uuid,
    pub node_uuid: uuid::Uuid,
    pub node_name: String,
    pub name: String,
    pub ip: String,
    pub ip_alias: Option<String>,
    pub start_port: i32,
    pub end_port: i32,
    pub enabled: bool,
    /// Allocations that exist in the range on this node and IP.
    pub ports: i64,
    /// Of those, the ones a server has.
    pub used: i64,
}

#[derive(ToSchema, Deserialize, Clone, Debug)]
pub struct PoolInput {
    pub node_uuid: uuid::Uuid,
    pub name: String,
    pub ip: String,
    pub ip_alias: Option<String>,
    pub start_port: i32,
    pub end_port: i32,
}

#[derive(ToSchema, Deserialize, Clone, Debug)]
pub struct PoolPatch {
    pub name: Option<String>,
    /// `""` clears it.
    pub ip_alias: Option<String>,
    pub enabled: Option<bool>,
}

pub fn name_problem(name: &str) -> Option<String> {
    let n = name.trim();
    (n.is_empty() || n.chars().count() > 64).then(|| "the name is 1 to 64 characters".into())
}

pub fn alias_problem(alias: Option<&str>) -> Option<String> {
    let a = alias?.trim();
    if a.is_empty() {
        return None;
    }
    (a.len() > 255 || a.chars().any(|c| c.is_whitespace() || c == '/' || c == ':'))
        .then(|| "the address shown to players is a host name or IP, without a port".into())
}

pub async fn pools(db: &Db) -> Result<Vec<Pool>, sqlx::Error> {
    let rows = sqlx::query(
        r#"
        SELECT p.uuid, p.node_uuid, n.name AS node_name, p.name, host(p.ip) AS ip, p.ip_alias, p.start_port, p.end_port,
               p.enabled,
               (SELECT COUNT(*) FROM node_allocations a
                 WHERE a.node_uuid = p.node_uuid AND host(a.ip) = host(p.ip) AND a.port BETWEEN p.start_port AND p.end_port) AS ports,
               (SELECT COUNT(*) FROM node_allocations a JOIN server_allocations s ON s.allocation_uuid = a.uuid
                 WHERE a.node_uuid = p.node_uuid AND host(a.ip) = host(p.ip) AND a.port BETWEEN p.start_port AND p.end_port) AS used
        FROM h0_port_pools p JOIN nodes n ON n.uuid = p.node_uuid
        ORDER BY n.name, p.start_port
        "#,
    )
    .fetch_all(db.read())
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(Pool {
                uuid: r.try_get("uuid")?,
                node_uuid: r.try_get("node_uuid")?,
                node_name: r.try_get("node_name")?,
                name: r.try_get("name")?,
                ip: r.try_get("ip")?,
                ip_alias: r.try_get("ip_alias")?,
                start_port: r.try_get("start_port")?,
                end_port: r.try_get("end_port")?,
                enabled: r.try_get("enabled")?,
                ports: r.try_get("ports")?,
                used: r.try_get("used")?,
            })
        })
        .collect()
}

/// How many firewall rules the current pools and exceptions want (2 per enabled pool and per exception).
async fn rule_count(db: &Db) -> Result<usize, sqlx::Error> {
    let n: i64 = sqlx::query_scalar(
        "SELECT (SELECT COUNT(*) FROM h0_port_pools WHERE enabled) + (SELECT COUNT(*) FROM h0_port_exceptions)",
    )
    .fetch_one(db.read())
    .await?;
    Ok(n as usize * 2)
}

/// A refusal the admin can act on (400/409), as opposed to a database error.
#[derive(Debug)]
pub enum Refusal {
    Bad(String),
    Conflict(String),
    NotFound(&'static str),
}

pub enum Failure {
    Refused(Refusal),
    Db(anyhow::Error),
}

impl<E: Into<anyhow::Error>> From<E> for Failure {
    fn from(e: E) -> Self {
        Self::Db(e.into())
    }
}

fn bad<T>(m: impl Into<String>) -> Result<T, Failure> {
    Err(Failure::Refused(Refusal::Bad(m.into())))
}
fn conflict<T>(m: impl Into<String>) -> Result<T, Failure> {
    Err(Failure::Refused(Refusal::Conflict(m.into())))
}

fn parse_ip(ip: &str) -> Result<sqlx::types::ipnetwork::IpNetwork, Failure> {
    match std::net::IpAddr::from_str(ip.trim()) {
        Ok(addr) => Ok(sqlx::types::ipnetwork::IpNetwork::from(addr)),
        Err(_) => bad("that isn't an IP address"),
    }
}

/// Fills the pool's range with allocations; returns how many were new.
pub async fn fill(db: &Db, pool: uuid::Uuid) -> Result<u64, anyhow::Error> {
    let r = sqlx::query(
        "SELECT node_uuid, host(ip) AS ip, ip_alias, start_port, end_port FROM h0_port_pools WHERE uuid = $1 AND enabled",
    )
    .bind(pool)
    .fetch_optional(db.read())
    .await?;
    let Some(r) = r else { return Ok(0) };
    let ip: String = r.try_get("ip")?;
    let ip = sqlx::types::ipnetwork::IpNetwork::from(std::net::IpAddr::from_str(&ip)?);
    let alias: Option<String> = r.try_get("ip_alias")?;
    let ports: Vec<i32> = (r.try_get::<i32, _>("start_port")?..=r.try_get::<i32, _>("end_port")?).collect();
    let mut created = 0;
    for chunk in ports.chunks(5_000) {
        created += NodeAllocation::create_many(db, r.try_get("node_uuid")?, &ip, alias.as_deref(), chunk).await?;
    }
    Ok(created)
}

pub async fn create_pool(db: &Db, input: &PoolInput) -> Result<(uuid::Uuid, u64), Failure> {
    if let Some(p) = name_problem(&input.name) {
        return bad(p);
    }
    if let Some(p) = alias_problem(input.ip_alias.as_deref()) {
        return bad(p);
    }
    if let Some(p) = range_problem(input.start_port, input.end_port) {
        return bad(p);
    }
    let ip = parse_ip(&input.ip)?;
    let node: Option<String> = sqlx::query_scalar("SELECT name FROM nodes WHERE uuid = $1")
        .bind(input.node_uuid)
        .fetch_optional(db.read())
        .await?;
    if node.is_none() {
        return Err(Failure::Refused(Refusal::NotFound("node not found")));
    }
    // one firewall for every node: ranges may not overlap anywhere
    let overlap: Option<String> = sqlx::query_scalar(
        "SELECT name FROM h0_port_pools WHERE start_port <= $2 AND end_port >= $1 LIMIT 1",
    )
    .bind(input.start_port)
    .bind(input.end_port)
    .fetch_optional(db.read())
    .await?;
    if let Some(name) = overlap {
        return conflict(format!("the range overlaps the pool “{name}”"));
    }
    let exception: Option<i32> = sqlx::query_scalar(
        "SELECT port FROM h0_port_exceptions WHERE port BETWEEN $1 AND $2 LIMIT 1",
    )
    .bind(input.start_port)
    .bind(input.end_port)
    .fetch_optional(db.read())
    .await?;
    if let Some(port) = exception {
        return conflict(format!("port {port} in that range is already open as an exception; remove it first"));
    }
    if rule_count(db).await? + 2 > MAX_RULES {
        return conflict(format!("the firewall would pass {MAX_RULES} rules; remove a pool or exception first"));
    }
    let alias = input.ip_alias.as_deref().map(str::trim).filter(|a| !a.is_empty());
    let uuid: uuid::Uuid = sqlx::query_scalar(
        "INSERT INTO h0_port_pools (node_uuid, name, ip, ip_alias, start_port, end_port) VALUES ($1, $2, $3, $4, $5, $6) \
         RETURNING uuid",
    )
    .bind(input.node_uuid)
    .bind(input.name.trim())
    .bind(ip)
    .bind(alias)
    .bind(input.start_port)
    .bind(input.end_port)
    .fetch_one(db.write())
    .await?;
    let created = fill(db, uuid).await?;
    Ok((uuid, created))
}

pub async fn update_pool(db: &Db, uuid: uuid::Uuid, patch: &PoolPatch) -> Result<u64, Failure> {
    if let Some(n) = &patch.name
        && let Some(p) = name_problem(n)
    {
        return bad(p);
    }
    if let Some(p) = alias_problem(patch.ip_alias.as_deref()) {
        return bad(p);
    }
    let was: Option<bool> = sqlx::query_scalar("SELECT enabled FROM h0_port_pools WHERE uuid = $1")
        .bind(uuid)
        .fetch_optional(db.read())
        .await?;
    let Some(was) = was else {
        return Err(Failure::Refused(Refusal::NotFound("pool not found")));
    };
    if patch.enabled == Some(true) && !was && rule_count(db).await? + 2 > MAX_RULES {
        return conflict(format!("the firewall would pass {MAX_RULES} rules; remove a pool or exception first"));
    }
    let alias = patch.ip_alias.as_ref().map(|a| a.trim().to_string());
    sqlx::query(
        "UPDATE h0_port_pools SET name = COALESCE($2, name), \
         ip_alias = CASE WHEN $3::text IS NULL THEN ip_alias WHEN $3 = '' THEN NULL ELSE $3 END, \
         enabled = COALESCE($4, enabled), updated = now() WHERE uuid = $1",
    )
    .bind(uuid)
    .bind(patch.name.as_deref().map(str::trim))
    .bind(alias)
    .bind(patch.enabled)
    .execute(db.write())
    .await?;
    // switching a pool back on tops it up (ports deleted by hand in the meantime come back)
    Ok(if patch.enabled == Some(true) { fill(db, uuid).await? } else { 0 })
}

/// Deletes the pool and the **unused** allocations in its range on its node and IP (servers keep theirs).
/// Returns how many allocations were removed.
pub async fn delete_pool(db: &Db, uuid: uuid::Uuid) -> Result<u64, Failure> {
    let mut tx = db.write().begin().await?;
    let r = sqlx::query("DELETE FROM h0_port_pools WHERE uuid = $1 RETURNING node_uuid, ip, start_port, end_port")
        .bind(uuid)
        .fetch_optional(&mut *tx)
        .await?;
    let Some(r) = r else {
        return Err(Failure::Refused(Refusal::NotFound("pool not found")));
    };
    // lock the range first: a server being created on one of these ports holds a key-share lock until it commits,
    // so this waits for it, and the DELETE below (a new statement, a new snapshot) then sees its server_allocations
    // row. Without the lock the DELETE's guard could miss it and the FK cascade would take the new server's port.
    let candidates: Vec<uuid::Uuid> = sqlx::query_scalar(
        "SELECT a.uuid FROM node_allocations a \
         WHERE a.node_uuid = $1 AND host(a.ip) = host($2) AND a.port BETWEEN $3 AND $4 FOR UPDATE",
    )
    .bind(r.try_get::<uuid::Uuid, _>("node_uuid")?)
    .bind(r.try_get::<sqlx::types::ipnetwork::IpNetwork, _>("ip")?)
    .bind(r.try_get::<i32, _>("start_port")?)
    .bind(r.try_get::<i32, _>("end_port")?)
    .fetch_all(&mut *tx)
    .await?;
    let removed = sqlx::query(
        "DELETE FROM node_allocations a WHERE a.uuid = ANY($1) \
         AND NOT EXISTS (SELECT 1 FROM server_allocations s WHERE s.allocation_uuid = a.uuid)",
    )
    .bind(&candidates)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    tx.commit().await?;
    Ok(removed)
}

pub enum Pick {
    /// The node has no enabled pool: callers fall back to their own range.
    NoPools,
    /// Every pool port on the node is taken.
    Full,
    Found(uuid::Uuid),
}

/// A random free allocation from the node's enabled pools.
pub async fn pick(db: &Db, node: uuid::Uuid) -> Result<Pick, anyhow::Error> {
    let ranges: Vec<(i32, i32)> = sqlx::query_as(
        "SELECT start_port, end_port FROM h0_port_pools WHERE node_uuid = $1 AND enabled ORDER BY random()",
    )
    .bind(node)
    .fetch_all(db.read())
    .await?;
    if ranges.is_empty() {
        return Ok(Pick::NoPools);
    }
    for (start, end) in ranges {
        if let Ok(found) = NodeAllocation::get_random(db, node, start as u16, end as u16, 1, &[]).await
            && let Some(uuid) = found.first()
        {
            return Ok(Pick::Found(*uuid));
        }
    }
    Ok(Pick::Full)
}

// ---------------------------------------------------------------------------------------------------------------
// Exceptions

#[derive(ToSchema, Serialize, Clone, Debug)]
pub struct Exception {
    pub uuid: uuid::Uuid,
    pub allocation_uuid: uuid::Uuid,
    pub node_uuid: uuid::Uuid,
    pub node_name: String,
    pub ip: String,
    pub port: i32,
    pub reason: Option<String>,
    pub server_uuid: Option<uuid::Uuid>,
    pub server_name: Option<String>,
    pub created: chrono::DateTime<chrono::Utc>,
}

#[derive(ToSchema, Deserialize, Clone, Debug)]
pub struct ExceptionInput {
    pub node_uuid: uuid::Uuid,
    pub ip: String,
    pub ip_alias: Option<String>,
    pub port: i32,
    pub reason: Option<String>,
}

pub async fn exceptions(db: &Db) -> Result<Vec<Exception>, sqlx::Error> {
    let rows = sqlx::query(
        r#"
        SELECT e.uuid, e.allocation_uuid, e.node_uuid, n.name AS node_name, host(a.ip) AS ip, e.port, e.reason, e.created,
               s.server_uuid, v.name AS server_name
        FROM h0_port_exceptions e
        JOIN nodes n ON n.uuid = e.node_uuid
        JOIN node_allocations a ON a.uuid = e.allocation_uuid
        LEFT JOIN server_allocations s ON s.allocation_uuid = e.allocation_uuid
        LEFT JOIN servers v ON v.uuid = s.server_uuid
        ORDER BY e.port
        "#,
    )
    .fetch_all(db.read())
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(Exception {
                uuid: r.try_get("uuid")?,
                allocation_uuid: r.try_get("allocation_uuid")?,
                node_uuid: r.try_get("node_uuid")?,
                node_name: r.try_get("node_name")?,
                ip: r.try_get("ip")?,
                port: r.try_get("port")?,
                reason: r.try_get("reason")?,
                server_uuid: r.try_get("server_uuid")?,
                server_name: r.try_get("server_name")?,
                created: r.try_get("created")?,
            })
        })
        .collect()
}

pub async fn create_exception(db: &Db, input: &ExceptionInput) -> Result<uuid::Uuid, Failure> {
    if let Some(p) = port_problem(input.port) {
        return bad(p);
    }
    if let Some(p) = alias_problem(input.ip_alias.as_deref()) {
        return bad(p);
    }
    if input.reason.as_deref().is_some_and(|r| r.chars().count() > 200) {
        return bad("the note is 200 characters at most");
    }
    let ip = parse_ip(&input.ip)?;
    let node: Option<String> = sqlx::query_scalar("SELECT name FROM nodes WHERE uuid = $1")
        .bind(input.node_uuid)
        .fetch_optional(db.read())
        .await?;
    if node.is_none() {
        return Err(Failure::Refused(Refusal::NotFound("node not found")));
    }
    let pool: Option<String> =
        sqlx::query_scalar("SELECT name FROM h0_port_pools WHERE $1 BETWEEN start_port AND end_port LIMIT 1")
            .bind(input.port)
            .fetch_optional(db.read())
            .await?;
    if let Some(name) = pool {
        return conflict(format!("port {} is in the pool “{name}”, which is already open", input.port));
    }
    let open: Option<uuid::Uuid> = sqlx::query_scalar("SELECT uuid FROM h0_port_exceptions WHERE port = $1")
        .bind(input.port)
        .fetch_optional(db.read())
        .await?;
    if open.is_some() {
        return conflict(format!("port {} is already open as an exception", input.port));
    }
    if rule_count(db).await? + 2 > MAX_RULES {
        return conflict(format!("the firewall would pass {MAX_RULES} rules; remove a pool or exception first"));
    }
    let alias = input.ip_alias.as_deref().map(str::trim).filter(|a| !a.is_empty());
    let reason = input.reason.as_deref().map(str::trim).filter(|r| !r.is_empty());
    // an allocation that already exists (e.g. a server's port made by hand) is reused, and kept on removal
    let existing: Option<uuid::Uuid> = sqlx::query_scalar(
        "SELECT uuid FROM node_allocations WHERE node_uuid = $1 AND host(ip) = host($2) AND port = $3",
    )
    .bind(input.node_uuid)
    .bind(ip)
    .bind(input.port)
    .fetch_optional(db.read())
    .await?;
    let (allocation, owns) = match existing {
        Some(a) => (a, false),
        None => {
            NodeAllocation::create_many(db, input.node_uuid, &ip, alias, &[input.port]).await?;
            let a: uuid::Uuid = sqlx::query_scalar(
                "SELECT uuid FROM node_allocations WHERE node_uuid = $1 AND host(ip) = host($2) AND port = $3",
            )
            .bind(input.node_uuid)
            .bind(ip)
            .bind(input.port)
            .fetch_one(db.read())
            .await?;
            (a, true)
        }
    };
    let uuid = sqlx::query_scalar(
        "INSERT INTO h0_port_exceptions (allocation_uuid, node_uuid, port, reason, owns_allocation) \
         VALUES ($1, $2, $3, $4, $5) RETURNING uuid",
    )
    .bind(allocation)
    .bind(input.node_uuid)
    .bind(input.port)
    .bind(reason)
    .bind(owns)
    .fetch_one(db.write())
    .await;
    match uuid {
        Ok(u) => Ok(u),
        Err(e) if e.as_database_error().is_some_and(|d| d.is_unique_violation()) => {
            conflict("that allocation already has an exception")
        }
        Err(e) => Err(e.into()),
    }
}

/// Removes an exception. Refused while a server uses the port (closing it would cut that server off).
/// When the panel made the allocation, it goes too.
pub async fn delete_exception(db: &Db, uuid: uuid::Uuid) -> Result<(), Failure> {
    let mut tx = db.write().begin().await?;
    let r = sqlx::query("SELECT allocation_uuid, owns_allocation FROM h0_port_exceptions WHERE uuid = $1 FOR UPDATE")
        .bind(uuid)
        .fetch_optional(&mut *tx)
        .await?;
    let Some(r) = r else {
        return Err(Failure::Refused(Refusal::NotFound("exception not found")));
    };
    let allocation: uuid::Uuid = r.try_get("allocation_uuid")?;
    // as in delete_pool: lock the allocation so a server being given it right now is seen by the check below
    sqlx::query("SELECT 1 FROM node_allocations WHERE uuid = $1 FOR UPDATE").bind(allocation).execute(&mut *tx).await?;
    let in_use: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM server_allocations WHERE allocation_uuid = $1)")
            .bind(allocation)
            .fetch_one(&mut *tx)
            .await?;
    if in_use {
        return conflict("a server uses this port; take it off the server first");
    }
    sqlx::query("DELETE FROM h0_port_exceptions WHERE uuid = $1").bind(uuid).execute(&mut *tx).await?;
    if r.try_get::<bool, _>("owns_allocation")? {
        sqlx::query("DELETE FROM node_allocations WHERE uuid = $1").bind(allocation).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(())
}

// ---------------------------------------------------------------------------------------------------------------
// Firewall ledger and sync

#[derive(ToSchema, Serialize, Clone, Debug)]
pub struct Rule {
    pub uuid: uuid::Uuid,
    pub protocol: String,
    pub port_start: i32,
    pub port_end: i32,
    pub source_cidr: String,
    /// `pending` (asked for, not seen in OCI yet), `active` (OCI lists it) or `failed`.
    pub status: String,
    pub last_error: Option<String>,
    pub external_id: Option<String>,
    pub updated: chrono::DateTime<chrono::Utc>,
}

pub async fn rules(db: &Db) -> Result<Vec<Rule>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT uuid, protocol, port_start, port_end, source_cidr::text AS cidr, status, last_error, external_id, updated \
         FROM h0_firewall_rules ORDER BY port_start, protocol",
    )
    .fetch_all(db.read())
    .await?;
    rows.into_iter()
        .map(|r| {
            Ok(Rule {
                uuid: r.try_get("uuid")?,
                protocol: r.try_get("protocol")?,
                port_start: r.try_get("port_start")?,
                port_end: r.try_get("port_end")?,
                source_cidr: r.try_get("cidr")?,
                status: r.try_get("status")?,
                last_error: r.try_get("last_error")?,
                external_id: r.try_get("external_id")?,
                updated: r.try_get("updated")?,
            })
        })
        .collect()
}

/// (protocol, first port, last port) for every enabled pool and every exception.
async fn desired(db: &Db) -> Result<Vec<(Protocol, i32, i32)>, sqlx::Error> {
    let ranges: Vec<(i32, i32)> = sqlx::query_as(
        "SELECT start_port, end_port FROM h0_port_pools WHERE enabled \
         UNION SELECT port, port FROM h0_port_exceptions",
    )
    .fetch_all(db.read())
    .await?;
    Ok(ranges
        .into_iter()
        .flat_map(|(s, e)| {
            let udp = (s != e || !MAIL_PORTS.contains(&s)).then_some((Protocol::Udp, s, e));
            [Some((Protocol::Tcp, s, e)), udp].into_iter().flatten()
        })
        .collect())
}

/// One ledger row with what the plan needs and the rule it stands for.
#[derive(Clone, Debug)]
pub struct Entry {
    pub row: reconcile::LedgerRow,
    pub spec: RuleSpec,
}

#[derive(Debug, Default)]
pub struct Outcome {
    pub active: Vec<(uuid::Uuid, String)>,
    pub pending: Vec<(uuid::Uuid, String)>,
    pub failed: Vec<(uuid::Uuid, String)>,
    /// Ledger rows to delete (removed from the cloud, or never there).
    pub forget: Vec<uuid::Uuid>,
    pub added: Vec<RuleSpec>,
    pub removed: Vec<RuleSpec>,
    pub drifted: Vec<RuleSpec>,
    pub external: usize,
    pub errors: Vec<String>,
}

/// Applies the plan against the provider. No database access, so tests drive it with the OCI stub.
/// Adds go before removes, so changing the source CIDR never leaves a gap.
pub async fn execute(provider: &dyn FirewallProvider, entries: &[Entry]) -> Result<Outcome, anyhow::Error> {
    let remote = provider.list().await?;
    let ledger: Vec<_> = entries.iter().map(|e| e.row.clone()).collect();
    let plan = reconcile::plan(&ledger, &remote);
    let by_uuid: HashMap<uuid::Uuid, &Entry> = entries.iter().map(|e| (e.row.uuid, e)).collect();
    let mut out = Outcome { external: plan.external, active: plan.active.clone(), ..Default::default() };
    out.drifted = plan.drifted.iter().filter_map(|u| by_uuid.get(u)).map(|e| e.spec.clone()).collect();

    if !plan.add.is_empty() {
        let specs: Vec<RuleSpec> = plan.add.iter().filter_map(|u| by_uuid.get(u)).map(|e| e.spec.clone()).collect();
        match provider.add(&specs).await {
            Ok(_) => {
                // a rule is open only once OCI lists it
                let seen: HashMap<uuid::Uuid, String> = match provider.list().await {
                    Ok(list) => tagged(&list),
                    Err(e) => {
                        out.errors.push(format!("couldn't confirm the new rules: {e}"));
                        HashMap::new()
                    }
                };
                for s in specs {
                    match seen.get(&s.tag) {
                        Some(id) => {
                            out.active.push((s.tag, id.clone()));
                            out.added.push(s);
                        }
                        None => out.pending.push((s.tag, "asked OCI to add it; not listed yet".into())),
                    }
                }
            }
            Err(e) => {
                let msg = e.to_string();
                out.errors.push(msg.clone());
                out.failed.extend(specs.iter().map(|s| (s.tag, msg.clone())));
            }
        }
    }

    // an unwanted rule whose replacement (same protocol and ports, e.g. after a source CIDR change) isn't open yet
    // stays until it is, so a failed add never closes a port
    let open: HashSet<uuid::Uuid> = out.active.iter().map(|(u, _)| *u).collect();
    let waiting: HashSet<(Protocol, u16, u16)> = entries
        .iter()
        .filter(|e| e.row.wanted && !open.contains(&e.row.uuid))
        .map(|e| (e.spec.protocol, e.spec.port_start, e.spec.port_end))
        .collect();
    let removable: Vec<(uuid::Uuid, String)> = plan
        .remove
        .iter()
        .filter(|(u, _)| {
            by_uuid.get(u).is_none_or(|e| {
                e.row.wanted || !waiting.contains(&(e.spec.protocol, e.spec.port_start, e.spec.port_end))
            })
        })
        .cloned()
        .collect();
    let plan = reconcile::Plan { remove: removable, ..plan };
    if !plan.remove.is_empty() {
        let ids: Vec<String> = plan.remove.iter().map(|(_, id)| id.clone()).collect();
        match provider.remove(&ids).await {
            Ok(()) => {
                let gone: HashSet<uuid::Uuid> = plan.remove.iter().map(|(u, _)| *u).collect();
                for u in gone {
                    if let Some(e) = by_uuid.get(&u)
                        && !e.row.wanted
                    {
                        out.forget.push(u);
                        out.removed.push(e.spec.clone());
                    }
                }
            }
            // the rows stay; the next sync tries again
            Err(e) => out.errors.push(format!("couldn't remove old rules: {e}")),
        }
    }
    out.forget.extend(plan.forget);
    Ok(out)
}

fn tagged(list: &[RemoteRule]) -> HashMap<uuid::Uuid, String> {
    list.iter().filter_map(|r| parse_tag(r.description.as_deref()).map(|t| (t, r.id.clone()))).collect()
}

fn describe(specs: &[RuleSpec]) -> String {
    let mut v: Vec<String> = specs
        .iter()
        .map(|s| {
            let ports =
                if s.port_start == s.port_end { s.port_start.to_string() } else { format!("{}–{}", s.port_start, s.port_end) };
            format!("{} {ports}", s.protocol.as_str().to_uppercase())
        })
        .collect();
    v.sort();
    v.join(", ")
}

static SYNC: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
/// `pg_advisory_lock` key for the sync ("h0net" in ASCII).
const SYNC_LOCK: i64 = 0x6830_6e65_74;
/// Wakes the background task for a sync soon (after a pool, exception or settings change).
pub static WAKE: LazyLock<tokio::sync::Notify> = LazyLock::new(tokio::sync::Notify::new);

#[derive(ToSchema, Serialize, Debug)]
pub struct SyncReport {
    pub ok: bool,
    pub message: String,
    pub added: usize,
    pub removed: usize,
    pub external: usize,
}

/// Brings the firewall in line with pools and exceptions. Serialised: one sync at a time.
pub async fn sync(db: &Db) -> Result<SyncReport, anyhow::Error> {
    let _one = SYNC.lock().await;
    // and one across panel processes: "Sync now" can run on any of them, the task only on the primary
    let mut conn = db.write().acquire().await?;
    let got: bool = sqlx::query_scalar("SELECT pg_try_advisory_lock($1)").bind(SYNC_LOCK).fetch_one(&mut *conn).await?;
    if !got {
        return Ok(SyncReport {
            ok: true,
            message: "another sync is running; try again in a moment".into(),
            added: 0,
            removed: 0,
            external: 0,
        });
    }
    let result = sync_locked(db).await;
    if let Err(e) = sqlx::query("SELECT pg_advisory_unlock($1)").bind(SYNC_LOCK).execute(&mut *conn).await {
        // dropping the connection without returning it to the pool ends the session, which frees the lock
        tracing::warn!("h0rizon networking: couldn't release the sync lock: {e}");
        conn.detach();
    }
    result
}

async fn sync_locked(db: &Db) -> Result<SyncReport, anyhow::Error> {
    let (settings, status) = load_settings(db).await?;
    if settings.firewall != "oci" {
        return Ok(SyncReport {
            ok: true,
            message: "the cloud firewall is off; nothing was checked".into(),
            added: 0,
            removed: 0,
            external: 0,
        });
    }
    let result = match settings.oci_nsg_id.as_deref() {
        None => Err(anyhow::anyhow!("no network security group is set")),
        Some(nsg) => match oci::provider(&settings.oci_auth, settings.oci_region.as_deref(), nsg).await {
            Ok(p) => run(db, &p, &settings.source_cidr).await,
            Err(e) => Err(e),
        },
    };
    let (error, external, report) = match result {
        Ok(out) => {
            let error = (!out.errors.is_empty()).then(|| out.errors.join("; "));
            let report = SyncReport {
                ok: error.is_none(),
                message: error.clone().unwrap_or_else(|| "the firewall matches the pools and exceptions".into()),
                added: out.added.len(),
                removed: out.removed.len(),
                external: out.external,
            };
            (error, Some(out.external as i32), report)
        }
        Err(e) => {
            let msg = e.to_string();
            (Some(msg.clone()), status.external_rules, SyncReport { ok: false, message: msg, added: 0, removed: 0, external: 0 })
        }
    };
    // one event per new error, not one every ten minutes
    if let Some(e) = &error
        && status.last_error.as_deref() != Some(e)
    {
        event(db, "error", format!("Sync failed: {e}"), serde_json::json!({})).await;
    }
    if error.is_none() && status.last_error.is_some() {
        event(db, "info", "Sync works again", serde_json::json!({})).await;
    }
    sqlx::query(
        "UPDATE h0_settings SET net_last_sync = now(), net_last_error = $1, net_external_rules = $2 WHERE id",
    )
    .bind(&error)
    .bind(external)
    .execute(db.write())
    .await?;
    Ok(report)
}

async fn run(db: &Db, provider: &dyn FirewallProvider, cidr: &str) -> Result<Outcome, anyhow::Error> {
    let want = desired(db).await?;
    for (p, s, e) in &want {
        sqlx::query(
            "INSERT INTO h0_firewall_rules (provider, protocol, port_start, port_end, source_cidr) \
             VALUES ($1, $2, $3, $4, $5::cidr) ON CONFLICT DO NOTHING",
        )
        .bind(provider.name())
        .bind(p.as_str())
        .bind(s)
        .bind(e)
        .bind(cidr)
        .execute(db.write())
        .await?;
    }
    let want: HashSet<(Protocol, i32, i32)> = want.into_iter().collect();
    let rows = sqlx::query(
        "SELECT uuid, protocol, port_start, port_end, source_cidr::text AS cidr, status FROM h0_firewall_rules \
         WHERE provider = $1",
    )
    .bind(provider.name())
    .fetch_all(db.read())
    .await?;
    let current_cidr: String = sqlx::query_scalar("SELECT $1::cidr::text").bind(cidr).fetch_one(db.read()).await?;
    let mut entries = Vec::with_capacity(rows.len());
    for r in rows {
        let Some(protocol) = Protocol::parse(r.try_get::<String, _>("protocol")?.as_str()) else { continue };
        let (start, end): (i32, i32) = (r.try_get("port_start")?, r.try_get("port_end")?);
        let row_cidr: String = r.try_get("cidr")?;
        let uuid: uuid::Uuid = r.try_get("uuid")?;
        entries.push(Entry {
            row: reconcile::LedgerRow {
                uuid,
                wanted: row_cidr == current_cidr && want.contains(&(protocol, start, end)),
                was_active: r.try_get::<String, _>("status")? == "active",
            },
            spec: RuleSpec { tag: uuid, protocol, port_start: start as u16, port_end: end as u16, source_cidr: row_cidr },
        });
    }

    let out = execute(provider, &entries).await?;

    for (u, id) in &out.active {
        sqlx::query(
            "UPDATE h0_firewall_rules SET status = 'active', external_id = $2, last_error = NULL, updated = now() \
             WHERE uuid = $1 AND (status <> 'active' OR external_id IS DISTINCT FROM $2 OR last_error IS NOT NULL)",
        )
        .bind(u)
        .bind(id)
        .execute(db.write())
        .await?;
    }
    for (status, list) in [("pending", &out.pending), ("failed", &out.failed)] {
        for (u, err) in list {
            sqlx::query("UPDATE h0_firewall_rules SET status = $2, last_error = $3, updated = now() WHERE uuid = $1")
                .bind(u)
                .bind(status)
                .bind(err)
                .execute(db.write())
                .await?;
        }
    }
    if !out.forget.is_empty() {
        sqlx::query("DELETE FROM h0_firewall_rules WHERE uuid = ANY($1)").bind(&out.forget).execute(db.write()).await?;
    }
    if !out.drifted.is_empty() {
        event(
            db,
            "warn",
            format!("Rules missing in OCI (removed outside the panel?), added back: {}", describe(&out.drifted)),
            serde_json::json!({}),
        )
        .await;
    }
    if !out.added.is_empty() {
        event(db, "info", format!("Opened {}", describe(&out.added)), serde_json::json!({ "source": cidr })).await;
    }
    if !out.removed.is_empty() {
        event(db, "info", format!("Closed {}", describe(&out.removed)), serde_json::json!({})).await;
    }
    Ok(out)
}

/// The admin's "Test connection": sign in, read the NSG, list its rules. Changes nothing.
pub async fn check(settings: &Settings) -> Vec<provider::CheckStep> {
    let Some(nsg) = settings.oci_nsg_id.as_deref() else {
        return vec![provider::CheckStep {
            name: "Settings",
            ok: false,
            detail: "Paste the network security group's OCID first.".into(),
        }];
    };
    match oci::provider(&settings.oci_auth, settings.oci_region.as_deref(), nsg).await {
        Ok(p) => p.check().await,
        Err(e) => vec![provider::CheckStep { name: "Sign in", ok: false, detail: e.to_string() }],
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::networking::oci::nsg::tests::{Stub, client, serve};
    use std::sync::Arc;

    #[test]
    fn port_rules() {
        assert!(port_problem(1023).is_some());
        assert!(port_problem(24).is_some());
        assert!(port_problem(22).is_some());
        assert!(port_problem(80).is_some());
        assert!(port_problem(443).is_some());
        for p in [25, 465, 587, 993] {
            assert!(port_problem(p).is_none(), "{p}");
        }
        assert!(port_problem(8080).is_some());
        assert!(port_problem(2022).is_some());
        assert!(port_problem(65_536).is_some());
        assert!(port_problem(25_565).is_none());
        assert!(port_problem(1024).is_none());
        assert!(port_problem(65_535).is_none());
    }

    #[test]
    fn range_rules() {
        assert!(range_problem(20_000, 30_000).is_none());
        assert!(range_problem(20_000, 20_000).is_none());
        assert!(range_problem(30_000, 20_000).is_some());
        assert!(range_problem(1000, 2000).is_some());
        assert!(range_problem(7000, 9000).unwrap().contains("8000"));
        assert!(range_problem(2000, 2100).unwrap().contains("2022"));
        assert!(range_problem(10_000, 40_000).unwrap().contains("at most"));
        assert!(range_problem(45_536, 65_535).is_none());
    }

    #[test]
    fn cidrs() {
        assert!(cidr_problem("0.0.0.0/0").is_none());
        assert!(cidr_problem("203.0.113.0/24").is_none());
        assert!(cidr_problem("::/0").is_none());
        assert!(cidr_problem("203.0.113.7/24").is_some());
        assert!(cidr_problem("203.0.113.7").is_some());
        assert!(cidr_problem("everyone").is_some());
    }

    fn settings() -> Settings {
        Settings {
            firewall: "oci".into(),
            oci_auth: "instance_principal".into(),
            oci_region: Some("il-jerusalem-1".into()),
            oci_nsg_id: Some("ocid1.networksecuritygroup.oc1.il-jerusalem-1.aaaaaaaabcdef123".into()),
            source_cidr: "0.0.0.0/0".into(),
        }
    }

    #[test]
    fn settings_validation() {
        assert!(settings().validate().is_ok());
        assert!(Settings { oci_nsg_id: None, ..settings() }.validate().is_err());
        assert!(Settings { oci_nsg_id: None, firewall: "none".into(), ..settings() }.validate().is_ok());
        assert!(Settings { oci_nsg_id: Some("ocid1.vcn.oc1.x.y".into()), ..settings() }.validate().is_err());
        assert!(Settings { oci_nsg_id: Some("ocid1.networksecuritygroup.oc1.x.y/../../z".into()), ..settings() }.validate().is_err());
        assert!(Settings { firewall: "aws".into(), ..settings() }.validate().is_err());
        assert!(Settings { oci_auth: "password".into(), ..settings() }.validate().is_err());
        assert!(Settings { oci_region: Some("Jerusalem".into()), ..settings() }.validate().is_err());
        assert!(Settings { source_cidr: "1.2.3.4".into(), ..settings() }.validate().is_err());
        let n = Settings { oci_region: Some("  ".into()), oci_nsg_id: Some(" ".into()), firewall: "none".into(), ..settings() }.normalised();
        assert_eq!((n.oci_region, n.oci_nsg_id), (None, None));
    }

    #[test]
    fn aliases() {
        assert!(alias_problem(None).is_none());
        assert!(alias_problem(Some("")).is_none());
        assert!(alias_problem(Some("play.example.com")).is_none());
        assert!(alias_problem(Some("play.example.com:25565")).is_some());
        assert!(alias_problem(Some("a b")).is_some());
    }

    fn entry(port: u16, p: Protocol, wanted: bool, was_active: bool) -> Entry {
        let u = uuid::Uuid::new_v4();
        Entry {
            row: reconcile::LedgerRow { uuid: u, wanted, was_active },
            spec: RuleSpec { tag: u, protocol: p, port_start: port, port_end: port, source_cidr: "0.0.0.0/0".into() },
        }
    }

    #[tokio::test]
    async fn execute_opens_confirms_and_closes_without_touching_external_rules() {
        let stub = Arc::new(Stub::default());
        stub.rules.lock().unwrap().push(serde_json::json!({"id":"ssh","direction":"INGRESS","protocol":"6","description":"SSH","tcpOptions":{"destinationPortRange":{"min":22,"max":22}}}));
        let (nsg, _) = client(serve(stub.clone()).await);
        let pool = [entry(20000, Protocol::Tcp, true, false), entry(20000, Protocol::Udp, true, false)];

        let out = execute(&nsg, &pool).await.unwrap();
        assert!(out.errors.is_empty(), "{:?}", out.errors);
        assert_eq!(out.added.len(), 2);
        assert_eq!(out.active.len(), 2);
        assert_eq!(out.external, 1);

        // the pool is switched off: both rules go, SSH stays
        let off: Vec<Entry> = pool
            .iter()
            .map(|e| Entry { row: reconcile::LedgerRow { wanted: false, was_active: true, ..e.row.clone() }, ..e.clone() })
            .collect();
        let out = execute(&nsg, &off).await.unwrap();
        assert_eq!(out.removed.len(), 2);
        assert_eq!(out.forget.len(), 2);
        let left = stub.rules.lock().unwrap().clone();
        assert_eq!(left.len(), 1);
        assert_eq!(left[0]["id"], "ssh");
    }

    #[tokio::test]
    async fn execute_marks_failed_when_oci_refuses() {
        let stub = Arc::new(Stub::default());
        let (nsg, _) = client(serve(stub.clone()).await);
        // fill the NSG so the add hits OCI's rule limit
        let filler: Vec<RuleSpec> = (0..120)
            .map(|i| RuleSpec { tag: uuid::Uuid::new_v4(), protocol: Protocol::Tcp, port_start: 40000 + i, port_end: 40000 + i, source_cidr: "0.0.0.0/0".into() })
            .collect();
        nsg.add(&filler).await.unwrap();
        let out = execute(&nsg, &[entry(25000, Protocol::Tcp, true, false)]).await.unwrap();
        assert_eq!(out.failed.len(), 1);
        assert!(out.active.is_empty());
        assert!(!out.errors.is_empty());
        // the filler rules aren't in the ledger: external, untouched
        assert_eq!(out.external, 120);
        assert_eq!(stub.rules.lock().unwrap().len(), 120);
    }

    #[tokio::test]
    async fn a_failed_add_never_closes_the_rule_it_replaces() {
        let stub = Arc::new(Stub::default());
        let (nsg, _) = client(serve(stub.clone()).await);
        // the pool's rule from the old source CIDR is open in OCI
        let old = entry(20000, Protocol::Tcp, true, false);
        execute(&nsg, std::slice::from_ref(&old)).await.unwrap();
        assert_eq!(stub.rules.lock().unwrap().len(), 1);
        // the CIDR changes: the old row is unwanted, a new one for the same ports is wanted, and OCI is full
        let filler: Vec<RuleSpec> = (0..119)
            .map(|i| RuleSpec { tag: uuid::Uuid::new_v4(), protocol: Protocol::Udp, port_start: 40000 + i, port_end: 40000 + i, source_cidr: "0.0.0.0/0".into() })
            .collect();
        nsg.add(&filler).await.unwrap();
        let old_off = Entry { row: reconcile::LedgerRow { wanted: false, was_active: true, ..old.row.clone() }, ..old.clone() };
        let mut new = entry(20000, Protocol::Tcp, true, false);
        new.spec.source_cidr = "203.0.113.0/24".into();
        let out = execute(&nsg, &[old_off.clone(), new.clone()]).await.unwrap();
        assert_eq!(out.failed.len(), 1);
        assert!(out.removed.is_empty(), "the old rule stays while its replacement isn't open");
        assert!(out.forget.is_empty());
        assert_eq!(stub.rules.lock().unwrap().len(), 120);
        // room again: the new rule opens, then the old one goes
        stub.rules.lock().unwrap().retain(|r| r["protocol"] != "17");
        let out = execute(&nsg, &[old_off, new]).await.unwrap();
        assert_eq!(out.added.len(), 1);
        assert_eq!(out.removed.len(), 1);
        assert_eq!(stub.rules.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn execute_is_idempotent() {
        let stub = Arc::new(Stub::default());
        let (nsg, _) = client(serve(stub.clone()).await);
        let e = [entry(26000, Protocol::Tcp, true, false)];
        execute(&nsg, &e).await.unwrap();
        let again = [Entry { row: reconcile::LedgerRow { was_active: true, ..e[0].row.clone() }, ..e[0].clone() }];
        let out = execute(&nsg, &again).await.unwrap();
        assert!(out.added.is_empty() && out.removed.is_empty() && out.drifted.is_empty());
        assert_eq!(stub.rules.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn execute_re_adds_a_rule_removed_by_hand() {
        let stub = Arc::new(Stub::default());
        let (nsg, _) = client(serve(stub.clone()).await);
        let e = [entry(27000, Protocol::Udp, true, false)];
        execute(&nsg, &e).await.unwrap();
        stub.rules.lock().unwrap().clear();
        let again = [Entry { row: reconcile::LedgerRow { was_active: true, ..e[0].row.clone() }, ..e[0].clone() }];
        let out = execute(&nsg, &again).await.unwrap();
        assert_eq!(out.drifted.len(), 1);
        assert_eq!(out.added.len(), 1);
        assert_eq!(stub.rules.lock().unwrap().len(), 1);
    }

    #[test]
    fn describe_lists_ports() {
        let a = RuleSpec { tag: uuid::Uuid::nil(), protocol: Protocol::Udp, port_start: 20000, port_end: 30000, source_cidr: String::new() };
        let b = RuleSpec { protocol: Protocol::Tcp, port_start: 25565, port_end: 25565, ..a.clone() };
        assert_eq!(describe(&[a, b]), "TCP 25565, UDP 20000–30000");
    }
}
