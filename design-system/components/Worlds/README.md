The worlds this server can load. The default world gets a **map** you can read at a glance; the others are a short list you can switch to.

**Built from:** AppShell (NavBar, More › Worlds) → `.wd`:
- `.fm2-h` header: title, meta (count, total size, default), outline Upload world and the one white New world.
- **`.wd-main`** (the default world): name with Default and a Loaded status chip, when it last saved; `.tline` **dimension tabs** with sizes (Overworld, Nether, The End); **`.wd-map`**, a top-down pixel map rendered from the world (biome colours are map content, like player heads) with the **border** as a dashed square, the **pre-generated area** lit and the rest dimmed, a **Spawn** pin, **player pins** with heads, zoom and Open full map buttons and the pointer's coordinates; `.wd-lg` legend; `.wd-st` facts (size, seed with copy, difficulty, game mode, players here, version); actions (Download, Back up now, Open full map, a red ghost **Reset Overworld…** that confirms per dimension, More).
- **`.wd-pg`** pre-generation progress: status chip, percent and time left, the bar, chunks done and that TPS is protected, Pause and a red Stop. The lit circle on the map grows with it.
- Side: **Other worlds** (`.wd-o`: a tiny map thumbnail, name, type, size, when last loaded, outline Load), a dashed **New world** row; **Game rules** (`.wd-gr`: the friendly name, the rule id in `code`, a Switch; "Changes apply now"; All 52).

**Consumer provides:** worlds with dimensions, sizes, seed, difficulty, mode, version, border, spawn and online player positions; a rendered map tile (or the panel renders one from region files); pre-generation state; game rules.

- Load restarts the server into that world after a confirm; the old default stays on disk.
- Reset works per dimension and always offers a backup first.
- Phone: the side column moves under the map; the map gets taller (4:3); facts go two per row.
