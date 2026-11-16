One value (or a few) from a list, in the shared menu surface. Never a native `<select>`.

**Built from:** `.strig` trigger (40px, recessed like a Field; shows the value with its tile or status dot) → `.pop` listbox with `.r` rows: plain 29px rows for short lists, **`.r.r2` rich rows** (a 24px letter tile or a status dot, the name, a muted one-line `small`, a right-side `.cap2` value such as a version or **room left with a mini bar**), a check on the chosen one, `.ml` group labels and `.sep` lines. Over 8 options adds `.sel-s` **Find** at the top; `.sel-ft` shows the keys at the bottom.

**Variants:**
- **Rich:** software with tiles and versions; nodes with a status dot, latency and free space.
- **Disabled options** stay in the list with the reason ("Maintenance until 16:00", "Full · no room for 4 GB") and `aria-disabled`; they're skipped by the arrow keys.
- **Many values** (`.strig.multi`): chips with a remove button, "+2" when they overflow, the list keeps checks.
- **Placeholder** in `mute`; **Error** (`.strig.err`, the reason under it with an x); **Locked** (disabled with a lock and who set it).

**Consumer provides:** options (value, label, sub-line, tile or status, right value, disabled reason), groups, the selected value(s) and the change handler.

- Typing on a closed trigger jumps to the first match; the list opens on Enter, Space or Down.
- Status in options is dot + words, never colour alone; the free-space bar is `text` ink, turning `bad` only when the node can't fit the server.
- Phone: the list opens as a bottom sheet with 44px rows.
