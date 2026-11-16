Opens from the Health card on ServerOverview: the score drawn large, and a ranked list of what to do about it.

**Built from:** Dialog `.rdlg-lg.hsd` (header: `acc` gauge tile, title, one line, meta with the band, the instance and the window) → `.hsd-g`:
- `.hsd-l`: HealthScore at 220px, the trend since last week, a 7-day sparkline of the score, and when it was calculated.
- `.hsd-r`: **To raise the score** — Item rows sorted by points: tone icon (`bad` errors, `warn` pressure, `info` maintenance), what is wrong in words, the evidence on the second line, an `.imp` chip with the points it would add, and one outline button that goes straight to the fix (console at the error, Add memory, the crash log, Update all, the usage chart at the dips). Then **Doing well** (`.ok2l`, ok checks with the value).
- Footer: a link to how the score works, outline Close and one white primary for the biggest fix you can do right now.

**Consumer provides:** the score, band, trend and history; factors with points, evidence and a fix action; and the good factors.

- A fix the person can't do (no permission, or the plan) shows the button disabled with the reason in its tooltip, and the primary moves to the next one.
- When the score is 90 or more the list is replaced by one calm line: "Nothing to fix right now."
