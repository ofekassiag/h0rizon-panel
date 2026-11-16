Page navigation, after shadcn's Pagination, plus the compact forms used in cards and the data-table footer.

**Classes:** `nav.pag` with links or buttons (32px, 8px radius, `w1` hover, tabular numbers); the current page has `aria-current="page"`, a `w3` ring and 600 weight; `.nav` for Previous and Next with labels; `.ell` for the gap; `.pag.ic` uses icon-only Previous / Next. `.pgs` is the simple form ("Page 3 of 12" between outlined IconButtons). `.pgft` is the table footer: count, rows per page Select, page, and IconButtons.

**Consumer provides:** current page, total pages (or rows and page size), and the change handler.

- Show the first, the last, and one page either side of the current one; the rest collapse to an ellipsis.
- Previous and Next are disabled at the ends, not hidden.
- Marketplace grids use Pagination; feeds (console, activity) load more as you scroll.
- In Hebrew the order mirrors: Previous is on the right and its arrow points right.
- Phones use the simple form.
