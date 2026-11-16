The server's files, inside the AppShell (NavBar on **Files**). Built like ServerOverview: a page header, then the listing on the left and a 300px side column.

**Built from:** `.fm2` page →
- `.fm2-h` header: **Files**, a meta line (server, space used, SFTP state), then line Tabs **Browse · Backups · Trash** (Backups lives here, not in the NavBar). On Browse: the Basic / Advanced ToggleGroup, outline New folder and New file, and the one white **Upload**.
- `.ov-g` grid:
  - Main: `.fm2-bar` (a `.fm2-path` path strip with links and Copy path, a SearchPill that filters this folder, Refresh); the `.ftbl` Table (Checkbox, name with folder icon or `.ft` type badge, size, modified, **By** with a small avatar, ⋯ on hover; selected rows get a 10 % `accent` tint; a `.foot` line with counts and the sort); the `.drop` zone; the `.selpop` selection bar.
  - Side: **Storage** (`.fm-st`: used of limit, one bar split by Worlds, Plugins, Logs, Other in neutral shades — never status colours — and a legend with sizes), **Quick access** (Item rows: plugins, world, logs, server.properties), **Recent changes** (`.ev` rows from the activity log), **SFTP** (host and username with copy buttons and Connect over SFTP, which opens the RichDialog).

**Selection bar (`.selpop`):** a glass pill (`pop` + 6px blur, `line` ring, `shadow-float`, 14px radius) fixed near the bottom of the content area. It rises in with `selup` (220ms) on the first selection. A count chip with its own ×, Download, Move, Archive, red Delete, and `Esc` to clear.

**Consumer provides:** the listing (with who changed each file last), sort, selection, storage by kind, quick-access paths, recent file events, SFTP details, and handlers for open, rename, move, archive, delete and upload.

- Folders first. Double-click or Enter opens; text files open in Advanced or the Rename / edit Dialogs.
- Delete moves to the trash for 7 days and confirms with a Dialog naming the count.
- Switching to Advanced keeps the folder and selection.
- Under 1280px the side column moves under the listing. Phones: no Advanced switch (Advanced is desktop only), no drop zone and no Refresh (pull to refresh); the table keeps Name and ⋯; New folder and New file become icon buttons; the selection bar sits above the bottom bar with icons only.
