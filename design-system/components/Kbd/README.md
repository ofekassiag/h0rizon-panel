Keyboard keys, after shadcn's Kbd: a 20px key on `w2` with a faint bottom edge, grouped with KbdGroup for combinations. The same key appears in buttons, menus, tooltips, hint bars and running text.

**Classes:** `kbd` (20px, min 20px wide, 5px radius, `w2`, 12px `mute`), `kbd.lg` (24px, for help pages), `.kbdg` group (3px gap, optional `.plus`). Inside the white button and the inverted Tooltip it takes the parent's colors. `.hintbar` is a row of key hints (palette footer, editor, mobile keyboard help).

**Consumer provides:** the keys, written the way the user's OS writes them: Ctrl, Alt, ⇧ on Windows and Linux; ⌘, ⌥, ⇧ on macOS.

- Real shortcuts only. Every shortcut also has a button or menu item.
- One key per `kbd`; combinations go in a `.kbdg`.
- Keys stay left-to-right in Hebrew.
