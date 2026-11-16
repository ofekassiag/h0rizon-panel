Two lines on one scale, such as network in (solid) and out (dashed), or TPS against MSPT. Lines without fills, for comparing two measures.

**Built from:** `.ccard`, `.lg` legend, and `MinecraftPanel.charts.timeseries` with `kind:'line'` and `kind:'dash'`.

**Consumer provides:** two series in the same unit, the unit, and x labels.

- In is a solid `chart-4` line, Out a dashed `chart-5` line; the dash and legend back up the colour.

**Colour:** series use the chart slots `chart-1` to `chart-5` (blue, orange, aqua, violet, magenta), validated as a set for colour-blind separation on dark and light. Each measure keeps its colour everywhere: **memory `chart-1`, CPU `chart-2`, players `chart-3`, network in `chart-4`, out `chart-5`**. Pass `c` (1–5) per series; the class `.c1`–`.c5` sets `--cc` for the stroke, the fill gradient, the legend key and the hover dot. Labels and values stay in text tokens; status colours (`ok`, `warn`, `bad`) are never series colours.
