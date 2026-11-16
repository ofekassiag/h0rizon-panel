Backups, now a tab of **Files** (Files › Browse · **Backups** · Trash): the server's snapshots with slots and storage at a glance, the live progress of a running backup, locks, and the automatic schedule.

**Built from:** AppShell (NavBar on **Files**) → the FileManager header (`.fm2-h`: Files, meta, outline Upload backup and the one white **Create backup**) and its line Tabs with Backups current → `.bk-sum` three StatTiles (Slots with `.slots` pips, Storage with a bar, Next automatic) → `.two2`: Table (`.acard.atb`; `.lk` lock column, name with mono time and short checksum, size, StatusChip, Restore outline and the ⋯ menu; the running row swaps its name cell for `.bprog` with a `.pbar` ProgressBar and a Cancel) and a settings card (switch row, Segmented interval, `.ign` excluded paths, an info Alert).

**Consumer provides:** backups (name, created, size, checksum, locked, state and progress), slot and storage limits, the automatic schedule, and ignored paths.

- Restore always confirms in a Dialog that names the backup and its age, and says the server will stop.
- Status is a dot plus a word (Completed, In progress, Failed); a failed row says why on its second line and offers Retry.
- Locked backups show a lock and are skipped by rotation.
- One backup runs at a time: Create backup is disabled while one is in progress.
- Backups sit under Files because a backup is a copy of the files: restoring, downloading and browsing a backup all happen next to the files they replace.
