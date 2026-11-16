The one row shape behind every list in the panel, after shadcn's **Item**: a media tile, a title with one muted line, and something at the end (meta, a chip, actions). NotificationCenter rows, Players' side lists, Recent events, Schedules rows, installed content and the account menu header are all Items, so they share spacing, type and hover.

**Classes:** `.irow` (grid: media · content · actions; 56px min, 12×14 padding) → `.irow-m` media (36px tile on `w2`; `.bad` `.ok` `.info` `.warn` color only the glyph; `.head` for a pixel head; or a monogram) → `.irow-c` (`b` title, `small` one line, both truncate) → `.irow-a` (time, chip, buttons, chevron). Variants: default (inside a group), `.out` (outlined, stands alone), `.mut` (`w1` fill, for secondary info), `.sm` (44px, 28px media). `.igrp` groups Items in a card with hairlines between them; `.istack` stacks standalone Items. `.un` is the unread dot.

**Consumer provides:** media (icon, monogram, head or image), title, one line, and the end content; an `href` when the whole row opens something.

- One line of detail. Longer text belongs on the page the Item opens.
- When the whole row is a link, make it an `a` and keep at most one button at the end; otherwise use a ⋯ menu.
- Color the media glyph only for status; the tile itself stays `w2`.
