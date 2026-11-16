A set of toggle buttons, after shadcn's ToggleGroup. Single mode picks one value (like a radio group); multiple mode turns several filters on and off.

**Classes:** `.tg` (32px buttons, 8px radius, pressed = `w2` fill and `text` color), `.tg.ol` (joined, outlined), sizes `.tg-sm` 28px and `.tg-lg` 36px. Buttons carry `aria-pressed` (multiple) or `role="radio"` + `aria-checked` inside `role="radiogroup"` (single).

**Consumer provides:** the items (icon, label or both), the mode, and the value.

- Use it for view and filter controls that act at once: grid or list, log levels, chart series.
- Segmented (white fill) stays for choices inside forms and wizards; ToggleGroup is quieter and lives in toolbars.
- Icon-only items need an `aria-label` and a Tooltip.
