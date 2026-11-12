// Scans each page's visible text (and title/aria-label/placeholder attributes) for leaked JS values:
// "undefined", "NaN", "null", "[object Object]", "Invalid Date", "Infinity". Runs twice: with the full fixtures, and
// with the bare a11y fixtures only (optional fields missing), which is where leaks hide. Usage: node leaks.mjs
import { chromium } from 'playwright';
import { FIX } from './.cache/fixtures.mjs';
import { EXTRA } from './extra.mjs';
const pages = ['/', '/activity', '/market', '/me', '/me?tab=security', '/me?tab=passkeys', '/me?tab=ssh', '/me?tab=api', '/me?tab=sessions', '/servers/srv', '/servers/srv/files', '/servers/srv/files?edit=%2Fserver.properties', '/servers/srv/properties', '/servers/srv/players', '/servers/srv/backups', '/servers/srv/schedules', '/servers/srv/schedules/s', '/servers/srv/users', '/servers/srv/settings', '/servers/srv/network', '/servers/srv/network?tab=firewall', '/servers/srv/startup', '/servers/srv/databases', '/servers/srv/activity', '/servers/srv/history', '/servers/srv/trash', '/servers/srv/addons', '/servers/srv/instances', '/popout/srv'];
const BAD = /\b(undefined|NaN|null|Infinity)\b|\[object Object\]|Invalid Date/;
const b = await chromium.launch();
let total = 0;
for (const [label, ROUTES] of [['full', [...EXTRA, ...FIX]], ['bare', FIX]]) {
  for (const url of pages) {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    await p.route('**/api/**', (r) => {
      const u = new URL(r.request().url());
      const hit = ROUTES.find(([re]) => re.test(u.pathname));
      if (!hit) return r.fulfill({ status: 404, contentType: 'application/json', body: '{"errors":["x"]}' });
      return typeof hit[1] === 'string' ? r.fulfill({ status: 200, contentType: 'text/plain', body: hit[1] }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hit[1]) });
    });
    await p.goto('https://panel.ofekassiag.com' + url, { waitUntil: 'networkidle' }).catch(() => {});
    await p.waitForTimeout(400);
    const hits = await p.evaluate((src) => {
      const re = new RegExp(src);
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        // code and editor content are user data, not UI text
        if (!el || el.closest('.cm-editor, .term, code, pre, script, style')) continue;
        const line = (el.innerText || n.textContent || '').trim();
        if (re.test(n.textContent)) out.push(`text: "${line.slice(0, 80)}"`);
      }
      for (const el of document.querySelectorAll('[title], [aria-label], [placeholder], [alt]'))
        for (const a of ['title', 'aria-label', 'placeholder', 'alt']) {
          const v = el.getAttribute(a);
          if (v && re.test(v)) out.push(`${a}: "${v.slice(0, 80)}"`);
        }
      if (re.test(document.title)) out.push(`document.title: "${document.title}"`);
      return [...new Set(out)];
    }, BAD.source);
    if (hits.length) { total += hits.length; console.log(`${label} ${url}\n  ${hits.join('\n  ')}`); }
    await ctx.close();
  }
}
console.log('leaks:', total);
await b.close();
