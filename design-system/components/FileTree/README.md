A collapsible file tree after shadcn's Collapsible file-tree example: folders with a rotating chevron, files with a small type badge, hairline indent guides, and a modified marker.

Shown inside an explorer card, as in FileManagerAdvanced: `.xcard` (`card`, `w1` ring, 14px radius) with an `.xh` header (EXPLORER, New file, New folder, Collapse all) and an `.xf` footer (item count and the selected file's size).

**Classes:** `.tree` (`ul`), `details`/`summary.tn` for folders (the `.chev` turns 90° over `dur-fast`, children fade in), `.tn.leaf` for files, `.tn.on` selected, `.ft` type badge (`.yml` `syn-str`, `.json` `syn-key`, `.jar` `syn-num`, `.prop` `syn-bool`, `.log` `mute`), `.gs` status letter (M = unsaved changes, in `warn`).

**Consumer provides:** the folder listing (lazy-loaded per folder), the selected path, unsaved paths, and open/select handlers.

- `role="tree"` with arrow-key navigation: Right opens, Left closes or goes to the parent, Enter opens a file.
- Folders first, then files, each alphabetical.
- Long names truncate with an ellipsis; the full path is in the title.
