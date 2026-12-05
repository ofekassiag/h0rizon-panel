-- Mail ports (25, 465, 587, 993) may be opened as exceptions despite the 1024 floor (networking::MAIL_PORTS).
ALTER TABLE h0_port_exceptions DROP CONSTRAINT IF EXISTS h0_port_exceptions_port_check;
ALTER TABLE h0_port_exceptions ADD CONSTRAINT h0_port_exceptions_port_check
    CHECK (port IN (25, 465, 587, 993) OR port BETWEEN 1024 AND 65535);
