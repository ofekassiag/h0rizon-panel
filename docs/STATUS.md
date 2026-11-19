# H0rizon Panel: status at a glance

For the owner. Updated 2026-11-18. Details: what changed is in [CHANGELOG.md](CHANGELOG.md), the plan is
[REBUILD_PLAN.md](../REBUILD_PLAN.md), how the system fits together is [HOW_IT_WORKS.md](HOW_IT_WORKS.md), and facts
and decisions are in [SOURCE_OF_TRUTH.md](SOURCE_OF_TRUTH.md).

## Right now
- **Briefs A–H are live** (2026-11-19, owner approval): web release 20261119-112209 from main d75efa4. Extension v1.2
  is not installed (its screens fall back), the H0rizon egg is not imported, and nothing new has been tried on a live server.
- **Brief G built, not deployed** (2026-11-19, branch `brief-g-settings-instances`): Settings (update dot,
  Connections from %, v1.2 user activity and rule notes) and Instances (SFTP folder import, memory estimate,
  named switch history, modpack link, snapshot world copy). See CHANGELOG.
- **Defaults chosen for the agent briefs' questions** (2026-11-19, owner: "do what you think"; overrule any):
  Forge/NeoForge `run.sh` servers stay refused by Move to H0rizon (no jar to move; safest). "by Alex" shows the
  owner's username (subusers already see usernames in Calagopus). Backup quotas stay display-only. Schedule "Switch
  instance" keeps the Java image (fine for same-Java instances). Profiles › Add account removed (it could only sign
  out). The Instance card keeps Folder on multi-instance servers only. Niche file routes: not needed for now.
  **Not taken, still yours:** storing player names (privacy text needs your approval), a CurseForge API key, a
  database agent host, a node tunnel, installing extension v1.2 (panel restart), importing the H0rizon egg, and
  deploying.
- **Brief C (Home, shell, Server overview gaps) is built on branch `brief-c-home-shell`, not deployed.** See
  CHANGELOG. Marketplace activity wording waits for the extension's `h0rizon:market.install` events (brief F).
- **Brief H (plan §5 classic parity) built, not deployed** (2026-11-19, branch `brief-h-classic-parity`): backup
  folders, Browse tables (read-only), Settings › Database servers and Private link. The last two wait on host setup
  (a database agent; a node tunnel) and show "Not available on this panel yet" until then; tried only on a mocked API.
- **Brief E built, not deployed** (2026-11-19, branch `brief-e-content-marketplace`): content Versions and names
  in Recently changed, marketplace reviews/alternatives/collections/reports, modpack Set up, featured preset hero,
  creator page install and report, schedule Switch instance/Discord/drag, notification settings and actions. Needs
  your OK to deploy; modpack Set up and the Discord step have not been tried against live data.
- **Plan §1 (every Minecraft server on the H0rizon egg) is built on branch `brief-a-h0rizon-egg`, not deployed**:
  new servers preselect the egg, Admin › Servers › Move to H0rizon / Move back, the unlock hint in Settings ›
  Software, no "egg" for users. Not tried on Wings: the egg isn't imported yet (plan 1.1 waits on you).
- **Brief D (Files, Backups, Worlds gaps) is built on branch `brief-d-files-backups-worlds`, not deployed**:
  Advanced editor Format and side panels, Quick access details, a longer "By" history, Worlds import marker, offline
  game rules, Chunky's lit area and more terrain formats (see CHANGELOG). Backup folder names stay blocked.
- **Round 4 (your list of 25, [PLAN_ROUND4.md](PLAN_ROUND4.md)) is live** (2026-11-18, your approval): web
  release 20261118-133303 and extension **v1.1** installed (migration `20261120000000_h0_round4` applied; new
  badges/layout routes answer 401 when signed out). Every checklist item is done. The Home NavBar's Servers and Shared
  pages followed the same evening (see CHANGELOG).
- Gaps file cleaned up (2026-11-18, docs only): ten stale rows checked against the code; see CHANGELOG.
- **The new H0rizon app is live on https://panel.ofekassiag.com** (2026-11-15, milestone M1, your approval): sign-in
  (passkey, password, two-step check, create account, forgot password, Turnstile), and Home (your servers with live
  CPU, memory and disk, Start and Stop). Pages it doesn't have yet live (server Files, Schedules, Settings and the
  other server pages, account settings, activity, admin) open on **old.ofekassiag.com**, the classic panel, which keeps working as before.
- Not tried with a real account yet: sign in once and check Home shows your servers. Halevi was not touched.
- The retired v1 code is in `/home/ubuntu/h0rizon-v1/` (read-only).
- Login and Home were rebuilt to the design system you uploaded (now in `design-system/`, the source of truth). Its
  stylesheet and tokens turned out byte-identical to what was used before; what changed is that the screens now follow
  the previews' markup in full.
