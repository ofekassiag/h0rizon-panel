-- H0rizon self-serve server creation (ADR 0005). Additive only: no core table is altered.
-- One settings row; self-serve is OFF until an admin configures and enables it.
CREATE TABLE h0_selfserve_config (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    enabled boolean NOT NULL DEFAULT false,
    node_uuid uuid REFERENCES nodes (uuid) ON DELETE SET NULL,
    egg_uuid uuid REFERENCES nest_eggs (uuid) ON DELETE SET NULL,
    memory_mb bigint NOT NULL DEFAULT 4096 CHECK (memory_mb BETWEEN 256 AND 1048576),
    disk_mb bigint NOT NULL DEFAULT 20480 CHECK (disk_mb BETWEEN 1024 AND 104857600),
    cpu_percent integer NOT NULL DEFAULT 200 CHECK (cpu_percent BETWEEN 0 AND 10000),
    port_start integer NOT NULL DEFAULT 25565 CHECK (port_start BETWEEN 1024 AND 65535),
    port_end integer NOT NULL DEFAULT 25665 CHECK (port_end BETWEEN 1024 AND 65535),
    backups integer NOT NULL DEFAULT 2 CHECK (backups BETWEEN 0 AND 100),
    schedules integer NOT NULL DEFAULT 5 CHECK (schedules BETWEEN 0 AND 100),
    updated timestamp NOT NULL DEFAULT now(),
    CHECK (port_end >= port_start)
);
INSERT INTO h0_selfserve_config (id) VALUES (true);

-- Per-user server quota. No row = 0 servers (D-007: nobody self-serves until an admin allows them).
CREATE TABLE h0_quotas (
    user_uuid uuid PRIMARY KEY REFERENCES users (uuid) ON DELETE CASCADE,
    max_servers integer NOT NULL CHECK (max_servers BETWEEN 0 AND 100),
    updated timestamp NOT NULL DEFAULT now()
);
