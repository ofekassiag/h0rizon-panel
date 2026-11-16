Short confirmations after an action, after shadcn's Sonner: a glass card (`pop`, 14px radius, `shadow-float`) with a status icon, a title, an optional line, an optional action, and a close button.

**Classes:** `.toast` → `.ti` icon (`.ok`, `.bad`, or a Spinner while working) → `.tb2` (`b` title, `small` line) → optional `.pbtn.btn-sm` action (Undo, View) → `.ib` close. `.toast.live` is the positioned one.

**Consumer provides:** what happened in past tense ("Saved server.properties"), what to do next if anything, and how long it stays (4s; 8s with an action; until dismissed for errors).

- Bottom-right on desktop, stacked newest on top, at most three. Bottom-center above the nav on phones.
- Errors say what failed and keep a Retry. A loading toast turns into its result in place.
- Announced in a polite live region; never the only place important information appears.
