The admin area's one navigation, under the panel toolbar. Slim rows, sections that fold open, live node health at the top, and the account at the bottom.

**Built from:** `.asb` (248px, `dock`, hairline on the content side) →
- `.asb-hd` **header** (one link to Nodes, not a control): a small uppercase **Admin** label and the version, then node health that scales to any number of nodes: `.nh-bar`, one 6px bar split by share (`ok` online, `warn` degraded, `bad` offline; every non-zero part keeps at least 6px so one bad node in 300 still shows), and `.nh-lg`, the total ("17 nodes") and a dot + count per state. Screen readers get one sentence ("Nodes: 15 online, 1 degraded, 1 offline").
- `.asb-nav`: Overview, Alerts (red dot when unread), Activity; then labelled groups **Manage** (Servers, Users, Infrastructure, Software, Backups), **H0rizon** (Marketplace with the queue count, Self-serve), **Platform** (Settings, System).
- `.asb-it` rows: 32px, 8px radius, 16px icon at 80 %, 14px text; current page `w2` + 600. Counts sit on the right in `mute`; `.wdt` amber dot, `.dt` red dot, `.q` accent count.
- Sections with sub-pages are `button[aria-expanded]` with a chevron that turns 90°. Open, they show `.asb-sub`: 28px rows, 13.5px `mute` text, indented under a 1px guide line. When a section is folded, its warning dot moves up to the section row, so a problem is never hidden.
- `.asb-acc` **account row** at the bottom (avatar with unread dot, name, role, chevron) opening **AccountMenu** above it.

**Consumer provides:** the sections the admin may see (others are left out, not disabled), counts, node states, the current page, and which sections are open (remembered per admin; the current page's section is always open).

- Left and Right on a section row fold and unfold it; Up and Down move between rows.
- Search is not in the sidebar: the toolbar's search (Ctrl K) opens the admin CommandPalette.
- The list scrolls when it is taller than the window, with no visible scrollbar (wheel, touch and keyboard still work).
- The preview shows it in place, at its real size, with the page skeleton beside it. For the account menu open, see AccountMenu.
- Phones: the sidebar hides and `.anav-sel`, a full-width trigger naming the page ("Settings › Email"), opens the same tree in a bottom sheet.
