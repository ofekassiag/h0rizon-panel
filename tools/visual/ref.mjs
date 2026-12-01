// Screenshots of the design system's own previews (design-system/components/<Comp>/preview.html), the reference
// every screen is built to match. Usage: ./run.sh ref.mjs out/ AppShell HomeOverview LoginPage Mobile
// Each preview is written into a page with tokens.css and components/bundle.css, like the
// design system viewer does, in each theme, with the DS's own components/bundle.js and the preview's inline script
// (owner approved 2026-11-16), so charts, heads and icons appear exactly as the viewer shows them. Every request
// outside the fake origin is aborted: nothing reaches the network.
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { THEMES } from './lib.mjs';

const DS = new URL('../../design-system/', import.meta.url).pathname;
const [out = 'out/', ...names] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const tokens = await readFile(`${DS}tokens.css`, 'utf8');
const css = await readFile(`${DS}components/bundle.css`, 'utf8');
const js = await readFile(`${DS}components/bundle.js`, 'utf8');
// bundle.css @imports Open Sans 400/600 from Google Fonts, which the blocked network can't reach: serve the same
// weights from the app's own self-hosted copy (@fontsource/open-sans), as panel.ofekassiag.com does.
const FONTS = new URL('../../node_modules/@fontsource/open-sans/', import.meta.url).pathname;
const fontCss = (await Promise.all(['400.css', '600.css'].map((f) => readFile(`${FONTS}${f}`, 'utf8'))))
  .join('\n')
  .replaceAll('url(./files/', 'url(/fonts/');
const ORIGIN = 'https://ds.invalid';

const browser = await chromium.launch();
for (const name of names) {
  const html = await readFile(`${DS}components/${name}/preview.html`, 'utf8');
  const card = /@dsCard[^>]*?width=(\d+)/.exec(html);
  // Marketplace and Admin cards (D-047) also load components/<css>.css, after bundle.css; fonts resolve against components/
  const cssName = /@dsCard[^>]*css="([a-z]+)"/.exec(html)?.[1];
  const market = cssName
    ? (await readFile(`${DS}components/${cssName}.css`, 'utf8')).replaceAll('url("../assets/', 'url("/ds/assets/')
    : '';
  const width = card ? Number(card[1]) : 1280;
  for (const theme of THEMES) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, javaScriptEnabled: true });
    await ctx.route('**/*', (r) => (r.request().url().startsWith(ORIGIN) ? r.fallback() : r.abort()));
    const page = await ctx.newPage();
    await page.route(`${ORIGIN}/**`, async (r) => {
      const u = new URL(r.request().url());
      if (u.pathname === '/') {
        return r.fulfill({
          contentType: 'text/html',
          body: `<!doctype html><html data-theme="${theme}"><head><meta charset="utf-8"><style>${fontCss}</style><style>${tokens}</style>${market ? `<style>@layer properties, theme, base, components, utilities;</style><style>@layer components {${css.replace(/@import[^;]+;/g, '')}}</style><style>${market}</style>` : `<style>${css}</style>`}<script>${js}</script></head><body style="margin:0;background:var(--bg)">${html}</body></html>`,
        });
      }
      const font = /^\/fonts\/([a-z0-9-]+\.woff2?)$/.exec(u.pathname);
      if (font) return r.fulfill({ contentType: `font/${font[1].split('.').pop()}`, body: await readFile(`${FONTS}files/${font[1]}`) });
      const asset = /^\/(?:ds\/)?(assets\/app\/[a-z0-9/._-]+)$/.exec(u.pathname);
      if (asset) return r.fulfill({ body: await readFile(`${DS}${asset[1]}`) });
      const icon = /\/icons\/([a-z0-9-]+\.svg)$/.exec(u.pathname);
      if (icon) return r.fulfill({ contentType: 'image/svg+xml', body: await readFile(`${DS}icons/${icon[1]}`) });
      return r.fulfill({ status: 404, body: '' });
    });
    await page.goto(`${ORIGIN}/`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}ref-${name}-${theme}.png`, fullPage: true });
    await ctx.close();
  }
  console.log(`ref ${name} (${width}px)`);
}
await browser.close();
