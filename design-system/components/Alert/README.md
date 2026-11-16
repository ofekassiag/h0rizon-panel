A callout inside a page or dialog, after shadcn's Alert: icon, bold title, a muted description, and optionally one action on the right. It replaces the older Banner (`.ban` now renders the same).

**Classes:** `.alert` (`card` fill, `w2` ring, 12px radius) with `svg`, `.at` title, `.ad` description, `.aa` actions. Variants color the icon only: `.info` (accent), `.ok`, `.warn`. `.err` also colors the title and the ring, because it must stand out. `.noic` drops the icon.

**Consumer provides:** a short title that says what happened, one or two sentences on what it means, and at most one action.

- Alerts stay until the cause is gone. For "it worked" use a Toast instead.
- Title first, never "Error:" or "Warning:"; the icon already says that.
- Only `.err` colors text, because warn and ok text miss 4.5:1 on light cards.
