-- Admin › All servers saved views (extension 1.4, owner 2026-11-23): an admin's named filters, search, group and
-- sort, optionally shared read-only with the other admins.
CREATE TABLE IF NOT EXISTS h0_server_views (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_uuid uuid NOT NULL REFERENCES users (uuid) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    query jsonb NOT NULL,
    shared boolean NOT NULL DEFAULT false,
    created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS h0_server_views_user_idx ON h0_server_views (user_uuid);
