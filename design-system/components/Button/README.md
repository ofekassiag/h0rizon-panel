Buttons for every action, after shadcn's Button: one variant per job, three sizes, the same shapes everywhere.

**Variants:** `.pbtn.wh` primary (white: `text` fill, `bg` label; one per view), `.pbtn.pri` accent (`accent` fill, `on-accent` label; Start, Install, Send), `.pbtn` secondary (`w2`), `.pbtn.ol` outline (`w3` ring), `.pbtn.gh` ghost (no fill, `w1` on hover), `.pbtn.ol.dng` destructive outline (opens a confirm Dialog), `.pbtn.dfill` destructive (`bad` fill, `on-bad` label; only inside that Dialog), `.pbtn.lk` link.

**Sizes:** `.btn-sm` 28px (rows, cards), default 32px (toolbars, page headers), `.btn-lg` 36px (dialog and wizard footers; `.rdlg-ft` applies it). Radius 8px, 10px at 36px. Phones: 40px minimum. No pill buttons.

**Groups:** `.bgrp` joins buttons (a split button: action + menu chevron); `.bgrp.ol` for outline groups.

**Consumer provides:** a verb-first sentence-case label ("Create server", "Update to 2.4.1"), an optional 14px icon before it, a Kbd shortcut after it, and while busy `aria-busy="true"`, a Spinner in place of the icon and an ellipsis label ("Installing…").

- Exactly one `.pbtn.wh` per view.
- Disabled buttons keep their variant at 40 % and say why nearby (a hint or a Tooltip).
- Destructive buttons never act directly; they open the confirm Dialog, whose primary is `.pbtn.dfill`.
- In Hebrew the icon stays before the label (on its right).
