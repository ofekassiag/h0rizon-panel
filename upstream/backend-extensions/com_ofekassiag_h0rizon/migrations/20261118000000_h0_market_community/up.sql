-- H0rizon marketplace community (extension v0.9, MARKETPLACE_PLAN.md §4 "v0.9 community", §13 #12; Phase 7).
-- Additive only: six new h0_* tables. No core table is altered and there are no foreign keys into core tables
-- (collection items and follows reference their collection).
--
-- Columns beyond the plan's §4 block (documented in docs/runbooks/extension-v0.9-presets-community.md):
--   h0_market_publishers.verified_at, updated_at
--   h0_market_reviews.hidden_reason, hidden_by         moderation trail
--   h0_market_reports.state CHECK                      open | resolved
--   h0_market_collections / _items / _follows          §13 #12 (the plan names the table without columns)

CREATE TABLE h0_market_publishers (
    user_uuid uuid PRIMARY KEY,
    display_name text NOT NULL,
    bio text NOT NULL DEFAULT '',
    verified boolean NOT NULL DEFAULT false,
    verified_at timestamptz,
    suspended_at timestamptz,
    suspended_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE h0_market_reviews (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider text NOT NULL,                           -- modrinth | hangar | curseforge | local (= preset slug)
    project_id text NOT NULL,
    user_uuid uuid NOT NULL,
    rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
    body text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
    verified_install boolean NOT NULL,
    hidden_at timestamptz,
    hidden_reason text,
    hidden_by uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (provider, project_id, user_uuid)
);
CREATE INDEX h0_market_reviews_project_idx ON h0_market_reviews (provider, project_id) WHERE hidden_at IS NULL;

CREATE TABLE h0_market_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    target_kind text NOT NULL CHECK (target_kind IN ('listing', 'review', 'preset', 'publisher')),
    target_ref text NOT NULL,
    reporter uuid NOT NULL,
    reason text NOT NULL CHECK (reason IN ('malware', 'broken', 'spam', 'inappropriate', 'copyright', 'other')),
    body text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
    state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'resolved')),
    handled_by uuid,
    handled_at timestamptz,
    resolution text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX h0_market_reports_open_idx ON h0_market_reports (created_at) WHERE state = 'open';

CREATE TABLE h0_market_collections (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_uuid uuid NOT NULL,
    name text NOT NULL,
    description text NOT NULL DEFAULT '',
    public boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX h0_market_collections_owner_idx ON h0_market_collections (owner_uuid);

CREATE TABLE h0_market_collection_items (
    collection_id uuid NOT NULL REFERENCES h0_market_collections ON DELETE CASCADE,
    position int NOT NULL,
    provider text NOT NULL,
    project_id text NOT NULL,
    category text NOT NULL,
    note text,
    title text,
    icon_url text,
    PRIMARY KEY (collection_id, position),
    UNIQUE (collection_id, provider, project_id)
);

CREATE TABLE h0_market_collection_follows (
    collection_id uuid NOT NULL REFERENCES h0_market_collections ON DELETE CASCADE,
    user_uuid uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (collection_id, user_uuid)
);
