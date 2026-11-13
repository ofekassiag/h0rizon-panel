-- H0rizon marketplace catalog extras (extension v0.6, MARKETPLACE_PLAN.md §4 and §13 #17). Additive only: two new
-- h0_* tables, no core table is altered and there are no foreign keys into core tables.

-- Admin-curated rows on the marketplace home. section = 'featured' (every home page) or a category id.
CREATE TABLE h0_market_featured (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    section text NOT NULL,
    provider text NOT NULL,
    project_id text NOT NULL,
    position int NOT NULL DEFAULT 0,
    note text,
    created_by uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (section, provider, project_id)
);

-- Security alerts: a provider project (version_id NULL) or one version flagged by an admin.
CREATE TABLE h0_market_flags (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider text NOT NULL,
    project_id text NOT NULL,
    version_id text,
    level text NOT NULL CHECK (level IN ('malicious', 'vulnerable', 'deprecated')),
    note text NOT NULL,
    created_by uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX h0_market_flags_target_idx ON h0_market_flags (provider, project_id, (coalesce(version_id, '')));
