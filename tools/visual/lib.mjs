// Shared helpers: serve the LOCAL build (web/dist) at the panel's own origin inside Playwright, answer /api from
// mocks (nothing reaches Calagopus, never the owner's account), run axe with real colour contrast.
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

export const ORIGIN = 'https://panel.ofekassiag.com';
export const DIST = process.env.DIST ?? new URL('../../web/dist/', import.meta.url).pathname;
const AXE = new URL('../../node_modules/axe-core/axe.min.js', import.meta.url).pathname;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.json': 'application/json' };
export const THEMES = ['dark', 'light', 'charcoal'];
// DESKTOP=1920x1080 re-runs the desktop checks at another screen size
const DK = (process.env.DESKTOP ?? '1440x900').split('x').map(Number);
export const SIZES = [[DK[0], DK[1], 'desktop'], [390, 844, 'phone']];
/** Round 4 (owner, 2026-11-17): every page touched is checked at phone, desktop and 4K. */
export const SIZES3 = [...SIZES, [2560, 1440, '4k']];

/** routes: [RegExp, body | () => body | {status, body}][] for /api paths. Unmatched /api answers 404. */
export async function serve(page, routes = []) {
  await page.route(`${ORIGIN}/**`, async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.startsWith('/api/')) {
      const m = routes.find(([re]) => re.test(u.pathname));
      if (!m) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["not mocked"]}' });
      const v = typeof m[1] === 'function' ? m[1](r.request()) : m[1];
      if (v && typeof v === 'object' && 'raw' in v) return r.fulfill({ status: 200, contentType: 'text/plain', body: v.raw });
      if (v && typeof v === 'object' && 'bin' in v) return r.fulfill({ status: 200, contentType: 'application/octet-stream', body: v.bin });
      const status = v && typeof v === 'object' && 'status' in v ? v.status : 200;
      const body = v && typeof v === 'object' && 'status' in v ? v.body : v;
      return r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body ?? {}) });
    }
    const file = extname(u.pathname) ? u.pathname : '/index.html';
    try {
      return r.fulfill({ status: 200, contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: await readFile(join(DIST, file)) });
    } catch {
      return r.fulfill({ status: 404, body: '' });
    }
  });
}

/** Serious and critical axe violations, with colour contrast on (needs a real browser). */
export async function axe(page) {
  await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { resultTypes: ['violations'] });
    return r.violations
      .filter((x) => x.impact === 'serious' || x.impact === 'critical')
      .map((x) => `${x.id}: ${x.nodes.slice(0, 4).map((n) => n.target.join(' ')).join(' | ')}${x.nodes.length > 4 ? ` (+${x.nodes.length - 4})` : ''}`);
  });
}

/** New context with a theme preset in storage, and a list collecting page errors. */
export async function open(browser, { theme, width, height, lang }) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(process.env.LOCALE ? { locale: process.env.LOCALE } : {}) });
  await ctx.addInitScript(([t, l]) => {
    // only the app's own window: sandboxed frames (the email preview) have no storage
    if (window !== window.top) return;
    localStorage.setItem('h0:theme', t);
    if (l) localStorage.setItem('h0:lang', l);
  }, [theme, lang ?? null]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  return { ctx, page, errors };
}
