A read-only code block after shadcn's CodeBlock: an optional header with a title (filename or "Terminal") and actions (copy, wrap), the code in `mono` with optional line numbers, highlighted lines, and diff lines marked + and − (never color alone). Variants: default, `.sm` for tool output, `.bad` for errors; it can be capped with a fade and a Show more footer.

**Classes:** `.cbk` (`card`, `w1` ring, 12px radius; `.nums`, `.wrap`, `.sm`, `.bad`, `.cap`), `.cbk-h` header with `.t` title and IconButtons, `.fa` floating actions (shown on hover/focus) when there is no header, `pre > code`, `.cl` lines (`.hl` `accent` bar, `.add` `ok` bar with `+`, `.rm` `bad` bar with `−`), syntax `.sk .ss .sn .sb .sc` (the code-syntax tokens), `.cbk-f` footer.

**Consumer provides:** the code (or lines with a variant), title, language for highlighting, whether to number lines and from which line, and a copy value.

- Copy shows "Copied" in a live region and a Toast.
- Code is always left-to-right and scrolls horizontally unless `.wrap`.
- Use it for config previews, preset diffs, startup commands and crash excerpts; editing happens in the advanced file manager.
