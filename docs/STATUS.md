# H0rizon Panel: status at a glance

For the owner. Updated 2026-12-18. Details: what changed is in [CHANGELOG.md](CHANGELOG.md), the plan is
[REBUILD_PLAN.md](../REBUILD_PLAN.md), how the system fits together is [HOW_IT_WORKS.md](HOW_IT_WORKS.md), and facts
and decisions are in [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md).

## Right now
<!-- Keep this section current state only, ~25 lines. History belongs in CHANGELOG.md. -->
- **Marketplace audit fixes (2026-12-18):** shared target and job tracking, provider-safe catalog browsing,
  cross-category search, preset details and pagination, restored Installed library, and responsive/accessibility
  improvements. Source backup verified; the owner approved deployment through the normal release checks.

- **Dependencies a provider can't list (2026-12-01, live as `5e3312e3ae95`):** a known list (Vault for EssentialsX),
  hints read from descriptions, and missing-dependency names from the crash log with "Find <name>".
  Details: CHANGELOG 2026-12-01. Merged into `main` (with the D-048 server pages, live as `35d5aabd1f8d`) on 2026-12-01.
- **Design system at /design (D-047, live as `d75beda24a6d`, 2026-11-30):** https://panel.ofekassiag.com/design shows every design-system
  component, now including the live Marketplace (11) and Admin (20) captured from the app. Re-capture after Marketplace
  changes: `tools/ds-site/from-app.mjs` (header has the steps).
- **Marketplace one-to-one with the prototype (D-046 phase 4, live as `6c56323cc777`, 2026-11-30):** every
  Marketplace page rebuilt to `fused.html`; votes, Watching (new-version alerts), Collections tab and page, Installed
  together (migration `20261202000000_h0_market_social`). What still differs: DESIGN_GAPS D-046 "Phase 4". Not
  clicked through signed in yet.
- **Marketplace "Console + Storefront" (D-046, live as `dcd11d677124` with the Home engine D-045, 2026-11-30):** phase 1 (2026-11-29) the fused look on today's API;
  phase 2 (2026-11-30) Edit Discover in place, custom sections, hero slides, Trending modes with daily snapshots
  (extension change + migration `20261130000000_h0_market_trend`); phase 3 (2026-11-30) Marketplace › Moderation,
  held reviews, review bans, blocked add-ons, the audit log and SpigotMC reviews (migration
  `20261201000000_h0_market_moderation`). Not clicked through signed in yet.
- **EULA prompt (2026-11-28, live as `88736d0a8b44`):** it also reads `eula.txt`, so it shows after a reload (CHANGELOG).
- **Networking (2026-11-28, extension 1.7, D-043; live as `d7c5e3f552f0` with Inset and Variant 9):** port pools,
  Admin › Networking and the OCI NSG sync with Instance Principals. Firewall off; never run against real OCI.
- **Admin shell "Inset" (2026-11-27, D-041, deployed as `1f8eaaae7be8`):** new admin sidebar and header outside the design
  system (area switcher, node health card, Ctrl B icons-only, header with where you are, search, alerts, help).
