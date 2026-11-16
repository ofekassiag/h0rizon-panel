Inline notes inside a feed, after shadcn's Marker: a status line, a system note, a bordered row, or a labelled separator. In the panel they mark events inside the console and the activity log.

**Classes:** `.mkr` (13px `mute`, 14px icon, optional `time` on the right), `.mkr.border` (line under the row), `.mkr.sep` (centered label between two lines), `.mkr.col` (icon over text), `a.mkr` for a link. `.shimmer` on the text animates it while something is running (still under reduced motion). Status colors (`.ok`, `.warn`, `.err`) tint the icon only.

**Consumer provides:** the event (actor, verb, object), its time, and for running work a Spinner and `role="status"`.

- Markers are not messages: no avatar, no bubble. They sit between lines.
- Use a separator for dates and restarts ("Today", "Restarted 04:00").
- Running markers turn into a plain marker with the result when done ("Backup finished · 412 MB").
