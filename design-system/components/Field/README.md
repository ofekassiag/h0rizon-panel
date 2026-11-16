A labelled input: muted label above, a 40px recessed field (`input` fill, `w1` ring, 10px radius), and one line under it that is either help, success or an error.

**Built from:** `.fl` (label row with an optional counter or link) → the control → `.hint` / `.fok` / `.ferr`.
- `.fx` wraps an input with a **leading icon** (`.lead`, `mute`) and **trailing buttons** (`.tail`: Clear, Show password, Copy); `.has-tail` keeps text clear of them.
- `.ig` input group with a fixed prefix in `mono` (`/instances/`, `play.`).
- `.stp2` **number stepper**: − and + buttons, the unit inside, and a `.rng2` line with the allowed range as a bar.
- **Password** with Show and a `.pws` strength meter (4 segments in `ok` / `warn` / `bad`, plus the word: Weak, Okay, Good, Strong).
- **Message of the day** textarea with a counter and a **live Minecraft preview** (`.motdp`; the &-codes rendered in their game colours).
- **Read-only** with Copy and a "Copied" bubble; **disabled** with a lock and who sets it.

**States:** help (`.hint`), success (`.fok`: green check + words, "Name is free"), error (`.ferr`: x + what to do, with a one-click fix when there is one), disabled.

**Consumer provides:** label, value, help, validation (sync or async, with the fixed suggestion), limits and unit.

- Validate on blur, then live once there's an error; never on the first keystroke.
- Errors say how to fix it ("No spaces. Try skyblock-1-21"), not just what's wrong.
- Inputs are 16px on phones so iOS doesn't zoom; the grid becomes one column.
