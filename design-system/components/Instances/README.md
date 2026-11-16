Instances (NavBar **Instances**, with the count): one server, several installs side by side — each with its own software, worlds and plugins — and exactly one running at a time.

**Built from:** AppShell → `.fm2` page →
- `.fm2-h` header: **Instances**, a meta line (server, count, "one runs at a time", storage), outline Import (a zip or another server's folder) and the one white **New instance** (opens InstanceWizard).
- `.pg3-two`:
  - Main: `.ins-act`, the active instance — a 72px `.ins-art` tile (hero gradient from the instance hue), name with a StatusChip ("Active · Running"), software, build, Java and the folder in `mono`, `.ins-figs` (worlds, plugins, size, players now, active since), outline Files and Export as preset, ⋯ (Rename, Duplicate, Delete). Then **Other instances** as `.ins-c` cards: tile, name, software and origin, three facts, a footer line and an accent **Switch to** (disabled with the reason when it can't run, e.g. "Needs 6 GiB, plan has 4"), plus a dashed **New instance** card.
  - Side: **How switching works** (numbered `.ins-steps`), **Storage** split by instance (neutral shades), **Switch history**.

**Consumer provides:** instances (name, software, version, folder, size, counts, last ran, whether the plan can run it), the active one with live stats, storage, and switch events.

- Switch to opens the Switch instance Dialog (see ServerDialogs): what stops, what starts, the player warning and Back up first.
- Delete is only on inactive instances and asks for the name.
- Phones: cards stack; the active card's actions move under it.
