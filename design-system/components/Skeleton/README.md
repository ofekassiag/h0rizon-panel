Loading placeholders that are **the real layout with the content taken out**: the same header, StatTiles, console card and Item rows as ServerOverview, with shimmering `.skel` blocks where text and charts will be. When the data arrives nothing moves.

**Classes:** `.skel` (`w2` block, 6px radius by default, a slow sheen that stops under reduced motion), placed inside the real containers (`.ov-h`, `.tiles4 .st2`, `.con.cmdb`, `.igrp .irow`). Block sizes follow the content: titles 18px, lines 12px, meta 10px, tiles and media at their real size.

**Consumer provides:** the loaded page's own markup with `.skel` in place of values, and `aria-busy="true"` on the region with a label ("Loading survival-smp").

- Skeleton the page's first load only. Refreshes keep the old values and show a small Spinner where they update.
- Buttons never skeleton: they render disabled with their real label.
- Vary line widths (40–80 %) so it reads as text, not as bars.
