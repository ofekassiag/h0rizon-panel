Hebrew is a right-to-left language, so in Hebrew the **whole panel mirrors**: the rail sits on the right, the NavBar's context starts at the right and More and search sit on the left, reading starts at the right edge, rows put their icon on the right and actions on the left, chevrons point left, menus open toward the left, and dialogs put the title on the right and the buttons on the left. Set `lang="he" dir="rtl"` on `html`; nothing else changes per language.

The preview is the real server overview (the same markup as ServerOverview inside the AppShell), translated, so any page built from the system mirrors the same way.

**How it works (in bundle.css):**
- Every spacing and position rule is logical (`margin-inline-start`, `padding-inline-end`, `inset-inline-start`, `text-align: start`, `border-inline-end`), so it flips by itself. The generator converts any physical `left`/`right` it finds; only centered things (`left: 50%`) and charts stay physical.
- Direction icons flip: `.i-chevr`, `.i-back`, `.i-arrr`, `.i-arrl`, `.i-out` get `scaleX(-1)`. Every icon carries an `i-<name>` class for this. Other icons never flip.
- Code stays left-to-right: the console log and its command line, CodeBlock, the editor, `mono`, `code` and `kbd`. Keyboard combos (`.k`, `.kbdg`) stay "Ctrl F".
- Numbers with units go in `.num` (an LTR isolate), so "37.5%" and "1.8 GiB" never reorder. Stat figures and chips use `unicode-bidi: plaintext`.
- Switches start on the right; the accent bar on a selected line moves to the right edge; the NavBar highlight slides right to left.
- Charts keep time running left to right; weekday labels use Hebrew letters (א–ש).
- Font: Open Sans with the `hebrew` subset, set on the element that carries `lang="he"` so `mono` keeps its own font.

**Consumer provides:** translated strings (sentence case still applies), `dir` and `lang` from the language setting, and numbers and dates formatted with `Intl` for `he-IL`.

- Wrap user content of unknown direction (server names, plugin names, MOTDs, chat) in `<bdi>` or `dir="auto"`.
- Write percentages without a space ("37.5%"), as Hebrew does.
- Language is chosen in Settings › Appearance and in the account menu.
