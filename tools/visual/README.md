# tools/visual: real-browser checks for the new app

Playwright Chromium against the **local build** (`web/dist`), served at the panel's own origin inside the browser.
Every `/api` call is mocked; nothing reaches Calagopus, and the owner's account is never used.

```bash
./setup.sh                 # once: Playwright + Chromium libraries in .cache (no sudo)
npm run build              # from the repo root
./run.sh ds.mjs out/       # design-system gallery: 3 themes x desktop/phone, both gallery dialogs in each; screenshots + axe
./run.sh app.mjs out/      # the app's pages with mocked API: 3 themes x desktop/phone; screenshots + axe
ONLY=instwizard,r4-health THEME=light ./run.sh app.mjs out/   # only the named checks, in another theme
./run.sh ref.mjs out/ref/ HomeOverview LoginPage   # the design system's own previews with their scripts and Open Sans (network blocked)
CAPTURE=/tmp/cap THEME=dark ONLY=market,marketlib ./run.sh app.mjs out/   # also save each desktop check as a design-system preview source (capture.mjs → tools/ds-site/from-app.mjs, D-047)
```

- `lib.mjs`: `serve(page, routes)`, `axe(page)` (serious/critical only, colour contrast on), `open(browser, {theme,…})`.
- Add one script per page or flow as the new app grows (REBUILD_PLAN §4.7). v1's scripts are in
  `/home/ubuntu/h0rizon-v1/tools/visual/` for reference (they target the retired app).
