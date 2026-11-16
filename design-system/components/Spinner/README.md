The busy indicator, after shadcn's Spinner: a 270° arc that rotates, inheriting the text color, in 12, 16, 24 and 32px. Use it inside the thing that is busy (a button, badge, field, row or empty state), never as a full-page blocker.

**Classes:** `.spn` with `.s12` `.s16` `.s24` `.s32` (0.8s per turn; slower under reduced motion), `role="status"` with a label. Pairs with `.emp` (empty state) and `.item` (row with progress).

**Consumer provides:** what is happening, as a word next to it ("Installing…", "Checking name…").

- Always pair it with text; the spinner alone is only for a 16px icon slot whose meaning the label carries.
- Buttons disable while busy and swap their label to the -ing form with an ellipsis.
- Page loads use Skeleton, not a spinner.
