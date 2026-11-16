The home page, inside the AppShell: what is happening across all your servers, and what needs you. Built only from existing components.

**Built from:** AppShell (rail on **Home**, NavBar `ctx` Home with Overview, Servers, Activity, Shared with me) → `.hm` page:
- `.hm-h` header: greeting, a `.meta` line (servers online with a status dot, players now, nodes), outline Marketplace and the one white **New server**.
- **Alert** (`warn`) for the single most urgent thing, with its fix as an outline button. Only one alert at a time; the rest go to Needs attention.
- **StatTiles**: Servers online (24-hour uptime strip), Players now (sparkline + trend), Memory across servers (bar), Backups.
- `.ov-g` grid (main + 340px side column, as on ServerOverview).
- Main column:
  - **Your servers**: Tabs (All · Running · Stopped with counts) and a Segmented Cards / List switch, then `.hsc` server cards: tile, name, software · node, StatusChip, three meters (Players, CPU, Memory; amber fill only above 90 %), a footer line, IconButtons for console and copy address, and Start (accent) or Stop.
  - **UsageChart** across all servers (players as the area, memory dashed).
  - **Updates** as an Item group with Update buttons and one outline Update all.
  - **Picked for your servers**: three MarketCards (`.gc`) checked against the user's software.
- Side column:
  - **Needs attention** (Item rows: icon colour + words).
  - **UptimeBar** with its legend.
  - **ActivityHeatmap**.
  - **Coming up** from Schedules.
  - **Recent activity** (`.ev` rows).
  - **Shared with me**.

**Consumer provides:** greeting name, servers with status, players, CPU and memory against their limits, totals and history, the most urgent alert, pending updates, recommendations for the user's software, attention items, upcoming schedule runs, the latest activity, and servers shared with the user.

- Search is in the toolbar (Ctrl K), so the page has no search button.
- Status is never colour alone: chips have words, meters have values, attention rows say what is wrong.
- A stopped server's meters fade to 55 % and its only action is Start.
- The NavBar lists only Home's own pages; switching servers is the rail's job.
- Under 1280px the side column moves under the main column. On phones the tiles go two by two, server and pick cards stack, and the Marketplace button leaves the header (the bottom bar has it).
- Loading state: the same layout in Skeleton blocks.
