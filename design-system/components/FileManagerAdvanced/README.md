The advanced file manager, inside the AppShell (NavBar on **Files**, the same header as FileManager with **Advanced** chosen), an editor layout after VS Code and shadcn's file tree and code block: an activity bar, an explorer tree, editor tabs with unsaved dots, a breadcrumb, the editor with line numbers, current-line highlight, find widget and minimap, and a status bar.

**Built from:** `.fm2` page with the FileManager header (`.fm2-h`), then the `.ide` grid (44px activity bar `.ide-ab` on `chrome`, 250px explorer `.ide-ex` on `side` with `.xh` header actions and the FileTree, editor `.ide-ed` on `bg`, `.ide-sb` status bar), `.etabs`/`.etab` (`.on` has a 2px `accent` top edge; `.dirty` dot swaps to an × on hover), `.ecrumb`, `.ecode` with `.egut`, `.etext` (code-syntax tokens, `.l.cur` row, `.caret`, `.hit` find matches), `.efind` glass find widget (animates in like a menu), `.emini` minimap.

**Consumer provides:** the tree, open files and their unsaved state, file contents with a language, cursor position, and save, find and replace, go to line, and format handlers.

- Ctrl+S saves the active tab (Toast "Saved config.yml"); closing a dirty tab asks with a Dialog (Save, Don't save, Cancel).
- Ctrl+F opens find, Ctrl+H replace, Ctrl+G go to line, Ctrl+P quick open by filename.
- The activity bar switches the side panel: Explorer, Search in files, Backups, Server (restart to apply).
- Large or binary files (jars, worlds) open read-only with a notice instead of the editor.
- Under 1100px the explorer collapses to an overlay; on phones Advanced is unavailable and the switch is hidden.
