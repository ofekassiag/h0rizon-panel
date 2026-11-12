// Keyboard focus check: Tab through each page and flag stops with no visible focus indicator
// (outline, box-shadow, border or background must change vs. the unfocused look). Usage: node focus.mjs
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const ROUTES = [...EXTRA, ...FIX];
const pages = (process.env.PAGES ?? '/,/servers/srv,/servers/srv/files,/servers/srv/properties,/servers/srv/backups,/servers/srv/schedules,/servers/srv/users,/servers/srv/settings,/servers/srv/network,/servers/srv/startup,/servers/srv/players,/servers/srv/databases,/me').split(',');
const MAX = 120;
const b = await chromium.launch();
let bad = 0;
for (const theme of ['dark', 'light']) {
  for (const url of pages) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript((t) => localStorage.setItem('h0.theme', t), theme);
    const p = await ctx.newPage();
    await p.route('**/api/**', (r) => {
      const u = new URL(r.request().url());
      const hit = ROUTES.find(([re]) => re.test(u.pathname));
      if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["x"]}' });
      return typeof hit[1] === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hit[1]) });
    });
    await p.goto('https://panel.ofekassiag.com' + url, { waitUntil: 'networkidle' }).catch(() => {});
    await p.waitForTimeout(400);
    const seen = new Set();
    const flagged = [];
    for (let i = 0; i < MAX; i++) {
      await p.keyboard.press('Tab');
      const r = await p.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const key = el.outerHTML.slice(0, 160);
        const look = (e) => {
          const s = getComputedStyle(e);
          return [s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}` : '', s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine].join('|');
        };
        const both = (e) => `${look(e)}#${e.parentElement ? look(e.parentElement) : ''}`; // :focus-within rings on a wrapper count
        const focused = both(el);
        // compare with the same element unfocused
        el.blur();
        const plain = both(el);
        el.focus({ preventScroll: true });
        const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.tagName).trim().slice(0, 40);
        return { key, same: focused === plain, desc: `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.split(' ').join('.')}` : ''} "${name}"` };
      });
      if (!r) continue;
      if (seen.has(r.key)) break; // wrapped around
      seen.add(r.key);
      if (r.same) flagged.push(r.desc);
    }
    if (flagged.length) {
      bad += flagged.length;
      console.log(`${theme} ${url} (${seen.size} stops)\n  ${flagged.join('\n  ')}`);
    } else console.log(`${theme} ${url} (${seen.size} stops) ok`);
    await ctx.close();
  }
}
console.log('no visible focus:', bad);
await b.close();
