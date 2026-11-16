The admin area (`/manage`): one shell that stays mounted, with the Overview dashboard in it. Replaces the classic Calagopus admin for daily work; the classic admin stays one click away on every page.

**Shell:** the panel toolbar stays on top (logo, File / Edit / View / Profiles / Help, search with Ctrl K that opens the admin CommandPalette, the alerts bell). Under it, **AdminSidebar** is the one navigation: node health, Overview, Alerts, Activity, then Manage, H0rizon and Platform with sections that fold open, and the account row with **AccountMenu**. There is no rail or NavBar in admin. Pages start with a breadcrumb when they are a sub-page or an item (Servers › All servers, Servers › survival-smp).

**Overview (T4):** page header, a Needs attention card first, KPI tiles (`.kpis`), servers by state (`.sts` tiles that open the filtered list), Node health (`.atb` table with `.mtr` used-vs-allocated meters), and in the right column the Setup checklist (`.chk` rows with Fix buttons, done items crossed out and collapsible) and Recent admin activity.

**Consumer provides:** the signed-in admin's permissions, nav counts, alerts, KPI counts, node stats, checklist results and activity.

- Switching section swaps only the content; the toolbar and AdminSidebar never re-render.
- Meters turn `warn` at 80 % and `bad` at 95 %, always with the numbers beside them.
- Under 860px the sidebar hides; `.anav-sel`, a full-width trigger naming the page, opens the same tree as a bottom sheet.
