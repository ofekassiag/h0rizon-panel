// Screenshots of the design system's own previews (design-system/components/<Comp>/preview.html), the reference
// every screen is built to match. Usage: ./run.sh ref.mjs out/ AppShell HomeOverview LoginPage Mobile
// Each preview is written into a page with tokens.css and components/bundle.css, like the
// design system viewer does, in each theme. JavaScript is OFF: the archive is untrusted input, so only its HTML and
// CSS are rendered (charts drawn by preview scripts stay empty; layout, type and colour are what we compare).
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { THEMES } from './lib.mjs';

const DS = new URL('../../design-system/', import.meta.url).pathname;
const [out = 'out/', ...names] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const tokens = await readFile(`${DS}tokens.css`, 'utf8');
const css = await readFile(`${DS}components/bundle.css`, 'utf8');
const ORIGIN = 'https://ds.invalid';

const browser = await chromium.launch();
for (const name of names) {
  const html = await readFile(`${DS}components/${name}/preview.html`, 'utf8');
  const card = /@dsCard[^>]*?width=(\d+)/.exec(html);
  const width = card ? Number(card[1]) : 1280;
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.route(`${ORIGIN}/**`, async (r) => {
      const u = new URL(r.request().url());
      if (u.pathname === '/') {
        return r.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8"><style>${tokens}</style><style>${css}</style></head><body style="margin:0;background:var(--bg)">${html}</body></html>`,
        });
      }
      const icon = /\/icons\/([a-z0-9-]+\.svg)$/.exec(u.pathname);
      if (icon) return r.fulfill({ contentType: 'image/svg+xml', body: await readFile(`${DS}icons/${icon[1]}`) });
      return r.fulfill({ status: 404, body: '' });
    });
    await page.goto(`${ORIGIN}/`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}ref-${name}-${theme}.png`, fullPage: true });
    await ctx.close();
  }
  console.log(`ref ${name} (${width}px)`);
}
await browser.close();
