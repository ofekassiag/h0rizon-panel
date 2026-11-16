Tabs in four looks, each with one job. All are real tablists (arrow keys move, Home/End jump, the panel is focusable) except the page bar, which is links.

**Line** (`.tline`) — sections of one page: Files › Browse · Backups · Trash, Content › Plugins · Datapacks · Updates, the marketplace item page. 40px buttons with a 16px icon, label, an optional count pill (`small`, `w2`) or `.wd` amber attention dot; the current tab is `text` + 600 with a 2px underline inset 8px; hover gets `w1`. Scrolls sideways with no scrollbar when it doesn't fit.

**Segmented** (`.tl`) — two or three views of the same thing: Basic / Advanced files, Cards / List. A `w1` track with the current option raised on `bg`. `.full` stretches it.

**Filter pills** (`.tabs` / `.tab`) — narrow a list in place: console levels, Running / Stopped. Counts and status dots ride inside.

**Vertical** (`.tvert`) — long settings pages: 200px, optional `.tv-lb` group labels, 32px rows with an icon, counts or a `.wd` dot on the right, `.dng` for Danger zone in `bad`. Sticky beside the content; on phones it becomes a Select.

**Consumer provides:** labels with optional icons, counts and attention flags, the current value, and one panel per tab (`role="tabpanel"`, fades in over 180ms).

- One tab row per level. Pages under the NavBar use Line tabs; never stack two Line rows.
- Counts are facts (14 plugins, 3 in trash), not badges for unread.
- Status on a tab is a dot plus the word somewhere in the panel, never color alone.
