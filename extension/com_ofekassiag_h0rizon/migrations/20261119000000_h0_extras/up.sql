-- H0rizon extras (extension v1.0, REBUILD_PLAN.md §4.6, milestone M7). Additive only: seven new h0_* tables.
-- No core table is altered and nothing references core tables with a foreign key except h0_automation and
-- h0_health_samples (ON DELETE CASCADE with the server, like h0_player_samples).

-- Health score history: one row per server per hour (the latest score of that hour), 30 days.
CREATE TABLE h0_health_samples (
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    bucket timestamptz NOT NULL,                       -- start of the hour (UTC)
    score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
    PRIMARY KEY (server_uuid, bucket)
);
CREATE INDEX h0_health_samples_bucket_idx ON h0_health_samples (bucket);

-- Notification store (NotificationCenter). `dedupe` makes every producer idempotent per user.
CREATE TABLE h0_notifications (
    id bigserial PRIMARY KEY,
    user_uuid uuid NOT NULL,
    server_uuid uuid,
    kind text NOT NULL CHECK (kind IN ('crash', 'backup', 'backup_failed', 'update', 'build', 'automation', 'schedule_failed', 'follow')),
    title text NOT NULL CHECK (length(title) <= 200),
    body text NOT NULL DEFAULT '' CHECK (length(body) <= 500),
    link text CHECK (length(link) <= 300),
    dedupe text NOT NULL CHECK (length(dedupe) <= 300),
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz,
    UNIQUE (user_uuid, dedupe)
);
CREATE INDEX h0_notifications_user_idx ON h0_notifications (user_uuid, id DESC);
CREATE INDEX h0_notifications_unread_idx ON h0_notifications (user_uuid) WHERE read_at IS NULL;

-- Where each polling producer stopped (one row per producer).
CREATE TABLE h0_notify_cursors (
    producer text PRIMARY KEY,
    cursor_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Creator Follow (marketplace authors and H0rizon publishers).
CREATE TABLE h0_market_follows (
    user_uuid uuid NOT NULL,
    provider text NOT NULL CHECK (provider IN ('modrinth', 'hangar', 'curseforge', 'spigot', 'h0rizon')),
    author text NOT NULL CHECK (length(author) BETWEEN 1 AND 64),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_uuid, provider, author)
);
CREATE INDEX h0_market_follows_author_idx ON h0_market_follows (provider, author);

-- Automation: stop when empty. The user who switched it on is the one the stop runs as (permission re-checked
-- before every stop with the credential scope they used).
CREATE TABLE h0_automation (
    server_uuid uuid PRIMARY KEY REFERENCES servers (uuid) ON DELETE CASCADE,
    stop_when_empty_minutes integer CHECK (stop_when_empty_minutes BETWEEN 5 AND 1440),
    set_by uuid NOT NULL,
    scope jsonb NOT NULL DEFAULT '{}',
    empty_since timestamptz,
    last_stop_at timestamptz,
    last_error text,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Schedule run history: core keeps only last_run / last_failure, so the extension records each change it sees.
CREATE TABLE h0_schedule_runs (
    schedule_uuid uuid NOT NULL,
    server_uuid uuid NOT NULL,
    ran_at timestamptz NOT NULL,
    failed boolean NOT NULL,
    PRIMARY KEY (schedule_uuid, ran_at)
);
CREATE INDEX h0_schedule_runs_server_idx ON h0_schedule_runs (server_uuid, ran_at DESC);

-- Latest known build per (MCJars type, version), refreshed by the extras task.
CREATE TABLE h0_software_builds (
    software text NOT NULL,
    version text NOT NULL,
    build_number integer NOT NULL,
    build_name text NOT NULL DEFAULT '',
    checked_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (software, version)
);
