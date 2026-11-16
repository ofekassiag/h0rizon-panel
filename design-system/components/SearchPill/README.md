The search and filter field: a 40px recessed field with a search icon, optional `/` hint, a clear button once there's text, and a Spinner while results load.

**Classes:** `.spill` (`input`, `w1` ring, 10px radius) with an icon, `input`, then `kbd`, `.ib` clear, or a Spinner on the right. Next to it, filter chips (`.fchip`) and `+ Filter`.

**Consumer provides:** a placeholder that names what's searched ("Search plugins"), the filter handler, and the loading state.

- Filters as you type (debounced 150ms); Enter does nothing extra.
- `/` focuses the page's main search; Esc clears it, then blurs.
- Not for commands: the console uses CommandInput.
