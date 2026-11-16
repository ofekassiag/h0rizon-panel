Icon-only buttons: the Button variants and sizes, square. Used for row actions, toolbars, dialog close and the command send button.

**Classes:** `.ib` ghost (default: `mute` icon, `w1` on hover), `.ib.ol` outline, `.ib.so` secondary (`w2`), `.ib.pri` accent (`on-accent` glyph), `.ib.dng` destructive (red icon, confirms first), `.ib[aria-pressed=true]` toggled. Sizes: `.ib-sm` 28px (rows, code-block headers, tables: applied automatically there), default 32px, `.ib-lg` 36px. `.send` is a 28px `.ib.pri`. Radius 8px (10px at 36px). Never round.

**Consumer provides:** a 16px outline icon (14px at 28px) and an `aria-label` (required). Wrap it in a Tooltip (`.tw.hov`) with the same words and the shortcut, if it has one.

- 40px under 860px (handled by bundle.css).
- At the end of a row, in the order: secondary, then more (dots).
