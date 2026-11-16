A short label for an icon-only control, after shadcn's Tooltip: inverted (`text` fill, `bg` label), 8px radius, an arrow, and a 300ms open delay.

**Classes:** `.tw` wrapper, `.tt` with `data-side` (`top`, `right`, `bottom`, `left`) and `role="tooltip"`. `.tw.hov` shows it on hover and keyboard focus after the delay. Motion: `ttin` (140ms fade and scale from 96 %).

**Consumer provides:** the label (two to four words, no full stop) and optionally a shortcut.

- Every icon-only button gets one, and its `aria-label` says the same words.
- Tooltips never hold anything interactive or anything people need to read twice; that is a Popover.
- Disabled controls: wrap the button so the tooltip can say why ("Server is offline").
- Touch has no hover: on phones the label shows on long-press.
