# Runbook: make passkeys work (WebAuthn RP ID) — owner action #11

**Status:** Not needed for now. On 2026-11-11 the RP ID was found already set to `panel.ofekassiag.com`
[Verified: the public passkey challenge returns `rpId: panel.ofekassiag.com`], so passkeys work on the new panel. The
owner chose to keep it. Follow the steps below only to make one passkey work on old. too; changing the RP ID
invalidates passkeys registered under the old one.

## Why
H0rizon already has passkeys (`/me?tab=passkeys`, and **Sign in with a passkey** on the login page). The browser
refuses them unless the panel's WebAuthn **RP ID** is the site's registrable domain. Calagopus defaults to
`rp_id = localhost` and `rp_origin = http://localhost` [Verified: shared/src/settings/webauthn.rs @ release-1.2.9],
so on `panel.ofekassiag.com` every passkey attempt fails. H0rizon detects the mismatch and says so (`rpMatches` in
`frontend/src/lib/webauthn.ts`) instead of showing a browser error.

## What to set
| Setting | Value |
|---|---|
| RP ID | `ofekassiag.com` |
| RP origin | `https://old.ofekassiag.com` (what **Autofill** gives on old.) or `https://panel.ofekassiag.com`; either works |

Calagopus also accepts every other panel URL (`app.url` + Additional URLs) whose host is the RP ID or a subdomain of it
[Verified: `get_webauthn` in shared/src/settings/mod.rs]. `panel.ofekassiag.com` is an Additional URL and
`old.ofekassiag.com` is the main URL, so **one passkey works on both sites**. A real Chrome accepts RP ID `ofekassiag.com` on `https://panel.ofekassiag.com` for both registration and sign-in [Verified: `tools/visual/passkey.mjs`, 2026-11-11].

## Steps
1. Sign in at **https://old.ofekassiag.com** as an admin.
2. Admin → **Settings** → **WebAuthn** tab (route `/admin/settings/webauthn` [Unverified: path from the stock
   router `adminRoutes.ts` `/settings/*` + `AdminSettings.tsx` `/webauthn`]).
3. Click **Autofill**: it fills RP ID `ofekassiag.com` and RP origin `https://old.ofekassiag.com`. Check both values.
4. Save. Calagopus asks to confirm changing the RP ID (passkeys made under the old RP ID stop working — with
   `localhost` none can exist for this site).
5. Keep **Enabled** on. **Allow discoverable** (usernameless sign-in) is on now; leave it.

## Check
- https://panel.ofekassiag.com/me?tab=passkeys → **Add passkey** → name it, enter your password, follow the browser
  prompt. It should appear in the list.
- Sign out, then on the login page use **Sign in with a passkey** (leave the username empty for usernameless).
- On old.ofekassiag.com → Account → Security keys, the same key is listed and works there too.

## Rollback
Set RP ID and origin back to the previous values in the same tab. Passkeys registered under `ofekassiag.com`
then stop working until it's set again; password sign-in is unaffected (unless you turned it off in
`/me?tab=passkeys` — turn it back on **before** rolling back).

## Security notes
- The RP ID scopes credentials to `*.ofekassiag.com`. Any site on a subdomain of it could ask the browser for these
  credentials only with the user present and only to be verified by this panel; it can't sign in elsewhere with them.
- H0rizon never sees private keys; it only relays the browser's signed response to Calagopus.