- **Live (since 2026-11-21, the fork cutover):** https://panel.ofekassiag.com is served entirely by our panel image
  `h0rizon/panel:<commit>`: Calagopus 1.2.9 with our extension compiled in and our app in place of the stock UI. It
  includes everything up to briefs A–H and phases A and B. old.ofekassiag.com only redirects to panel. (the stock UI
  is gone). Wings reports to panel. since 2026-11-21 (old.'s `/api/remote` proxy removed); the old. DNS record can go.
- **Parity Phase A (live, release 20261121-004823):** A1 Mounts/Devices, A2 egg config, A3 captcha providers, A4 schedule conditions,
  A5 nested sign-in role-mapping rules, A6 unlimited swap, A7 assets paging, A9 SQLite viewer and file changes, A10 no classic hand-offs are on main. A8 (dashboard keyboard
  shortcuts) is not planned: the owner doesn't need it (2026-11-21). Phase A is done and live. **Phase B (live, release 20261121-092746):** Marketplace Worlds (CurseForge worlds once a key is set). The Browse genre facet (CATEGORY) came with extension v1.3.0 (2026-11-21).
- **Home "Coded" (2026-11-29, D-044, live as `e674912f63d4`, matched to the prototype, with the Marketplace shelf, a Suggestion card and Customize):** Home restyled outside the DS: cards in the server page's
  metric colours, colour-coded stat cards, meters and chart. Checked in Chromium with the mocked API (dark, light,
  charcoal; desktop and phone), axe clean.
- **Consumer shell "Variant 9" (2026-11-28, D-042, live as `d7c5e3f552f0`, fixes through `4e604d144cd4`):** breadcrumb strip, rail, server switcher,
  Marketplace bar in the tab bar, status bar with the profile notch and live stats. Worst-case tested. A fidelity
  pass to the prototype (rail toggle, tile rings, power in the tab bar, no Overview header) is live as
  `2cbcccf86880`. Then (live as `b7352612bb87`): no All servers/fly-out, Shared folded into Servers, Activity in Account
  settings, node status in the status bar, a one-row Marketplace bar. Then (live as `7da3a9202ae1`): Servers on the rail, Home without a tab bar (it slides open where needed). Then (live as `4e604d144cd4`): smoother bar, switcher skeleton, no rail toggle, centred search.
- **All servers "Focus" (2026-11-23, D-039):** Admin › All servers rebuilt on shadcn + ReUI: sentence header,
  segmented bar, restyled table, Focus sheet, pill action bar, saved views; extension 1.4 (fleet status, icons,
  views). Tested with worst-case data, phone to 1440 px, light and RTL, axe clean. Deployed 2026-11-24 as `cb7ec9e990d1`; the
  selection-only action bar, Create server in the header, no Share, Open Sans and Monocraft software names with
  logos as `544c145a69ab` (same day). **Fixed 2026-11-25, deployed the same day as `20f63c5f3cd5` (extension 1.6):** admin Restart/Start/Stop/Kill failed
  ("expected `uuids` or `all`"); also Update now updates, addresses copy, live CPU/memory graphs in the sheet, the sheet rebuilt around them,
  proxies grouped with their servers, coloured sentence, Servers without sidebar sub-tabs. Then players and uptime history, bulk Update and
  server alerts, with **extension 1.6** (table `h0_server_watches`, kind `memory_high`; live).
  **Polish (2026-11-25, deployed as `2ee0ad927086`):** Update asks in a popover by the badge, the sheet's CPU graph lost its
  black fill, and the Create wizard has larger titles, a steady top edge and a review card with the server's tile.
- **Dialog shell (2026-11-24, D-040; motion 2026-11-25; deployed 2026-11-25 as `f5912ab740a5`):** every dialog has the look you picked in the prototype
  (Glow surface, Fraunces titles, Mono primary, no red), and dialogs about one server show its icon (extension 1.5;
  initials until the server has been pinged once). Dialogs animate out, ignore input while closing and return focus
  to their opener. Checked in a real browser in all three themes and on phones.
- **Create server wizard (2026-11-22, D-038, deployed 2026-11-23 as e61ab64aac83):** the Focus wizard on shadcn + ReUI replaces the old
  stepper; software step is the Ruler with modpacks and presets (2026-11-25, deployed as `2ee0ad927086`; Sentence, Map, Catalog and
  Admin › Settings › Wizards removed); a proxy is wired to its servers on Create. Modpacks from Modrinth, CurseForge, FTB
  and ATLauncher in one list, with View in marketplace and the Modrinth pick fix (2026-11-26, deployed as `a82389f88118`;
  CurseForge needs a new key, item 17). 2026-11-27 (deployed as `00a6629d8236`): ATLauncher `extract` archives install (120 of 132
  server packs pass the rules, was 72), archive-placed mods are tracked for pack updates, and the CurseForge settings
  say when CurseForge refuses the key. Deployed as `670d86dfe220`, popover and drop on the dialog as `732b6206609e`: **Upload a modpack zip** in the modpack step (Technic
  packs and any pack's server files; loader and version read from the zip's names). Next: a first real proxy test and a first real modpack install from each source.
- **Downloads (2026-11-21, your OK):** folder and multi-file downloads come as uncompressed `.tar`, not zip, so
  Wings no longer spends CPU compressing them (zip topped out at 71.6 MB/s on this host). No speed cap exists. HTTP/3 is off in Caddy (it
  held browsers to ~2 Mbit/s; over HTTPS/TCP your PC got 95.6 MB/s).
- **Classic admin parity:** every classic admin area is built (CLASSIC_PARITY rows 8–13). In the fork image the
  Extensions page lists extensions only; adding or updating one is a deploy (2026-11-21).
- **Phase C (the fork):** C1–C5 done 2026-11-21 (your OK). Deploys now go through `deploy/deploy-panel.sh` only
  (rollback: `deploy/rollback-panel.sh`; emergency return to the old setup in `deploy/caddy/README.md`).
  **Your step:** set `app.url` to `https://panel.ofekassiag.com` in Admin › Settings (it is still old.; emails work
  through the redirect meanwhile), and point any OAuth provider's redirect URI at panel.
- **Extension:** **v1.3.0** (2026-11-21: v1.2 plus Marketplace genres, `genres=` on search and `genres` on
  `categories`). **v1.2.0 went live** the same day (plan C5, compiled into `h0rizon/panel:69e8acc7404d`; migration
  `20261121000000_h0_v12` applied, 578 API paths, 92 `/h0rizon`). Its routes answer (401 signed out); its screens
  have not been tried signed in. Roll back with `deploy/rollback-panel.sh` (the v1.2 tables can stay).
- **Not tried live:** nothing from briefs A–H has been tried on a live server. The H0rizon egg is imported (renamed "Minecraft";
  no server uses it yet, checked 2026-11-25), but Move to H0rizon (brief A) is still untested on Wings. Database servers and Private link (brief H) show "Not available
  on this panel yet" until a database agent and a node tunnel exist. Halevi has not been touched.
- **Defaults chosen for the agent briefs' questions** (2026-11-19, owner: "do what you think"; overrule any):
  Forge/NeoForge `run.sh` servers stay refused by Move to H0rizon (no jar to move; safest). "by Alex" shows the
  owner's username (subusers already see usernames in Calagopus). Backup quotas stay display-only. Schedule "Switch
  instance" keeps the Java image (fine for same-Java instances). Profiles › Add account removed (it could only sign
  out). The Instance card keeps Folder on multi-instance servers only. Niche file routes: not needed for now.
