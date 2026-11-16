A reserved slot for Cloudflare Turnstile on sign-up, sign-in (after failed attempts) and password reset. The panel draws the frame; Cloudflare renders the widget inside it.

**Classes:** `.cft` (65px tall, full field width, `input` fill, `w1` ring, 10px radius) holding the Turnstile container. The drawn states here (Verifying, Success, Failed) show what fills the slot; the real widget is Cloudflare's own. `.cft.inv` is the line shown when Turnstile runs invisibly ("Checking you're human…").

**How to embed:**
- Load `https://challenges.cloudflare.com/turnstile/v0/api.js` and render into the slot with `size: "flexible"` so it fills the field width.
- `theme`: `dark` for the Dark and Charcoal themes, `light` for Light. `language`: the panel language (`he` for Hebrew; the widget mirrors itself).
- Prefer `appearance: "interaction-only"`: most people never see a widget; the slot collapses to `.cft.inv` and only expands if Cloudflare asks for a click.
- The primary button stays enabled. On submit, if there's no token yet, it waits (label "Checking…") instead of failing.
- The server verifies the token with Siteverify before creating the account; a failed check shows a `.ferr` line and resets the widget.

**Consumer provides:** the site key, theme and language, and the token handler.

- Placement: after the last field, before the primary button.
- Don't restyle or cover Cloudflare's widget, and keep its Privacy and Terms links visible.
