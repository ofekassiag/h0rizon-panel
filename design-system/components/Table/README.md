The data table, after shadcn's data table: a toolbar (filter, faceted filters, column view), a card with sortable headers, rich cells and a row menu, and a footer with the selection count and pagination. Used for servers, users, content, backups and every admin list.

**Built from:** `.dtx` →
- `.dtx-tb` toolbar: SearchPill (filters as you type), `.dtx-f` faceted filter buttons (dashed `w3` outline with a plus; once set they show the chosen values as `.fc` chips), and an outline **View** button that opens the shared Menu with column checkboxes.
- `.acard.atb` (`--cols` sets the template) → `.r.h` header (12.5px `mute`; the sorted column is `text` with ↑ / ↓) → `.r` rows (48px, hover `w1`, `.sel` 10 % `accent`). Cells: Checkbox, `.sv` (28px tile + name + mono subtitle), StatusChip, `.num` (end-aligned, tabular figures), `.mm` meter (value over a 4px bar; amber only above 90 %), `.ow` owner with a small avatar, muted text, `.acts` ⋯.
- `.pgft` footer: "1 of 61 selected", Rows per page Select, "Page 1 of 7", first / previous / next / last IconButtons.
- Loading: the same rows with Skeleton bars (`.r.skr`). Empty: an EmptyState `.erow` inside the card.

**Consumer provides:** columns (sortable, hideable, which hide on phones with `.x`), rows, sort, filters with counts, selection, pagination, and row actions.

- The row's first meaningful cell (status or name) leads; numbers align end.
- The whole row opens the item; the ⋯ menu holds the rest. Selecting rows shows the floating selection bar (see FileManager).
- Phones: `.x` cells hide and each row stacks to name, status and ⋯.
