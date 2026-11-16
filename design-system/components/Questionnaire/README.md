One question at a time, after shadcn's Questionnaire: progress ("Question 2 of 4"), a title and description, choices as selectable cards with key shortcuts, an optional free-text answer, a validation line, and Back / Skip / Next (Next becomes Submit on the last one).

**Classes:** `.qn` (in a `.qcard`, or inside a RichDialog body), `.qn-prog` with a `.bar`, `fieldset` + `legend` (18/26 600) + `.qd`, `.qc` choices (`.on` = 2px `accent` ring; a `.rad` for single choice or `.cb` for multiple; `b` + `small` text; `kbd` shortcut), `.qin` free-text row, `.ferr`, `.qn-act`.

**Consumer provides:** the items (prompt, description, single or multiple, choices with descriptions and shortcuts, required or skippable, optional free text) and the submit handler.

- Use it for onboarding and first-run choices: what kind of server, which features, who will play.
- Number keys pick choices; Enter goes Next; answers persist when going Back.
- Required questions block Next with one line saying what is missing.
