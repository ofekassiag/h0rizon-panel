-- Drops the panel's ledger only. Firewall rules already created in OCI stay where they are (remove them in the
-- console, or switch the firewall off in Networking before rolling back).
ALTER TABLE h0_settings DROP COLUMN IF EXISTS net_external_rules;
ALTER TABLE h0_settings DROP COLUMN IF EXISTS net_last_error;
ALTER TABLE h0_settings DROP COLUMN IF EXISTS net_last_sync;
ALTER TABLE h0_settings DROP COLUMN IF EXISTS net_source_cidr;
ALTER TABLE h0_settings DROP COLUMN IF EXISTS oci_nsg_id;
ALTER TABLE h0_settings DROP COLUMN IF EXISTS oci_region;
ALTER TABLE h0_settings DROP COLUMN IF EXISTS oci_auth;
ALTER TABLE h0_settings DROP COLUMN IF EXISTS net_firewall;
DROP TABLE IF EXISTS h0_network_events;
DROP TABLE IF EXISTS h0_firewall_rules;
DROP TABLE IF EXISTS h0_port_exceptions;
DROP TABLE IF EXISTS h0_port_pools;
