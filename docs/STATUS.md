# H0rizon Panel: status at a glance

For the owner. Updated 2026-11-19. Details: what changed is in [CHANGELOG.md](CHANGELOG.md), the plan is
[REBUILD_PLAN.md](../REBUILD_PLAN.md), how the system fits together is [HOW_IT_WORKS.md](HOW_IT_WORKS.md), and facts
and decisions are in [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md).

## Right now
<!-- Keep this section current state only, ~25 lines. History belongs in CHANGELOG.md. -->
- **Live:** web release **20261119-112209** (main d75efa4, 2026-11-19, your approval) on https://panel.ofekassiag.com.
  It includes everything up to briefs A–H: sign-in and Home (M1), server overview and console (M2), Files and
  Backups (M3), Players, Worlds, Settings, Instances, Content, Marketplace, Schedules (M4), Activity and `/me` (M5),
  the admin area `/manage` (M6), M7 extras, round 4, and briefs A–H (brief F's extension part is not installed, see below). Every server and account page
  is H0rizon's. Since A10 (live 2026-11-21) nothing in the app links to old.ofekassiag.com, which keeps
  running until the fork cutover.
- **Parity Phase A (live, release 20261121-004823):** A1 Mounts/Devices, A2 egg config, A3 captcha providers, A4 schedule conditions,
  A5 nested sign-in role-mapping rules, A6 unlimited swap, A7 assets paging, A9 SQLite viewer and file changes, A10 no classic hand-offs are on main. A8 (dashboard keyboard
  shortcuts) is not planned: the owner doesn't need it (2026-11-21). Phase A is done and live. **Phase B (live, release 20261121-092746):** Marketplace Worlds (CurseForge worlds once a key is set). The other Marketplace gap, the Browse genre facet, needs an extension rebuild the owner deferred.
- **Phase C (the fork), step C1 done, not deployed:** the H0rizon panel image (Calagopus 1.2.9 with our extension compiled in and our app in place of the stock UI) builds and passes its own check against a throwaway database. Live is unchanged. C2 (deploy and rollback scripts) is done too, and its dry run passes. Next: C3, the cutover, which needs your OK at the time. See `docs/FORK_PATCHES.md`.
- **Extension:** **v1.1 installed** (2026-11-18; migrations `20261119000000_h0_extras` and
  `20261120000000_h0_round4` applied). **v1.2 built, not installed** (brief F): its routes answer 404 and its
  screens fall back until you approve the install (panel restart; see extension/README.md "What v1.2 adds"). Marketplace activity wording also waits for its `h0rizon:market.install` events.
- **Not tried live:** nothing from briefs A–H has been tried on a live server. The H0rizon egg is not imported, so
  Move to H0rizon (brief A) is untested on Wings. Database servers and Private link (brief H) show "Not available
  on this panel yet" until a database agent and a node tunnel exist. Halevi has not been touched.
- **Defaults chosen for the agent briefs' questions** (2026-11-19, owner: "do what you think"; overrule any):
  Forge/NeoForge `run.sh` servers stay refused by Move to H0rizon (no jar to move; safest). "by Alex" shows the
  owner's username (subusers already see usernames in Calagopus). Backup quotas stay display-only. Schedule "Switch
  instance" keeps the Java image (fine for same-Java instances). Profiles › Add account removed (it could only sign
  out). The Instance card keeps Folder on multi-instance servers only. Niche file routes: not needed for now.
- **Still yours to decide:** storing player names (privacy text needs your approval), a CurseForge API key, a
  database agent host, a node tunnel, installing extension v1.2, importing the H0rizon egg, and each deploy.
- Screens follow the design system in `design-system/` one-to-one. What a screen leaves out is in
  [DESIGN_GAPS.md](DESIGN_GAPS.md). The retired v1 code is in `/home/ubuntu/h0rizon-v1/` (read-only).
- History of every release and round: [CHANGELOG.md](CHANGELOG.md).

## Waiting on you
| # | What | Why it matters | Where |
|---|---|---|---|
| — | Review the open questions in REBUILD_PLAN §9 | they change later milestones | REBUILD_PLAN.md |
| — | Optional: set the session length to 30 days (classic admin → Settings → session duration 2592000) | then the sign-in checkbox can say "Remember me for 30 days" as the design does | classic admin |
| — | Read /terms and /privacy and tell me what to change | I wrote them from what the panel really does; they're published under your panel's name | https://panel.ofekassiag.com/terms |
| — | **Set the app URL** in classic admin → Settings to `https://panel.ofekassiag.com` (Caddy part done 2026-11-18) | emails (password reset, verify email, server links) and OAuth sign-in then point at H0rizon, which answers every classic URL; until then they point at old. and still work | deploy/caddy/README.md |
| — | Sign in once on panel.ofekassiag.com and tell me if anything looks wrong | first real-account check of the new app | — |
| 13 | Sign-up protection: set up email (SMTP), verify your address, then require email verification | anyone can create an account today (Turnstile captcha is on) | [signup-protection.md](runbooks/signup-protection.md) |
| — | Import the H0rizon egg (Admin › Nests & eggs › Import, or the classic admin) and make one test server (plan 1.1) | every Minecraft server moves to it (plan §1); Move to H0rizon is built and waits for the egg and a first real Wings check | `deploy/eggs/README.md` |
| 15 | Switch on self-serve servers when you want it (extension installed, off) | lets people you choose create servers | classic admin today; the new admin area later |
| 17 | Optional: CurseForge API key | third marketplace source; it also turns on the Marketplace Worlds pill (built 2026-11-21) | Admin › Marketplace › Sources › CurseForge |
| 10 | Add a database host | the Databases page stays empty until one exists | classic admin |
| 8 | Off-site backups (a Calagopus backup configuration) | backups are on this disk only | [offsite-backups.md](runbooks/offsite-backups.md) |
| 5 | Private network between servers | only for proxy setups | SOURCE_OF_TRUTH #5 |
