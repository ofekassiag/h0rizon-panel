A total or quota in the same tile shape as StatTiles (`.st2`), after shadcn's dashboard **section cards**: a muted label with a trend chip, a 20px figure with its limit in `mute`, then a meter or one line of context. Use it for totals (servers online, players, backups, disk); StatTiles adds live sparklines for one server's CPU and memory.

**Classes:** `.tiles4` (or any grid) → `.st2.pad` → `.top2` (label + `.trend` chip: `↑ 12 %` / `↓ 3 %`, neutral `w2`; never green/red for a number that isn't a status) → `b` figure with `small` limit → `.bar` meter (`warn` at 80 %, `bad` at 95 %, with the percentage in the label) or `.hint` line.

**Consumer provides:** label, value, limit and unit, an optional trend with its period, and the context line.

- Numbers use tabular figures; units sit in `mute` after the number ("2.8 GiB of 4 GiB").
- A meter turns `warn`/`bad` only with the percentage beside it, so color is never the only signal.
