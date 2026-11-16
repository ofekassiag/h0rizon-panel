Bars for counts per period, such as peak players per day, backups per week, or crashes per day. Bars are the measure's chart colour (peak players: `chart-3`); the highlighted bar (today, or the peak) is full strength, the rest are the same hue at 42 %, with the value above each.

**Colour:** series use the chart slots `chart-1` to `chart-5` (blue, orange, aqua, violet, magenta), validated as a set for colour-blind separation on dark and light. Each measure keeps its colour everywhere: **memory `chart-1`, CPU `chart-2`, players `chart-3`, network in `chart-4`, out `chart-5`**. Pass `c` (1–5) per series; the class `.c1`–`.c5` sets `--cc` for the stroke, the fill gradient, the legend key and the hover dot. Labels and values stay in text tokens; status colours (`ok`, `warn`, `bad`) are never series colours.

**Built from:** `.ccard` and `MinecraftPanel.charts.bars` (`.bars`, `.bc`, `.bc.hi`), with the value above each bar and the label below it.

**Consumer provides:** values, labels, the index to highlight, and a value formatter.

- Start the scale at zero; never truncate bars.
- Up to 14 bars; for more, use UsageChart.
