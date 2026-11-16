The detail dialog for a modpack, preset, world or plugin. It is a RichDialog: an art tile next to the title, a meta line, line tabs, a screenshot strip, the description, a settings list, and the divider footer with Cancel and one white primary. Same parts as PresetApplyDialog, so the two feel like one flow.

**Classes:** `.pbox.rdlg.rdlg-lg` → `.dd-hd` (64px `.art` tile, `.rdlg-ti` with `h2`, `p` and `.meta`, `.rdlg-x`) → `.tline` tabs (Overview, Versions, Changelog, Dependencies) → `.rdlg-body` (`.shots` strip, `.clamp3` description with a `.more` button, `dl.sum` with inline Select triggers `.strig.inl`, a `.lst` switch row, `.also` similar items) → `.rdlg-ft` (left: size hint).

**Consumer provides:** art or hue, title, author, kind, loader and version, downloads, rating, screenshots, description, versions, install targets, similar items, and the install handler.

- The tabs here are navigation inside one item, so they are line tabs, not the segmented `.rtabs` (which pick between ways of doing one job).
- Picking Install opens PresetApplyDialog for the diff when the target already has content.
- Description clamps to 3 lines; See more expands it in place.
- Under 720px it becomes a bottom sheet; the screenshot strip scrolls sideways.
