The whole frame of the panel, in three layers:
1. **The title strip** (see Menubar): flat, full width, edge to edge across the top of the window, like a desktop app's title bar. It holds the Horizon mark, back/forward, the menus, the command search centered on the window, and the bell and Help at the end, so search and notifications sit in the frame instead of floating on their own.
2. **The NavBar: bar and rail fused into one `dock` shape.** The bar is a pill across the width under the strip (22px outer corner, round cap at the far end); the rail hangs from its start and ends in a round cap after Add server. An 18px concave curve joins them. See NavBar.
3. **The page** in the open space beside the rail and under the bar, with no frame.

**Built from:** `.dk` grid (64px column; rows 40 / 52 / rest) → `.dk-top` → `.tnav.dk-bar` (pill ends, inset 8px from the window; its start padding puts the server tile exactly over the rail's tiles) → `.dk-side` column → `.railv.dk-rail` (64px, `::before` draws the concave join, 32px cap at the end) and `.dk-me`, the profile button at the bottom of the column, separate from the rail → `main.dk-c`.

**Consumer provides:** the menus, the search scope, unread count, the rail's places and servers, the NavBar for the current place, the account, and the page.

- No rings and no shadows on the shell: `dock` against `bg` and the strip's hairline are the only separators. In dark `dock` is a lifted near-black; in light it is blue-gray on white.
- The page owns the whole width: no sidebar. Server details (status, address, node, software) live in the page header (see ServerOverview).
- Width (container queries on `.dk`, so split views work too): under 1100px the NavBar keeps only the current page's label and search keeps its icon and `Ctrl K`; under 760px the menus fold into the profile sheet.
- Under 860px: strip = mark, search, bell; the NavBar becomes a scrolling strip; the rail becomes the bottom bar.
- In Hebrew the whole shell mirrors, the curve included.
- Hebrew mirrors the whole frame (see Hebrew).
