The title strip across the very top of the window, edge to edge like a desktop app's title bar: the Horizon mark, back and forward, the menus, the command search in the middle, and notifications and help at the end. Menus hold commands that work from any page, so the NavBar can stay about places.

**Classes:** `.dk-top` (40px, on `bg`, a `w1` hairline under it, full width) → `.dk-logo` (64px cell so the mark sits exactly over the rail; 26px mark in `brand`) → back / forward `.ib` → `.dk-mb` menus (`.mt`: 28px, 8px radius, 13.5px `text`; `w2` on hover and while open; each opens the shared Menu) → `.dk-cc` command search (centered on the window, up to 420px, `input` with a `w1` ring, scoped placeholder and `Ctrl K`; it opens the CommandPalette) → `.dk-end` (bell with the unread count, Help).

**Menus:**
- **File:** New server (Ctrl N), New instance, Upload files (Ctrl U), Download world, Export as preset, Preferences (Ctrl ,).
- **Edit:** Undo / Redo (file editor, properties), Copy address, Find in console (Ctrl F), Rename server.
- **View:** Theme ▸, Language ▸, Console text size ▸, Compact NavBar, Focus console (hides the strip, bar and rail).
- **Profiles:** your accounts and sub-user views with a check on the current one, Add account, Sign out.
- **Help:** Keyboard shortcuts (?), Documentation, Report a problem, What's new.

**Consumer provides:** the menus and which items apply on the current page (others are disabled, not hidden), the search scope, and the unread count.

- The strip is flat: no bubble, no rounded ends. It frames the window; the NavBar under it frames the place.
- Search says what it searches ("Search survival-smp: players, files, commands…") and follows the place you're in.
- Hover moves between open menus once one is open; Alt focuses the first title; arrows move along the bar.
- The mark links to Home. It is the only place `brand` orange appears.
- Under 1100px the search keeps only its icon and `Ctrl K`; under 760px the menus go into the profile sheet; on phones the strip holds the mark, search and bell.
