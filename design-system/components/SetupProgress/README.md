First-run setup and long installs: a locked Dialog that shows where it is, how long is left, and what to do if it stops.

**Built from:** Dialog `.rdlg-sm` (480px): the server's own tile, title, one line, meta (software, node, "2 of 5 done"), and a **Locked** chip where the X would be → `.sp2`:
- `.sp2-hero`: a RadialChart ring (`chart-1`) with the overall percent, the current step and the time left.
- `.lst` of `.stg` rows: done (ok check + how long it took), running (spinner, a detail line such as "29 of 47 MB · 6.1 MB/s", a ProgressBar and the percent), waiting (muted ring), failed (bad x and the reason in words).
- `.sp2-log` **Live output**: a folded `details` with the last lines in `mono`; opens by itself on failure, with error lines in `bad`.
- Notify me when it's ready (Checkbox).
- Footer: "Locked until setup finishes." and outline **Open console**.

**Failed:** the title says where it stopped, the tile turns to a `bad` x, the failed row says why, the output is open, an info Alert suggests the likely fix, and the footer offers ghost **Pick another build**, outline Open console and the white **Try again** (resumes from the failed step).

**Consumer provides:** steps with states, durations and detail lines, overall percent and time left, the last output lines, the failure reason and a suggestion.

- Can't be dismissed while required steps run.
- Every state is also a word ("Done", "62 %", "Failed"); the spinner stops under reduced motion.
- Phone: a full-height sheet; the output stays folded until opened.
