The panel on phones (under 860px). Same tokens and components, rearranged: a top bar with the page title, a bottom nav for the five main places, full-width cards, stacked tables, bottom sheets instead of dialogs and popovers, and 40–48px touch targets.

**Built from:** `.phn-tb` top bar (menu opens the rail as a slide-over; search opens the palette full-screen), the NavBar as a scrolling strip under it on server pages (`.phn .tnav`), `.phn-c` content (14px gutters), `.phn-nav` bottom nav (Home, Servers, Market, Files, More; 64px plus the safe area; the active item gets a `w2` pill), `.phn-sheet` bottom sheet (24px top radius, drag handle, stacked full-width buttons with the primary at the bottom, `sheetup` motion), the floating `.selpop` above the nav (icons only).

**Rules:**
- Breakpoints: under 860px phone layout; 860–1100px the NavBar keeps only the current page's label; above that, desktop.
- Touch targets ≥ 40px (44px for primary actions and fields). Inputs use 16px text so iOS doesn't zoom.
- Dialogs become bottom sheets; menus and Selects become sheets with 48px rows; Tooltips don't exist (labels are visible instead).
- Tables stack: status + name on the first line, two key values under it, the ⋯ menu on the right; long-press selects.
- Respect safe areas (`env(safe-area-inset-*)`) for the nav, sheets and toasts.
- The console keeps the command line pinned above the keyboard; the log fills the rest.
- Hebrew mirrors everything, including the bottom nav order.
