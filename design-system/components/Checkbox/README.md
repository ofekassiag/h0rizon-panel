A checkbox, after shadcn's Checkbox: 16px box with a 5px radius, an accent fill with a check when on, a dash when mixed, a red ring when invalid.

**Classes:** `button.cb` with `role="checkbox"` and `aria-checked` (`.on` = true, `.mix` = mixed), `aria-invalid`, `disabled`. `label.ckf` pairs it with a bold label and a muted description. `.ckcard` is the card version (accent ring and tint when on) in a `.ckgrid`.

**Consumer provides:** label, optional description, and the checked state.

- Checkboxes are for choices that apply when you press Save or Next. Settings that act at once use a Switch.
- The whole label is the click target; Space toggles it.
- Select-all in a table header shows mixed when only some rows are picked.
