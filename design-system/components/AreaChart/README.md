Addition. An area chart for players, TPS, CPU or network over time, in a chart card with a RangeControl.

**Classes:** `.chart-card`, `.chart-head`, `.chart` SVG with `.gl` gridlines (`chart-grid`), `.ln.c3` strokes and `.c3` gradients (players are `chart-3`; peak solid with a stronger fill, average dashed with a lighter one), and `.ax` labels (`caption`, `mute`).

**Consumer provides:** one or two series of numbers, x labels, the title, a one-line subtitle ("Total for the last 3 months") and the active range.

- Two views of one measure share its colour and differ by fill strength and dash; name them in a legend or the subtitle.

**Colour:** series use the chart slots `chart-1` to `chart-5` (blue, orange, aqua, violet, magenta), validated as a set for colour-blind separation on dark and light. Each measure keeps its colour everywhere: **memory `chart-1`, CPU `chart-2`, players `chart-3`, network in `chart-4`, out `chart-5`**. Pass `c` (1–5) per series; the class `.c1`–`.c5` sets `--cc` for the stroke, the fill gradient, the legend key and the hover dot. Labels and values stay in text tokens; status colours (`ok`, `warn`, `bad`) are never series colours.
- Smooth curves; no dots, no drop shadows.
- Never color a series green or red unless it shows a status.
