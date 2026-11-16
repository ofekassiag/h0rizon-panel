Progress for downloads, installs, backups and transfers: a label row with the percent or time left, a 6px track, and a muted line under it when there's more to say.

**Classes:** `.pgb` → `.top` (label, `small` value in tabular figures) → `i` track (`--v` sets the width; `accent` fill; `.done` turns `ok`, `.err` turns `bad`) → `.hint`. `.pgb.ind` is indeterminate (a moving 35 % bar; still under reduced motion).

**Consumer provides:** what is happening ("Downloading Paper 1.21.4"), the fraction or nothing (indeterminate), and the result.

- Show the number as well as the bar, and time left when it's longer than ~10s.
- When it finishes, say so in words ("Done") for a moment before the row goes away.
