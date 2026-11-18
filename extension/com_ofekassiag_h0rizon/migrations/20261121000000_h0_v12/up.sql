-- Extension v1.2 (plan.md §3/§4 [ext] items, 2026-11-18). Additive only: new h0_* tables, new columns on our own
-- h0_* tables and a wider notification kind check. No core table is altered; core tables are only read (and
-- referenced with ON DELETE CASCADE where a row belongs to a server or node).

-- Notification kinds: setup finished / failed ("Notify me when it's ready"), schedule runs ("Tell me: every run")
-- and maintenance notices.
ALTER TABLE h0_notifications DROP CONSTRAINT IF EXISTS h0_notifications_kind_check;
ALTER TABLE h0_notifications ADD CONSTRAINT h0_notifications_kind_check
    CHECK (kind IN ('crash', 'backup', 'backup_failed', 'update', 'build', 'automation', 'schedule_failed', 'follow',
                    'health_poor', 'setup_ready', 'setup_failed', 'schedule_ran', 'maintenance'));

-- Latest health result per server (Home "Needs attention"): written whenever a score is computed.
CREATE TABLE h0_health_latest (
    server_uuid uuid PRIMARY KEY REFERENCES servers (uuid) ON DELETE CASCADE,
    score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
    band text NOT NULL,
    factors jsonb NOT NULL DEFAULT '[]',
    errors jsonb NOT NULL DEFAULT '[]',          -- top plugin errors from the log: [{plugin, kind, count}]
    calculated_at timestamptz NOT NULL DEFAULT now()
);

-- Content: compatibility of the installed version with the target ("Version mismatch", "Checked 4 min ago").
ALTER TABLE h0_market_installs ADD COLUMN IF NOT EXISTS compat text CHECK (compat IN ('ok', 'mismatch', 'unknown'));
ALTER TABLE h0_market_installs ADD COLUMN IF NOT EXISTS compat_reason text CHECK (length(compat_reason) <= 300);

-- Schedules: players online at the run (from h0_player_samples) and the step errors Wings reported for it.
ALTER TABLE h0_schedule_runs ADD COLUMN IF NOT EXISTS players integer;
ALTER TABLE h0_schedule_runs ADD COLUMN IF NOT EXISTS errors jsonb;

-- Schedules "Tell me": per user and schedule. No row = on failure (the v1.0 behaviour).
CREATE TABLE h0_schedule_notify (
    schedule_uuid uuid NOT NULL,
    user_uuid uuid NOT NULL,
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    mode text NOT NULL CHECK (mode IN ('failure', 'always', 'never')),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (schedule_uuid, user_uuid)
);

-- Schedules "Repeats: Once": deleted (as the user who set it, permission re-checked) after its first recorded run.
CREATE TABLE h0_schedule_once (
    schedule_uuid uuid PRIMARY KEY,
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    set_by uuid NOT NULL,
    scope jsonb NOT NULL DEFAULT '{}',
    armed_at timestamptz NOT NULL DEFAULT now(),
    last_error text,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Schedules "only if fewer than N players": the extension keeps the marker file `.h0/players-below-<N>` present
-- while fewer than N players are online, and the schedule's own condition (FileExists) checks for it.
CREATE TABLE h0_schedule_player_conditions (
    schedule_uuid uuid PRIMARY KEY,
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    max_players integer NOT NULL CHECK (max_players BETWEEN 1 AND 1000),
    set_by uuid NOT NULL,
    marker_present boolean,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- SetupProgress "Notify me when it's ready".
CREATE TABLE h0_setup_watch (
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    user_uuid uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (server_uuid, user_uuid)
);

-- Backups: storage quota per server (shown as "of 20 GiB"; Wings does not enforce it) and a panel-wide default.
CREATE TABLE h0_backup_quotas (
    server_uuid uuid PRIMARY KEY REFERENCES servers (uuid) ON DELETE CASCADE,
    quota_bytes bigint NOT NULL CHECK (quota_bytes > 0),
    set_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS backup_quota_default_bytes bigint CHECK (backup_quota_default_bytes > 0);

-- Recent changes "· 2 lines": line counts of each file save (core logs `server:file.write` with Wings' revision id).
CREATE TABLE h0_file_changes (
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    revision_id bigint NOT NULL,
    file text NOT NULL CHECK (length(file) <= 1024),
    added integer,
    removed integer,
    note text CHECK (length(note) <= 200),       -- why there are no counts (too large, no history...)
    at timestamptz NOT NULL,
    PRIMARY KEY (server_uuid, revision_id)
);
CREATE INDEX h0_file_changes_file_idx ON h0_file_changes (server_uuid, file, at DESC);
CREATE INDEX h0_file_changes_at_idx ON h0_file_changes (at);

-- Timed bans: `ban` now, `pardon` when the time is up (as the user who set it, permission re-checked).
CREATE TABLE h0_timed_bans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    player text NOT NULL CHECK (length(player) BETWEEN 1 AND 17),
    reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 100),
    unban_at timestamptz NOT NULL,
    set_by uuid NOT NULL,
    scope jsonb NOT NULL DEFAULT '{}',
    done_at timestamptz,
    last_error text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX h0_timed_bans_due_idx ON h0_timed_bans (unban_at) WHERE done_at IS NULL;
CREATE UNIQUE INDEX h0_timed_bans_one_pending ON h0_timed_bans (server_uuid, lower(player)) WHERE done_at IS NULL;

-- Firewall rule notes, keyed by a fingerprint of the rule (core rules have no id).
CREATE TABLE h0_firewall_notes (
    server_uuid uuid NOT NULL REFERENCES servers (uuid) ON DELETE CASCADE,
    rule_key text NOT NULL CHECK (length(rule_key) = 64),
    note text NOT NULL CHECK (length(note) BETWEEN 1 AND 200),
    updated_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (server_uuid, rule_key)
);

-- Admin maintenance notices (one node, or every node when node_uuid is null).
CREATE TABLE h0_maintenance (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    node_uuid uuid REFERENCES nodes (uuid) ON DELETE CASCADE,
    title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
    body text NOT NULL DEFAULT '' CHECK (length(body) <= 1000),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    created_by uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX h0_maintenance_ends_idx ON h0_maintenance (ends_at);

-- Creator profile: more publisher fields.
ALTER TABLE h0_market_publishers ADD COLUMN IF NOT EXISTS links jsonb NOT NULL DEFAULT '[]';     -- [{label, url}], at most 5
ALTER TABLE h0_market_publishers ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '' CHECK (length(location) <= 60);
ALTER TABLE h0_market_publishers ADD COLUMN IF NOT EXISTS languages text[] NOT NULL DEFAULT '{}';  -- at most 8
ALTER TABLE h0_market_publishers ADD COLUMN IF NOT EXISTS team text[] NOT NULL DEFAULT '{}';       -- display names, at most 10
