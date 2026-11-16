A small floating panel anchored to a button, after shadcn's Popover: a title, a muted line, then a few quick fields. Glass like a menu, and it animates the same way.

**Classes:** `.popv` (300px, `pop` + `blur-menu`, `line` border, 14px radius, `shadow-float`; `data-side` sets the entry direction), `h4` + `.pd` header, `.pgrid` label/field rows (110px labels, 32px inputs).

**Consumer provides:** the trigger, a title, optional description, and the content; changes either apply as you type (with a Toast) or through one small button.

- For quick edits and details that don't deserve a dialog: join info, a player's quick actions, a schedule's next runs.
- Closes on Esc, outside click or focus leaving it; focus returns to the trigger.
