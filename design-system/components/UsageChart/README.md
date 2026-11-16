The server's usage over time: memory and CPU as a percent of the limits, players as a dashed line on its own scale, offline time as a hatched band, and a hover tooltip.

**Built from:** `.ccard`, `.figs` summary figures, `.lg` legend toggles (`aria-pressed`), RangeControl, a Table button, and `MinecraftPanel.charts.timeseries`. Memory is a `chart-1` area, CPU a lighter `chart-2` area, players a dashed `chart-3` line, with `chart-grid` lines and `.hatch` (`w2`) for offline.

**Consumer provides:** points at a fixed resolution (memory %, CPU %, players or `null` for no data), the player slot count for the right axis, x labels, tooltip titles, and the active range (Last hour / 24 hours / 7 days).

- Gaps are never interpolated. A gap while the server was offline gets the hatched "Offline" band; missing samples just break the line.
- The summary line states the range in words: online %, CPU average, memory peak, player peak.
- The legend chips hide or show a series; at least one stays on.
- The tooltip is glass (`pop` + `blur-menu`), lists every series with its value or "No data", and follows the pointer. The Table button swaps the chart for a table of the same points for screen readers and copying.
- Series are told apart by colour **and** by the legend, line style (players dashed) and tooltip, so colour is never the only cue.

**Colour:** series use the chart slots `chart-1` to `chart-5` (blue, orange, aqua, violet, magenta), validated as a set for colour-blind separation on dark and light. Each measure keeps its colour everywhere: **memory `chart-1`, CPU `chart-2`, players `chart-3`, network in `chart-4`, out `chart-5`**. Pass `c` (1–5) per series; the class `.c1`–`.c5` sets `--cc` for the stroke, the fill gradient, the legend key and the hover dot. Labels and values stay in text tokens; status colours (`ok`, `warn`, `bad`) are never series colours.
