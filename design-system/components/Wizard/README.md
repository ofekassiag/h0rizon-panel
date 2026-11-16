The pattern for any task that takes a few steps: a Dialog with a **step rail on the left** and one question per step on the right. NewServerDialog and InstanceWizard are wizards whose left column is a type filter instead; every other wizard (set up backups, connect a domain, add a database host, publish a preset) uses this rail.

**Built from:** Dialog `.rdlg-lg` (icon tile, title, one line, meta) → `.wz` body:
- `.wz-rail` (220px): `.wz-s` steps with a number, a name and **what was chosen** under it once done ("Daily at 04:00, keep 5"), so the rail doubles as the summary. Done steps show a check and an accent connector; the current one has the accent number and a `w1` fill (`aria-current="step"`); later ones are muted. Done steps are clickable to go back.
- `.wz-main`: a heading that asks the question, one line of why, then the answers: `.wz-o` option cards (icon tile, title with an optional chip such as Recommended, one line, radio), a Segmented / ToggleGroup for counts, and `.wz-est` estimate tiles that update as you choose.
- The last screen is `.wz-done`: a green check, what is now true, and next-step buttons, with one white **Done**.

**Footer:** "Step 2 of 4" and an Enter hint on the left; outline Back (Cancel on step 1) and the white Continue (the last step names the action: "Turn on backups").

- One question per step. If a step needs a scroll, split it.
- Recommend with a chip and the reason in words, never only by order.
- The rail never jumps ahead: later steps can't be clicked until the current one is valid.
- Phone: the rail becomes a sideways row of numbered steps (names only) above the question; the dialog is a full-height sheet.
