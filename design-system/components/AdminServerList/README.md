Admin › Servers: the sentence summary with a status bar, search, Filter, Group and Sort, the table, the floating selection bar and transfers.

- Title with **Create server**, then a sentence summary ("6 servers on 3 nodes. 2 are running, 1 is stopped and 3 need you.") whose parts are links, over a bar coloured by status.
- Search, Filter, Group and Sort; the table with checkbox, server (avatar, name, id, node), status badge, software chip, players, owner, address with copy, memory bar and a row menu; pagination.
- Selecting rows shows a floating selection bar (start, restart, stop, suspend, transfer, delete, more). **Transfer** picks a node in a dialog and then shows progress per server.

**States:** Default, Selection bar, Transfer, Transfer progress.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The admin is the "Inset" shell (D-041) built on shadcn/ui and ReUI parts (D-038, D-039) restyled with design-system tokens; its styles are in `components/admin.css`, which the viewer loads after `bundle.css` (in the `components` layer, as in the app) for cards that say `css="admin"`. To change it, change the app and capture again; don't edit the preview by hand.
