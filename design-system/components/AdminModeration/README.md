Admin › Marketplace › Moderation (`/manage/market`), inside the admin shell. Replaces the earlier queue page.

- **Submissions:** preset submissions with an automated flag scan, quick Approve / Reject, and **Start reviewing**, a review dialog with the manifest diff that you move through with `J` `K` and approve with `A`.
- **Reports** (listings, presets, creators), **Blocked** add-ons and the **Audit log**.
- `/market/moderation` redirects here. Votes only: ratings and held reviews are gone.

**States:** Default, Reviewing a submission.

**Source:** captured from the live app with mocked data by `tools/ds-site/from-app.mjs` (D-047). The markup is the app's own; its styles are in `components/market.css`, loaded after `bundle.css` (the card says `css="market"`). Everything is scoped under `.mkf` with `mf-` names, uses theme tokens only, and works in dark, light and charcoal. To change it, change the app and capture again; don't edit the preview by hand.
