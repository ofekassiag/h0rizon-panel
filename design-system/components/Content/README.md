The server's Content page (NavBar **Content**): everything installed — plugins or mods, datapacks and the resource pack — with status, updates and dependencies in one place.

**Built from:** AppShell → `.fm2` page →
- `.fm2-h` header: **Content**, a meta line (server, software, count and size), outline Upload jar and Check for updates, and the one white **Browse marketplace**.
- Line **Tabs**: Plugins (or Mods on modded software) · Datapacks · Resource pack · Updates (count + `.wd` dot when any are waiting).
- `.pg3-two` (main + 300px side):
  - Main: the **Table** pattern — toolbar (filter, Status and Source faceted filters, outline Update all with its count) and an `.acard.atb`: a Switch to enable or disable, `.cn-nm` (hue tile, name, muted version, one-line description), source chip (Modrinth, Hangar, SpigotMC, Uploaded), status (dot + word: Loaded, Version mismatch, Errors since 12:03, Restart to load, Disabled), Update (outline "↑ 5.4.145", "Up to date", or a fix link), ⋯ (Versions, Configure in Files, Open page, Remove). Disabled rows fade to 60 %.
  - Side: a warn **Alert** when changes wait for a restart (with Restart), **Health** (Item rows: compatible count, mismatches, errors — each links to the fix), **Dependencies** (`.cn-dep`: what needs what, as chips), **Recently changed**.

**Consumer provides:** installed items with version, source, enabled state, load status from the boot log, available updates, the dependency graph, pending-restart changes and recent events.

- Turning a plugin off moves its jar to `plugins/.disabled`; it shows as Disabled and the restart Alert appears.
- Remove asks with a Dialog that lists dependants ("Shops and Warp Master need Vault").
- Update all opens a Dialog listing each version jump, with Back up first on.
- Phones: the table keeps the switch, name and ⋯; the side column moves under it.
