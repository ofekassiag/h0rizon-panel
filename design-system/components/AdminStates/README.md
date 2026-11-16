The shared states every admin list, card and tab needs (§5 of the admin spec), drawn once.

- **Empty section (T5):** `.t5` with a 56px icon tile, one sentence on what this is for, one white button, a docs link.
- **Filtered empty:** "No results for these filters" and Clear filters.
- **Error:** what failed in words, Retry, and Open in classic admin.
- **No permission:** a lock tile naming the permission needed. Actions without permission are hidden instead.
- **Not installed:** H0rizon pages say which extension version they need.
- **Offline node, Read-only:** Alerts at the top of the page; live values grey out with "last seen".
- **Applying:** the button shows a Spinner and an ellipsis label until the server confirms (no optimistic jump).
- **Stale data:** `.stale` "Updated 30 s ago" with a refresh icon next to live widgets.
- **Loading:** Skeletons that match the final layout (see Skeleton).
