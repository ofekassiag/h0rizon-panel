# Admin customisation: everything Calagopus lets an admin change, in H0rizon's admin settings

**Owner goal (2026-11-16, D-031):** the new panel offers at least the customisation Calagopus offers (announcements,
custom emails, branding and the rest), all from **Admin → Settings**. The classic admin is never needed for it. What
the admin sets also has to **show up in the new app**: no hard-coded name, logo or text where Calagopus has a setting.

Sources: the live `/openapi.json` on 1.2.9 [Verified 2026-11-16]. The screens come from the AdminSettings preview and
DS parts (REBUILD_PLAN §2.4). Built in **M6**; the parts the app has to *honour* are built earlier, as marked.

## 1. Settings pages and what each one controls
`PUT /api/admin/settings` takes these groups [Verified: openapi]:

| Admin → Settings page | Calagopus data | What it controls | Where the new app honours it |
|---|---|---|---|
| **Branding** | `app.name`, `icon`, `icon_light`, `banner`, `banner_light`, `url`, `additional_urls` | panel name, logo (dark/light), sign-in banner, panel URLs | title strip, rail mark, sign-in brand panel, browser title and favicon, emails, public pages. **Done 2026-11-16**: name (browser title, sign-in, public pages), custom icon as the title-strip and sign-in mark and favicon (light variant on the light theme), banner behind the sign-in brand panel. Calagopus' default `/icon.svg` keeps the Horizon mark; relative paths resolve against `app.url`, https only |
| **Link previews and SEO** | `metadata.description`, `theme_color`, `og_image`, `twitter_card`, `indexable` | how links look in Discord and other chats, search indexing | `<meta>` tags. Static hosting means a build-time or Caddy-injected step [Proposed]. Until then the app sets them at runtime (works for browsers, not for link previewers) |
| **Sign-in and accounts** | `app.registration_enabled`, `email_verification_required`, `two_factor_requirement`, `two_factor_accepted_methods`, `email_two_factor_enabled`, `session_duration_seconds`, `language`, password rules | who can sign up, verification, two-step rules, session length, default language | sign-in page (Create account tab hidden when off), account gates (built, M1), "Remember me for N days" text |
| **Passkeys** | `webauthn.*` (enabled, discoverable, RP ID/origin, timeouts) | passkey sign-in | sign-in page (built, M1) |
| **Captcha** | `captcha_provider` | Turnstile, other providers or none | sign-in `.cft` slot (built; other providers hand off) |
| **Sign in with…** | `/api/admin/oauth-providers*` (+ mappings, discover) | Google, Discord, GitHub and other OAuth or OIDC providers, role mappings | buttons on the sign-in page; account → linked accounts. Sign-in buttons: **M5 polish** |
| **Email** | `mail_mode`, `/api/admin/system/email/test` | SMTP or other mail transport, send a test | — |
| **Email templates** | `/api/admin/system/email/templates*` (per-template get/put, per-template variables), `system/email/variables*` (global variables) | the text and HTML of every email Calagopus sends (verify, reset password, two-step code, new sign-in …) with variables | editor with a live preview, list of variables to insert, "Send test to me", reset to default. DS: AdminSettings + CodeBlock |
| **Announcements** | `/api/admin/announcements*` (create, edit, duplicate, delete): `type` info/success/warning/error, `title`/`content` + translations, `enabled_start`/`enabled_end`, `dismissible`/`dismissible_end`, target `locations`, `nodes`, `eggs`, `backup_configurations` | banners for everyone or for servers on chosen nodes, locations or eggs, on a schedule | **shown in the app (built 2026-11-16)**: panel-wide ones (`GET /api/announcements`) above Home and every page; server ones (`GET /api/client/servers/{server}/announcements`) on that server's pages. As a DS Alert with the type's tone, dismiss remembered per announcement (`h0:ann:<id>`), Hebrew translation when `h0:lang` is he. Content is a safe Markdown subset (`@h0/core/markdown`: paragraphs, lists, bold, italic, code, http(s) links; never HTML). On Home and the server overview; later pages add `<Announcements />` |
| **Assets** | `/api/admin/assets*` (list, upload, delete, search) | uploaded images (logos, banners, email images) | picker used by Branding, email templates and announcements |
| **Users** | `user.*` (limits on groups, API keys, snippets, security keys, SSH keys; `allow_changing_language`, `allow_changing_avatar`, `route_order`) | what users may change, per-user limits | account pages (M5) hide what is not allowed |
| **Servers** | `server.*` (file manager limits, max subusers, schedule steps, backup groups, firewall rules, tunnels …) | per-server limits | the app reads them to disable "Add" with a reason at the limit (M3–M5) |
| **Activity** | `activity.*` (retention for admin/user/server logs, hide IPs) | how long logs are kept, IP privacy | activity pages hide IPs when set |
| **Rate limits** | `ratelimits.*` | per-route limits | — (core retries already honour 429) |
| **Storage** | `storage_driver` | where uploads and assets are stored | — |
| **Updates** | `updates.*` (release tokens) | Wings and DB agent update checks | shown as "set" or "not set", **never displayed** (secret, rule 3) |
| **Telemetry** | `app.telemetry_enabled` | Calagopus telemetry | — |

### H0rizon's own settings, on the same Settings screen
These live in the extension, so they need no Calagopus change. They appear as more sections in Admin → Settings:
- **Self-serve servers and quotas** (`/api/admin/h0rizon/selfserve`, built in v1, extension v0.2).
- **Marketplace:** providers, CurseForge key (write-only, shown as set/not set), featured, moderation (extension v0.9).
- **Home hosting → Relay limits** (D-030, DESKTOP_AND_NODES §1c).
- **Panel look** [Proposed, extension settings]: the default theme for new users (Dark/Light/Charcoal), whether users
  may change it, and a custom accent colour from the DS's allowed set (contrast-checked before saving).
- **Public pages** [Proposed]: edit the Terms and Privacy text (Markdown, preview), the status-page note and the
  sign-in footer links. They are stored in the extension. The current pages become the defaults.

## 2. Rules
- **Nothing that Calagopus can set is hard-coded.** The app reads `GET /api/settings` once (cached, refreshed on
  focus) and uses `app.name`, icon, banner, language, registration and two-step rules from it. The fallback text
  "H0rizon" is used only when the setting is empty.
- **Secrets are write-only** in every form: SMTP password, release tokens, the CurseForge key, OAuth client secrets.
  The UI shows "set" or "not set" and a Replace button, and never renders the stored value.
- **Every save shows what changed** (a diff summary in the confirm). Risky ones use ConfirmDialog: turning off
  registration, changing the passkey RP ID, changing the panel URL, two-step for everyone.
- **Email and announcement editors preview** with the real variables, in dark and light, and in Hebrew when a
  translation exists.
- **Permissions:** each page needs the matching Calagopus admin permission (e.g. `settings.read`/`settings.update`,
  `announcements.*`, `email-templates.*` [Unverified exact names: check `GET /api/admin/permissions` in M6]). H0rizon
  sections need `h0rizon.*`.

## 3. When
| Milestone | What |
|---|---|
| M3 | Announcements shown to users (panel-wide and per server); the branding icon and banner applied from settings |
| M5 | Account pages honour the user settings; OAuth "Sign in with…" buttons |
| M6 | All of Admin → Settings above, plus the H0rizon sections |
| M6 check | an admin changes the panel name, logo, an email template and posts a targeted announcement **without opening old.**, and each one shows up in the app and in a test email |
