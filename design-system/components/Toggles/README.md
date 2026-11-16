Switches and radios. A switch applies at once (or marks the form dirty); a radio picks one of a few. Checkboxes have their own page.

**Classes:** `button[role=switch]` → `.sw` (34×20, `w3` off, `accent` on, white knob; the knob starts on the right in Hebrew), `.swr` switch row (title, muted description, switch on the right), `.rad` radio (18px, `accent` ring when on) inside `.lr[role=radio]` rows or `.pick` tiles.

**Consumer provides:** label (also as `aria-label` when there's no visible text), description, state, and the change handler.

- A switch never needs a Save button unless it sits in a form with one; then the save bar appears.
- More than five choices: use a Select, not radios.
- Disabled switches say why in their description ("Locked by your plan").
