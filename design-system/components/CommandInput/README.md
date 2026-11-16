The command line of the **Console**. It is never a stand-alone field: it is the last row of the console block (`.cmdb`), under the log, on the same `card` surface with a `w1` hairline between them. The examples below show its states, each docked in a console.

**Classes:** `.cmd` (`.pr` accent prompt `›`, `input` in `mono`, optional `kbd` hints, `.send`), `.cmd.bad` for a rejected command (the hint replaces the keys, Send is disabled). Completions are a `.sug` listbox that opens between the log and the line (`li[aria-selected=true]` gets the `accent` bar; the typed part is in `mark`; `.d` describes the command; Tab accepts).

**Consumer provides:** the submit handler, command history, and completions for the server software.

- Enter sends; Tab accepts a completion; Up and Down walk history when the list is closed; Esc closes the list.
- What you send echoes into the log as a muted `>` line, so the log reads as a conversation.
- Focus rings the whole console block, not just the line.
- Outside the console (whitelist, operators), use a normal Field or InputGroup; searches use SearchPill.
- In Hebrew the whole block stays left-to-right.