- 2026-11-16, after your review: sign-in, Home and the new **server overview** now draw everything the previews
  draw (charts, sparklines, heads, the Cloudflare frame). M2 is built: console features, pop-out console, lock banner,
  setup dialog, EULA/Java prompts, and all usage history on the overview (network and disk strips, 3-month range).
  Checked with mock data in a real browser; not yet against a real server (Halevi stays read-only). Everything still missing from a screen is listed in
  [DESIGN_GAPS.md](DESIGN_GAPS.md).
- Extension **v1.2** is **built, not installed** (2026-11-18, brief F: data for the plan.md [ext] items; install
  needs your OK, see extension/README.md "What v1.2 adds"). Until then the v1.2 routes answer 404.
- Extension **v1.1** is **installed** (2026-11-18, round 4, on top of v1.0). Extension v1.0 was installed 2026-11-17 ( M7; migration `20261119000000_h0_extras` applied; routes answer 401 when signed out). Web release 20261117-220602 deployed with it.
- **M7 extras are built, not deployed** (2026-11-17): the bell's notifications, the full health score dialog, Follow
  on creator pages, Stop when empty, "Build N is out", the last 5 schedule runs, real terrain on the Worlds map and
  Chunky pre-generation. The terrain, the build chip and pre-generation work without the extension; the others need
  v1.0 and show an empty state until you install it (see "Waiting on you"). Nothing was tried on a real server.
- **M3 Files is built** (2026-11-16): Files (Basic and the Advanced editor with drafts and an image viewer),
  uploads with resume, Trash, and the Backups tab (live progress, restore with a safety backup, automatic backups),
  plus admin announcements and your branding. Checked with mock data in a real browser. **Live since 2026-11-16**
  (release 20261116-125520).
- **M4 so far** (2026-11-16): Players, Worlds and the full server Settings page are **live** (release
  20261116-125520). Instances, Content, the Marketplace and Schedules are **live** (release 20261116-163433).
- **M5 is built and live** (2026-11-16, release 20261116-170902): Schedules (live), server and account Activity, and the account page `/me`
  (profile, email, password, two-step, passkeys, sessions, connected accounts, SSH and API keys). No server or
  account page hands off to the classic panel any more (only the admin area does).
- **M6 started and live** (2026-11-16, release 20261116-212450): the admin area `/manage` with Overview, Alerts, Activity, Servers and Users; the
  other admin sections still open the classic admin. Release 20261116-221111 added admin Settings and marketplace moderation; release 20261116-233618 added Create server, admin search and alerts, the progress tray, Nodes, Roles, Announcements, Locations, Self-serve, Player history, marketplace curation, Nests & eggs, Backups, Extensions and Sign-in providers. Release 20261117-000006 added Mounts, Databases, Devices, Egg repositories, Egg configurations (read only) and Assets. Release 20261117-061330 added Settings › Storage node onboarding (Add node, Connect Wings) the node Settings tab with Wings upgrade, Create user, Import egg, server transfers and the server page's Network, Databases, Backups, Mounts & devices and Install log tabs. Release 20261117-072312 added the rest of the server page's tabs (Instances, Content, Players, Egg, Activity) under the preview's More ▾; Add database host; mount and device allow-lists; private egg repositories and installing their eggs; egg configuration editing; egg settings and variables; node private network; editing database hosts. Release 20261117-075527 added the node Configuration tab (Wings' config.yml, secrets blanked; new node token shown once) and the server Preset tab. No admin section is left only in the classic admin.
- **2026-11-17, after your feedback** (deployed with the release noted in CHANGELOG): server Settings shows one
  section at a time with expert sections grouped last; Software uses the SoftwarePicker; the account menu has
  Profile (your creator page); top-nav hover lights one link; no blur behind dialogs; console Share ends with the
  link in the dialog. Admin parity: database host and location pages, egg repository edit, combined egg
  configuration rules, transfer options. Only extension add/rebuild/restart and the items in
  [CLASSIC_PARITY.md](CLASSIC_PARITY.md) (database agents, system pages, system backup policies) still need the
  classic admin.
- **2026-11-17, third round**: marketplace item pages clean up descriptions, show whole screenshots, a working
  Versions tab, a Dependencies container and every platform; Browse has one search box and Loader/Platform filters.
  A Category filter needs an extension update (your approval).
- **2026-11-17, second round**: Files listing fixed (per_page cap), Advanced editor full width, server software from
  MCJars everywhere (any software, versions, snapshots, builds; installs without a reinstall), presets in the New
  instance and Create server wizards. Marketplace now follows the MarketplaceHome layout, with SpigotMC plugins and one row per project across platforms.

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
| 17 | Optional: CurseForge API key | third marketplace source | new admin area later |
| 10 | Add a database host | the Databases page stays empty until one exists | classic admin |
| 8 | Off-site backups (a Calagopus backup configuration) | backups are on this disk only | [offsite-backups.md](runbooks/offsite-backups.md) |
| 5 | Private network between servers | only for proxy setups | SOURCE_OF_TRUTH #5 |
