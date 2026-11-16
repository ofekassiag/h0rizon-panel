A ring for one share of a limit, such as disk or memory, with the percent and what it is in the middle.

**Built from:** `.ringrow` and `MinecraftPanel.charts.ring`, with a `w2` track and a fill in the measure's chart slot (`ring(el, value, max, label, sub, c)`; disk `chart-1`, backup slots `chart-5`) with round caps.

**Colour:** series use the chart slots `chart-1` to `chart-5` (blue, orange, aqua, violet, magenta), validated as a set for colour-blind separation on dark and light. Each measure keeps its colour everywhere: **memory `chart-1`, CPU `chart-2`, players `chart-3`, network in `chart-4`, out `chart-5`**. Pass `c` (1–5) per series; the class `.c1`–`.c5` sets `--cc` for the stroke, the fill gradient, the legend key and the hover dot. Labels and values stay in text tokens; status colours (`ok`, `warn`, `bad`) are never series colours.

**Consumer provides:** the value, the limit, a label and a sub-line ("2.9 of 10 GiB").

- Over 90 % the sub-line names the problem in words ("Almost full"). The ring itself never turns red.
