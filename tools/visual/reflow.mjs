// WCAG 1.4.10 reflow: at 320 CSS px wide (= 400% zoom of 1280) no page may scroll sideways.
// Lists the widest offenders per page. Usage: node reflow.mjs  (WIDTH=… to change; SPACING=1 adds the 1.4.12 text-spacing override)
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const ROUTES = [...EXTRA, ...FIX];
const W = Number(process.env.WIDTH ?? 320);
const pages = ['/', '/activity', '/market', '/me', '/servers/srv', '/servers/srv/files', '/servers/srv/files?edit=%2Fserver.properties', '/servers/srv/properties', '/servers/srv/players', '/servers/srv/backups', '/servers/srv/schedules', '/servers/srv/schedules/s', '/servers/srv/users', '/servers/srv/settings', '/servers/srv/network', '/servers/srv/startup', '/servers/srv/databases', '/servers/srv/activity', '/servers/srv/history', '/servers/srv/trash', '/servers/srv/addons', '/servers/srv/instances', '/popout/srv', '/login'];
const SPACING = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
const b = await chromium.launch();
let bad = 0;
for (const url of pages) {
  const ctx = await b.newContext({ viewport: { width: W, height: 800 } });
  const p = await ctx.newPage();
  if (url !== '/login')
    await p.route('**/api/**', (r) => {
      const u = new URL(r.request().url());
      const hit = ROUTES.find(([re]) => re.test(u.pathname));
      if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["x"]}' });
      return typeof hit[1] === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hit[1]) });
    });
  await p.goto('https://panel.ofekassiag.com' + url, { waitUntil: 'networkidle' }).catch(() => {});
  if (process.env.SPACING) await p.addStyleTag({ content: SPACING });
  await p.waitForTimeout(400);
  const r = await p.evaluate((W) => {
    // body has overflow:hidden and main.main is the page scroller, so measure both (and the popout's <main>)
    const m = document.querySelector('main');
    const over = Math.max(document.documentElement.scrollWidth - W, m ? m.scrollWidth - m.clientWidth : 0);
    const wide = [];
    for (const el of document.querySelectorAll('body *')) {
        const rect = el.getBoundingClientRect();
        if (rect.right > W + 1 && rect.width > 0) {
          // skip elements inside a scroll container (tables/terminals may scroll inside themselves)
          let q = el.parentElement, inner = false;
          while (q && q !== document.body && q !== m) { const o = getComputedStyle(q).overflowX; if (o === 'auto' || o === 'scroll') { inner = true; break; } q = q.parentElement; }
          if (!inner && !el.closest('.sr, .skip, [aria-hidden="true"], .side:not(.open)')) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ').slice(0, 3).join('.')} right=${Math.round(rect.right)} "${(el.textContent ?? '').trim().slice(0, 30)}"`);
        }
      }
    return { over, wide: wide.slice(-6) };
  }, W);
  if (r.over > 0 || r.wide.length) { bad++; console.log(`${url}: page is ${r.over}px too wide\n  ${r.wide.join('\n  ')}`); }
  else console.log(`${url}: ok`);
  await ctx.close();
}
console.log(`pages scrolling sideways at ${W}px: ${bad}`);
await b.close();
