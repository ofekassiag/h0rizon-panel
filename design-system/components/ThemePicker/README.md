Choose the color theme: Dark (OLED), Light, or Charcoal. Each choice is a selectable card with a small picture of the theme.

**Classes:** `.thp` grid of `.ckcard` (`role="radio"`), `.thm` thumbnail (rail, NavBar, title lines, a card and the accent button, painted with that theme's own swatches), `.lbl` name with a `small` note.

**Consumer provides:** the current theme and the change handler. Setting a theme sets `data-theme` on `html` (`dark`, `light` or `charcoal`) and remembers it per user; "Match system" maps to Dark or Light.

- Charcoal: soft neutral near-black surfaces in the style of desktop AI chat apps (`bg` #151515, a cool #1a1c1e rail and bar, cards #1e1f20, dialogs #2a2a2a), text #ececec with #afafaf secondary, a clear blue `accent` #0a74da with a white label, and teal-green `ok` #10a37f.
- Thumbnails are the one place swatch colors are written by hand; everything else reads tokens.
- The same three options appear in the account menu under Theme.
