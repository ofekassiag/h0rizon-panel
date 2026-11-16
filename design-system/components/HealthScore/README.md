The server's health as one number from 0 to 100, drawn as a 270° gauge: a ticked arc that runs from `bad` through `warn` to `ok`, a marker at the score, the number in the middle and the band in words under it.

**Built from:** `.hg` (`--s` sets the size; 96–120px in cards, 220px in the dialog) → an inline SVG (`linearGradient` with `bad`, `warn`, `ok` stops; a 16px round-capped arc; `.hg-t` ticks every 5 points, longer every 25; `.hg-m` marker in `text` with a `card` ring) → `.hg-c` (the number in tabular figures, the band as `em.ok` / `.wn` / `.bd`, an optional `small` line). In a card it sits in `.hs-card`, a button with the top fixes (`.hs-f`: dot, words, the points each fix would add) that opens HealthScoreDialog.

**How the score is made** (start at 100, subtract; recalculated every 5 minutes from the last 24 hours):
- Plugin or mod errors in the log: −4 per error type, up to −20.
- Crashes: −5 each in the last 7 days, up to −15.
- Memory: average above 80 % of the limit −5, above 90 % −10.
- CPU: average above 80 % of the limit −5, above 95 % −10.
- TPS: average under 19.5 −2, under 18 −8, under 15 −15.
- Outdated software or content: −1 per update waiting, up to −5.
- No backup in 48 hours −8; Java older than the software wants −5; disk above 90 % −5.

**Bands:** 0–39 Poor (`bad`), 40–69 Fair (`warn`), 70–89 Good (`ok`), 90–100 Excellent (`ok`).

**Consumer provides:** the score, the band, each factor's points and its fix, and when it was last calculated.

- The band is always written out. The arc colour is a scale, not the message.
- The role is `img` with the whole sentence as its label ("Health score 68 of 100, Fair").
