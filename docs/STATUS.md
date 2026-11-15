# H0rizon Panel: status at a glance

For the owner. Updated 2026-11-15. Details: what changed is in [CHANGELOG.md](CHANGELOG.md), the plan is
[REBUILD_PLAN.md](../REBUILD_PLAN.md), how the system fits together is [HOW_IT_WORKS.md](HOW_IT_WORKS.md), and facts
and decisions are in [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md).

## Right now
- **The first H0rizon app (v1) is retired** (your decision, 2026-11-15). https://panel.ofekassiag.com redirects to
  **https://old.ofekassiag.com**, the classic Calagopus panel, until the new app ships. The panel's `/api` keeps
  answering on panel. (Wings reports to it). Passkeys are tied to panel., so on old. sign in with a password.
- The v1 code and old docs are in `/home/ubuntu/h0rizon-v1/` (read-only). The last v1 build is still on disk in
  `/srv/h0rizon-panel/releases/`, and its Caddy block is backed up in `/etc/caddy/Caddyfile.bak-20261115-202405`.
- **The new app is being built from zero** ([REBUILD_PLAN.md](../REBUILD_PLAN.md)). Milestone **M0 foundations is
  built** (shared logic, design-system components, app skeleton, tests, real-browser checks): see FEATURES.md. Next is
  M1 (shell, sign-in, Home). Nothing of it is live yet: going live needs your OK for the Caddy change (M1).
- The H0rizon extension **v0.9** stays installed (Minecraft status, Mojang lookup, self-serve, player history, setup
  gate, marketplace providers, catalog, install engine, presets, community). The new app will use it.

## Waiting on you
| # | What | Why it matters | Where |
|---|---|---|---|
| — | Review the open questions in REBUILD_PLAN §9 | they change later milestones | REBUILD_PLAN.md |
| — | M1: approve the Caddy change that serves the new app at panel. again | the new app can't go live without it | REBUILD_PLAN §4.1 |
| 13 | Sign-up protection: set up email (SMTP), verify your address, then require email verification | anyone can create an account today (Turnstile captcha is on) | [signup-protection.md](runbooks/signup-protection.md) |
| — | Import the H0rizon egg in the classic admin and make a test server | instances only work on servers using it | `deploy/eggs/README.md` |
| 15 | Switch on self-serve servers when you want it (extension installed, off) | lets people you choose create servers | classic admin today; the new admin area later |
| 17 | Optional: CurseForge API key | third marketplace source | new admin area later |
| 10 | Add a database host | the Databases page stays empty until one exists | classic admin |
| 8 | Off-site backups (a Calagopus backup configuration) | backups are on this disk only | [offsite-backups.md](runbooks/offsite-backups.md) |
| 5 | Private network between servers | only for proxy setups | SOURCE_OF_TRUTH #5 |
