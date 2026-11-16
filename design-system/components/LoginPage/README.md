Sign in, as a split page: a **brand panel** on the left that shows what the panel is for, and the form on the right. Create account is the second tab of the same form, so there's one page to learn.

**Built from:**
- `.lg2` grid on `chrome`.
- `.lg2-art`: hero gradient (`hero-a` → `hero-b`, with a `chart-4` glow), the Horizon logo, a headline and one line, three floating **glass preview cards** (a server with a live `chart-3` sparkline and players online, a Backup finished note, player heads "are playing"), all `aria-hidden`, and a status line ("All systems normal · 3 nodes online", from the status page).
- `.lg2-f` → `.lg2-box` (380px): Segmented **Sign in / Create account**, the title, `.lg2-pk` **passkey** row (icon tile, what it uses, chevron) first, an `.or` divider, Fields with leading icons (`.fx`) and Show password, Remember me, Captcha (Cloudflare Turnstile), the one white **Sign in**, and `.lg2-ft` links (Terms, Privacy, Status, Old panel).

**Create account tab:** username (with the rule), email, password with the strength meter (see Field), accept terms, captcha, white Create account. Email verification follows when it's on.

**Consumer provides:** which methods are on (passkey, password, OAuth, registration), whether captcha is required, live numbers for the preview cards (or none: the cards then show sample data and say so), status, errors and the `next` URL.

- No rail, NavBar or menubar.
- Errors appear above the button as one `.ferr` line and never say whether the account exists.
- After the password, TwoFactorStep replaces the form on the right; the brand panel stays.
- Buttons: "Signing in…" / "Creating account…" while busy.
- Phone: the brand panel shrinks to the logo and the headline on top; the form fills the width with 44px fields and 16px text.
