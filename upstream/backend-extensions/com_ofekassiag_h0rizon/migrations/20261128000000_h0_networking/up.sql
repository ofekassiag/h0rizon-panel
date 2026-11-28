-- Admin › Infrastructure › Networking (extension 1.7, owner 2026-11-28; docs/design/port-allocator-oci.md).
-- Port pools fill core's node_allocations; the cloud firewall (OCI NSG) is opened per pool range, and per port for an
-- admin's exception. Additive only: no core table is altered.

-- A range of ports on one node and IP that new servers draw from. Wings publishes every port as TCP and UDP, so a
-- pool always opens both.
CREATE TABLE IF NOT EXISTS h0_port_pools (
    uuid uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    node_uuid uuid NOT NULL REFERENCES nodes (uuid) ON DELETE CASCADE,
    name text NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    ip inet NOT NULL,
    ip_alias text CHECK (ip_alias IS NULL OR length(ip_alias) BETWEEN 1 AND 255),
    start_port integer NOT NULL,
    end_port integer NOT NULL,
    enabled boolean NOT NULL DEFAULT true,
    created timestamptz NOT NULL DEFAULT now(),
    updated timestamptz NOT NULL DEFAULT now(),
    CHECK (start_port >= 1024 AND start_port <= end_port AND end_port <= 65535)
);
CREATE INDEX IF NOT EXISTS h0_port_pools_node_idx ON h0_port_pools (node_uuid);

-- One port outside every pool that an admin asked to open. Deleting the allocation (Nodes › Allocations) removes the
-- exception, and the next sync closes its firewall rule.
CREATE TABLE IF NOT EXISTS h0_port_exceptions (
    uuid uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    allocation_uuid uuid NOT NULL UNIQUE REFERENCES node_allocations (uuid) ON DELETE CASCADE,
    node_uuid uuid NOT NULL REFERENCES nodes (uuid) ON DELETE CASCADE,
    port integer NOT NULL CHECK (port BETWEEN 1024 AND 65535),
    reason text CHECK (reason IS NULL OR length(reason) <= 200),
    -- true when the panel made the allocation for this exception (removing the exception then deletes it, if unused)
    owns_allocation boolean NOT NULL DEFAULT false,
    created timestamptz NOT NULL DEFAULT now()
);

-- The ledger of firewall rules the panel created (or is about to). Its uuid is the ownership tag written into the
-- rule's description ("h0rizon:<uuid>"): the panel only ever removes a cloud rule whose tag is in this table.
CREATE TABLE IF NOT EXISTS h0_firewall_rules (
    uuid uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    provider text NOT NULL CHECK (provider IN ('oci')),
    external_id text,
    protocol text NOT NULL CHECK (protocol IN ('tcp', 'udp')),
    port_start integer NOT NULL,
    port_end integer NOT NULL,
    source_cidr cidr NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'failed')),
    last_error text,
    created timestamptz NOT NULL DEFAULT now(),
    updated timestamptz NOT NULL DEFAULT now(),
    CHECK (port_start BETWEEN 1 AND 65535 AND port_start <= port_end AND port_end <= 65535),
    UNIQUE (provider, protocol, port_start, port_end, source_cidr)
);

-- What the networking task did, newest first on the Activity tab. Pruned to 90 days by the task.
CREATE TABLE IF NOT EXISTS h0_network_events (
    id bigserial PRIMARY KEY,
    created timestamptz NOT NULL DEFAULT now(),
    level text NOT NULL CHECK (level IN ('info', 'warn', 'error')),
    message text NOT NULL,
    data jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS h0_network_events_created_idx ON h0_network_events (created DESC);

-- Settings. Off by default: nothing calls OCI until an admin switches it on and saves an NSG.
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS net_firewall text NOT NULL DEFAULT 'none'
    CHECK (net_firewall IN ('none', 'oci'));
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS oci_auth text NOT NULL DEFAULT 'instance_principal'
    CHECK (oci_auth IN ('instance_principal', 'api_key'));
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS oci_region text
    CHECK (oci_region IS NULL OR (oci_region ~ '^[a-z0-9]+-[a-z0-9]+(-[a-z0-9]+)*-[0-9]+$' AND length(oci_region) <= 40));
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS oci_nsg_id text
    CHECK (oci_nsg_id IS NULL OR oci_nsg_id ~ '^ocid1\.networksecuritygroup\.[a-z0-9]+\.[a-z0-9-]*\.[a-z0-9._-]+$');
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS net_source_cidr cidr NOT NULL DEFAULT '0.0.0.0/0';
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS net_last_sync timestamptz;
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS net_last_error text;
ALTER TABLE h0_settings ADD COLUMN IF NOT EXISTS net_external_rules integer;
