Files › Backups: slots, storage and the next run at a glance, the backup table and the automatic schedule.

**Built from:** the Files header (server icon, Files, meta with storage and an SFTP chip; Upload backup and the white **Create backup**, disabled while one runs) and underline tabs Browse · **Backups** · Trash → three kind tiles (Slots as pips, Storage with a bar, Next automatic) → a Browse-style table (lock, pixel identicon, name with the time and short checksum in Monocraft, size, status chip, Restore or Retry, More; the running row shows a progress bar with Monocraft figures and Cancel) and on the side **Automatic** (switch, interval segmented control, Leave out chips) and an info note that restoring stops the server.

**Look (D-048, 2026-11-30):** the Marketplace look (MarketplaceHome, MarketBrowse, MarketItemPage, MarketCreator, MarketJarStack) and the admin Create server wizard (AdminCreateServer): near-black page, hairline `w2` boxes with 12px corners, numbers, ids, versions and section kickers in **Monocraft**, pixel mosaics and pixel identicons (seeded by name, as the Marketplace draws them), software as their real jar logos, white primary buttons, tinted chips (`ok`, `wn`, `no`, `in`), kind pills with Monocraft counts, and section heads as a title plus a muted line.

**Consumer provides:** backups (name, created, size, checksum, locked, state and progress), slot and storage limits, the automatic schedule, and ignored paths.

- Restore always confirms in a Dialog that names the backup and its age, and says the server will stop.
- Status is a dot plus a word (Completed, In progress, Failed); a failed row says why on its second line and offers Retry.
- Locked backups show a lock and are skipped by rotation.
- One backup runs at a time: Create backup is disabled while one is in progress.
- Backups sit under Files because a backup is a copy of the files: restoring, downloading and browsing a backup all happen next to the files they replace.

**Source:** built by `tools/ds-site/server-pages.mjs` from `tools/ds-site/server/` (D-048); styles in `components/server.css` (every class prefixed `h0sv-`, so nothing collides with `bundle.css`), loaded for cards that say `css="server"`. Change the sources and build again; don't edit the preview by hand. The live app does not match this yet: building it is a separate task (see docs/DESIGN_GAPS.md).
