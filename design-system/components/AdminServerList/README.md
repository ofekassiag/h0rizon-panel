Admin list page (template T1), shown for Servers. Users, nodes, eggs, mounts, backups and activity use the same parts.

**Built from:** page header (`h2` with a muted count, one-line description, Import as outline, **Create server** as the one white button) → toolbar `.atool` (SearchPill, `.fchip` removable filter chips with their own ×, `.fchip.add` "+ Filter" opening the filter builder, view Select on the right) → `.acard.atb` table (`--cols` sets the columns; header row `.r.h`; Checkbox, status chip first, name + mono short id, owner `.who` with `.ava`, node, egg, mono address, memory `.mtr`, H0 tags `.atag`, row menu) → `.pgft` footer with "Showing 1–25 of 61" and Pagination → the floating `.selpop` bulk bar when rows are selected.

**Consumer provides:** columns, rows, active filters, sort, selection, page, and handlers. Row click opens the detail page; the ⋯ menu holds Open, Open as owner in panel, Power ▸, Suspend, Transfer…, Delete….

- Status leads every row (status first); conditions (Install failed, Suspended, Transferring) override the power state.
- Bulk actions: Power, Suspend, Transfer to node, Delete (typed confirm). Bulk delete is red and last.
- Nodes and Eggs add a card-grid view in the view Select.
- Phones: rows stack to status + name + menu; `.x` cells hide; long-press selects.
