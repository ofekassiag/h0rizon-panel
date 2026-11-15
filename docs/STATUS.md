# H0rizon Panel: status at a glance

For the owner. Updated 2026-11-15. Details live elsewhere: what changed is in [CHANGELOG.md](CHANGELOG.md), how each
page works is in [FEATURES.md](FEATURES.md), how the whole system fits together (including the extension) is in
[HOW_IT_WORKS.md](HOW_IT_WORKS.md), and facts and decisions are in [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md).

## Waiting for your review
- **Rebuild plan** (2026-11-15, [REBUILD_PLAN.md](../REBUILD_PLAN.md)): one new web app replacing the current one and the classic UI, then a desktop app and nodes. Nothing is built. Open questions are in its §9.

## Built, waiting for your go-ahead
- **Marketplace v2, part 1** (2026-11-13, [MARKETPLACE_PLAN.md](../MARKETPLACE_PLAN.md)): marketplace home, categories, item pages with screenshots, versions and compatibility, creator pages; datapacks and resource packs install too. Needs extension **v0.6** (panel restart, runbook `docs/runbooks/extension-v0.6-catalog.md`) and a frontend deploy. The install engine is extension **v0.7** (built, runbook `docs/runbooks/extension-v0.7-engine.md`); presets and community are extensions **v0.8/v0.9** (built, runbook `docs/runbooks/extension-v0.9-presets-community.md`). **Installed and deployed 2026-11-13** (extension v0.9, SPA 20261113-124324); the signed-in real-install test is still to do.

## Live now
- **https://panel.ofekassiag.com** runs H0rizon. **https://old.ofekassiag.com** is the classic Calagopus panel, kept as
  the admin tool and fallback.
- **Marketplace sources** (2026-11-13): Add-ons can search **Hangar** (Paper, Velocity and Waterfall plugins) next to Modrinth, through the extension (v0.5). CurseForge appears once you add an API key.
- Every server section is built: console (pop-out, filter, command completion), files (editor with drafts, image,
  log and SQLite viewers, uploads that resume), players (including Known players), properties and worlds, backups,
  schedules, users, network and firewall, startup, settings, databases (with a table browser), activity, and the
  account page with passkeys. Add-ons (Modrinth) works too.
- **Instances** (new 2026-11-12): several Minecraft setups in one server, one running at a time. It works through a
  new egg, so it shows up only on a server using that egg (none yet, see "Waiting on you"). Each instance can be
  backed up on its own (a normal backup that leaves out the other instances) or duplicated.
- **Self-serve servers** (built 2026-11-12, waiting for your go-ahead to install extension v0.2): a New server button
  for people you give a quota, and an admin page (Account menu → Self-serve servers).
- **Console page is now a full-width server overview** (2026-11-12): the console beside software (real software
  and jar, even when the egg says otherwise), players with their skin heads, server details and limits; a resource
  chart with 7-day/24-hour/1-hour views, log filters (errors, warnings, chat…) and a **Share** button that uploads the log to
  mclo.gs and shows the problems it finds.
- **New look for menus, dropdowns and dialogs** (2026-11-12): they're built on shadcn/ui now. Every dropdown is the
  panel's own glass menu instead of the browser's, and on phones menus open when you lift your finger.
- **Get started card** (2026-11-12): new accounts with no servers see what to do next instead of an empty dashboard.
- **Setup gate** (live 2026-11-12, layout fixed in SPA 20261113-061634; not yet tried with a real new server): a new self-serve server shows a setup screen with install progress and, if the install fails, a **Try again** button, then opens Instances. Calagopus's own lock keeps the server unusable until the install succeeds, so nothing is suspended.
- Quality: 543 automated tests run on every deploy. Real-browser screenshots and accessibility checks (0 serious
  issues in both themes) run with `tools/visual/`. Six independent code reviews have been done, with every
  finding fixed.

## Done on 2026-11-11 (with your approval, applied by an agent session, each with a backup)
- **#14** Compression in Caddy (the app downloads about 3× smaller) and the `Cross-Origin-Opener-Policy` header.
- **#12** Modrinth allowed in the security policy: Add-ons search works.
- **#7** Database password changed.
- **#9** Unused certbot removed, rpcbind turned off. SFTP keys-only was **skipped**: add an SSH key in Account → SSH keys first, or it would lock you out of SFTP.
- **#11** Passkeys: the passkey domain was already `panel.ofekassiag.com`, so passkeys work on the new panel (not on old.). You chose to keep it.
- **#8** Off-site backups: no hard-coded job. When you want it, create a backup configuration in the classic admin (Storage → Backup Configurations, e.g. Restic or S3 to a bucket), press Test, and attach it to the node. Until then, server backups and the nightly panel copy stay on this disk only.
- **#3, #4** The panel runs the `:heavy` image with the H0rizon extension installed. The console's Runtime card can now show players, version and MOTD, and Players can whitelist or op while the server is stopped (you checked both on 2026-11-11: the MOTD shows, Players works).

## Waiting on you (most useful first)
Every item has a step-by-step runbook with a backup and a rollback. These need your account or a decision, so an agent can't do them.

| # | What | Why it matters | Runbook |
|---|---|---|---|
| 13 | Sign-up protection (you chose: email check + Turnstile captcha). The new panel is ready; the Caddy line and the captcha are done (Turnstile live 2026-11-11); left: set up email, verify your own address, then turn on Require email verification | Anyone can create an account today | [signup-protection.md](runbooks/signup-protection.md) |
| — | Try Instances: import the egg `deploy/eggs/h0rizon-minecraft/egg-h0rizon-minecraft.json` in the classic admin (Nests → Eggs → Import) and make a **new** test server with it | Instances only appear on servers using that egg | [deploy/eggs/README.md](../deploy/eggs/README.md) |
| 15 | Switch on self-serve servers when you want it (extension v0.2 is installed since 2026-11-12, bundled in v0.3; it stays off until an admin enables it and gives users a quota: Account menu → Self-serve servers) | Lets people you choose create their own servers | [extension-v0.2-selfserve.md](runbooks/extension-v0.2-selfserve.md) |
| 16 | Check the players chart once a server has been running 5+ minutes (extension v0.3 installed 2026-11-12; the game container was stopped at install time, so nothing is recorded yet) | Confirms player history works on the real node | [extension-v0.3-player-history.md](runbooks/extension-v0.3-player-history.md) |
| 17 | Optional: add a CurseForge API key (Account menu → Self-serve servers → Marketplace: CurseForge). Extension v0.5 is installed since 2026-11-13; Modrinth and Hangar work without a key | CurseForge appears as a third source on Add-ons | [extension-v0.5-marketplace.md](runbooks/extension-v0.5-marketplace.md) |
| 10 | Add a database host | The Databases page stays empty until one exists | classic admin |
| 5 | Private network between servers | Only needed for proxy setups (Velocity/Bungee) | SOURCE_OF_TRUTH #5 |

## Not yet tried for real
Each of these is tested with mocks only, because trying it for real needs your account or a decision above:
- Instances: tested with fakes and in throwaway containers, not on a real server until the egg is imported
- passkeys: the browser side works (checked with a virtual authenticator); the server side is now set up, but nobody has registered a real passkey yet
- resumable uploads were checked against a faithful fake node, not the real one; Import world ran end to end against fakes; neither yet with real large files on the real node
- Open in VS Code, which needs Calagopus's VS Code extension
- the database table browser: checked in a real browser against fake data (paging, NULLs, errors); a real database needs #10
