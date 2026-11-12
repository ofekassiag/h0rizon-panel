# Runbook: sign-up protection (email check + captcha) — owner action #13

**Status:** H0rizon side **done and deployed** (2026-11-11, deploy 20261111-201111); CSP **done** (2026-11-11). Owner decision 2026-11-11:
"require email check with captcha". Steps 1–4 are owner-only (classic admin, the owner's own mail and Cloudflare
accounts); step 5 is a Caddy change that needs the owner's go-ahead in the conversation.

## What H0rizon does now
- **Turnstile** (Cloudflare) is rendered natively on Sign in, Create an account and Reset password, and its token
  is sent as `captcha` to `POST /api/auth/login`, `/api/auth/register` and `/api/auth/password/forgot`
  [Verified: live openapi; the public `captcha_provider` carries only `site_key`]. A spent token is replaced after
  every failed submit. Other providers (reCAPTCHA, hCaptcha, Friendly Captcha, Cap) aren't rendered: the page sends
  people to old.ofekassiag.com, as before. If the Turnstile script can't load (CSP, network, blocker), same fallback.
- **Verify your email** screen: an account with `require_email_verification && !email_verified` sees only this
  (resend link, "I've verified it", sign out). Calagopus 403s every other client route in that state
  [Verified: `IGNORED_REMEDIABLE_PATHS`, backend/src/routes/api/client/mod.rs @ release-1.2.9]. Same idea for a role
  that requires two-factor: only Account → Security is reachable until it's set up.
- The verification email links to `/auth/verify-email?token=…` on the host the user signed up on; Caddy redirects
  `/auth/*` on panel. to old. with the token intact [Verified: `curl -I`], where the stock page confirms it.
- Checked: `frontend` tests (LoginPage, AccountGates), and in a real browser with Cloudflare's always-pass test key
  (`tools/visual/captcha.mjs`): today's CSP blocks the script and the page falls back; with the CSP allowing it, the
  real widget renders and its token reaches the login request.

## Progress
- 2026-11-11: the owner created the Turnstile widget (site key `0x4AAAAAAF9RLV4R0PtDeabh`, public by design). The secret
  was pasted into the agent chat, so it should be **rotated** in Cloudflare before use and the new one typed straight
  into the classic admin. - 2026-11-11: the owner turned the captcha on (Turnstile) in the classic admin. [Verified: public `/api/settings`
  reports `turnstile` with that site key; the live sign-in page renders the real widget ("Verify you are human"),
  no fallback, no CSP errors from our policy (the `data:,` connect errors come from Cloudflare's own iframe policy)].
  Not verified by an agent: that the secret is correct (needs a solved challenge; headless browsers are refused), so
  the owner's next real sign-in on panel. is the test. Email (SMTP) and email verification are not set yet.

## Owner steps, in this order
1. **Outgoing mail.** Classic admin → Settings → **Email**: pick SMTP, fill in your mail provider's server, port,
   user, password and from-address, save, then send a test email. Calagopus refuses to turn on email verification
   without a mail transport [Verified: admin/settings.rs: "email two-factor and email verification require a mail
   transport to be configured"].
   Then **verify your own email**: panel. → Account → Profile shows "Verified" next to the address, or use
   **Resend verification** there and click the link. The requirement applies to admins too (`require_email_verification`
   in shared/src/models/user/mod.rs has no admin exception), so do this before step 4 or you'll meet the verify screen
   yourself (it still works then: resend and click).
2. **Turnstile keys.** Cloudflare dashboard → Turnstile → Add widget. Hostnames: `panel.ofekassiag.com` and
   `old.ofekassiag.com`. Mode: Managed. Copy the **site key** and **secret key**.
3. ~~CSP first~~ **done** (step 5, 2026-11-11).
4. **Captcha + verification.** Classic admin → Settings → **Captcha**: Turnstile, paste both keys, save. Then
   Settings → **Application**: turn on **Require email verification**, save.
5. **CSP (Caddy) — done 2026-11-11** with the owner's go-ahead in this conversation ("yes add it"); backup
   `/etc/caddy/Caddyfile.bak-20261111-201522`, `caddy validate` OK, reloaded, panel./old. 200, header live
   [Verified], and `tools/visual/captcha.mjs` shows the real widget rendering under the live CSP with no CSP errors.
   What was done: add `https://challenges.cloudflare.com` to `script-src` and add
   `frame-src https://challenges.cloudflare.com` in the panel. CSP header; back up the Caddyfile first; `caddy
   validate`, reload; sync `deploy/caddy/Caddyfile.current`.

## Check afterwards
- `curl -s https://panel.ofekassiag.com/api/settings` → `captcha_provider.type` is `turnstile`,
  `app.email_verification_required` is `true`.
- In a private window: Create an account on panel. → the widget shows → the account lands on "Verify your email"
  → the email arrives → the link opens old. and confirms → back on panel., "I've verified it" opens the panel.
- Existing accounts whose email was never verified (yours included, unless done in step 1) see the verify screen
  on their next visit and can resend the link from there.

## Rollback
Classic admin: set Captcha back to None and turn Require email verification off. CSP: restore the Caddyfile
backup and reload. No H0rizon deploy is needed either way.
