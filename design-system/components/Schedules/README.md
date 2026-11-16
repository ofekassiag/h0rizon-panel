Schedules: timed chains of steps (a command, a wait, a power action, a backup) with a 24-hour timeline, so you can see when things will happen before they do. The page is for **seeing**; creating and editing happen in **dialogs** (pick-and-do flows are dialogs), so the timeline stays where it is.

**Page** (AppShell, NavBar on Schedules) → `.s2`:
- `.fm2-h` header: title, meta (count, how many are on, time zone, "1 failed today" with a red dot), outline Run history and the one white **New schedule**.
- **Next 24 hours** (`.s2-tl`, kept from before and upgraded): one lane per schedule in **its own colour** (`chart-1` to `chart-5`, chosen in the editor), a coloured key square beside each name. Single runs are a dot with the time and what it does ("04:00 Restart"); repeating runs are ticks; anything before now is dimmed. The **quiet window** (fewest players, from the activity data) is a hatched band labelled "Quiet · fewest players". **Now** is an accent line with a "Now 13:24" pill. Paused schedules have a dashed lane and a hollow key. 24 hours / 7 days toggle. A **Coming up** row lists the next three runs as chips.
- Left: `.tline` filter tabs with counts (All, Restarts, Backups, Commands, Paused) and Find a schedule; `.s2-row` cards: a 4px colour edge that matches the lane, a 40px icon tile, name, timing in words, the step chain as chips joined by arrows, **the last 5 runs** as small check / x squares with the result in words ("Last 5 ran fine", "Failed at step 1 · 05:00" in `bad`), Next run, a Switch, and a row menu. The whole row opens the editor.
- Right: **Best time to restart** (average players per hour as `chart-3` bars, the quiet hours at full strength, the window as text) and **Recent runs** (time, colour dot, name, check + duration or x Failed), with an error Alert for the latest failure and a View log link.

**New schedule** (Dialog `.rdlg-lg`): template cards (`.s2-tpl`, each with a tinted icon tile in its colour, what it does, and when it runs): Nightly restart (Popular; time comes from the quiet window), Regular backups, Announcement, Opening hours, Lag clean-up, and Blank schedule. Continue opens the editor filled in.

**Editor** (Dialog `.rdlg-xl`, `.s2-ed`), built like a sentence: **When → Then, in order → Only if**.
- Name and a **Colour** swatch row (the five chart slots), so the lane and the row edge match.
- **When:** Repeats (Once, Hourly, Daily, Weekly, Cron), At (mono), On (weekday toggles), and a bulb line that checks the time against player activity, with the cron in `mono`.
- **Then, in order:** numbered steps on a rail (`.s2-steps`), each with an icon tile, what it is, its detail (commands in `code`), Edit and a drag handle; a small **+** between steps inserts one there. **Add step** opens the shared Menu: Send a command, Restart/start/stop, Back up, Switch instance, Wait, Run another schedule, Notify me or Discord. The header shows the total duration.
- **Only if:** the server is running, fewer than N players (waits up to an hour), skip when nobody is online.
- Right column: Next runs (4, in its colour), players at that time, the last run with View log, and Tell me (on failure / every run).
- Footer: red ghost **Delete…** (confirms), Ctrl S hint, outline **Run now**, white **Save**.

**Consumer provides:** schedules (name, colour slot, cron, time zone, enabled, steps, conditions), computed next runs, the last runs with results and logs, and players-by-hour for the quiet window.

- Timing is always in words first; cron is secondary and `mono`.
- The timeline runs left to right in every language, like charts.
- Status is never colour alone: runs show check / x icons and words; lane colours are identity only, never status.
- A failing step stops the chain; the row says which step and when until the next good run.
- Phone: timeline names shrink and labels drop to dots; rows stack (runs and next under the name); the dialogs become full-height sheets, and the editor's side column moves under the steps.
