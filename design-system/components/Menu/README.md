The one menu used everywhere (⋯ actions, context menus, the account menu, menubar menus, Select lists), built from the same parts as the rest: a glass `pop` card with a 14px radius, 32px rows with 8px corners, 16px muted icons, shortcuts as Kbd keys, group labels, full-width separators, and a red destructive row last.

**Classes:** `.pop` (`pop` + `blur-menu`, `line` border, 4px padding, `shadow-float`) → `.r` rows (`[data-highlighted]` or `:focus-visible` gets `w1`; `[aria-expanded=true]` while its submenu is open) with an icon, label, and on the right `.k` (Kbd keys or a chevron) or `small.d` (a muted value); `.ml` group label; `hr` separator; `.ck` check for `menuitemradio`, a small Checkbox `.cb` for `menuitemcheckbox`; `.r.dgr` destructive (red, tinted hover); `.me` account header (32px avatar tile, name, email, role chip on a `w1` card); `.ft2` footer with key hints; `.pop.sub` submenu.

**Consumer provides:** items (icon, label, shortcut, submenu, checked state, disabled), the side it opens on, and a handler per item.

- Opens from the trigger's edge with `popin` (160ms, 97 % scale); submenus open to the right (to the left in Hebrew) on hover or →.
- Keyboard: arrows move, Enter runs, → opens a submenu, ← or Esc closes it; typeahead jumps to a label.
- Shortcuts are real and use Kbd keys, the same as tooltips and buttons.
- Destructive rows go last, after a separator, and still open a confirm Dialog.
- Phones: menus open as bottom sheets with 48px rows.
- Never `alert`, `confirm`, `prompt` or a native `<select>`.
