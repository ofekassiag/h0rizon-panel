New instance on a server. It shares its first step with NewServerDialog and its version list with SoftwarePicker: **one software step** everywhere you choose what a server runs.

**Built from:** Dialog (`.pbox.rdlg.rdlg-xl` with the `.dd-hd` header: `acc` tile, title, one line, meta with the server, its instance count and plan) → `.iw` body → footer with the step count, an Enter hint, Cancel or Back, and the white Continue / Create instance.

**Step 1 · Software (`.sws`):**
- **Type filter** `.iw-types` on the left: Plugins, Modded, Vanilla, Proxy. Picking a type filters the software tiles to that kind. Under a divider, "Or start from": **A preset** (opens the marketplace's presets in a Dialog) and **Import** (a zip or a folder over SFTP).
- **Software tiles** `.sws-sw` (`.pk` radios, 4 across; 3 for Proxy; 1 for Vanilla): name, one line, and what content it takes (`.tg2`).
  - Plugins: Paper, Purpur, Folia, Spigot. Modded: Fabric, NeoForge, Forge, Quilt. Vanilla: Vanilla. Proxy: Velocity, BungeeCord, Waterfall (End of life, with a red dot).
- **Version panel** `.sws-vp`: title, Find a version, and **Releases / Snapshots** tabs on *every* software. Snapshots list snapshots and pre-releases as their ids, with an Experimental chip (amber dot) where the software marks the build that way, and a warn Alert that says what can break. The bottom row picks the build (Paper, Purpur, Folia), the loader (Fabric, Quilt, NeoForge, Forge) or shows the jar (Vanilla), with a hint.
- **What runs here** strip (`.iw-caps`): the same things in the same order for every type, so switching shows what changes.
- **Modded** adds "Or start from a modpack" (opens the marketplace filtered to modpacks; the loader and version fill in).
- **Vanilla snapshots** add "Start with a copy of the active world", on by default, so a snapshot never opens the real world.
- **Proxy** replaces the version panel with **Connect servers** (`.px-net`): the proxy node, a wire, and one card per instance on this server with its software and a checkbox. The first ticked server carries the **Lobby** badge (where players land); drag to change the try order. **Add a server** adds another of your servers; **Add an outside address** adds a server that isn't on this panel. Player forwarding (Modern / Legacy) sits in the card header. Below it, **Set up for you on Create** (`.px-auto`) lists what the panel does by itself: a shared forwarding secret, forwarding turned on in each server, `velocity.toml` kept in sync, and firewall rules that close each server's port to everyone but the proxy.

**Step 2 · Name and folder:** the left column becomes **Your pick** (`.nw-pick`): the software, build, type, Java, size and a ghost "Change software" that goes back. Name and folder (`.ig`, the slug in `mono`), **Copy from** the active instance (worlds, plugins and configs, player lists, `server.properties`), and **When it's ready** (Keep Survival running / Switch to it).

**Step 3 · Review:** `.nw-rv` rows with Edit buttons that jump to the step, and **What happens next** (`.nw-q`), the numbered install queue. The primary says **Create instance**.

**Consumer provides:** software per type with versions (releases and snapshots), builds or loaders, the server's other instances with their software and status (for Proxy and Copy from), existing folder slugs, free disk, and the create handler.

- Pick-and-do flow, so it's a Dialog, not a page.
- Status is never colour alone: "Experimental", "End of life", "Full · try later", "Lobby" are written out.
- Creating writes the instance and queues the install without stopping or wiping other instances.
- Phone: the type rail and Your pick become a row above the content; tiles go 2 across; the network becomes a 2-column grid without wires.
- Right to left: the rail moves to the right; version ids, folders and addresses stay left-to-right.
