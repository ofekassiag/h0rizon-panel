-- H0rizon marketplace install engine (extension v0.7, MARKETPLACE_PLAN.md §4 "v0.7 engine + records", §7, §13 #7 #8).
-- Additive only: three new h0_* tables. No core table is altered and there are no foreign keys into core tables
-- (rows for deleted servers/users are dropped by the engine's background cleanup).
--
-- Columns beyond the plan's §4 block (documented in docs/runbooks/extension-v0.7-engine.md):
--   h0_market_jobs.on_restart        "apply at next restart" (§13 #8): the job waits in state waiting_restart
--   h0_market_jobs.cancel_requested  set by POST jobs/{id}/cancel, read by the runner between ops
--   h0_market_jobs.rollback_of       the succeeded job a kind='rollback' job undoes
--   h0_market_jobs.scope             the credential scope the job was confirmed with (api-key permission lists), so
--                                    the runner re-checks permissions with the same limits
--   h0_market_jobs.ip                request IP, for the core server activity log written by the runner
--   h0_market_jobs.heartbeat         last runner progress; a running job with a stale heartbeat is resumed
--   h0_market_jobs.progress          {bytes_done, current} for GET jobs/{id}
--   h0_market_jobs.last_state_check  when the runner last asked Wings whether the server is offline (≤ every 30 s)
--   h0_market_jobs.restore_cleaned   the snapshot folder was deleted after 14 days
--   h0_market_installs.title, icon_url, latest_version_number, flag cache fields for the content views
--   h0_market_installs.pinned        mirror of the manifest's per-item pin (§13 #7)
-- States: queued | waiting_restart | running | cancelling | rolling_back | succeeded | failed | rolled_back | cancelled

CREATE TABLE h0_market_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_uuid uuid NOT NULL,
    server_uuid uuid NOT NULL,
    instance_slug text NOT NULL DEFAULT '',          -- '' = game root (classic server)
    kind text NOT NULL,                              -- install | update | remove | modpack | world | rollback
    idempotency_key text NOT NULL,
    plan jsonb NOT NULL,
    plan_sha256 text NOT NULL,
    state text NOT NULL CHECK (state IN ('queued', 'waiting_restart', 'running', 'cancelling', 'rolling_back',
                                          'succeeded', 'failed', 'rolled_back', 'cancelled')),
    step int NOT NULL DEFAULT 0,
    total int NOT NULL,
    journal jsonb NOT NULL DEFAULT '[]',
    restore_point jsonb,
    error jsonb,
    progress jsonb,
    on_restart boolean NOT NULL DEFAULT false,
    cancel_requested boolean NOT NULL DEFAULT false,
    rollback_of uuid,
    scope jsonb,
    ip text,
    heartbeat timestamptz,
    last_state_check timestamptz,
    restore_cleaned boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_uuid, idempotency_key)
);
-- one job per target (server + instance) at a time
CREATE UNIQUE INDEX h0_market_jobs_one_active ON h0_market_jobs (server_uuid, instance_slug)
    WHERE state IN ('queued', 'waiting_restart', 'running', 'cancelling', 'rolling_back');
CREATE INDEX h0_market_jobs_server_idx ON h0_market_jobs (server_uuid, created_at DESC);
CREATE INDEX h0_market_jobs_state_idx ON h0_market_jobs (state);

-- Index of what is installed where; rebuilt from <root>/.h0/content.json (the disk is authoritative).
CREATE TABLE h0_market_installs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    server_uuid uuid NOT NULL,
    instance_slug text NOT NULL DEFAULT '',
    category text NOT NULL,
    provider text NOT NULL,
    project_id text NOT NULL,
    version_id text NOT NULL,
    version_number text NOT NULL,
    path text NOT NULL,
    sha512 text,
    sha1 text,
    size bigint NOT NULL,
    origin text NOT NULL,                            -- marketplace | preset | adopted | modpack
    preset_ref uuid,
    required_by text[] NOT NULL DEFAULT '{}',
    pinned boolean NOT NULL DEFAULT false,
    title text,
    icon_url text,
    installed_by uuid NOT NULL,
    installed_at timestamptz NOT NULL DEFAULT now(),
    latest_version_id text,
    latest_version_number text,
    checked_at timestamptz,
    UNIQUE (server_uuid, instance_slug, path)
);
CREATE INDEX h0_market_installs_project_idx ON h0_market_installs (provider, project_id);

-- Append-only history + audit (retention 365 days).
CREATE TABLE h0_market_events (
    id bigserial PRIMARY KEY,
    at timestamptz NOT NULL DEFAULT now(),
    user_uuid uuid NOT NULL,
    server_uuid uuid,
    instance_slug text,
    job_id uuid,
    action text NOT NULL,
    subject jsonb NOT NULL,
    outcome text NOT NULL,
    detail jsonb
);
CREATE INDEX h0_market_events_user_idx ON h0_market_events (user_uuid, at DESC);
CREATE INDEX h0_market_events_server_idx ON h0_market_events (server_uuid, at DESC);
