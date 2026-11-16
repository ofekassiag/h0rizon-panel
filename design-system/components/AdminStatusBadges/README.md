One badge for every value the admin shows (values from Calagopus 1.2.9 and H0rizon). Two shapes only: a status chip (dot + word) for states, and an `.atag` (20px, `w2`, optional 12px icon) for flags and tags.

**Dots:** `running` (`ok`), `starting` (`warn`), `error` (`bad`), plain (`mute`, offline / stopped / skipped), `.prog` (`accent`: installing, transferring, restoring, pending, running a job), `.susp` (hollow `bad` ring: suspended, frozen, cancelled).

**Rules:** a condition (installing, install failed, suspended, transferring, restoring backup, backup restore failed) replaces the power state in lists. Tags never use status colors; `.atag.ol` marks something that needs a look (Preset drift, Update available). Icons inside tags are `mute`.
