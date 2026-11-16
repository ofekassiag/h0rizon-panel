The panel's navigation: the **rail** down the side and the **bar** across the top, fused into one `dock` shape under the title strip (see Menubar). The rail picks **where** (Home, Activity, Marketplace, Admin, or a server); the bar picks **which page** of it. There is no separate Rail or Sidebar component any more.

**The shape:** the bar is a pill — 22px outer corner where it turns into the rail, a round 26px cap at its far end — and the rail hangs from its start, ending in a round 32px cap after Add server. An 18px concave curve fills the inner corner, so the two read as one piece. No ring, no shadow: `dock` on `bg` is the only edge. The profile button sits alone at the bottom of the rail column.

**Rail** (`.railv.dk-rail`, 64px): Home, Activity, Marketplace and Admin (admins only) as 40px buttons with 20px outline icons (`w2` fill when current, `w1` on hover), a hairline, every server as a 40px monogram tile tinted with its hue at 22 % and a status `.dot` (the open server gets a 1.5px `accent` ring), then Add server. Every button has an `aria-label` and a tooltip with the same words.

**Bar** (`.tnav.dk-bar`, 52px): `.ctx` (the place's tile with its status dot, sitting exactly over the rail's tiles, then its name in `bdi`) → `.vr` hairline → `nav.tn` page links (16px icon, `.lb` label, optional `small` count or `.wd` amber attention dot; `aria-current="page"` gets the `w2` highlight, which slides between links over 220ms) → `.more` (opens the shared Menu; when the current page lives there it shows that page's icon and name, `.more.cur`).

**Consumer provides:** places and servers (monogram, hue, status), the current place's pages with icons, counts and attention flags, the current page, and the overflow items.

- Seven links at most. The server bar is Overview, Files (with Browse, Backups and Trash tabs inside), Players, Content, Instances, Schedules, Settings; More holds Properties, Worlds, Databases, Network, Activity. Edit this bar… lets users reorder and pin.
- Server switching is only in the rail; in-page tabs stay as Tabs in the content.
- Links are real links (`a` + `aria-current="page"`), not a tablist. The highlight jumps when motion is reduced.
- When the shell is under 1100px (a container query) only the current page keeps its label; the others become icon buttons with tooltips.
- Under 860px the rail becomes the bottom bar and the bar a full-width scrolling strip (see Mobile).
- In Hebrew the shape mirrors: rail on the right, the cap on the left, the curve flipped.