- **Decided 2026-11-21 (owner):** player names are not stored (counts only; "Unique players" stays off); no
  database agent host and no node tunnel (one machine; those screens keep "Not available on this panel yet").
- **Still yours to do:** a CurseForge API key, deleting the old. DNS record, and each deploy.
- Screens follow the design system in `design-system/` one-to-one. What a screen leaves out is in
  [DESIGN_GAPS.md](DESIGN_GAPS.md). The retired v1 code is in `/home/ubuntu/h0rizon-v1/` (read-only).
- History of every release and round: [CHANGELOG.md](CHANGELOG.md).

## Waiting on you
| # | What | Why it matters | Where |
|---|---|---|---|
| — | **Networking (extension 1.7, live):** do the OCI console steps (NSG, dynamic group, policy), press Test, then approve the first pool 20000–30000 | new servers get ports that are already open in OCI | [oci-networking.md](runbooks/oci-networking.md) |
| — | Try the new All servers drawer once signed in: Restart a test server, turn on an alert, and Update a server with a newer build (not Halevi first) | first real-account check of today's work | Admin › All servers |
| — | After that: create one test proxy (Velocity) wired to a test server, not Halevi | first live check of the proxy wiring (velocity.toml, paper-global.yml, restarts) | Admin › All servers › Create server |
| — | Review the open questions in REBUILD_PLAN §9 | they change later milestones | REBUILD_PLAN.md |
| — | Optional: set the session length to 30 days (classic admin → Settings → session duration 2592000) | then the sign-in checkbox can say "Remember me for 30 days" as the design does | classic admin |
| — | Read /terms and /privacy and tell me what to change | I wrote them from what the panel really does; they're published under your panel's name | https://panel.ofekassiag.com/terms |
| — | **Set the app URL** in classic admin → Settings to `https://panel.ofekassiag.com` (Caddy part done 2026-11-18) | emails (password reset, verify email, server links) and OAuth sign-in then point at H0rizon, which answers every classic URL; until then they point at old. and still work | deploy/caddy/README.md |
| — | Sign in once on panel.ofekassiag.com and tell me if anything looks wrong | first real-account check of the new app | — |
| 13 | Sign-up protection: set up email (SMTP), verify your address, then require email verification | anyone can create an account today (Turnstile captcha is on) | [signup-protection.md](runbooks/signup-protection.md) |
| — | Make one test server on the H0rizon egg (imported, named "Minecraft"; plan 1.1) | every Minecraft server moves to it (plan §1); Move to H0rizon is built and waits for the egg and a first real Wings check | `deploy/eggs/README.md` |
| 15 | Switch on self-serve servers when you want it (extension installed, off) | lets people you choose create servers | classic admin today; the new admin area later |
| 17 | Optional: CurseForge API key (the key saved now is refused: CurseForge answers 403, so make a new one) | third marketplace source; it also turns on the Marketplace Worlds pill (built 2026-11-21) and CurseForge modpacks in Create server (2026-11-26) | Admin › Marketplace › Sources › CurseForge |
| 10 | Add a database host | the Databases page stays empty until one exists | classic admin |
| 8 | Off-site backups (a Calagopus backup configuration) | backups are on this disk only | [offsite-backups.md](runbooks/offsite-backups.md) |
| 5 | Private network between servers | only for proxy setups | SOURCE_OF_TRUTH #5 |
