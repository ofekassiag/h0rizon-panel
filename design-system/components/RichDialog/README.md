The panel's standard dialog for every pick-and-do flow: bold left-aligned title with an X, a muted description, an optional tab bar, sections of labelled fields, and a footer under a divider with a left-side hint and the actions on the right.

**Anatomy:** `.pbox.rdlg` (`surf`, 20px radius) → `.rdlg-hd` (or `.rdlg-hd-bar` with a `.rdlg-ic` icon disc for bigger flows) with `.rdlg-ti` (`h2` + `p`) and `.rdlg-x` → optional `.rtabs` (full-width segmented bar; the active segment is a raised `surf` pill) → `.rdlg-body` (sections `.secn`, fields `.fl`, `.copyrow` copy fields, Select triggers, `.days` toggles, `.swr` switch rows in a `.lst`, `.ban` notes) → `.rdlg-ft` (`.rdlg-ft-start` for a hint, link or "Step 2 of 3", then outline Cancel/Back and one white primary).
Sizes: `.rdlg-sm` 440, default 560, `.rdlg-lg` 760, `.rdlg-xl` 920.

**Consumer provides:** title, one-sentence description, the body, and exactly one primary.

- The tab bar switches between ways of doing the same job (Desktop app / Command line, Blank / From a preset). It is never navigation.
- Sections get a small muted heading; related toggles are grouped as switch rows in one list.
- The body scrolls; header and footer stay put. On phones it becomes a bottom sheet.
- Copy fields show the value in `mono` with a copy IconButton; a Toast confirms "Copied".
