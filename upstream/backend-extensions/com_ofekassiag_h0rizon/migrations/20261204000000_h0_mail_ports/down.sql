-- Fails if a mail-port exception exists: remove those first.
ALTER TABLE h0_port_exceptions DROP CONSTRAINT IF EXISTS h0_port_exceptions_port_check;
ALTER TABLE h0_port_exceptions ADD CONSTRAINT h0_port_exceptions_port_check CHECK (port BETWEEN 1024 AND 65535);
