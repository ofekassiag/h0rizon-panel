A short choice inside a form (memory size, difficulty), shown all at once. Each option is its own outlined button; the chosen one gets `w2` and a `w3` ring, the same as a pressed ToggleGroup item. No white fill.

**Classes:** `.seg[role=radiogroup]` → `button[role=radio]` (`.on` / `aria-checked="true"`), 32px (40px on phones).

**Consumer provides:** two to six options, the value, and options that aren't allowed (disabled, with the reason in the helper text).

- Use ToggleGroup for filters and views; Segmented is for form values.
